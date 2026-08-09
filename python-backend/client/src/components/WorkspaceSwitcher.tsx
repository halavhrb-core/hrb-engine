interface WorkspaceSwitcherProps {
  tenantName?: string;
  tenantCode?: string;
  isLoading?: boolean;
}

export default function WorkspaceSwitcher({ tenantName, tenantCode, isLoading }: WorkspaceSwitcherProps) {
  return (
    <div className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm" aria-live="polite">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-white/90">
          {isLoading ? "جاري تحميل المؤسسة..." : tenantName || "المؤسسة الحالية"}
        </p>
        <p className="truncate text-[10px] text-white/45">
          {tenantCode ? `مساحة العمل: ${tenantCode}` : "مساحة العمل المرتبطة بالجلسة"}
        </p>
      </div>
    </div>
  );
}
