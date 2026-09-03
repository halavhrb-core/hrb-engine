import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard, ScanLine } from "lucide-react";

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
};

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

export default function BarcodeScanner({ onScan, label, placeholder }: { onScan?: (code: string) => void; label?: string; placeholder?: string }) {
  const [manualCode, setManualCode] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const stopCamera = () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  const emit = (code: string) => {
    const normalized = code.trim();
    if (!normalized) return;
    const now = Date.now();
    if (lastScanRef.current?.code === normalized && now - lastScanRef.current.at < 1500) return;
    lastScanRef.current = { code: normalized, at: now };
    onScan?.(normalized);
  };

  const handleManualSubmit = () => {
    if (!manualCode.trim()) return;
    emit(manualCode);
    setManualCode("");
  };

  const startCamera = async () => {
    setCameraMessage("");
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Detector) {
      setCameraMessage("المتصفح لا يوفّر قارئ باركود بالكاميرا. استخدم قارئ Bluetooth أو أدخل الرمز؛ كلاهما يعمل فوراً كلوحة مفاتيح.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraMessage("الوصول إلى الكاميرا غير متاح في هذا المتصفح.");
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      setCameraActive(true);
      const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] });
      let detecting = false;
      const scanFrame = async () => {
        if (!streamRef.current || !videoRef.current) return;
        if (!detecting && videoRef.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          detecting = true;
          try {
            const codes = await detector.detect(videoRef.current);
            const code = codes.find(item => item.rawValue?.trim())?.rawValue;
            if (code) emit(code);
          } catch {
            // One bad frame is not a terminal camera failure.
          } finally {
            detecting = false;
          }
        }
        frameRef.current = requestAnimationFrame(scanFrame);
      };
      frameRef.current = requestAnimationFrame(scanFrame);
    } catch (error: any) {
      stopCamera();
      setCameraMessage(error?.name === "NotAllowedError" ? "اسمح للمتصفح باستخدام الكاميرا ثم أعد المحاولة." : "تعذر تشغيل الكاميرا. استخدم قارئ Bluetooth أو الإدخال اليدوي مؤقتاً.");
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2"><ScanLine className="h-5 w-5 text-slate-700" /><p className="text-sm font-black text-slate-900">{label || "ماسح الباركود"}</p></div>
        <button type="button" onClick={() => cameraActive ? stopCamera() : void startCamera()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-3 text-xs font-bold text-white">
          {cameraActive ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}{cameraActive ? "إيقاف الكاميرا" : "مسح بكاميرا الجوال"}
        </button>
      </div>

      <div className={`mt-3 overflow-hidden rounded-xl bg-black ${cameraActive ? "block" : "hidden"}`}>
        <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
        <p className="bg-black px-3 py-2 text-center text-xs font-bold text-white">وجّه الكاميرا الخلفية إلى الباركود حتى تتم إضافته تلقائياً.</p>
      </div>
      {!cameraActive ? <video ref={videoRef} playsInline muted className="hidden" /> : null}

      {cameraMessage ? <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{cameraMessage}</p> : null}

      <div className="mt-3 flex gap-2">
        <div className="relative flex-1"><Keyboard className="absolute right-3 top-3 h-4 w-4 text-slate-400" /><input value={manualCode} onChange={event => setManualCode(event.target.value)} onKeyDown={event => event.key === "Enter" && handleManualSubmit()} placeholder={placeholder || "باركود / SKU أو قارئ Bluetooth"} inputMode="numeric" autoComplete="off" className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-9 pl-3 text-sm outline-none focus:ring-2 focus:ring-slate-400" /></div>
        <button type="button" onClick={handleManualSubmit} disabled={!manualCode.trim()} className="min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-50">إضافة</button>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-slate-500">قارئ Bluetooth يعمل كلوحة مفاتيح. الكاميرا تُستخدم محلياً للمسح ولا يرفع هذا المكوّن صورة الباركود إلى HRB.</p>
    </div>
  );
}
