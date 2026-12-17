import { useState } from "react";
import { trpc } from "@/lib/trpc";

function readBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error("FILE_READ_FAILED"));
    reader.onload = () => {
      const data = String(reader.result).split(",")[1];
      if (!data) reject(new Error("EMPTY_FILE"));
      else resolve(data);
    };
    reader.readAsDataURL(file);
  });
}

export default function DeliveryPhoto({ id, status, refresh }: {
  id: number; status: string; refresh: () => Promise<unknown>;
}) {
  // Do not persist attachment bytes in the React Query cache.
  const { client } = trpc.useUtils();
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");

  async function confirm(form: HTMLFormElement) {
    if (busy) return;
    const file = new FormData(form).get("photo");
    setError("");
    if (!(file instanceof File) || (file.type !== "image/jpeg" && file.type !== "image/png")
      || !file.size || file.size > 4 * 1024 * 1024) {
      setError("اختر صورة JPEG أو PNG حتى 4 ميغابايت.");
      return;
    }
    setBusy(true);
    try {
      const contentType = file.type;
      const result = await client.shipments.updateStatus.mutate({
        id, status: "pod_confirmed", photo: { contentType, base64: await readBase64(file) },
      });
      if (!result.success || !result.proofId) throw new Error("NO_RECEIPT");
      setReceipt("رقم إثبات التسليم " + result.proofId);
      form.reset();
      await refresh();
    } catch {
      setError("تعذّر استلام التأكيد. حدّث الشحنة وتحقق من حالتها قبل إعادة المحاولة.");
    } finally { setBusy(false); }
  }

  async function download() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const proof = await client.shipments.deliveryProof.query({ id });
      const bytes = Uint8Array.from(atob(proof.base64), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: proof.contentType }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "shipment-" + id + (proof.contentType === "image/png" ? ".png" : ".jpg");
      try { link.click(); } finally { window.setTimeout(() => URL.revokeObjectURL(url), 30_000); }
    } catch {
      setError("لم يتوفر إثبات يمكن التحقق منه لهذه الشحنة أو لا تملك صلاحية قراءته.");
    } finally { setBusy(false); }
  }

  if (!["delivered", "pod_confirmed", "invoiced", "closed"].includes(status)) return <>—</>;
  return (
    <div className="max-w-64 space-y-1 text-xs">
      {status === "delivered" ? (
        <form onSubmit={event => { event.preventDefault(); void confirm(event.currentTarget); }}>
          <label>صورة التسليم حتى 4 ميغابايت
            <input type="file" name="photo" accept="image/jpeg,image/png" required disabled={busy}
              className="my-2 block max-w-full" />
          </label>
          <button type="submit" disabled={busy} className="rounded-lg border px-3 py-2">
            {busy ? "جارٍ التحقق…" : "إرفاق وتأكيد التسليم"}
          </button>
        </form>
      ) : (
        <button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={download}>
          {busy ? "جارٍ التحقق…" : "تنزيل صورة الإثبات"}
        </button>
      )}
      {receipt && <p role="status">{receipt}</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
