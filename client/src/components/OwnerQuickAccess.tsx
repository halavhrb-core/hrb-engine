import { Bot, Brain, CreditCard, Database, Shield, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";

export default function OwnerQuickAccess() {
  const { user, loading } = useAuth();
  if (loading || !user || user.role !== "admin") return null;

  const links = [
    { href: "/admin/platform", label: "بوابة المالك", icon: Shield },
    { href: "/admin/agents", label: "الوكلاء", icon: Brain },
    { href: "/admin/sources", label: "المصادر", icon: Database },
    { href: "/admin/capabilities", label: "القدرات", icon: Bot },
    { href: "/subscription", label: "الاشتراك", icon: CreditCard },
    { href: "/privacy", label: "الخصوصية", icon: ShieldCheck },
  ];

  return (
    <nav className="fixed bottom-4 left-4 z-[80] hidden max-w-[calc(100vw-2rem)] items-center gap-1 rounded-2xl border bg-background/95 p-1.5 shadow-xl backdrop-blur md:flex" dir="rtl" aria-label="وصول مالك HRB">
      {links.map(item => (
        <Link key={item.href} href={item.href}>
          <span className="flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <item.icon className="h-4 w-4" />{item.label}
          </span>
        </Link>
      ))}
    </nav>
  );
}
