import { Link } from "react-router-dom";
import { getIntegrationCatalogEntry } from "@shared/integration-catalog";
import { buildEnterpriseNavigation, type NavigationContext } from "../navigation/enterpriseNavigation";
import { trpc } from "@/lib/trpc";

// Link choices come from the customer's navigation and the existing connector
// registry. No agent-supplied URLs, cross-workspace grants or automatic writes.
const matches: [RegExp, string][] = [
  [/n\s*8\s*n|ان\s*(?:8|ايت|ثماني[هة])\s*ان|اتمتة/, "n8n"],
  [/مايكروسوفت|ميكروسوفت|اوت\s*لوك|ون\s*درايف|microsoft|outlook|onedrive/, "microsoft"],
  [/واتس\s*(?:اب|آب)?|whatsapp/, "whatsapp"],
  [/خرائط|google maps/, "google_maps"],
  [/انست[غق]رام|انستا|instagram/, "instagram"],
  [/فيس\s*بوك|facebook/, "facebook"],
  [/تيك\s*توك|tiktok/, "tiktok"],
  [/سناب|snapchat/, "snapchat"],
  [/تليجرام|تلغرام|telegram/, "telegram"],
  [/سلة|سله|salla/, "salla"],
  [/(?:^|\s)زد(?:$|\s)|\bzid\b/, "zid"],
  [/الفوترة الالكترونية|الزكاة|زاتكا|zatca/, "zatca"],
  [/نظام التتبع|gps/, "gps"],
  [/hik.connect|هيك\s*كونكت/, "hik_connect"],
];

function normalize(question: string) {
  return question.normalize("NFKD").toLowerCase().replace(/[ـ\u064b-\u065f\u0670]/g, "").replace(/٨/g, "8");
}

const connection = /ربط|وصل|تفويض|تفعيل|اربط|اتصل|اوصل|connect|\blink\b/;
export function tenantDestinations(question: string, context: NavigationContext) {
  const text = normalize(question);
  if (context.isPlatformOwner !== false || !connection.test(text)) return [];
  const items = buildEnterpriseNavigation(context).flatMap(group => group.items);
  const center = items.find(item => item.id === "integrations");
  const support = items.find(item => item.id === "support");
  const links: { label: string; path: string }[] = [];
  // Gemini and private mailbox grants belong to the platform owner. A tenant
  // can request help, but cannot open the owner's assistant or assume a grant.
  const managed = /جيميني|جمني|جيمني|حمني|gemini|gmail|جيميل|جوجل درايف|google drive/.test(text);
  if (center) {
    for (const [pattern, id] of matches) {
      if (!pattern.test(text)) continue;
      const item = getIntegrationCatalogEntry(id);
      if (item) links.push({ label: "إعداد " + (id === "n8n" ? "n8n" : item.nameAr), path: center.path + "?connector=" + item.id });
    }
    if (!links.length && !managed) links.push({ label: "اختيار خدمة للربط", path: center.path });
  }
  if ((managed || !center) && support) links.push({ label: "طلب مساعدة في الربط", path: support.path });
  return links;
}

export function TenantEliasLinks({ question }: { question: string }) {
  const match = import.meta.env.VITE_HRB_APP_SCOPE === "business" && connection.test(normalize(question));
  const scope = trpc.modules.current.useQuery(undefined, {
    enabled: match, retry: 1, staleTime: 60_000, refetchOnWindowFocus: false,
  });
  if (!match || !scope.data || scope.isError) return null;
  const { tenant, access, enabledModules, activityTemplate } = scope.data;
  if (!tenant.id || tenant.id === "platform" || tenant.status !== "active" ||
      !["TENANT_ADMIN", "TENANT_USER"].includes(access.shell)) return null;
  const links = tenantDestinations(question, { enabledModules, activityTemplate, permissions: access.permissions,
    role: access.role, isPlatformOwner: access.isPlatformOwner });
  if (!links.length) return null;
  return <nav aria-label="خيارات ربط المؤسسة" className="mt-2 flex flex-wrap gap-2">
    {links.map(({ path, label }) => <Link key={path} to={path} dir="rtl"
      className="inline-flex min-h-11 items-center rounded-xl border bg-white px-3 py-2 font-semibold text-blue-800">{label}</Link>)}
  </nav>;
}
