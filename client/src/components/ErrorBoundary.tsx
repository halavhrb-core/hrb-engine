import { cn } from "@/lib/utils";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  referenceId: string;
}

function createReferenceId(): string {
  try {
    return crypto.randomUUID().slice(0, 8).toUpperCase();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
  }
}

class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    referenceId: "",
  };

  static getDerivedStateFromError(): State {
    return {
      hasError: true,
      referenceId: createReferenceId(),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep technical details out of the customer-facing screen.
    // Development diagnostics remain available locally without shipping a stack trace in the UI.
    if (import.meta.env.DEV) {
      console.error(`[HRB UI ${this.state.referenceId}]`, error, info);
    }
  }

  private retry = () => {
    this.setState({ hasError: false, referenceId: "" });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main
        className="min-h-screen bg-background px-6 py-10 flex items-center justify-center"
        dir="rtl"
        role="alert"
        aria-live="assertive"
      >
        <section className="w-full max-w-lg rounded-3xl border border-border bg-card p-7 text-center shadow-xl">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10">
            <AlertTriangle className="h-7 w-7 text-destructive" aria-hidden="true" />
          </div>

          <h1 className="text-xl font-bold text-foreground">تعذر عرض الصفحة</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            حدث خطأ غير متوقع أثناء تحميل هذه الشاشة. لم يتم عرض أي تفاصيل تقنية أو بيانات حساسة.
          </p>

          {this.state.referenceId && (
            <p className="mt-4 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
              مرجع المتابعة: <span className="font-mono font-semibold text-foreground">{this.state.referenceId}</span>
            </p>
          )}

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={this.retry}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold",
                "bg-primary text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary/50"
              )}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              إعادة المحاولة
            </button>

            <button
              type="button"
              onClick={() => window.location.assign("/dashboard")}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold",
                "bg-background text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary/50"
              )}
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              لوحة التحكم
            </button>
          </div>
        </section>
      </main>
    );
  }
}

export default ErrorBoundary;
