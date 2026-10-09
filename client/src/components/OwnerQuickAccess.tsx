import { Bot, Brain, CreditCard, Database, Shield, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";

export default function OwnerQuickAccess() {
  // A tenant administrator may have role "admin", but is never a platform owner.
  // The server-issued ownership capability, not a local role string, controls visibility.
  const scope = trpc.modules.current.useQuery(undefined, { retry: 1 });
  if (scope.data?.access.shell !== "PLATFORM_OWNER"
    || scope.data?.access.isPlatformOwner !== true) return null;

  const links = [
    { href: "/admin/platform", label: "بوابة المالك", icon: Shield },
    { href: "/admin/agent-console", label: "الوكلاء", icon: Brain },
    { href: "/admin/source-manager", label: "المصادر", icon: Database },
    { href: "/admin/readiness-overview", label: "الجاهزية", icon: Bot },
    { href: "/admin/subscription-control", label: "الاشتراكات", icon: CreditCard },
    { href: "/privacy", label: "الخصوصية", icon: ShieldCheck },
  ];

  return (
    <nav
      className="fixed bottom-3 left-3 right-3 z-[80] flex max-w-[calc(100vw-1.5rem)] items-center gap-1 overflow-x-auto rounded-2xl border bg-background/95 p-1.5 shadow-xl backdrop-blur md:left-4 md:right-auto md:bottom-4 md:max-w-[calc(100vw-2rem)]"
      dir="rtl"
      aria-label="وصول مالك HRB"
    >
      {links.map(item => (
        <Link key={item.href} to={item.href}>
          <span className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <item.icon className="h-4 w-4" />{item.label}
          </span>
        </Link>
      ))}
    </nav>
  );
}
