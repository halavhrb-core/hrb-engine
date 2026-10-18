"""HRB NATS bridge — async event fabric, dead-letter queue, replay."""
import os, asyncio, signal, orjson, time
import nats
from nats.js.api import StreamConfig, RetentionPolicy
from sensor_inbox import SensorEventInbox
from sensor_events import (
    DLQ_SUBJECT,
    INGRESS_SUBJECT,
    OUTPUT_SUBJECT,
    SensorEventError,
    normalize_sensor_event,
    sensor_subject_scope,
    validation_receipt,
)

NATS_URL  = os.environ.get("NATS_URL", "nats://nats:4222")
NATS_USER = os.environ.get("NATS_USER", "hrb")
NATS_PASS = open(os.environ["NATS_PASSWORD_FILE"]).read().strip()
DATABASE_URL = os.environ.get("DATABASE_URL", "")

STREAMS = [
    StreamConfig(name="HRB_AUDIT",  subjects=["hrb_audit.>"],  retention=RetentionPolicy.LIMITS, max_age=30*86400),
    StreamConfig(name="HRB_EVENTS", subjects=["hrb_events.>", "hrb_ingress.sensor.>"], retention=RetentionPolicy.LIMITS, max_age=7*86400),
    StreamConfig(name="HRB_DLQ",    subjects=["hrb_dlq.>"],    retention=RetentionPolicy.LIMITS, max_age=30*86400),
]

async def main():
    nc = await nats.connect(NATS_URL, user=NATS_USER, password=NATS_PASS,
                            reconnect_time_wait=2, max_reconnect_attempts=-1)
    js = nc.jetstream()
    inbox = await SensorEventInbox.create(DATABASE_URL)
    for sc in STREAMS:
        try:    await js.add_stream(sc)
        except Exception: await js.update_stream(sc)

    async def audit_observer(msg):
        # mirror to events.audit so observers don't have to know audit stream
        try:
            await nc.publish("hrb_events.audit.observed", msg.data)
            await msg.ack()
        except Exception as e:
            await nc.publish(f"hrb_dlq.audit.observer", orjson.dumps({"err": str(e), "raw": msg.data.decode("utf-8","replace")}))
            await msg.ack()

    async def event_router(msg):
        # Existing normalized events are observed without republishing.
        await msg.ack()

    async def sensor_ingress(msg):
        try:
            tenant_id, device_id = sensor_subject_scope(msg.subject)
            event = normalize_sensor_event(
                msg.data,
                expected_tenant_id=tenant_id,
                expected_device_id=device_id,
            )
            admission = await inbox.admit(event)
            if admission.state != "PUBLISHED":
                await inbox.mark_publish_attempt(event)
                await js.publish(
                    OUTPUT_SUBJECT,
                    orjson.dumps(event),
                    headers={"Nats-Msg-Id": event["event_id"]},
                )
                await inbox.mark_published(event)
            await msg.ack()
        except SensorEventError as exc:
            # Never mirror the raw device payload into the DLQ.
            await js.publish(DLQ_SUBJECT, orjson.dumps(validation_receipt(msg.data, exc)))
            await msg.ack()
        except Exception:
            # Infrastructure errors are retryable and must not acknowledge the source.
            await msg.nak()

    await js.subscribe("hrb_audit.>",  cb=audit_observer, durable="bridge_audit_obs",  manual_ack=True)
    await js.subscribe("hrb_events.>", cb=event_router, durable="bridge_event_rt", manual_ack=True)
    await js.subscribe(INGRESS_SUBJECT, cb=sensor_ingress, durable="bridge_sensor_v1", manual_ack=True)

    print(f"[nats_bridge] connected {NATS_URL}", flush=True)
    stop = asyncio.Event()
    loop = asyncio.get_event_loop()
    for s in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(s, stop.set)
    await stop.wait()
    await inbox.close()
    await nc.drain()

# ── APPENDIX A — replay helper (callable from ops_room over NATS request) ──
async def serve_replay(nc):
    async def handler(msg):
        try:
            req = orjson.loads(msg.data)
            subject = req["subject"]; limit = int(req.get("limit", 100))
            js = nc.jetstream()
            sub = await js.pull_subscribe(subject, durable=f"replay_{int(time.time())}")
            batch = await sub.fetch(limit, timeout=2)
            await msg.respond(orjson.dumps([{
                "subject": m.subject, "data": m.data.decode("utf-8", "replace")
            } for m in batch]))
            for m in batch: await m.ack()
        except Exception as e:
            await msg.respond(orjson.dumps({"error": str(e)}))
    await nc.subscribe("hrb.replay", cb=handler)

if __name__ == "__main__":
    asyncio.run(main())

