/**
 * OperationFeedback — تأثيرات حالة العمليات الحقيقية
 * ميزة جديدة: يعكس الحالة الفعلية للعملية (Loading/Processing/Success/Error)
 * ليس Animation وهمية — مرتبط بحالة mutation الحقيقية
 */
import { CheckCircle, XCircle, Loader2, AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";

type OperationStatus = "idle" | "loading" | "success" | "error";

interface OperationFeedbackProps {
  status: OperationStatus;
  loadingMessage?: string;
  successMessage?: string;
  errorMessage?: string;
  onDismiss?: () => void;
  autoHideMs?: number;
}

export function OperationFeedback({
  status,
  loadingMessage = "جاري المعالجة...",
  successMessage = "تمت العملية بنجاح",
  errorMessage = "حدث خطأ",
  onDismiss,
  autoHideMs = 3000,
}: OperationFeedbackProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (status !== "idle") {
      setVisible(true);
    }
    if (status === "success" || status === "error") {
      const timer = setTimeout(() => {
        setVisible(false);
        onDismiss?.();
      }, autoHideMs);
      return () => clearTimeout(timer);
    }
  }, [status, autoHideMs, onDismiss]);

  if (!visible || status === "idle") return null;

  const config = {
    loading: {
      bg: "oklch(0.42 0.22 264 / 0.15)",
      border: "oklch(0.42 0.22 264 / 0.4)",
      icon: <Loader2 className="w-5 h-5 animate-spin" style={{ color: "oklch(0.55 0.20 264)" }} />,
      text: loadingMessage,
      textColor: "oklch(0.55 0.20 264)",
    },
    success: {
      bg: "oklch(0.55 0.18 145 / 0.15)",
      border: "oklch(0.55 0.18 145 / 0.4)",
      icon: <CheckCircle className="w-5 h-5" style={{ color: "oklch(0.55 0.18 145)" }} />,
      text: successMessage,
      textColor: "oklch(0.55 0.18 145)",
    },
    error: {
      bg: "oklch(0.58 0.22 25 / 0.15)",
      border: "oklch(0.58 0.22 25 / 0.4)",
      icon: <XCircle className="w-5 h-5" style={{ color: "oklch(0.58 0.22 25)" }} />,
      text: errorMessage,
      textColor: "oklch(0.58 0.22 25)",
    },
  }[status];

  return (
    <div
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl shadow-2xl animate-in slide-in-from-bottom-4 fade-in duration-300"
      style={{
        background: config.bg,
        border: `1px solid ${config.border}`,
        backdropFilter: "blur(12px)",
      }}
      role="status"
      aria-live="polite"
    >
      {config.icon}
      <span className="text-sm font-medium" style={{ color: config.textColor }}>
        {config.text}
      </span>
    </div>
  );
}

/**
 * useOperationStatus — hook لربط حالة mutation بالتأثيرات المرئية
 */
export function useOperationStatus() {
  const [status, setStatus] = useState<OperationStatus>("idle");
  const [message, setMessage] = useState({ loading: "", success: "", error: "" });

  const startOperation = (loadingMsg: string) => {
    setStatus("loading");
    setMessage((prev) => ({ ...prev, loading: loadingMsg }));
  };

  const completeOperation = (successMsg: string) => {
    setStatus("success");
    setMessage((prev) => ({ ...prev, success: successMsg }));
  };

  const failOperation = (errorMsg: string) => {
    setStatus("error");
    setMessage((prev) => ({ ...prev, error: errorMsg }));
  };

  const reset = () => setStatus("idle");

  return { status, message, startOperation, completeOperation, failOperation, reset };
}
