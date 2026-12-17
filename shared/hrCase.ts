import { z } from "zod";

export const hrCaseKinds = ["recruitment", "performance", "training"] as const;
export type HrCaseKind = (typeof hrCaseKinds)[number];
export const hrCasePhases = ["open", "started", "completed", "cancelled"] as const;
export type HrCasePhase = (typeof hrCasePhases)[number];
export const hrCaseLabels = {
  recruitment: { heading: "التوظيف", subject: "المسمى الوظيفي", start: "بدء المقابلة", finish: "تسجيل التوصية", started: "المقابلة", completed: "تم التقييم" },
  performance: { heading: "الأداء", subject: "هدف التقييم", start: "بدء التقييم", finish: "حفظ التقييم", started: "تحت التقييم", completed: "تم التقييم" },
  training: { heading: "التدريب", subject: "اسم الدورة", start: "بدء التدريب", finish: "تسجيل الإتمام", started: "قيد التدريب", completed: "مكتمل" },
} as const;
export const caseListSchema = z.object({
  kind: z.enum(hrCaseKinds), archived: z.boolean(), page: z.int().min(0).max(10000),
}).strict();
export const createCaseSchema = z.object({
  requestId: z.string().uuid(), kind: z.enum(hrCaseKinds),
  title: z.string().trim().min(2).max(160),
  scheduledOn: z.string().date().refine(v => v >= "1900-01-01" && v <= "9999-12-31"),
  employeeNo: z.string().trim().min(1).max(64).nullable(),
  candidateRef: z.string().trim().regex(/^[\p{L}\p{N}_.-]{2,64}$/u).nullable(),
}).strict().refine(input => input.kind === "recruitment"
  ? input.employeeNo === null && input.candidateRef !== null
  : input.employeeNo !== null && input.candidateRef === null,
  "حدّد مرجع المرشح للتوظيف أو الرقم الوظيفي للأداء والتدريب");
export const updateCaseSchema = z.object({
  id: z.string().uuid(), kind: z.enum(hrCaseKinds), revision: z.int().positive(),
  action: z.enum(["start", "complete", "cancel"]),
  note: z.string().trim().min(2).max(500).nullable(),
  score: z.int().min(1).max(5).nullable(),
  minutes: z.int().min(1).max(60000).nullable(),
  recommendation: z.enum(["shortlist", "decline"]).nullable(),
}).strict().refine(v => {
  const done = v.action === "complete";
  return Boolean(v.note) === (v.action !== "start")
    && (v.score !== null) === (done && v.kind === "performance")
    && (v.minutes !== null) === (done && v.kind === "training")
    && (v.recommendation !== null) === (done && v.kind === "recruitment");
}, "تحقق من القرار وبيانات النتيجة");
export type UpdateCase = z.infer<typeof updateCaseSchema>;

export function nextCasePhase(current: HrCasePhase, action: UpdateCase["action"]): HrCasePhase | null {
  if (current === "open" && action === "start") return "started";
  if (current === "started" && action === "complete") return "completed";
  if ((current === "open" || current === "started") && action === "cancel") return "cancelled";
  return null;
}

export type HrCaseRow = {
  id: string; title: string; scheduledOn: string; candidateRef: string | null;
  employeeNo: string | null; employeeName: string | null;
  phase: HrCasePhase; revision: number; note: string | null;
  score: number | null; minutes: number | null; recommendation: "shortlist" | "decline" | null;
};
