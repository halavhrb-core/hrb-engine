import { useEffect, useRef, useState } from "react";
import { Eye, Loader2, MonitorUp, Radio, Square } from "lucide-react";
import { trpc } from "@/lib/trpc";

type Actor = "CUSTOMER" | "SUPPORT";

export default function SupportScreenShare({
  sessionId,
  actor,
  currentUserId,
}: {
  sessionId: string;
  actor: Actor;
  currentUserId: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processedRef = useRef(new Set<number>());
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const [status, setStatus] = useState("جاهز بعد موافقة المشترك");
  const [starting, setStarting] = useState(false);
  const [connected, setConnected] = useState(false);

  const iceQ = trpc.supportBridge.iceConfiguration.useQuery(
    { sessionId },
    { retry: false, staleTime: 60_000 },
  );
  const signalsQ = trpc.supportBridge.readSignals.useQuery(
    { sessionId, afterId: 0 },
    { retry: false, refetchInterval: 1_500 },
  );
  const signal = trpc.supportBridge.postSignal.useMutation();

  const post = async (type: "VIEWER_READY" | "OFFER" | "ANSWER" | "ICE" | "SCREEN_STARTED" | "SCREEN_STOPPED", payload: unknown) => {
    await signal.mutateAsync({ sessionId, type, payload });
  };

  const ensurePeer = () => {
    if (peerRef.current) return peerRef.current;
    const peer = new RTCPeerConnection({ iceServers: iceQ.data?.iceServers ?? [] });
    peer.onicecandidate = event => {
      if (event.candidate) void post("ICE", event.candidate.toJSON());
    };
    peer.onconnectionstatechange = () => {
      const live = peer.connectionState === "connected";
      setConnected(live);
      if (live) setStatus(actor === "SUPPORT" ? "مشاهدة الشاشة مباشرة" : "الشاشة مشتركة الآن");
      if (["failed", "disconnected"].includes(peer.connectionState)) setStatus("انقطع الاتصال؛ أعد بدء الجلسة");
    };
    peer.ontrack = event => {
      if (actor !== "SUPPORT" || !videoRef.current) return;
      videoRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track]);
      setStatus("وصل بث الشاشة؛ جارٍ تثبيت الاتصال");
    };
    peerRef.current = peer;
    return peer;
  };

  const flushIce = async (peer: RTCPeerConnection) => {
    if (!peer.remoteDescription) return;
    const pending = pendingIceRef.current.splice(0);
    for (const candidate of pending) await peer.addIceCandidate(candidate);
  };

  useEffect(() => {
    const incoming = signalsQ.data?.signals ?? [];
    for (const item of incoming) {
      const id = Number(item.signal_id);
      if (processedRef.current.has(id) || Number(item.sender_user_id) === currentUserId) continue;
      processedRef.current.add(id);
      void (async () => {
        const peer = ensurePeer();
        const payload = item.payload as Record<string, unknown>;
        if (item.signal_type === "OFFER" && actor === "SUPPORT") {
          await peer.setRemoteDescription(payload as unknown as RTCSessionDescriptionInit);
          await flushIce(peer);
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          await post("ANSWER", answer);
          setStatus("تم قبول اتصال الشاشة");
        } else if (item.signal_type === "ANSWER" && actor === "CUSTOMER") {
          await peer.setRemoteDescription(payload as unknown as RTCSessionDescriptionInit);
          await flushIce(peer);
        } else if (item.signal_type === "ICE") {
          const candidate = payload as unknown as RTCIceCandidateInit;
          if (peer.remoteDescription) await peer.addIceCandidate(candidate);
          else pendingIceRef.current.push(candidate);
        } else if (item.signal_type === "SCREEN_STOPPED") {
          setStatus("أوقف المشترك مشاركة الشاشة");
          setConnected(false);
        }
      })().catch(() => setStatus("تعذر إكمال قناة الشاشة؛ أعد المحاولة"));
    }
  }, [actor, currentUserId, signalsQ.data]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    peerRef.current?.close();
  }, []);

  const requestViewer = async () => {
    setStarting(true);
    try {
      ensurePeer();
      await post("VIEWER_READY", { requestedAt: new Date().toISOString() });
      setStatus("بانتظار أن يضغط المشترك «مشاركة شاشتي»");
    } finally {
      setStarting(false);
    }
  };

  const startShare = async () => {
    setStarting(true);
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("SCREEN_CAPTURE_UNSUPPORTED");
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      streamRef.current = stream;
      const peer = ensurePeer();
      stream.getTracks().forEach(track => peer.addTrack(track, stream));
      stream.getVideoTracks()[0]?.addEventListener("ended", () => void stopShare());
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await post("OFFER", offer);
      await post("SCREEN_STARTED", { media: "screen", stored: false });
      setStatus("بانتظار اتصال موظف الدعم");
    } catch (error) {
      setStatus(error instanceof Error && error.message === "SCREEN_CAPTURE_UNSUPPORTED"
        ? "هذا المتصفح لا يدعم مشاركة الشاشة"
        : "لم تبدأ المشاركة؛ لم يمنح المتصفح إذن الشاشة");
    } finally {
      setStarting(false);
    }
  };

  const stopShare = async () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    setConnected(false);
    setStatus("تم إيقاف مشاركة الشاشة");
    try { await post("SCREEN_STOPPED", { stoppedAt: new Date().toISOString() }); } catch { /* session may already be revoked */ }
  };

  return (
    <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-bold text-slate-900">
            {connected ? <Radio className="h-4 w-4 text-emerald-600" /> : <Eye className="h-4 w-4 text-blue-600" />}
            مشاركة شاشة مؤقتة
          </p>
          <p className="mt-1 text-xs text-slate-600">{status} · لا يُحفظ الفيديو في HRB</p>
          {iceQ.data && !iceQ.data.relayConfigured ? (
            <p className="mt-1 text-xs text-amber-700">قناة TURN غير مهيأة؛ الاتصال بين الشبكات المختلفة قد لا ينجح.</p>
          ) : null}
        </div>
        {actor === "CUSTOMER" ? (
          <div className="flex gap-2">
            <button type="button" disabled={starting} onClick={() => void startShare()} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MonitorUp className="h-4 w-4" />} مشاركة شاشتي
            </button>
            <button type="button" onClick={() => void stopShare()} className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2 text-sm text-red-700">
              <Square className="h-4 w-4" /> إيقاف
            </button>
          </div>
        ) : (
          <button type="button" disabled={starting} onClick={() => void requestViewer()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} بدء المشاهدة
          </button>
        )}
      </div>
      {actor === "SUPPORT" ? (
        <video ref={videoRef} autoPlay playsInline muted className="mt-4 aspect-video w-full rounded-xl bg-slate-950 object-contain" />
      ) : null}
    </div>
  );
}

