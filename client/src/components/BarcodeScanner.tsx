import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard, ScanLine } from "lucide-react";
import { decodeQrFile, decodeQrSource } from "@/lib/qrDecode";
import { suppressRepeatedCameraFrame } from "@/lib/retailScanFlow";

// Preserve the existing POS acquisition contract; image input is QR-only and has its own callback.
export type BarcodeSource = "MOBILE_CAMERA" | "KEYBOARD_WEDGE_SCANNER" | "MANUAL";
type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> };
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;
type Props = {
  onScan?: (code: string, source: BarcodeSource) => void;
  label?: string; placeholder?: string; qrOnly?: boolean;
  onImageScan?: (code: string) => void;
};
export default function BarcodeScanner({ onScan, label, placeholder, qrOnly = false, onImageScan }: Props) {
  const [manualCode, setManualCode] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [readingImage, setReadingImage] = useState(false);
  const [cameraMessage, setCameraMessage] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const generation = useRef(0), mounted = useRef(true), startingRef = useRef(false), imageGeneration = useRef(0);
  const callbacks = useRef({ onScan, onImageScan }); callbacks.current = { onScan, onImageScan };
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const keyBurstRef = useRef({ startedAt: 0, lastAt: 0, count: 0 });
  const stopCamera = () => {
    generation.current += 1;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    startingRef.current = false;
    if (mounted.current) { setCameraActive(false); setStarting(false); }
  };
  useEffect(() => {
    mounted.current = true;
    const hidden = () => { if (document.hidden) stopCamera(); };
    document.addEventListener("visibilitychange", hidden);
    return () => { mounted.current = false; imageGeneration.current += 1; stopCamera(); document.removeEventListener("visibilitychange", hidden); };
  }, []);
  const emit = (code: string, source: BarcodeSource) => {
    const normalized = code.trim(); if (!normalized || normalized.length > 4096) return;
    const now = Date.now();
    if (suppressRepeatedCameraFrame(normalized, source, lastScanRef.current, now)) return;
    // Deliberate repeat scans from keyboard-wedge and manual entry must never be dropped.
    if (source === "MOBILE_CAMERA") lastScanRef.current = { code: normalized, at: now };
    if (qrOnly) stopCamera();
    callbacks.current.onScan?.(normalized, source);
  };
  const handleManualSubmit = () => {
    if (!manualCode.trim()) return;
    emit(manualCode, "MANUAL"); setManualCode("");
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const now = Date.now();
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const burst = keyBurstRef.current;
      if (!burst.lastAt || now - burst.lastAt > 100) keyBurstRef.current = { startedAt: now, lastAt: now, count: 1 };
      else keyBurstRef.current = { ...burst, lastAt: now, count: burst.count + 1 };
      return;
    }
    if (event.key !== "Enter" || !manualCode.trim()) return;
    event.preventDefault();
    const burst = keyBurstRef.current;
    const looksLikeKeyboardWedge = burst.count >= 5 && now - burst.lastAt <= 150 && now - burst.startedAt <= 1500;
    emit(manualCode, looksLikeKeyboardWedge ? "KEYBOARD_WEDGE_SCANNER" : "MANUAL");
    keyBurstRef.current = { startedAt: 0, lastAt: 0, count: 0 }; setManualCode("");
  };
  const startCamera = async () => {
    if (startingRef.current) return;
    setCameraMessage("");
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!qrOnly && !Detector) { setCameraMessage("المتصفح لا يوفّر قارئ باركود بالكاميرا. استخدم قارئ Bluetooth/USB أو أدخل الرمز يدوياً."); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setCameraMessage("الوصول إلى الكاميرا غير متاح؛ يمكنك اختيار صورة QR من جهازك."); return; }
    stopCamera(); const current = generation.current;
    startingRef.current = true; setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (!mounted.current || generation.current !== current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) { stopCamera(); return; }
      video.srcObject = stream; await video.play();
      if (!mounted.current || generation.current !== current) return;
      setCameraActive(true); setStarting(false); startingRef.current = false;
      // QR mode uses the same software decoder on Safari and other browsers; POS native formats stay unchanged.
      const detector = !qrOnly && Detector ? new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] }) : null;
      let detecting = false, lastAt = 0;
      let visibleCode = "", missingSince: number | null = null;
      // Do not re-add a stationary barcode every 1.5s; it must leave the camera view before rescanning.
      const scanFrame = async (at: number) => {
        if (generation.current !== current || !streamRef.current || !videoRef.current) return;
        if (!detecting && at - lastAt > 180 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          detecting = true; lastAt = at;
          try {
            const code = qrOnly ? await decodeQrSource(video, video.videoWidth, video.videoHeight) : (await detector!.detect(video)).find(item => item.rawValue?.trim())?.rawValue;
            if (code && mounted.current && generation.current === current) {
              missingSince = null;
              if (code !== visibleCode) {
                visibleCode = code;
                emit(code, "MOBILE_CAMERA");
              }
            } else if (!code && visibleCode) {
              if (missingSince === null) missingSince = at;
              else if (at - missingSince >= 650) { visibleCode = ""; missingSince = null; }
            }
          } catch { /* A blurred frame is expected; payloads are never logged. */ }
          finally { detecting = false; }
        }
        if (generation.current === current) frameRef.current = requestAnimationFrame(scanFrame);
      };
      frameRef.current = requestAnimationFrame(scanFrame);
    } catch (error: unknown) {
      if (generation.current !== current || !mounted.current) return;
      stopCamera();
      setCameraMessage((error as { name?: string })?.name === "NotAllowedError" ? "اسمح للمتصفح باستخدام الكاميرا، أو اختر صورة QR من جهازك." : "تعذر تشغيل الكاميرا. استخدم الإدخال اليدوي أو صورة QR.");
    }
  };
  const readImage = async (file?: File) => {
    if (!file || !qrOnly || !onImageScan || readingImage) return;
    stopCamera(); const current = ++imageGeneration.current; setReadingImage(true); setCameraMessage("");
    try {
      const code = await decodeQrFile(file);
      if (!mounted.current || imageGeneration.current !== current) return;
      if (!code) setCameraMessage("لم أقرأ QR واضحًا. اختر لقطة قريبة للرمز كاملًا دون قص أطرافه.");
      else callbacks.current.onImageScan?.(code);
    } catch {
      if (mounted.current && imageGeneration.current === current) setCameraMessage("اختر صورة JPG أو PNG أو WebP، بحجم أقل من 12 ميجابايت وأبعاد مناسبة.");
    } finally { if (mounted.current && imageGeneration.current === current) setReadingImage(false); }
  };
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><ScanLine className="h-5 w-5 text-slate-700" /><p className="text-sm font-black text-slate-900">{label || "ماسح الباركود"}</p></div>
        <button type="button" disabled={readingImage} onClick={() => cameraActive || starting ? stopCamera() : void startCamera()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-3 text-xs font-bold text-white">
          {cameraActive || starting ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {starting ? "إلغاء فتح الكاميرا" : cameraActive ? "إيقاف الكاميرا" : "مسح بكاميرا الجوال"}
        </button>
      </div>
      <div className={`mt-3 overflow-hidden rounded-xl bg-black ${cameraActive || starting ? "block" : "hidden"}`}>
        <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
        <p className="bg-black px-3 py-2 text-center text-xs font-bold text-white">{qrOnly ? "وجّه الكاميرا إلى QR. القراءة لا تمنح صلاحيات ولا تفتح رابطًا تلقائيًا." : "وجّه الكاميرا الخلفية إلى الرمز حتى يطابق HRB الصنف تلقائياً."}</p>
      </div>
      {cameraMessage && <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{cameraMessage}</p>}
      {qrOnly && onImageScan && <label className="mt-3 block rounded-xl border bg-white p-3 text-sm">{readingImage ? "قراءة الصورة على جهازك…" : "قراءة QR من صورة"}<input aria-label="قراءة QR من صورة" type="file" accept="image/png,image/jpeg,image/webp" disabled={readingImage} className="mt-2 block max-w-full text-xs" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void readImage(file); }} /></label>}
      <div className="mt-3 flex gap-2">
        <div className="relative flex-1"><Keyboard className="absolute right-3 top-3 h-4 w-4 text-slate-400" /><input value={manualCode} maxLength={4096} onChange={event => setManualCode(event.target.value)} onKeyDown={handleKeyDown} placeholder={placeholder || "باركود / SKU أو قارئ USB / Bluetooth"} inputMode="text" autoComplete="off" className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-9 pl-3 text-sm outline-none focus:ring-2 focus:ring-slate-400" /></div>
        <button type="button" onClick={handleManualSubmit} disabled={!manualCode.trim()} className="min-h-11 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-50">{qrOnly ? "فحص الرمز" : "إضافة"}</button>
      </div>
      <p className="mt-2 text-[11px] leading-5 text-slate-500">{qrOnly ? "الصورة والرموز الخارجية تُقرأ محليًا دون رفعها أو حفظها أو إرسالها للمزود. دعوة HRB تحتاج قبولًا صريحًا وفحص صلاحيات الخادم." : "كاميرا الجوال لا ترفع صورة الباركود إلى HRB؛ ترسل الرمز المقروء فقط. قارئ USB أو Bluetooth يعمل كلوحة مفاتيح ويُسجل كمصدر مسح مستقل عن الإدخال اليدوي."}</p>
    </div>
  );
}
