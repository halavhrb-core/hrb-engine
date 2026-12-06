import { expect, it } from "vitest";
import { requirements, residentInvestmentReadiness as assess } from "./resident-investment-readiness.mjs";

it("requires every reviewed item and ignores unrelated declarations", () => {
  expect(assess(["unrelated"]).readyForInternalReview).toBe(false);
  const all = Object.keys(requirements);
  expect(assess(all).readyForInternalReview).toBe(true);
  for (const id of all) expect(assess(all.filter(key => key !== id)).readyForInternalReview).toBe(false);
});

it("invalidates a reviewed letter when its prerequisite is missing", () => {
  const letter = assess(["activity", "support"]).items.find(item => item.id === "support");
  expect(letter?.reviewed).toBe(false);
  expect(letter?.missing).toEqual(["ownership"]);
});
