import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  SITE_LOCAL_RECORDING_MAX_SECONDS,
  SITE_RECORDING_TIMESLICE_MS,
  chooseSiteRecordingMime,
  siteRecordingFilename,
  shouldDownloadSiteRecording,
} from "@shared/site-live";
export default function SiteLiveSession({
  id,
  publisherToken,
}: {
  id: string;
  publisherToken?: string;
}) {
  const ref = { id, ...(publisherToken ? { publisherToken } : {}) };
  const publisher = Boolean(publisherToken);
  const video = useRef<HTMLVideoElement>(null),
    peer = useRef<RTCPeerConnection | null>(null),
    media = useRef<MediaStream | null>(null);
  const recording = useRef<MediaRecorder | null>(null),
    recordingTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    chunks = useRef<Blob[]>([]),
    seen = useRef(new Set<number>()),
    ice = useRef<RTCIceCandidateInit[]>([]);
  const queue = useRef(Promise.resolve()),
    offering = useRef(false),
    closed = useRef(false);
  const cursor = useRef(0);
  const lease = useRef(Date.now());
  const [message, setMessage] = useState("بانتظار اتصال المصدر"),
    [busy, setBusy] = useState(false),
    [live, setLive] = useState(false),
    [saving, setSaving] = useState(false);
  const status = trpc.siteLive.status.useMutation();
  const incoming = trpc.siteLive.signals.useMutation();
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const s = await status.mutateAsync(ref);
        if (s.status === "ACTIVE") lease.current = Date.now();
        if (!cancelled && s.status === "ACTIVE")
          await incoming.mutateAsync({ ...ref, after: cursor.current });
      } catch {
        /* fail closed through the status effect */
      }
      if (!cancelled) timer = setTimeout(() => void poll(), 1500);
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, publisherToken]);
  const send = trpc.siteLive.signal.useMutation(),
    end = trpc.siteLive.stop.useMutation();
  const post = async (
    kind: "OFFER" | "ANSWER" | "ICE" | "READY",
    payload: Parameters<typeof send.mutateAsync>[0]["payload"]
  ) => {
    await send.mutateAsync({ ...ref, kind, payload });
  };
  const close = () => {
    closed.current = true;
    if (recordingTimer.current) clearTimeout(recordingTimer.current);
    recordingTimer.current = null;
    recording.current?.state === "recording" && recording.current.stop();
    media.current?.getTracks().forEach(t => t.stop());
    media.current = null;
    peer.current?.close();
    peer.current = null;
    if (video.current) video.current.srcObject = null;
  };
  const ensurePeer = () => {
    if (peer.current) return peer.current;
    const p = new RTCPeerConnection({
      iceServers: status.data?.iceServers ?? [],
    });
    peer.current = p;
    p.onicecandidate = e => {
      if (e.candidate && !closed.current)
        void post("ICE", {
          ...e.candidate.toJSON(),
          candidate: e.candidate.candidate,
        }).catch(() => setMessage("تعذر تبادل بيانات الاتصال"));
    };
    p.ontrack = e => {
      if (!publisher && video.current) {
        media.current = e.streams[0] ?? new MediaStream([e.track]);
        video.current.srcObject = media.current;
      }
    };
    p.onconnectionstatechange = () => {
      if (["failed", "disconnected", "closed"].includes(p.connectionState)) {
        setLive(false);
        setMessage("انقطع البث؛ أنهِ الجلسة وأعد الربط");
      }
    };
    return p;
  };
  const flush = async (p: RTCPeerConnection) => {
    for (const c of ice.current.splice(0)) await p.addIceCandidate(c);
  };
  const offer = async () => {
    if (!media.current || offering.current || closed.current) return;
    const p = ensurePeer();
    if (p.signalingState !== "stable") return;
    offering.current = true;
    try {
      await p.setLocalDescription(await p.createOffer());
      await post("OFFER", { type: "offer", sdp: p.localDescription!.sdp });
    } finally {
      offering.current = false;
    }
  };
  useEffect(() => {
    for (const s of incoming.data ?? []) {
      const n = Number(s.id);
      if (seen.current.has(n)) continue;
      seen.current.add(n);
      queue.current = queue.current
        .then(async () => {
          if (closed.current) return;
          const p = ensurePeer();
          if (s.kind === "OFFER" && !publisher) {
            await p.setRemoteDescription(
              s.payload as unknown as RTCSessionDescriptionInit
            );
            await flush(p);
            await p.setLocalDescription(await p.createAnswer());
            await post("ANSWER", {
              type: "answer",
              sdp: p.localDescription!.sdp,
            });
          } else if (s.kind === "ANSWER" && publisher) {
            await p.setRemoteDescription(
              s.payload as unknown as RTCSessionDescriptionInit
            );
            await flush(p);
          } else if (s.kind === "ICE") {
            if (p.remoteDescription) await p.addIceCandidate(s.payload);
            else ice.current.push(s.payload);
          } else if (s.kind === "READY" && publisher) await offer();
          cursor.current = Math.max(cursor.current, n);
        })
        .catch(() => {
          setMessage("تعذر إكمال الاتصال؛ تحقق من الشبكة");
          cursor.current = Math.max(cursor.current, n);
        });
    }
  }, [incoming.data]);
  useEffect(() => {
    if (
      status.isError ||
      incoming.isError ||
      (status.data && status.data.status !== "ACTIVE")
    ) {
      close();
      setLive(false);
      setMessage("انتهت الجلسة أو أُلغي التفويض");
    }
  }, [status.data?.status, status.isError, incoming.isError]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (media.current && Date.now() - lease.current > 10000) {
        close();
        setLive(false);
        setMessage("توقف البث لتعذر تجديد صلاحية الاتصال");
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      close();
    };
  }, []);
  const start = async () => {
    setBusy(true);
    closed.current = false;
    try {
      if (publisher) {
        const stream =
          status.data?.source === "BROWSER_SCREEN"
            ? await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: false,
              })
            : await navigator.mediaDevices.getUserMedia({
                video: { facingMode: "environment" },
                audio: false,
              });
        if (closed.current) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        media.current = stream;
        if (video.current) video.current.srcObject = stream;
        const p = ensurePeer();
        stream.getTracks().forEach(t => {
          p.addTrack(t, stream);
          t.onended = () => void stop();
        });
        await offer();
        setMessage("الكاميرا مفتوحة؛ بانتظار المشاهد");
      } else {
        ensurePeer();
        await post("READY", {});
        setMessage("بانتظار بدء البث من المصدر");
      }
    } catch {
      close();
      setMessage(
        "لم يبدأ البث. تحقق من إذن الكاميرا أو دعم مشاركة الشاشة في متصفحك."
      );
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    close();
    setLive(false);
    setMessage("تم إيقاف البث");
    try {
      await end.mutateAsync(ref);
    } catch {
      /* locally stopped even if offline */
    }
  };
  const record = () => {
    if (recording.current?.state === "recording") {
      recording.current.stop();
      return;
    }
    if (
      !media.current ||
      !status.data?.allowRecording ||
      typeof MediaRecorder === "undefined"
    )
      return;
    chunks.current = [];
    const mimeType = chooseSiteRecordingMime(type =>
      MediaRecorder.isTypeSupported(type)
    );
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(
        media.current,
        mimeType ? { mimeType } : undefined
      );
    } catch {
      setMessage("هذا المتصفح لا يدعم تسجيل صيغة فيديو صالحة");
      return;
    }
    let recorderFailed = false;
    recording.current = r;
    r.ondataavailable = e => {
      if (e.data.size) chunks.current.push(e.data);
    };
    r.onerror = () => {
      recorderFailed = true;
      if (recordingTimer.current) clearTimeout(recordingTimer.current);
      recordingTimer.current = null;
      setSaving(false);
      setMessage("فشل التسجيل المحلي؛ لم تُحفظ نسخة على خادم HRB");
    };
    r.onstop = () => {
      if (recordingTimer.current) clearTimeout(recordingTimer.current);
      recordingTimer.current = null;
      const actualType = r.mimeType || mimeType || "video/webm";
      const blob = new Blob(chunks.current, { type: actualType });
      recording.current = null;
      setSaving(false);
      chunks.current = [];
      if (!shouldDownloadSiteRecording({ recorderFailed, bytes: blob.size })) {
        if (recorderFailed) return;
        setMessage("انتهى التسجيل بلا بيانات؛ لم يُنشأ ملف");
        return;
      }
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = siteRecordingFilename(Date.now(), actualType);
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 10000);
      setMessage(
        "اكتمل تنزيل التسجيل محليًا؛ لا توجد نسخة أو مدة احتفاظ على خادم HRB"
      );
    };
    r.start(SITE_RECORDING_TIMESLICE_MS);
    recordingTimer.current = setTimeout(() => {
      if (r.state === "recording") r.stop();
    }, SITE_LOCAL_RECORDING_MAX_SECONDS * 1000);
    setSaving(true);
    setMessage("جارٍ التسجيل محليًا بحد أقصى 15 دقيقة");
  };
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">{status.data?.name ?? "جلسة الموقع"}</h2>
      <p role="status">{message}</p>
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        onPlaying={() => {
          setLive(true);
          setMessage(
            publisher ? "معاينة كاميرا المصدر" : "بث حي وصل إلى هذا المتصفح"
          );
        }}
        className="aspect-video w-full rounded-xl bg-black"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={
            busy ||
            status.data?.status !== "ACTIVE" ||
            (publisher && Boolean(media.current))
          }
          onClick={() => void start()}
          className="rounded-lg bg-blue-700 p-3 text-white disabled:opacity-50"
        >
          {publisher ? "السماح وبدء البث" : "بدء المشاهدة"}
        </button>
        <button
          type="button"
          onClick={() => void stop()}
          className="rounded-lg border p-3"
        >
          إيقاف وفصل الجلسة
        </button>
        {!publisher && status.data?.allowRecording && (
          <button
            type="button"
            disabled={!live || typeof MediaRecorder === "undefined"}
            onClick={record}
            className="rounded-lg border p-3"
          >
            {saving ? "إنهاء التسجيل وحفظه على جهازي" : "تسجيل وحفظ على جهازي"}
          </button>
        )}
      </div>
      <p className="text-sm">
        هذه جلسة مؤقتة. أبقِ صفحة المصدر مفتوحة. التسجيل هنا ينزّل مقطعًا على
        جهاز المشاهد فقط وبحد أقصى 15 دقيقة؛ لا يخزنه HRB ولا يوفّر تشغيلًا
        لاحقًا أو سياسة حذف له. تسجيلات المسجل القديمة تحتاج موصل الشركة.
      </p>
    </section>
  );
}
