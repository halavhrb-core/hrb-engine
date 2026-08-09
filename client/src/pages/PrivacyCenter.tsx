import { CheckCircle2, LockKeyhole, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

const CONSENT_POLICY_VERSION = "HRB-PDPL-2026-08-07-v1" as const;

const LABELS: Record<string, { title: string; description: string }> = {
  ai_external_processing: {
    title: "المستشار الذكي الخارجي",
    description: "إرسال أسئلة عامة خالية من البيانات الشخصية إلى مزود ذكاء اصطناعي خارجي.",
  },
  voice_recording: {
    title: "تسجيل الصوت",
    description: "تسجيل الصوت وحفظه داخل مساحة المؤسسة في تخزين HRB المشفر.",
  },
  voice_external_processing: {
    title: "تحويل الصوت إلى نص",
    description: "إرسال التسجيل بعد حفظه إلى مزود خارجي معتمد لتحويله إلى نص.",
  },
  precise_location: {
    title: "الموقع الدقيق",
    description: "استخدام موقع الجهاز للغرض التشغيلي المحدد؛ عرض الخريطة وحده لا يطلب موقعك.",
  },
};

export default function PrivacyCenter() {
  const utils = trpc.useUtils();
  const policy = trpc.system.consentPolicy.useQuery(undefined, { retry: false });
  const status = trpc.system.consentStatus.useQuery(undefined, { retry: false });
  const admission = trpc.system.admissionStatus.useQuery(undefined, { retry: false });

  const grant = trpc.system.grantConsent.useMutation({
    async onSuccess() {
      await utils.system.consentStatus.invalidate();
      toast.success("تم حفظ الموافقة في سجل المؤسسة");
    },
    onError: error => toast.error(error.message),
  });
  const revoke = trpc.system.revokeConsent.useMutation({
    async onSuccess() {
      await utils.system.consentStatus.invalidate();
      toast.success("تم سحب الموافقة");
    },
    onError: error => toast.error(error.message),
  });

  const purposes = policy.data?.purposes ?? [];

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8" dir="rtl">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-8 w-8 text-primary" />
          <h1 className="text-2xl font-bold">مركز الخصوصية والموافقات</h1>
        </div>
        <p className="leading-7 text-muted-foreground">
          تفعيل المالك يفتح الميزة تقنيًا فقط، ولا يحل محل موافقة الشخص الذي يخصه الصوت أو الموقع أو النص.
          تحفظ الموافقة مرة واحدة لكل غرض ولكل إصدار من السياسة، ويمكن سحبها في أي وقت.
        </p>
      </header>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><LockKeyhole className="h-5 w-5" />بوابة البيانات الحقيقية</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>الحالة: <strong>{admission.data?.allowed ? "مفتوحة للمؤسسة" : "مغلقة"}</strong></p>
          {!admission.data?.allowed && (
            <p className="text-amber-600">الأسباب: {admission.data?.reasonCodes?.join("، ") || "لم تكتمل تهيئة المؤسسة"}</p>
          )}
          <p className="text-muted-foreground">إصدار سياسة الموافقات: {policy.data?.version ?? "غير متاح"}</p>
        </CardContent>
      </Card>

      <section className="grid gap-4 md:grid-cols-2">
        {purposes.map(purpose => {
          const granted = status.data?.purposes?.[purpose] === true;
          const label = LABELS[purpose] ?? { title: purpose, description: "" };
          return (
            <Card key={purpose}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-3 text-base">
                  <span>{label.title}</span>
                  {granted && <CheckCircle2 className="h-5 w-5 text-green-600" />}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="min-h-12 text-sm leading-6 text-muted-foreground">{label.description}</p>
                {granted ? (
                  <Button variant="outline" className="w-full" disabled={revoke.isPending} onClick={() => revoke.mutate({ purpose })}>
                    <RotateCcw className="ml-2 h-4 w-4" />سحب الموافقة
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    disabled={!policy.data?.version || grant.isPending}
                    onClick={() => grant.mutate({ purpose, policyVersion: CONSENT_POLICY_VERSION })}
                  >
                    أوافق على هذا الغرض
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </section>

      {(policy.error || status.error) && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="pt-6 text-sm leading-6 text-amber-700">
            لا يمكن تسجيل الموافقات قبل إنشاء حساب المؤسسة الرسمي وربط المستخدم بعضوية Tenant موثقة.
          </CardContent>
        </Card>
      )}
    </main>
  );
}
