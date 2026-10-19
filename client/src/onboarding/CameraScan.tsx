import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  normalizeScanCandidate,
  ScanConsensus,
  scanImageRejection,
  scanTypeFromFormat,
  type ScanCandidate,
} from "./scanPolicy";

type Detector = { detect(source: HTMLCanvasElement): Promise<Array<{ rawValue: string; format?: string }>> };
type DetectorClass = { new(options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

async function createDetector(): Promise<Detector | null> {
  const constructor = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!constructor) return null;
  try {
    const formats = await constructor.getSupportedFormats();
    const supported = ["qr_code", "ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e"].filter(item => formats.includes(item));
    return supported.length ? new constructor({ formats: supported }) : null;
  } catch {
    return null;
  }
}

async function decodeCanvas(canvas: HTMLCanvasElement, detector: Detector | null): Promise<ScanCandidate | null> {
  if (detector) {
    const result = (await detector.detect(canvas))[0];
    const type = result ? scanTypeFromFormat(result.format) : null;
    if (result && type) return normalizeScanCandidate(result.rawValue, type);
  }
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !canvas.width || !canvas.height) return null;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const value = jsQR(pixels.data, canvas.width, canvas.height)?.data;
  return value ? normalizeScanCandidate(value, "QR") : null;
}

export function CameraScan({ onRead }: { onRead(value: string, type: "QR" | "BARCODE"): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const last = useRef("");
  const consensus = useRef(new ScanConsensus(2));
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const stop = () => {
    generation.current++;
    consensus.current.reset();
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setActive(false);
  };

  const finish = (candidate: ScanCandidate, source: "camera" | "image") => {
    stop();
    setBusy(false);
    const key = `${candidate.type}:${candidate.value}`;
    if (last.current === key) {
      setMessage("هذا الرمز تمت قراءته بالفعل. لم يُنشأ سجل آخر.");
      return;
    }
    last.current = key;
    onRead(candidate.value, candidate.type);
    setMessage(source === "camera"
      ? "تطابقت القراءة في إطارين محليين. راجع الرمز قبل حفظ المسودة."
      : "قُرئت الصورة محليًا دون رفعها. راجع الرمز قبل حفظ المسودة.");
  };

  useEffect(() => () => {
    generation.current++;
    stream.current?.getTracks().forEach(track => track.stop());
  }, []);

  const start = async () => {
    stop();
    const ticket = generation.current;
    setBusy(false);
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("الكاميرا تحتاج متصفحًا يدعمها واتصال HTTPS. استخدم صورة محلية أو أدخل الرمز يدويًا.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      if (ticket !== generation.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const element = video.current;
      if (!element) { stop(); return; }
      element.srcObject = media;
      await element.play();
      setActive(true);
      const detector = await createDetector();
      if (!detector) setMessage("مسح QR متاح. قراءة بقية الباركود تعتمد على دعم المتصفح؛ يمكن استخدام الإدخال اليدوي.");
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      let previous = 0;
      const scan = async (time: number) => {
        if (ticket !== generation.current) return;
        if (time - previous >= 200 && element.readyState >= 2 && context) {
          previous = time;
          try {
            const scale = Math.min(1, 960 / element.videoWidth);
            canvas.width = Math.round(element.videoWidth * scale);
            canvas.height = Math.round(element.videoHeight * scale);
            context.drawImage(element, 0, 0, canvas.width, canvas.height);
            const candidate = await decodeCanvas(canvas, detector);
            if (ticket !== generation.current) return;
            const accepted = candidate ? consensus.current.accept(candidate) : null;
            if (accepted) { finish(accepted, "camera"); return; }
          } catch {
            consensus.current.reset();
          }
        }
        if (ticket === generation.current) requestAnimationFrame(scan);
      };
      requestAnimationFrame(scan);
    } catch (error) {
      if (ticket !== generation.current) return;
      stop();
      setMessage((error as DOMException).name === "NotAllowedError"
        ? "لم يُمنح إذن الكاميرا. غيّر الإذن، استخدم صورة محلية، أو أدخل الرمز يدويًا."
        : "تعذر تشغيل الكاميرا. استخدم صورة محلية أو الإدخال اليدوي ثم أعد المحاولة.");
    }
  };

  const readImage = async (file: File | undefined) => {
    if (!file) return;
    stop();
    const ticket = generation.current;
    setMessage("");
    const rejected = scanImageRejection(file);
    if (rejected) {
      setMessage(rejected === "IMAGE_TOO_LARGE" ? "الصورة فارغة أو أكبر من 12MB؛ لم تُرفع." : "استخدم صورة JPEG أو PNG أو WebP فقط.");
      return;
    }
    if (!window.createImageBitmap) {
      setMessage("هذا المتصفح لا يدعم قراءة الصورة محليًا؛ استخدم الكاميرا أو الإدخال اليدوي.");
      return;
    }
    setBusy(true);
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await window.createImageBitmap(file);
      if (ticket !== generation.current) return;
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("CANVAS_UNAVAILABLE");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const candidate = await decodeCanvas(canvas, await createDetector());
      if (ticket !== generation.current) return;
      if (!candidate) { setMessage("لم يُعثر على رمز صالح في الصورة. لم تُرفع الصورة ولم يُحفظ شيء."); return; }
      finish(candidate, "image");
    } catch {
      if (ticket === generation.current) setMessage("تعذرت قراءة الصورة محليًا. جرّب صورة أوضح أو الإدخال اليدوي.");
    } finally {
      bitmap?.close();
      if (ticket === generation.current) setBusy(false);
    }
  };

  return <section className="scan-panel">
    <h2>التسجيل بالكاميرا</h2>
    <p>وجّه الكاميرا إلى الرمز أو اختر صورة. التحليل محلي؛ لا يُرفع الفيديو أو الصورة ولا تُفتح الروابط تلقائيًا.</p>
    <video ref={video} muted playsInline aria-label="معاينة كاميرا التسجيل" hidden={!active}/>
    <div className="actions">
      <button type="button" disabled={busy} onClick={() => void start()}>فتح الكاميرا والمسح</button>
      {active && <button type="button" onClick={stop}>إيقاف الكاميرا</button>}
    </div>
    <label>قراءة رمز من صورة محلية
      <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy || active}
        onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void readImage(file); }}/>
    </label>
    {busy && <p role="status">جارٍ تحليل الصورة على جهازك…</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
