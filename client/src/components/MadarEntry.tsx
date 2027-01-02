import { createContext, useContext } from "react";
import { Link } from "react-router-dom";
import { Activity, Building2, ChevronLeft, ClipboardCheck, LayoutGrid, Link2, MessageCircle, SlidersHorizontal, UsersRound } from "lucide-react";
import type { NavigationGroup } from "@/navigation/enterpriseNavigation";

export const madarBusiness = import.meta.env.VITE_HRB_APP_SCOPE === "business";
export const customerEssentials = "/tasks?view=essentials";
export const ownerEssentials = "/admin/platform?view=essentials";

export function MadarEntry({ owner = false, compact = false }: { owner?: boolean; compact?: boolean }) {
  if (!madarBusiness) return null;
  return (
    <Link data-madar-entry="" to={owner ? ownerEssentials : customerEssentials}
      className={compact ? "madar-shortcut" : "madar-entry"} dir="rtl">
      <span className="madar-mark"><ClipboardCheck size={compact ? 18 : 23} aria-hidden /></span>
      <span>
        <strong>مهامي</strong>
        {!compact && <small>{owner ? "إدارة المنصة والربط ومتابعة المؤسسات" : "أعمالك اليومية وخدماتك في مكان واحد"}</small>}
      </span>
      {!compact && <ChevronLeft className="ms-auto shrink-0" size={20} aria-hidden />}
    </Link>
  );
}

export const OwnerNavigation = createContext<readonly NavigationGroup[]>([]);

const choices = [
  { id: "owner-elias", title: "محادثة إلياس", icon: MessageCircle },
  { id: "owner-elias", title: "المكوّنات والربط", icon: Link2, query: "?connect=components" },
  { id: "platform-tenants", title: "متابعة المؤسسات", icon: Building2 },
  { id: "subscription-control", title: "إدارة الاشتراكات", icon: UsersRound },
  { id: "platform-monitor", title: "مراقبة المنصة", icon: Activity },
  { id: "platform-integrations", title: "خدمات الربط والقوالب", icon: SlidersHorizontal },
  { id: "platform-owner", title: "لوحة المالك", icon: LayoutGrid },
];

// Mounted inside both RouteGuard and the owner page's server-confirmed scope.
export function OwnerEssentials() {
  const groups = useContext(OwnerNavigation);
  const allowed = groups?.flatMap(group => group.items).filter(item => item.platformOwnerOnly) ?? [];
  return (
    <section dir="rtl" aria-label="مهام مالك المنصة" className="mx-auto max-w-xl py-3">
      <h2 className="mb-1 text-2xl font-bold">مهامي</h2>
      <p className="mb-5 text-sm text-muted-foreground">مَدار الأعمال · حساب مالك المنصة</p>
      <div className="divide-y divide-border overflow-hidden rounded-3xl bg-card text-card-foreground">
        {choices.map(({id, title, icon: Icon, query = ""}) => {
          const route = allowed.find(item => item.id === id);
          if (!route) return null;
          return <Link key={id+query} to={route.path+query}
            className="flex min-h-16 items-center gap-3 px-4 py-3 font-semibold hover:bg-muted focus-visible:outline-offset-[-3px]">
            <Icon size={22} className="text-blue-700 dark:text-blue-300" aria-hidden />
            {title}
            <ChevronLeft size={18} className="ms-auto text-muted-foreground" aria-hidden />
          </Link>;
        })}
      </div>
    </section>
  );
}
