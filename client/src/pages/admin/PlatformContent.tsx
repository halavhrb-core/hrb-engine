import { Link } from "react-router-dom";
import LocalContentTools from "@/components/LocalContentTools";

export default function PlatformContent() {
  return <main dir="rtl" className="mx-auto max-w-4xl space-y-5 p-4 md:p-8">
    <h1 className="text-2xl font-black">تجهيز محتوى HRB</h1>
    <p className="text-muted-foreground">دقّق نصوص HRB وجهّز صورها وفيديوهاتها للتحميل والمراجعة.</p>
    <LocalContentTools canPrepare scope="platform" />
    <div className="flex flex-wrap gap-4">
      <Link className="text-blue-700 underline" to="/settings/ai-providers">إعداد مزودي الذكاء الاصطناعي</Link>
      <Link className="text-blue-700 underline" to="/admin/platform">إدارة المنصة</Link>
    </div>
  </main>;
}
