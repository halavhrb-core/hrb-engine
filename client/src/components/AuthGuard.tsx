/**
 * AuthGuard — حارس المصادقة المركزي
 *
 * يعتمد على الجلسة الفعلية /api/trpc/auth.me (cookie-based).
 * المستخدم غير المسجل يذهب إلى /login أولاً حتى لا يُعرض له خطأ OAuth خام أو 404.
 */
import { useAuth } from "@/_core/hooks/useAuth";
import { useEffect } from "react";
import { siteLiveAuthReturn, browserInviteStorage } from "@/lib/siteLiveInvite";

interface AuthGuardProps {
  children: React.ReactNode;
  requiredPermission?: string;
  requiredRole?: string;
}

function AuthLoading() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-background" dir="rtl">
      <div className="flex flex-col items-center gap-4">
        <div className="h-10 w-10 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
        <p className="text-sm text-muted-foreground">جاري التحقق من الجلسة...</p>
      </div>
    </main>
  );
}

function AccessDenied({ reason }: { reason: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center bg-background" dir="rtl">
      <div className="flex flex-col items-center gap-4 text-center max-w-md px-6">
        <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center">
          <svg className="w-8 h-8 text-destructive" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
          </svg>
        </div>
        <h1 className="text-xl font-bold text-foreground">غير مصرح بالوصول</h1>
        <p className="text-sm text-muted-foreground">{reason}</p>
        <a href="/" className="text-sm text-primary hover:underline mt-2">العودة للصفحة الرئيسية</a>
      </div>
    </main>
  );
}

export default function AuthGuard({ children, requiredPermission, requiredRole }: AuthGuardProps) {
  const { user, loading, isAuthenticated } = useAuth();

  useEffect(() => {
    if (loading || isAuthenticated || typeof window === "undefined") return;
    if (window.location.pathname === "/login") return;
    const next = siteLiveAuthReturn(window.location, browserInviteStorage());
    window.location.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [loading, isAuthenticated]);

  if (loading) return <AuthLoading />;
  if (!isAuthenticated || !user) return <AuthLoading />;

  if (requiredRole) {
    const userRole = (user as any).role || "user";
    const roleHierarchy: Record<string, number> = { user: 1, admin: 2, owner: 3 };
    const userLevel = roleHierarchy[userRole] || 1;
    const requiredLevel = roleHierarchy[requiredRole] || 1;
    if (userLevel < requiredLevel) {
      return <AccessDenied reason={`هذا القسم يتطلب صلاحية "${requiredRole}" — صلاحيتك الحالية: "${userRole}"`} />;
    }
  }

  if (requiredPermission) {
    const userRole = String((user as any).role || "user");
    const perms: string[] = (user as any).permissions || [];
    // Platform admin is the owner control-plane role. It may view every module,
    // while server-side tenant isolation and legal-data gates remain authoritative.
    const hasAccess = userRole === "admin" || userRole === "owner" || perms.includes("*") || perms.includes(requiredPermission);
    if (!hasAccess) {
      return <AccessDenied reason={`ليس لديك صلاحية الوصول إلى هذه الخدمة (${requiredPermission})`} />;
    }
  }

  return <>{children}</>;
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  return <AuthGuard requiredRole="admin">{children}</AuthGuard>;
}

export function OwnerGuard({ children }: { children: React.ReactNode }) {
  return <AuthGuard requiredRole="owner">{children}</AuthGuard>;
}
