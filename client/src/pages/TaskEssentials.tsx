import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell, Boxes, Camera, ChartColumn, ChevronLeft, CircleHelp, ClipboardList,
  Files, LayoutGrid, MessageCircle, Plug, ReceiptText, Search, Settings,
  ShoppingBasket, Store, Truck, Users, X,
} from "lucide-react";
import { buildEnterpriseNavigation, type NavigationContext } from "../navigation/enterpriseNavigation";

// Presentation only. Paths and eligibility always come from the same registry
// as the sidebar, never from a search value or an automation task payload.
const SECTIONS = [
  {
    title: "المتابعة اليومية",
    rows: [
      ["tasks", "المهام والموافقات", ClipboardList],
      ["alerts", "التنبيهات", Bell],
      ["tenant-advisor", "اسأل إلياس", MessageCircle],
      ["workspace", "مساحة العمل", LayoutGrid],
    ],
  },
  {
    title: "أعمالي",
    rows: [
      ["documents", "المستندات", Files],
      ["invoices", "الفواتير", ReceiptText],
      ["crm", "العملاء", Users],
      ["retail", "المبيعات ونقاط البيع", Store],
      ["inventory", "المخزون والأصناف", Boxes],
      ["purchasing", "المشتريات والموردون", ShoppingBasket],
      ["shipments", "الشحنات", Truck],
      ["reports", "التقارير", ChartColumn],
      ["smart-capture", "تصوير الموقع الذكي", Camera],
    ],
  },
  {
    title: "الحساب والمساعدة",
    rows: [
      ["integrations", "المكوّنات والربط", Plug],
      ["settings", "إعدادات الحساب", Settings],
      ["support", "الدعم المباشر", CircleHelp],
    ],
  },
] as const;

function normalize(value: string) {
  return value.trim().replace(/[\u0640\u064b-\u065f\u0670]/g, "").replace(/[أإآٱ]/g, "ا");
}

export function essentialSections(context: NavigationContext, search: string) {
  const links = new Map(buildEnterpriseNavigation(context).flatMap(group =>
    group.items.map(item => [item.id, item] as const),
  ));
  const query = normalize(search);
  return SECTIONS.map(({ title, rows }) => ({
    title,
    rows: rows.flatMap(([id, label, Icon]) => {
      const item = links.get(id);
      if (!item || !normalize(label + " " + item.label).includes(query)) return [];
      return [{ id, label, Icon, path: item.path }];
    }),
  })).filter(section => section.rows.length > 0);
}

type Props = {
  context: NavigationContext;
  tenantName: string;
  taskSummary: string;
};

export default function TaskEssentials({ context, tenantName, taskSummary }: Props) {
  const [search, setSearch] = useState("");
  const sections = essentialSections(context, search);

  return (
    <section dir="rtl" aria-labelledby="essentials-title"
      className="min-h-full bg-muted px-3 pt-5 pb-24 text-foreground sm:px-6">
      <div className="mx-auto max-w-xl space-y-5">
        <header className="px-1">
          <h2 id="essentials-title" className="text-2xl font-bold">مهامي</h2>
          <p className="mt-1 break-words text-sm text-muted-foreground"><bdi>{tenantName}</bdi></p>
        </header>
        <div role="search" className="flex items-center rounded-2xl bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-blue-500">
          <Search size={20} aria-hidden="true" />
          <input
            type="text" inputMode="search" autoComplete="off"
            aria-label="البحث عن خدمة" placeholder="ابحث عن خدمة"
            value={search} onChange={event => setSearch(event.target.value)}
            className="min-h-12 w-full min-w-0 bg-transparent px-3 text-base text-card-foreground outline-none placeholder:text-muted-foreground"
          />
          {search && (
            <button type="button" aria-label="مسح البحث" onClick={() => setSearch("")}
              className="grid size-11 shrink-0 place-items-center rounded-full">
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        {sections.length === 0 && (
          <p role="status" className="rounded-2xl bg-card p-5 text-center text-card-foreground">
            لم نجد خدمة بهذا الاسم.
          </p>
        )}
        {sections.map(section => (
          <nav key={section.title} aria-label={section.title}>
            <h3 className="mb-2 px-3 text-sm font-semibold text-muted-foreground">{section.title}</h3>
            <div className="divide-y divide-border overflow-hidden rounded-3xl bg-card text-card-foreground">
              {section.rows.map(({ id, label, Icon, path }) => (
                <Link key={id} to={path}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                  <Icon aria-hidden="true" size={22} className="shrink-0 text-blue-700 dark:text-blue-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium">{label}</span>
                    {id === "tasks" && <span role="status" className="block text-sm text-muted-foreground">{taskSummary}</span>}
                  </span>
                  <ChevronLeft aria-hidden="true" size={19} className="shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </div>
          </nav>
        ))}
      </div>
    </section>
  );
}
