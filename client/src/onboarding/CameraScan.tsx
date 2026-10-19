import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type Detector = { detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string; format?: string }>> };
type DetectorClass = { new(options: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

export function CameraScan({ onRead }: { onRead(value: string, type: "QR" | "BARCODE"): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const last = useRef("");
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const stop = () => {
    generation.current++;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setActive(false);
  };
  useEffect(() => () => { generation.current++; stream.current?.getTracks().forEach(track => track.stop()); }, []);

  const start = async () => {
    stop();
    const ticket = generation.current;
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia) { setMessage("الكاميرا تحتاج متصفحًا يدعمها واتصال HTTPS. يمكنك إدخال الرمز يدويًا."); return; }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      if (ticket !== generation.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const element = video.current;
      if (!element) { stop(); return; }
      element.srcObject = media;
      await element.play();
      setActive(true);
      let detector: Detector | null = null;
      const constructor = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
      if (constructor) {
        try {
          const formats = await constructor.getSupportedFormats();
          const supported = ["qr_code", "ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e"].filter(item => formats.includes(item));
          if (supported.length) detector = new constructor({ formats: supported });
        } catch { /* QR decoding remains available locally without a provider. */ }
      }
      if (!detector) setMessage("مسح QR متاح. قراءة بقية الباركود تعتمد على دعم المتصفح؛ يمكن إدخالها يدويًا.");
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      let previous = 0;
      const scan = async (time: number) => {
        if (ticket !== generation.current) return;
        if (time - previous >= 200 && element.readyState >= 2) {
          previous = time;
          try {
            let value = "";
            let type: "QR" | "BARCODE" = "QR";
            if (detector) {
              const result = (await detector.detect(element))[0];
              if (result) { value = result.rawValue; type = result.format === "qr_code" ? "QR" : "BARCODE"; }
            }
            if (!value && context && element.videoWidth) {
              const scale = Math.min(1, 720 / element.videoWidth);
              canvas.width = Math.round(element.videoWidth * scale); canvas.height = Math.round(element.videoHeight * scale);
              context.drawImage(element, 0, 0, canvas.width, canvas.height);
              const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
              value = jsQR(pixels.data, canvas.width, canvas.height)?.data || "";
            }
            if (ticket !== generation.current) return;
            if (value) {
              stop();
              const maxLength = type === "QR" ? 2048 : 256;
              if (value.length > maxLength) { setMessage("الرمز أطول من الحد المسموح لهذا النوع. لم يُحفظ ولم يُفتح أي رابط."); return; }
              if (last.current === value) { setMessage("هذا الرمز تمت قراءته بالفعل. لم يُنشأ سجل آخر."); return; }
              last.current = value;
              onRead(value, type);
              setMessage("تمت القراءة محليًا. راجع الرمز قبل تأكيد حفظ الطلب.");
              return;
            }
          } catch { /* A transient undecodable frame is not a completed scan. */ }
        }
        if (ticket === generation.current) requestAnimationFrame(scan);
      };
      requestAnimationFrame(scan);
    } catch (error) {
      if (ticket !== generation.current) return;
      stop();
      setMessage((error as DOMException).name === "NotAllowedError" ? "لم يُمنح إذن الكاميرا. يمكنك تغيير الإذن أو إدخال الرمز يدويًا." : "تعذر تشغيل الكاميرا. تحقق من توفرها ثم أعد المحاولة.");
    }
  };
  return <section className="scan-panel">
    <h2>التسجيل بالكاميرا</h2>
    <p>وجّه الكاميرا إلى الرمز. تُحلل الصورة على جهازك ولا يُرفع الفيديو أو تُفتح الروابط تلقائيًا.</p>
    <video ref={video} muted playsInline aria-label="معاينة كاميرا التسجيل" hidden={!active}/>
    <div className="actions"><button type="button" onClick={() => void start()}>فتح الكاميرا والمسح</button>{active && <button type="button" onClick={stop}>إيقاف الكاميرا</button>}</div>
    {message && <p role="status">{message}</p>}
  </section>;
}
