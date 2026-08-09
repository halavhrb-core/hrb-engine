import { describe, expect, it } from "vitest";
import { answerFromPrivateSources, listPrivateSourceBoundAgents, routePrivateAgent } from "./_core/sourceBoundAgents";

describe("HRB private source-bound agents", () => {
  it("registers owner-only agents with no external knowledge policy", () => {
    const agents = listPrivateSourceBoundAgents();
    expect(agents.length).toBeGreaterThanOrEqual(8);
    expect(agents.every(agent => agent.private_owner_only && agent.enabled)).toBe(true);
  });

  it("routes logistics questions to the logistics agent", () => {
    expect(routePrivateAgent("ما حالة الشحنات والأسطول والخريطة؟").id).toBe("logistics");
  });

  it("returns only evidence from verified HRB sources", () => {
    const result = answerFromPrivateSources("ما حالة البيانات الحقيقية والخصوصية؟", "saudi-compliance");
    expect(result.status).toBe("ANSWERABLE");
    expect(result.restrictions.external_web).toBe("DENY");
    expect(result.restrictions.external_knowledge).toBe("DENY");
    expect(result.restrictions.model_synthesis).toBe("NOT_USED");
    expect(result.evidence.length).toBeGreaterThan(0);
    for (const evidence of result.evidence) {
      expect(evidence.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(evidence.gates).toHaveLength(5);
      expect(evidence.gates.every(gate => gate.status === "PASS")).toBe(true);
    }
  });

  it("refuses when no approved source directly supports the question", () => {
    const result = answerFromPrivateSources("ما رقم عقد مورد غير موجود في المصادر 998877665544؟", "market-research");
    expect(result.status).toBe("REFUSED_NO_VERIFIED_SOURCE");
    expect(result.evidence).toHaveLength(0);
    expect(result.answer).toContain("لا أملك مصدرًا معتمدًا");
  });
});
