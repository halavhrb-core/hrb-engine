import { AlertCircle, Inbox, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  loading?: boolean;
  error?: unknown;
  empty?: boolean;
  emptyTitle?: string;
  onRetry?: () => void;
};

function isPermissionError(error: unknown) {
  const code = (error as { data?: { code?: string } } | null)?.data?.code;
  return code === "FORBIDDEN" || code === "UNAUTHORIZED";
}

export function SectorPageState({
  loading,
  error,
  empty,
  emptyTitle = "لا توجد بيانات متاحة",
  onRetry,
}: Props) {
  if (loading)
    return (
      <div
        className="flex min-h-48 items-center justify-center gap-3 text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
        جارٍ تحميل البيانات…
      </div>
    );
  if (error) {
    const permissionDenied = isPermissionError(error);
    return (
      <div
        className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center"
        role="alert"
      >
        <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
        <p className="font-medium">
          {permissionDenied ? "ليست لديك صلاحية الوصول" : "تعذر تحميل البيانات"}
        </p>
        <p className="text-sm text-muted-foreground">
          {permissionDenied
            ? "اطلب الصلاحية المناسبة من مسؤول المؤسسة."
            : "تحقق من الاتصال ثم أعد المحاولة."}
        </p>
        {!permissionDenied && onRetry && (
          <Button variant="outline" onClick={onRetry}>
            إعادة المحاولة
          </Button>
        )}
      </div>
    );
  }
  if (empty)
    return (
      <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center text-muted-foreground">
        <Inbox className="size-7" aria-hidden="true" />
        <p>{emptyTitle}</p>
      </div>
    );
  return null;
}

export function SectorPagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <nav
      className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
      aria-label="التنقل بين صفحات النتائج"
    >
      <p className="text-sm text-muted-foreground">
        صفحة {page} من {pages} · {total} نتيجة
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          السابق
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          التالي
        </Button>
      </div>
    </nav>
  );
}

export function SectorPageShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main
      className="min-h-full bg-background px-4 py-6 text-foreground sm:px-6 lg:px-8"
      dir="rtl"
    >
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground" lang="ar">
              {description}
            </p>
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </main>
  );
}
