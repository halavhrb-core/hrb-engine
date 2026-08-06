import { CalendarDays, CheckCircle2, CreditCard, LockKeyhole, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

export default function SubscriberDashboard() {
  const policy = trpc.system.subscriptionPolicy.useQuery(undefined, { retry: false });
  const days = policy.data?.trialDays ?? 90;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-8" dir="rtl">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">اشتراك المؤسسة في HRB</h1>
          <Badge variant="outline">لا يوجد خصم تلقائي</Badge>
        </div>
        <p className="leading-7 text-muted-foreground">
          تبدأ المؤسسة بعد تسجيلها والتحقق منها بفترة استخدام كاملة مدتها الافتراضية {days} يومًا.
          بعد انتهاء الفترة يلزم تفعيل اشتراك مدفوع بعقد أو عملية دفع صريحة؛ لا تُسجل المنصة بطاقة ولا تخصم تلقائيًا.
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-5 w-5 text-primary" />1. تسجيل المؤسسة</CardTitle></CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            حساب رسمي، تحقق من بيانات المنشأة، مالك حساب معتمد، وعضويات موظفين مرتبطة بالخادم.
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-5 w-5 text-primary" />2. الفترة المجانية</CardTitle></CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            باقة كاملة لمدة {days} يومًا وفق عقد التفعيل، دون بيانات حقيقية حتى اجتياز بوابة القبول النظامي.
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CreditCard className="h-5 w-5 text-primary" />3. الاشتراك الإلزامي</CardTitle></CardHeader>
          <CardContent className="text-sm leading-6 text-muted-foreground">
            بعد انتهاء التجربة تنتقل المؤسسة إلى وضع محدود حتى اعتماد باقة مدفوعة وشروطها وسعرها بوضوح.
          </CardContent>
        </Card>
      </section>

      <Card className="border-amber-500/40 bg-amber-500/5">
        <CardHeader><CardTitle className="flex items-center gap-2"><LockKeyhole className="h-5 w-5 text-amber-600" />بوابة البيانات الحقيقية</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm leading-7">
          <p>
            لا يُسمح برفع الموظفين أو العملاء أو المركبات أو التسجيلات أو المواقع الدقيقة قبل اكتمال التسجيل الرسمي،
            وعزل Tenant، وسياسة الخصوصية، واتفاقية المعالجة، وسياسة الاحتفاظ، وخطة الحوادث، ومراجعة نقل البيانات.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/privacy"><Button variant="outline">مركز الخصوصية</Button></Link>
            <Link href="/dashboard"><Button>العودة للوحة التحكم</Button></Link>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        {["لا تجديد تلقائي أو خصم دون موافقة صريحة", "إمكانية سحب الموافقات الاختيارية", "إظهار شروط الباقة والسعر قبل التعاقد", "إغلاق البيانات الحقيقية عند انتهاء الاستحقاق"].map(item => (
          <div key={item} className="flex items-center gap-2 rounded-lg border p-3 text-sm">
            <CheckCircle2 className="h-4 w-4 text-green-600" />{item}
          </div>
        ))}
      </div>
    </main>
  );
}
