import { describe, expect, it } from "vitest";
import { answerFromPrivateSources, routePrivateAgent } from "./_core/sourceBoundAgents";

describe("Arabic owner source matching", () => {
  it.each([
    ["المخزون والمشتريات", "inventory"],
    ["حركة المَخْزون", "inventory"],
    ["توزيع منتجات المصنع مبيعات", "manufacturing-distribution"],
    ["دفعة الإنتاج", "manufacturing-batch-integrity"],
    ["ري الحقل بالمضخة", "agriculture-irrigation-readiness"],
    ["موسم البرسيم في المزرعة", "agriculture-cycle-readiness"],
    ["حقول زراعية", "agriculture"],
    ["جرد قطع الغيار", "spare-parts-stock-integrity"],
    ["توريد قطع الغيار", "spare-parts-procurement"],
    ["صلاحية البقالة", "grocery-freshness"],
    ["تسجيل المواليد في أَبْشر", "showcase-hosting"],
    ["مرفق هوية في أبشر", "saudi-compliance"],
    ["سياق منشأتي في المزرعة", "tenant-context"],
  ])("routes %s", (query, id) => expect(routePrivateAgent(query).id).toBe(id));

  it.each([
    ["المخزون والمشتريات", "inventory", "listItems"],
    ["طلبـات الشراء", "inventory", "listMyPurchaseRequests"],
    ["تسجيل المواليد في أبشر", "showcase-hosting", "تسجيل المواليد"],
    ["الصفحة الرئيسية الخطوط", "homepage", "font-family"],
    ["عزل المؤسسات", "quality-review", "rolePermissions.tenantId"],
    ["القيود المحاسبية", "accounting", "journal entries"],
  ])("keeps a verified original excerpt for %s", (query, id, term) => {
    const result = answerFromPrivateSources(query, id);
    expect(result.answer).toContain(term);
    expect(result.evidence.some(e => e.excerpts.some(line => line.includes(term)))).toBe(true);
    expect(result.restrictions.model_synthesis).toBe("NOT_USED");
  });

  it.each([
    ["كم رصيد المخزون اليوم؟", "inventory"],
    ["كم استهلكت مضخة الري من الديزل؟", "agriculture-irrigation-readiness"],
    ["ما الأصناف القريبة من انتهاء الصلاحية في البقالة؟", "grocery-freshness"],
    ["كم دفعة بخور تم تصنيعها اليوم؟", "manufacturing"],
    ["توزيع منتجات المصنع مبيعات", "manufacturing-distribution"],
    ["كَلِمة المُرُور المخزون والمشتريات", "inventory"],
    ["عَقْد أسعار الجملة", "market-research"],
    ["المخزون والمشتريات", "tenant-context"],
  ])("does not manufacture evidence for %s", (query, id) => {
    expect(answerFromPrivateSources(query, id)).toMatchObject({ status: "REFUSED_NO_VERIFIED_SOURCE", evidence: [] });
  });
});
