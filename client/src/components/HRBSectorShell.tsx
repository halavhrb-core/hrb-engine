/**
 * HRBSectorShell — غلاف موحد لصفحات القطاعات
 * يطبق نظام تصميم غيث (أزرق ملكي + ذهبي) مع دعم RTL كامل
 */
import { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "wouter";

interface HRBSectorShellProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  headerActions?: ReactNode;
  children: ReactNode;
  dir?: "rtl" | "ltr";
}

export function HRBSectorShell({
  title,
  subtitle,
  backHref = "/hub",
  backLabel = "القطاعات",
  headerActions,
  children,
  dir = "rtl",
}: HRBSectorShellProps) {
  return (
    <div
      className="min-h-screen pb-24"
      dir={dir}
      style={{ background: "oklch(0.09 0.025 255)", color: "white" }}
    >
      {/* Header */}
      <div
        className="sticky top-0 z-20 px-4 py-3 border-b"
        style={{
          background: "oklch(0.13 0.03 255)",
          borderColor: "oklch(0.22 0.04 255)",
        }}
      >
        <div className="flex items-center justify-between gap-3 max-w-7xl mx-auto">
          <div className="flex items-center gap-2 min-w-0">
            <Link href={backHref}>
              <button
                className="p-1.5 rounded-lg transition-colors shrink-0"
                style={{ color: "oklch(0.65 0.15 75)" }}
                aria-label={`العودة إلى ${backLabel}`}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </Link>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-white truncate">{title}</h1>
              {subtitle && (
                <p
                  className="text-xs truncate"
                  style={{ color: "oklch(0.60 0.01 240)" }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {headerActions && (
            <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
          )}
        </div>
      </div>
      {/* Content */}
      <div className="max-w-7xl mx-auto">{children}</div>
    </div>
  );
}

/** حالة التحميل الموحدة */
export function HRBLoadingState({ message = "جاري التحميل..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div
        className="w-10 h-10 rounded-full border-2 border-t-transparent animate-spin"
        style={{ borderColor: "oklch(0.42 0.22 264 / 0.3)", borderTopColor: "oklch(0.65 0.15 75)" }}
      />
      <p className="text-sm" style={{ color: "oklch(0.60 0.01 240)" }}>{message}</p>
    </div>
  );
}

/** حالة الخطأ الموحدة */
export function HRBErrorState({
  message = "حدث خطأ في تحميل البيانات",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3 px-4">
      <div
        className="w-12 h-12 rounded-full flex items-center justify-center text-2xl"
        style={{ background: "oklch(0.58 0.22 25 / 0.1)" }}
      >
        ⚠️
      </div>
      <p className="text-sm text-center" style={{ color: "oklch(0.60 0.01 240)" }}>{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-4 py-2 rounded-xl text-sm font-medium border transition-colors"
          style={{ borderColor: "oklch(0.42 0.22 264 / 0.4)", color: "oklch(0.55 0.20 264)" }}
        >
          إعادة المحاولة
        </button>
      )}
    </div>
  );
}

/** حالة الفراغ الموحدة */
export function HRBEmptyState({
  icon = "📭",
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 px-4">
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl"
        style={{ background: "oklch(0.13 0.03 255)", border: "1px solid oklch(0.22 0.04 255)" }}
      >
        {icon}
      </div>
      <p className="font-semibold text-white text-center">{title}</p>
      {description && (
        <p className="text-xs text-center" style={{ color: "oklch(0.60 0.01 240)" }}>{description}</p>
      )}
      {action}
    </div>
  );
}

/** بطاقة KPI موحدة */
export function HRBKpiCard({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div
      className="rounded-2xl p-4 border"
      style={{
        background: "oklch(0.13 0.03 255)",
        borderColor: accent ? "oklch(0.65 0.15 75 / 0.4)" : "oklch(0.22 0.04 255)",
        borderTopColor: accent ? "oklch(0.65 0.15 75)" : "oklch(0.42 0.22 264)",
        borderTopWidth: "2px",
      }}
    >
      <p className="text-xs mb-1" style={{ color: "oklch(0.60 0.01 240)" }}>{label}</p>
      <p
        className="text-xl font-bold"
        style={{ color: accent ? "oklch(0.65 0.15 75)" : "white" }}
      >
        {value}
      </p>
      {sub && <p className="text-xs mt-0.5" style={{ color: "oklch(0.55 0.01 240)" }}>{sub}</p>}
    </div>
  );
}

/** حقل بحث + فلتر موحد */
export function HRBSearchBar({
  value,
  onChange,
  placeholder = "بحث...",
  children,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-2 px-4 py-3">
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 rounded-xl px-3 py-2 text-sm text-white border outline-none focus:border-opacity-80 transition-colors"
        style={{
          background: "oklch(0.13 0.03 255)",
          borderColor: "oklch(0.22 0.04 255)",
        }}
        onFocus={(e) => (e.target.style.borderColor = "oklch(0.42 0.22 264)")}
        onBlur={(e) => (e.target.style.borderColor = "oklch(0.22 0.04 255)")}
        aria-label={placeholder}
      />
      {children}
    </div>
  );
}

/** شارة حالة التكامل */
export function IntegrationStatusBadge({
  status,
  lastChecked,
}: {
  status: "connected" | "disconnected" | "needs_setup" | "disabled" | "checking";
  lastChecked?: string;
}) {
  const config = {
    connected:    { label: "متصل",          color: "oklch(0.55 0.18 145)", bg: "oklch(0.55 0.18 145 / 0.1)", border: "oklch(0.55 0.18 145 / 0.3)" },
    disconnected: { label: "غير متصل",      color: "oklch(0.58 0.22 25)",  bg: "oklch(0.58 0.22 25 / 0.1)",  border: "oklch(0.58 0.22 25 / 0.3)" },
    needs_setup:  { label: "يحتاج إعداداً", color: "oklch(0.65 0.15 75)",  bg: "oklch(0.65 0.15 75 / 0.1)",  border: "oklch(0.65 0.15 75 / 0.3)" },
    disabled:     { label: "معطّل",          color: "oklch(0.50 0.01 240)", bg: "oklch(0.50 0.01 240 / 0.1)", border: "oklch(0.50 0.01 240 / 0.3)" },
    checking:     { label: "جاري الفحص...", color: "oklch(0.55 0.20 264)", bg: "oklch(0.55 0.20 264 / 0.1)", border: "oklch(0.55 0.20 264 / 0.3)" },
  };
  const c = config[status];
  return (
    <div className="flex flex-col gap-0.5">
      <span
        className="text-xs px-2 py-0.5 rounded-full border font-medium w-fit"
        style={{ color: c.color, background: c.bg, borderColor: c.border }}
      >
        {c.label}
      </span>
      {lastChecked && (
        <span className="text-xs" style={{ color: "oklch(0.50 0.01 240)" }}>
          آخر فحص: {lastChecked}
        </span>
      )}
    </div>
  );
}
