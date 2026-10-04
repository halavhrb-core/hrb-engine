import {
  AlertCircle,
  Building2,
  CheckCircle2,
  LockKeyhole,
  RefreshCw,
  Settings2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

type TenantSummary = {
  id: string;
  code: string;
  name: string;
  plan: string;
  status: string;
  enabledModules: string[];
  activityLabel?: string | null;
  dataAdmission?: { allowed: boolean; reasonCodes: string[] };
};

type VerificationReview = {
  tenant_id: string;
  tenant_name: string;
  legal_name?: string | null;
  verification_status: string;
  commercial_registration_on_file: boolean;
  identity_updated_at?: string | Date | null;
  admission_status: string;
  isolation_revision?: string | null;
  privacy_notice_version?: string | null;
  dpa_version?: string | null;
  retention_policy_version?: string | null;
  incident_response_version?: string | null;
  data_residency_reviewed?: boolean | null;
  cross_border_processing?: boolean | null;
  approved_at?: string | Date | null;
  subscription_status?: string | null;
  trial_end?: string | Date | null;
};

function errorText(error: unknown) {
  return error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message ?? "تعذر إكمال العملية")
    : "تعذر إكمال العملية";
}

function statusLabel(status: string) {
  if (status === "VERIFIED") return "متحقق";
  if (status === "PENDING") return "قيد المراجعة";
  if (status === "VERIFYING") return "جارٍ التحقق";
  if (status === "REJECTED") return "يحتاج تصحيح";
  if (status === "APPROVED") return "مسموح";
  if (status === "LOCKED") return "مقفلة";
  if (status === "MISSING") return "غير مهيأة";
  return status || "غير متحقق";
}

