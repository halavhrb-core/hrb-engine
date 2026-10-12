import { useEffect, useState } from "react";
import QRCode from "qrcode";
/** Shared by the existing site page and chat receipt; no second invitation system. */
export default function SiteInvitationQr({
  url,
  width = 280,
}: {
  url: string;
  width?: number;
}) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setImage("");
    setFailed(false);
    void QRCode.toDataURL(url, { width, margin: 2 })
      .then(value => {
        if (active) setImage(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [url, width]);
  return (
    <div>
      {image && (
        <img
          src={image}
          width={width}
          height={width}
          alt="QR لدعوة HRB لبث الموقع"
        />
      )}
      {failed && (
        <p role="alert">
          تعذر رسم QR؛ الدعوة محفوظة، استخدم زر نسخ الرابط دون إنشاء دعوة ثانية.
        </p>
      )}
    </div>
  );
}
