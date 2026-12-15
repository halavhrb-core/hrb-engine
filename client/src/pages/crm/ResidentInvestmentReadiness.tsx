import { useState } from "react";
import { requirements, residentInvestmentReadiness } from "@shared/resident-investment-readiness.mjs";

export default function ResidentInvestmentReadiness() {
  const [reviewed, setReviewed] = useState<string[]>([]);
  const result = residentInvestmentReadiness(reviewed);

  function toggle(id: string, checked: boolean) {
    setReviewed(previous => {
      const next = checked ? [...previous, id] : previous.filter(key => key !== id);
      return residentInvestmentReadiness(next).items.filter(item => item.reviewed).map(item => item.id);
    });
  }

  return <fieldset className="space-y-2 rounded-xl border p-4">
    <legend>تحضير التسجيل الريادي لمؤسس فرد مقيم</legend>
    <p>حدّد ما راجعته في ملف المستفيد. تحفظ الاختيارات في هذه الشاشة مؤقتًا.</p>
    {result.items.map(item => <label key={item.id} className="block">
      <input type="checkbox" checked={item.reviewed} disabled={item.missing.length > 0}
        onChange={event => toggle(item.id, event.target.checked)} /> {item.label}
      {item.missing.length > 0 && <small> — يتطلب {item.missing.map(key => requirements[key]).join(" و")}</small>}
    </label>)}
    <p role="status">{result.readyForInternalReview ? "مكتمل للمراجعة الداخلية بحسب الموظف" : "الملف قيد التحضير"}</p>
    <a href="https://misa.gov.sa/ar/frequently-asked-questions/" target="_blank" rel="noreferrer">متطلبات وزارة الاستثمار</a>
  </fieldset>;
}