export default function Tenants() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [evidenceReference, setEvidenceReference] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [lockReason, setLockReason] = useState("");
  const [isolationRevision, setIsolationRevision] = useState("");
  const [privacyNoticeVersion, setPrivacyNoticeVersion] = useState("");
  const [dpaVersion, setDpaVersion] = useState("");
  const [retentionPolicyVersion, setRetentionPolicyVersion] = useState("");
  const [incidentResponseVersion, setIncidentResponseVersion] = useState("");
  const [dataResidencyReviewed, setDataResidencyReviewed] = useState(false);
  const [crossBorderProcessing, setCrossBorderProcessing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const tenantsQuery = trpc.modules.listTenants.useQuery(undefined, {
    retry: 1,
    staleTime: 30_000,
  });
  const reviewQueue = trpc.businessOnboarding.platformReviewQueue.useQuery(undefined, {
    retry: 1,
    staleTime: 15_000,
  });
  const reviewIdentity = trpc.businessOnboarding.reviewBusinessIdentity.useMutation();
  const approveAdmission = trpc.businessOnboarding.approveLegalDataAdmission.useMutation();
  const lockAdmission = trpc.businessOnboarding.lockLegalDataAdmission.useMutation();

  const tenants = (tenantsQuery.data ?? []) as TenantSummary[];
  const reviews = (reviewQueue.data ?? []) as unknown as VerificationReview[];
  const reviewByTenant = new Map(reviews.map(item => [String(item.tenant_id), item]));

  const filteredTenants = tenants.filter(tenant =>
    `${tenant.name} ${tenant.code}`
      .toLocaleLowerCase("ar")
      .includes(search.trim().toLocaleLowerCase("ar")),
  );

  const refresh = async () => {
    await Promise.all([
      utils.modules.listTenants.invalidate(),
      utils.businessOnboarding.platformReviewQueue.invalidate(),
    ]);
  };

  const openReview = (tenantId: string) => {
    const item = reviewByTenant.get(tenantId);
    setSelectedTenantId(current => current === tenantId ? null : tenantId);
    setNotice(null);
    setEvidenceReference("");
    setRejectionReason("");
    setLockReason("");
    setIsolationRevision(String(item?.isolation_revision ?? ""));
    setPrivacyNoticeVersion(String(item?.privacy_notice_version ?? ""));
    setDpaVersion(String(item?.dpa_version ?? ""));
    setRetentionPolicyVersion(String(item?.retention_policy_version ?? ""));
    setIncidentResponseVersion(String(item?.incident_response_version ?? ""));
    setDataResidencyReviewed(item?.data_residency_reviewed === true);
    setCrossBorderProcessing(item?.cross_border_processing === true);
  };

  const verifyIdentity = async (tenantId: string) => {
    setNotice(null);
    if (!evidenceReference.trim()) {
      setNotice("مرجع إثبات التحقق مطلوب قبل اعتماد هوية المنشأة.");
      return;
    }
    try {
      await reviewIdentity.mutateAsync({
        tenantId,
        decision: "VERIFY",
        evidenceReference: evidenceReference.trim(),
      });
      setEvidenceReference("");
      setNotice("تم اعتماد هوية المنشأة. هذا لا يفتح بيانات التشغيل قبل اعتماد بوابة القبول النظامي.");
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const rejectIdentity = async (tenantId: string) => {
    setNotice(null);
    if (rejectionReason.trim().length < 3) {
      setNotice("اكتب سبب الرفض أو النقص قبل إعادة الطلب للمؤسسة.");
      return;
    }
    try {
      await reviewIdentity.mutateAsync({
        tenantId,
        decision: "REJECT",
        reason: rejectionReason.trim(),
        evidenceReference: evidenceReference.trim() || undefined,
      });
      setNotice("تم إرجاع الهوية للتصحيح دون فتح أي بيانات تشغيلية.");
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const approveLegalGate = async (tenantId: string) => {
    setNotice(null);
    const required = [
      isolationRevision,
      privacyNoticeVersion,
      dpaVersion,
      retentionPolicyVersion,
      incidentResponseVersion,
    ];
    if (required.some(value => value.trim().length < 2) || !dataResidencyReviewed || !evidenceReference.trim()) {
      setNotice("أدخل إصدارات العزل والخصوصية ومعالجة البيانات والاحتفاظ والاستجابة للحوادث، وأكد مراجعة إقامة البيانات، وأضف مرجع إثبات الاعتماد.");
      return;
    }
    try {
      const result = await approveAdmission.mutateAsync({
        tenantId,
        isolationRevision: isolationRevision.trim(),
        privacyNoticeVersion: privacyNoticeVersion.trim(),
        dpaVersion: dpaVersion.trim(),
        retentionPolicyVersion: retentionPolicyVersion.trim(),
        incidentResponseVersion: incidentResponseVersion.trim(),
        dataResidencyReviewed: true,
        crossBorderProcessing,
        evidenceReference: evidenceReference.trim(),
      });
      setEvidenceReference("");
      setNotice(
        result.allowed
          ? "تم اعتماد بوابة البيانات الحقيقية لهذه المؤسسة وفق الإصدارات المدخلة."
          : "تم حفظ المراجعة لكن البوابة ما زالت مقفلة بسبب متطلب آخر.",
      );
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const lockLegalGate = async (tenantId: string) => {
    setNotice(null);
    if (lockReason.trim().length < 3) {
      setNotice("اكتب سبب قفل بوابة البيانات.");
      return;
    }
    try {
      await lockAdmission.mutateAsync({ tenantId, reason: lockReason.trim() });
      setNotice("تم قفل بوابة البيانات الحقيقية فورًا، دون تعطيل حساب المؤسسة نفسه.");
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const busy = reviewIdentity.isPending || approveAdmission.isPending || lockAdmission.isPending;

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Building2 className="h-6 w-6 text-primary" />
            المؤسسات
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            حالة الحساب، التحقق من هوية المنشأة، وبوابة قبول البيانات الحقيقية. الحساب النشط لا يعني أن البيانات التشغيلية أصبحت مسموحة.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
          >
            <RefreshCw className={`h-4 w-4 ${tenantsQuery.isFetching || reviewQueue.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/modules")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
          >
            <Settings2 className="h-4 w-4" />
            إدارة الحزم
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="tenant-search" className="text-sm font-semibold">ابحث عن مؤسستك أو مصنعك</label>
        <input
          id="tenant-search"
          type="search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="اسم المؤسسة أو رمزها"
          className="min-h-11 w-full rounded-xl border bg-card px-4"
        />
        <p className="text-xs text-muted-foreground">
          لا يتم اعتماد سجل تجاري أو سياسة أو بوابة بيانات تلقائيًا. كل اعتماد حساس يحتاج قرارًا صريحًا من مالك المنصة ويُسجل في سجل التدقيق.
        </p>
      </div>

      {notice ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">{notice}</p>
      ) : null}

      {tenantsQuery.isError || reviewQueue.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل حالة المؤسسات</p>
          <p className="mt-1 text-sm text-red-600">
            {tenantsQuery.error?.message ?? reviewQueue.error?.message ?? "تعذر قراءة حالة المراجعة"}
          </p>
        </div>
      ) : tenantsQuery.isLoading || reviewQueue.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map(item => (
            <div key={item} className="h-36 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      ) : tenants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <Building2 className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="font-semibold text-foreground">لا توجد مؤسسات مسجلة</p>
          <p className="mt-1 text-sm text-muted-foreground">لا يتم إنشاء بيانات افتراضية لملء هذه الشاشة.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTenants.map(tenant => {
            const review = reviewByTenant.get(tenant.id);
            const verificationStatus = String(review?.verification_status ?? "NOT_SUBMITTED");
            const admissionStatus = String(review?.admission_status ?? "MISSING");
            const selected = selectedTenantId === tenant.id;
            const canReviewIdentity = ["PENDING", "VERIFYING", "REJECTED"].includes(verificationStatus);
            const identityVerified = verificationStatus === "VERIFIED";
            const admissionApproved = admissionStatus === "APPROVED";

            return (
              <article key={tenant.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-bold text-foreground">{tenant.name}</h2>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{tenant.code}</p>
                    {review?.legal_name ? (
                      <p className="mt-2 text-sm text-slate-700">الاسم النظامي: {String(review.legal_name)}</p>
                    ) : null}
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tenant.status === "active" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>
                    {tenant.status === "active" ? "الحساب نشط" : "الحساب موقوف"}
                  </span>
                </div>

                <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">الحزمة</p>
                    <p className="mt-1 font-semibold text-foreground">{tenant.plan === "trial" ? "تجريبية" : tenant.plan === "full_platform" ? "كاملة" : tenant.plan}</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">حزم النشاط</p>
                    <p className="mt-1 font-semibold text-foreground">{tenant.enabledModules.length}</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">هوية المنشأة</p>
                    <p className="mt-1 font-semibold text-foreground">{statusLabel(verificationStatus)}</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">بوابة البيانات</p>
                    <p className="mt-1 font-semibold text-foreground">{statusLabel(admissionStatus)}</p>
                  </div>
                </div>

                <p className="mt-3 text-sm">النشاط: {tenant.activityLabel ?? "لم يُحدد بعد"}</p>
                <p className="mt-2 text-sm">
                  إدخال البيانات التشغيلية: {tenant.dataAdmission?.allowed ? "مسموح" : "ينتظر استكمال متطلبات التفعيل"}
                </p>
                {review?.commercial_registration_on_file ? (
                  <p className="mt-1 text-xs text-emerald-700">يوجد معرف سجل تجاري محفوظ كـhash؛ الرقم الخام غير معروض.</p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">رقم السجل التجاري: غير متحقق/غير مودع.</p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openReview(tenant.id)}
                    className="min-h-11 rounded-xl border px-4 py-2 font-semibold"
                  >
                    {selected ? "إغلاق المراجعة" : "مراجعة التحقق والقبول"}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/admin/modules?tenantId=" + encodeURIComponent(tenant.id))}
                    className="min-h-11 rounded-xl border px-4 py-2 font-semibold"
                  >
                    إعداد أدوات هذه المؤسسة
                  </button>
                </div>

                {selected ? (
                  <section className="mt-5 space-y-5 border-t pt-5">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-5 w-5 text-blue-700" />
                        <h3 className="font-bold text-slate-950">1. مراجعة هوية المنشأة</h3>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        الاعتماد يؤكد الهوية فقط. لا يفتح المخزون أو الصور أو الكاميرات أو أي بيانات تشغيلية قبل الخطوة الثانية.
                      </p>
                      <label className="mt-3 block text-sm font-semibold text-slate-700">
                        مرجع إثبات القرار الحالي — مطلوب للاعتماد
                        <input
                          value={evidenceReference}
                          onChange={event => setEvidenceReference(event.target.value)}
                          placeholder="مرجع مستند/مراجعة دون سر أو كلمة مرور"
                          className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3"
                        />
                      </label>
                      {canReviewIdentity ? (
                        <div className="mt-4 grid gap-3 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                          <button
                            type="button"
                            disabled={busy || !evidenceReference.trim()}
                            onClick={() => void verifyIdentity(tenant.id)}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-bold text-white disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            اعتماد الهوية
                          </button>
                          <input
                            value={rejectionReason}
                            onChange={event => setRejectionReason(event.target.value)}
                            placeholder="سبب النقص أو الرفض"
                            className="min-h-11 rounded-xl border bg-white px-3"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void rejectIdentity(tenant.id)}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 font-bold text-red-800 disabled:opacity-50"
                          >
                            <XCircle className="h-4 w-4" />
                            إرجاع للتصحيح
                          </button>
                        </div>
                      ) : (
                        <p className="mt-3 text-sm font-semibold text-slate-700">حالة الهوية الحالية: {statusLabel(verificationStatus)}</p>
                      )}
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex items-center gap-2">
                        <LockKeyhole className="h-5 w-5 text-violet-700" />
                        <h3 className="font-bold text-slate-950">2. بوابة قبول البيانات الحقيقية</h3>
                      </div>
                      {!identityVerified ? (
                        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                          لا يمكن اعتماد هذه البوابة قبل أن تصبح هوية المنشأة VERIFIED.
                        </p>
                      ) : admissionApproved ? (
                        <div className="mt-4 space-y-3">
                          <p className="text-sm font-semibold text-emerald-700">البوابة APPROVED حاليًا.</p>
                          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                            <input
                              value={lockReason}
                              onChange={event => setLockReason(event.target.value)}
                              placeholder="سبب قفل البوابة"
                              className="min-h-11 rounded-xl border px-3"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void lockLegalGate(tenant.id)}
                              className="min-h-11 rounded-xl border border-red-200 bg-red-50 px-4 font-bold text-red-800 disabled:opacity-50"
                            >
                              قفل البيانات الحقيقية
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 space-y-3">
                          <p className="text-sm leading-6 text-slate-600">
                            أدخل الإصدارات الفعلية المعتمدة؛ لا توجد قيم افتراضية ولن تُستنتج تلقائيًا.
                          </p>
                          <div className="grid gap-3 md:grid-cols-2">
                            <input value={isolationRevision} onChange={event => setIsolationRevision(event.target.value)} placeholder="إصدار عزل المستأجر" className="min-h-11 rounded-xl border px-3" />
                            <input value={privacyNoticeVersion} onChange={event => setPrivacyNoticeVersion(event.target.value)} placeholder="إصدار إشعار الخصوصية" className="min-h-11 rounded-xl border px-3" />
                            <input value={dpaVersion} onChange={event => setDpaVersion(event.target.value)} placeholder="إصدار اتفاقية معالجة البيانات DPA" className="min-h-11 rounded-xl border px-3" />
                            <input value={retentionPolicyVersion} onChange={event => setRetentionPolicyVersion(event.target.value)} placeholder="إصدار سياسة الاحتفاظ" className="min-h-11 rounded-xl border px-3" />
                            <input value={incidentResponseVersion} onChange={event => setIncidentResponseVersion(event.target.value)} placeholder="إصدار خطة الاستجابة للحوادث" className="min-h-11 rounded-xl border px-3" />
                          </div>
                          <div className="flex flex-col gap-2 text-sm">
                            <label className="flex items-center gap-2">
                              <input type="checkbox" checked={dataResidencyReviewed} onChange={event => setDataResidencyReviewed(event.target.checked)} />
                              تمت مراجعة إقامة البيانات صراحة
                            </label>
                            <label className="flex items-center gap-2">
                              <input type="checkbox" checked={crossBorderProcessing} onChange={event => setCrossBorderProcessing(event.target.checked)} />
                              توجد معالجة عابرة للحدود وفق المراجعة المسجلة
                            </label>
                          </div>
                          <button
                            type="button"
                            disabled={busy || !dataResidencyReviewed || !evidenceReference.trim()}
                            onClick={() => void approveLegalGate(tenant.id)}
                            className="min-h-11 rounded-xl bg-violet-700 px-5 font-bold text-white disabled:opacity-50"
                          >
                            اعتماد بوابة البيانات
                          </button>
                        </div>
                      )}
                    </div>
                  </section>
                ) : null}
              </article>
            );
          })}
          {filteredTenants.length === 0 ? <p role="status">لا توجد مؤسسة مطابقة للبحث.</p> : null}
        </div>
      )}
    </div>
  );
}
