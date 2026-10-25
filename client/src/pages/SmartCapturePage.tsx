import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as QRCode from "qrcode";
import {
  Boxes,
  Camera,
  CheckCircle2,
  Circle,
  Layers3,
  Loader2,
  Plus,
  Ruler,
  ScanSearch,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";

import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { beginCapture } from "@/domain/captureStartup";
import { captureNativePhotoFile, hasNativeCamera } from "@/lib/nativeRuntime";
import { uploadWithRetry } from "@/lib/resilientUpload";
import { uploadResumableMultipart } from "@/lib/resumableMultipartUpload";
import { extractAndScrubSmartCaptureInviteUrl } from "@/lib/smartCaptureInviteUrl";

type TargetType =
  | "factory"
  | "warehouse"
  | "store"
  | "office"
  | "farm"
  | "site"
  | "home"
  | "construction"
  | "facility"
  | "other";

const targetOptions: Array<{ value: TargetType; label: string }> = [
  { value: "factory", label: "مصنع" },
  { value: "warehouse", label: "مستودع" },
  { value: "store", label: "متجر / محل" },
  { value: "office", label: "مكتب" },
  { value: "farm", label: "مزرعة" },
  { value: "home", label: "منزل / فيلا" },
  { value: "construction", label: "موقع بناء / مشروع مقاولات" },
  { value: "facility", label: "منشأة تجارية / تشغيلية" },
  { value: "site", label: "موقع عام" },
  { value: "other", label: "أخرى" },
];

const TARGET_TYPES_BY_TEMPLATE: Record<string, readonly TargetType[]> = {
  FACTORY: ["factory", "warehouse", "facility"],
  SUPERMARKET_GROCERY: ["store", "warehouse", "facility"],
  RESTAURANT_BUFFET: ["store", "warehouse", "facility"],
  SPARE_PARTS: ["store", "warehouse", "facility"],
  WORKSHOP: ["facility", "warehouse", "site"],
  LOGISTICS: ["warehouse", "site", "facility"],
  GENERAL_TRADING: ["warehouse", "store", "facility"],
  SERVICES_OFFICE: ["office", "facility"],
  FARM_AGRICULTURE: ["farm", "warehouse", "facility"],
  MULTI_BRANCH_COMPANY: ["office", "warehouse", "store", "facility"],
};

function targetOptionsForTemplate(templateId?: string | null) {
  const allowed = templateId ? TARGET_TYPES_BY_TEMPLATE[templateId] : undefined;
  if (!allowed) return targetOptions.filter(option => ["facility", "office", "site", "other"].includes(option.value));
  return targetOptions.filter(option => allowed.includes(option.value));
}

const MEASUREMENT_SOURCES = ["LASER", "TAPE", "PLAN", "LIDAR", "AR"] as const;
type MeasurementSource = (typeof MEASUREMENT_SOURCES)[number];

function normalizeMeasurementSource(value: string | null): MeasurementSource {
  return MEASUREMENT_SOURCES.includes(value as MeasurementSource)
    ? (value as MeasurementSource)
    : "LASER";
}

type Zone = {
  zoneId: string;
  floorNo: number;
  zoneType: string;
  nameAr: string;
  indoor: boolean;
  criticality: string;
  requiresDimensions: boolean;
  lengthM: number | null;
  widthM: number | null;
  heightM: number | null;
  areaM2: number | null;
  measurementSource: string | null;
  measurementConfirmed: boolean;
  measurementCalibration: {
    source: MeasurementSource;
    unit: "m";
    referenceLengthM: number;
    observedLengthM: number;
    absoluteErrorM: number;
    relativeErrorPercent: number;
    tolerancePercent: number;
    withinTolerance: boolean;
    verifiedAt: string;
  } | null;
  userConfirmed: boolean;
  coveragePercent: number;
  auditStatus: string;
  auditRound: number;
  auditReport: any;
  aiReport: any;
};

type SpatialTask = {
  taskId: string;
  zoneId: string;
  taskKey: string;
  category: string;
  labelAr: string;
  instructionAr: string;
  required: boolean;
  status: string;
  qualityStatus: string | null;
  qualityScore: number | null;
  qualityReason: string | null;
  capturedAt: string | Date | null;
};

function smartCaptureErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (message.includes("FORBIDDEN") || message.includes("ADMISSION") || message.includes("PRECONDITION")) {
    return "تعذر بدء الجولة: تحقق من تفعيل المؤسسة وصلاحية استخدام التصوير، ثم أعد المحاولة.";
  }
  if (message.includes("UNAUTHORIZED")) return "انتهت جلسة الدخول. سجّل الدخول مجدداً ثم استأنف التصوير.";
  if (message.includes("STORAGE")) return "رفع الصور غير متاح حالياً. يلزم استكمال تهيئة تخزين الصور قبل الحفظ.";
  if (message.includes("SMART_CAPTURE_AI_RATE_LIMITED")) {
    return "خدمة تحليل الصور وصلت حدها المؤقت. الصور والجلسة محفوظة؛ أعد المحاولة لاحقاً دون إعادة الجولة.";
  }
  if (message.includes("SMART_CAPTURE_DUPLICATE")) {
    return "هذه الصورة مكررة من لقطة أخرى ولن تُحتسب ضمن التغطية.";
  }
  if (message.includes("SMART_CAPTURE_AI_NOT_CONFIGURED")) {
    return "مزود تحليل الصور غير مهيأ لهذه المؤسسة.";
  }
  return "تعذر إكمال العملية. أعد المحاولة من آخر خطوة؛ لا تُحتسب الصورة حتى يُؤكد حفظها.";
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full bg-primary transition-all"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

function ZonePanel({
  sessionId,
  zone,
  tasks,
  onChanged,
  aiApproved,
}: {
  sessionId: string;
  zone: Zone;
  tasks: SpatialTask[];
  onChanged: () => Promise<unknown> | unknown;
  aiApproved: boolean;
}) {
  const [lengthM, setLengthM] = useState(zone.lengthM?.toString() ?? "");
  const [widthM, setWidthM] = useState(zone.widthM?.toString() ?? "");
  const [heightM, setHeightM] = useState(zone.heightM?.toString() ?? "");
  const [source, setSource] = useState<MeasurementSource>(
    normalizeMeasurementSource(zone.measurementSource),
  );
  const [referenceLengthM, setReferenceLengthM] = useState(
    zone.measurementCalibration?.referenceLengthM?.toString() ?? "",
  );
  const [observedReferenceLengthM, setObservedReferenceLengthM] = useState(
    zone.measurementCalibration?.observedLengthM?.toString() ?? "",
  );
  const [uploadingTask, setUploadingTask] = useState<string | null>(null);
  const sensorSource = source === "LIDAR" || source === "AR";

  const saveMeasurements = trpc.smartCaptureSpatial.saveMeasurements.useMutation({
    onError(error) {
      if (error.message.includes("SMART_CAPTURE_SENSOR_CALIBRATION_REQUIRED")) {
        window.alert("يلزم قياس مرجع معلوم قبل اعتماد قياس AR أو LiDAR.");
        return;
      }
      if (error.message.includes("SMART_CAPTURE_CALIBRATION_ERROR_TOO_HIGH")) {
        window.alert("خطأ المعايرة يتجاوز 5%. أعد معايرة المستشعر بمرجع معلوم.");
        return;
      }
      window.alert(smartCaptureErrorMessage(error));
    },
    async onSuccess() {
      await onChanged();
    },
  });
  const beginMultipart =
    trpc.smartCaptureSpatial.beginMultipartTask.useMutation();
  const resumeMultipart =
    trpc.smartCaptureSpatial.resumeMultipartTask.useMutation();
  const presignMultipartPart =
    trpc.smartCaptureSpatial.presignMultipartPart.useMutation();
  const completeMultipart =
    trpc.smartCaptureSpatial.completeMultipartTask.useMutation();
  const confirm = trpc.smartCaptureSpatial.confirmTask.useMutation();
  const remove = trpc.smartCaptureSpatial.removeZone.useMutation({
    async onSuccess() {
      await onChanged();
    },
  });
  const audit = trpc.smartCaptureSpatial.auditZone.useMutation({
    onError(error) {
      window.alert(smartCaptureErrorMessage(error));
    },
    async onSuccess(data) {
      if (data.complete) {
        window.alert("فحص المنطقة: PASS — لا توجد فجوة تصوير مطلوبة حالياً.");
      } else {
        window.alert(
          `فحص المنطقة وجد نقصاً وأُضيفت ${data.followUpTasksAdded} مهام تصوير جديدة.`,
        );
      }
      await onChanged();
    },
  });

  async function uploadTask(task: SpatialTask, file: File) {
    if (!aiApproved) {
      window.alert("فعّل موافقة تحليل AI أولاً؛ كل لقطة مكانية تُفحص قبل احتسابها ضمن 100%.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      window.alert("الصورة يجب أن تكون JPEG أو PNG أو WEBP.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      window.alert("حجم الصورة يتجاوز 8MB.");
      return;
    }
    setUploadingTask(task.taskId);
    try {
      const completed = await uploadResumableMultipart({
        file,
        checkpointKey:
          `hrb:smart-capture-upload:${sessionId}:${zone.zoneId}:${task.taskId}`,
        begin: () =>
          beginMultipart.mutateAsync({
            sessionId,
            zoneId: zone.zoneId,
            taskId: task.taskId,
            contentType: file.type as "image/jpeg" | "image/png" | "image/webp",
            contentLength: file.size,
          }),
        resume: uploadSessionId =>
          resumeMultipart.mutateAsync({ uploadSessionId }),
        presignPart: (uploadSessionId, partNumber) =>
          presignMultipartPart.mutateAsync({ uploadSessionId, partNumber }),
        complete: uploadSessionId =>
          completeMultipart.mutateAsync({ uploadSessionId }),
      });
      const validated = await confirm.mutateAsync({
        sessionId,
        zoneId: zone.zoneId,
        taskId: task.taskId,
        storageKey: completed.storageKey,
        externalProcessingApproved: true,
      });
      if (!validated.accepted) {
        window.alert(`الصورة لم تُحتسب: ${validated.qualityReason}`);
      }
      await onChanged();
    } catch (error) {
      console.error(error);
      window.alert(smartCaptureErrorMessage(error));
    } finally {
      setUploadingTask(null);
    }
  }

  const completed = tasks.filter(
    (t) => t.status === "CAPTURED" && t.qualityStatus === "ACCEPTED",
  ).length;
  const tasksReady = tasks.length > 0 && completed === tasks.length;
  const measurementsReady = !zone.requiresDimensions || zone.measurementConfirmed;

  return (
    <div className="rounded-2xl border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-lg font-bold">{zone.nameAr}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            الدور {zone.floorNo} · {zone.zoneType} ·{" "}
            {zone.indoor ? "داخلي" : "خارجي"}
          </div>
        </div>
        <button
          type="button"
          title="حذف المنطقة"
          onClick={() => {
            if (window.confirm("حذف هذه المنطقة وإعادة اعتماد بنية الموقع؟")) {
              remove.mutate({ sessionId, zoneId: zone.zoneId });
            }
          }}
          className="rounded-lg border p-2"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-muted p-3">
          <div className="text-xs text-muted-foreground">تغطية المنطقة</div>
          <div className="mt-1 text-xl font-bold">
            {Math.round(zone.coveragePercent)}%
          </div>
        </div>
        <div className="rounded-xl bg-muted p-3">
          <div className="text-xs text-muted-foreground">اللقطات</div>
          <div className="mt-1 text-xl font-bold">
            {completed}/{tasks.length}
          </div>
        </div>
        <div className="rounded-xl bg-muted p-3">
          <div className="text-xs text-muted-foreground">فحص الفجوات</div>
          <div className="mt-1 text-sm font-bold">
            {zone.auditStatus === "PASS"
              ? "PASS"
              : zone.auditStatus === "NEEDS_MORE"
                ? "يحتاج متابعة"
                : "لم يُفحص"}
          </div>
        </div>
      </div>

      {zone.requiresDimensions && (
        <div className="mt-4 rounded-xl border p-3">
          <div className="mb-3 flex items-center gap-2 font-semibold">
            <Ruler className="h-4 w-4" />
            القياسات المؤكدة
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <input
              inputMode="decimal"
              value={lengthM}
              onChange={(e) => setLengthM(e.target.value)}
              placeholder="الطول م"
              className="rounded-lg border bg-background px-3 py-2"
            />
            <input
              inputMode="decimal"
              value={widthM}
              onChange={(e) => setWidthM(e.target.value)}
              placeholder="العرض م"
              className="rounded-lg border bg-background px-3 py-2"
            />
            {zone.indoor && (
              <input
                inputMode="decimal"
                value={heightM}
                onChange={(e) => setHeightM(e.target.value)}
                placeholder="الارتفاع م"
                className="rounded-lg border bg-background px-3 py-2"
              />
            )}
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as MeasurementSource)}
              className="rounded-lg border bg-background px-3 py-2"
            >
              <option value="LASER">ليزر</option>
              <option value="TAPE">شريط قياس</option>
              <option value="PLAN">مخطط معتمد</option>
              <option value="LIDAR">LiDAR مع معايرة</option>
              <option value="AR">AR</option>
            </select>
          </div>
          {sensorSource && (
            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              <input
                inputMode="decimal"
                value={referenceLengthM}
                onChange={(e) => setReferenceLengthM(e.target.value)}
                placeholder="طول المرجع المعلوم بالمتر"
                className="rounded-lg border bg-background px-3 py-2"
              />
              <input
                inputMode="decimal"
                value={observedReferenceLengthM}
                onChange={(e) => setObservedReferenceLengthM(e.target.value)}
                placeholder="قراءة المستشعر للمرجع بالمتر"
                className="rounded-lg border bg-background px-3 py-2"
              />
            </div>
          )}
          <button
            type="button"
            disabled={
              saveMeasurements.isPending ||
              !Number(lengthM) ||
              !Number(widthM) ||
              (zone.indoor && !Number(heightM)) ||
              (sensorSource &&
                (!Number(referenceLengthM) || !Number(observedReferenceLengthM)))
            }
            onClick={() =>
              saveMeasurements.mutate({
                sessionId,
                zoneId: zone.zoneId,
                lengthM: Number(lengthM),
                widthM: Number(widthM),
                ...(zone.indoor ? { heightM: Number(heightM) } : {}),
                source,
                ...(sensorSource
                  ? {
                      referenceLengthM: Number(referenceLengthM),
                      observedReferenceLengthM: Number(observedReferenceLengthM),
                    }
                  : {}),
              })
            }
            className="mt-3 w-full rounded-lg border px-3 py-2 font-medium disabled:opacity-50"
          >
            {zone.measurementConfirmed
              ? `تحديث القياسات · المساحة ${zone.areaM2 ?? "-"} م²`
              : "حفظ القياسات"}
          </button>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            HRB لا يستخرج أمتاراً من صورة عادية بلا مقياس. القياس المقبول يأتي
            من ليزر/شريط/مخطط، أو من AR/LiDAR بعد مقارنة قراءة المستشعر بمرجع معلوم
            وبخطأ لا يتجاوز 5%.
          </p>
          {zone.measurementCalibration && (
            <p className="mt-2 text-xs leading-5">
              دليل المعايرة: مرجع {zone.measurementCalibration.referenceLengthM} م،
              قراءة {zone.measurementCalibration.observedLengthM} م،
              خطأ {zone.measurementCalibration.relativeErrorPercent}%.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 space-y-2">
        {tasks.map((task) => {
          const done = task.status === "CAPTURED" && task.qualityStatus === "ACCEPTED";
          const uploading = uploadingTask === task.taskId;
          return (
            <div key={task.taskId} className="rounded-xl border p-3">
              <div className="flex gap-3">
                {done ? (
                  <CheckCircle2 className="mt-1 h-5 w-5 shrink-0" />
                ) : (
                  <Circle className="mt-1 h-5 w-5 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{task.labelAr}</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {task.instructionAr}
                  </div>
                  {task.qualityStatus === "REJECTED" && task.qualityReason && (
                    <div className="mt-2 rounded-lg border p-2 text-xs">
                      لم تُحتسب اللقطة: {task.qualityReason}
                    </div>
                  )}
                  {done && task.qualityScore != null && (
                    <div className="mt-2 text-xs text-muted-foreground">
                      جودة اللقطة: {Math.round(task.qualityScore * 100)}%
                    </div>
                  )}
                  <label
                    className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm"
                    onClick={(event) => {
                      if (!hasNativeCamera()) return;
                      event.preventDefault();
                      void captureNativePhotoFile(`hrb-${task.taskId}`).then((file) => {
                        if (file) return uploadTask(task, file);
                      }).catch((error) => {
                        console.error(error);
                        window.alert("تعذر فتح كاميرا التطبيق. يمكنك استخدام اختيار الصورة كبديل.");
                      });
                    }}
                  >
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    {done ? "إعادة التصوير" : "التقاط"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void uploadTask(task, file);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {tasksReady && measurementsReady && (
        <div className="mt-4 rounded-xl border p-3">
          {zone.auditStatus === "PASS" ? (
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-5 w-5" />
              اجتازت المنطقة فحص الفجوات بعد الجولة {zone.auditRound}.
            </div>
          ) : (
            <>
              <p className="text-sm leading-6 text-muted-foreground">
                انتهت المهام الحالية. شغّل فحص الفجوات ليتأكد HRB أن حدود المنطقة
                والكاميرات والمداخل والمخزون والمخاطر موثقة فعلاً؛ إذا وجد نقصاً
                سيضيف مهام جديدة تلقائياً.
              </p>
              <button
                type="button"
                disabled={!aiApproved || audit.isPending}
                onClick={() =>
                  audit.mutate({
                    sessionId,
                    zoneId: zone.zoneId,
                    externalProcessingApproved: true,
                  })
                }
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-50"
              >
                {audit.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ScanSearch className="h-4 w-4" />
                )}
                فحص اكتمال المنطقة بالذكاء
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function SmartCapturePage() {
  const { user } = useAuth();
  const activity = trpc.modules.current.useQuery(undefined, { retry: 1 });
  const sessionKey = user ? "hrb-smart-capture-session:" + user.tenantId + ":" + user.id + ":" + (new URLSearchParams(window.location.search).get("siteId") ?? "unassigned") : null;
  const readiness = trpc.tenantAdvisor.status.useQuery(undefined, { retry: 1, refetchInterval: 20_000 });
  const firstPhoto = useRef<HTMLInputElement>(null);
  const libraryPhoto = useRef<HTMLInputElement>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedPhoto) { setPhotoPreview(null); return; }
    const url = URL.createObjectURL(selectedPhoto); setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedPhoto]);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [title, setTitle] = useState("");
  const [targetType, setTargetType] = useState<TargetType>("facility");
  const allowedTargetOptions = useMemo(
    () => targetOptionsForTemplate(activity.data?.activityTemplate),
    [activity.data?.activityTemplate],
  );
  useEffect(() => {
    if (!allowedTargetOptions.some(option => option.value === targetType)) {
      setTargetType(allowedTargetOptions[0]?.value ?? "facility");
    }
  }, [allowedTargetOptions, targetType]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const inviteUrl = useMemo(
    () => extractAndScrubSmartCaptureInviteUrl(window.location.href),
    [],
  );
  useLayoutEffect(() => {
    if (!inviteUrl.token) return;
    window.history.replaceState(null, "", inviteUrl.cleanPath);
  }, [inviteUrl]);
  const inviteToken = inviteUrl.token;
  const inviteRedemptionStarted = useRef(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteQrDataUrl, setInviteQrDataUrl] = useState<string | null>(null);
  const [inviteExpiresAt, setInviteExpiresAt] = useState<string | null>(null);
  useEffect(() => {
    try {
      const requested = new URLSearchParams(window.location.search).get("sessionId");
      const valid = requested && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requested);
      setSessionId(sessionKey ? (valid ? requested : window.localStorage.getItem(sessionKey)) : null);
    }
    catch { setSessionId(null); }
  }, [sessionKey]);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [aiApproved, setAiApproved] = useState(false);
  const [attested, setAttested] = useState(false);
  const [newZoneName, setNewZoneName] = useState("");
  const [newZoneFloor, setNewZoneFloor] = useState("0");
  const [newZoneType, setNewZoneType] = useState("room");
  const [newZoneIndoor, setNewZoneIndoor] = useState(true);

  const start = trpc.smartCapture.start.useMutation({
    onSuccess(data) {
      setSessionId(data.sessionId);
      try { if (sessionKey) window.localStorage.setItem(sessionKey, data.sessionId); } catch { /* Session remains usable without local storage. */ }
    },
  });

  const redeemInvite = trpc.smartCapture.redeemInvite.useMutation();
  useEffect(() => {
    if (!inviteToken || !user || inviteRedemptionStarted.current) return;
    inviteRedemptionStarted.current = true;
    setInviteError(null);
    void redeemInvite.mutateAsync({ token: inviteToken }).then((data) => {
      setSessionId(data.sessionId);
      try {
        if (sessionKey) window.localStorage.setItem(sessionKey, data.sessionId);
      } catch {
        // The redeemed server session remains valid if local storage is unavailable.
      }
    }).catch(() => {
      setInviteError("رابط QR غير صالح أو منتهي أو سبق استخدامه.");
    });
  }, [inviteToken, redeemInvite, sessionKey, user]);

  const issueInvite = trpc.smartCapture.issueInvite.useMutation({
    async onSuccess(data) {
      const absoluteUrl = new URL(data.qrPath, window.location.origin).toString();
      const qr = await QRCode.toDataURL(absoluteUrl, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 320,
      });
      setInviteQrDataUrl(qr);
      setInviteExpiresAt(String(data.expiresAt));
      setInviteError(null);
    },
    onError() {
      setInviteError("تعذر إنشاء دعوة QR. يلزم حساب مدير وجلسة تصوير نشطة.");
    },
  });

  const baseline = trpc.smartCapture.get.useQuery(
    { sessionId: sessionId ?? "" },
    { enabled: Boolean(sessionId), refetchOnWindowFocus: false },
  );

  const spatial = trpc.smartCaptureSpatial.get.useQuery(
    { sessionId: sessionId ?? "" },
    {
      enabled: Boolean(sessionId) && (baseline.data?.session.completionPercent ?? 0) >= 100,
      retry: false,
      refetchOnWindowFocus: false,
    },
  );

  const baselinePresign = trpc.smartCapture.presign.useMutation();
  const baselineConfirm = trpc.smartCapture.confirm.useMutation();

  const discover = trpc.smartCaptureSpatial.discover.useMutation({
    onError(error) {
      window.alert(smartCaptureErrorMessage(error));
    },
    async onSuccess(data) {
      if (data.uncertainAreas.length) {
        window.alert(
          "HRB اكتشف مناطق تحتاج تأكيداً:\n" +
            data.uncertainAreas.map((x: unknown) => `• ${String(x)}`).join("\n"),
        );
      }
      await spatial.refetch();
    },
  });

  const addZone = trpc.smartCaptureSpatial.addZone.useMutation({
    async onSuccess() {
      setNewZoneName("");
      await spatial.refetch();
    },
  });

  const confirmStructure = trpc.smartCaptureSpatial.confirmStructure.useMutation({
    async onSuccess() {
      await spatial.refetch();
    },
  });

  const finalize = trpc.smartCaptureSpatial.finalize.useMutation({
    onError(error) {
      window.alert(smartCaptureErrorMessage(error));
    },
    async onSuccess() {
      await spatial.refetch();
      await baseline.refetch();
    },
  });

  async function uploadBaseline(slotKey: string, file: File, captureSessionId = sessionId) {
    if (!captureSessionId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      window.alert("الصورة يجب أن تكون JPEG أو PNG أو WEBP.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      window.alert("حجم الصورة يتجاوز 8MB.");
      return;
    }
    setUploadingSlot(slotKey);
    try {
      const signed = await baselinePresign.mutateAsync({
        sessionId: captureSessionId,
        slotKey,
        contentType: file.type as "image/jpeg" | "image/png" | "image/webp",
        contentLength: file.size,
      });
      await uploadWithRetry(() =>
        fetch(signed.uploadUrl, {
          method: "PUT",
          headers: signed.requiredHeaders,
          body: file,
        }),
      );
      await baselineConfirm.mutateAsync({
        sessionId: captureSessionId,
        slotKey,
        storageKey: signed.storageKey,
      });
      await baseline.refetch();
    } catch (error) {
      console.error(error);
      window.alert(smartCaptureErrorMessage(error));
    } finally {
      setUploadingSlot(null);
    }
  }

  const spatialData = spatial.data;
  const zones = (spatialData?.zones ?? []) as Zone[];
  const tasks = (spatialData?.tasks ?? []) as SpatialTask[];
  const floorCount = useMemo(
    () => new Set(zones.map((z) => z.floorNo)).size,
    [zones],
  );
  const report = spatialData?.session.finalReport as any;

  if (!sessionId) {
    return (
      <div dir="rtl" className="mx-auto max-w-2xl p-4 md:p-8">
        <div className="mb-6 flex items-center gap-3">
          <ScanSearch className="h-8 w-8" />
          <div>
            <h1 className="text-2xl font-bold">تصوير الموقع الذكي</h1>
            <p className="text-sm text-muted-foreground">
              اكتشاف الموقع · تقسيم ديناميكي · قياسات · تغطية كاميرات · تحليل تشغيل
            </p>
          </div>
        </div>
        <div className="space-y-5 rounded-2xl border p-5">
          <div role="status" className="rounded-xl border p-4 text-sm">
            {redeemInvite.isPending ? "جارٍ التحقق من دعوة QR…" : readiness.isLoading ? "جارٍ التحقق من جاهزية التصوير…" : readiness.isError ? "تعذر التحقق من الجاهزية. أعد المحاولة." : readiness.data && readiness.data.capture.startAllowed ? "التصوير جاهز. أدخل اسم الموقع ثم افتح الكاميرا." : "يمكنك فتح كاميرا الجوال واختيار صورة. الحفظ والتحليل يحتاجان إكمال الخدمات أدناه."}
            {inviteError && <p role="alert" className="mt-2 text-destructive">{inviteError}</p>}
            {readiness.data && !readiness.data.capture.storageConfigured && <p className="mt-2">تخزين الصور الآمن غير مفعّل على الخادم. يلزم إكمال تهيئته قبل بدء الجولة.</p>}
            {readiness.data && !readiness.data.admission.allowed && <a className="mt-2 block underline" href="/activation">مراجعة متطلبات حفظ بيانات المؤسسة</a>}
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium">اسم الموقع</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={activity.data?.activityTemplate === "SUPERMARKET_GROCERY" ? "مثال: السوبرماركت أو مستودع المتجر" : "مثال: الموقع الرئيسي أو المستودع"}
              className="w-full rounded-xl border bg-background px-4 py-3"
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium">نوع الموقع</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as TargetType)}
              className="w-full rounded-xl border bg-background px-4 py-3"
            >
              {allowedTargetOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={start.isPending || starting || !user}
            onClick={() => {
              setStartError(null);
              if (hasNativeCamera()) {
                void captureNativePhotoFile("hrb-entry").then((file) => {
                  if (file) setSelectedPhoto(file);
                }).catch(() => firstPhoto.current?.click());
                return;
              }
              firstPhoto.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {start.isPending ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Camera className="h-5 w-5" />
            )}
            فتح الكاميرا لتصوير الموقع
          </button>
          <button type="button" disabled={starting || start.isPending || !user}
            onClick={() => { setStartError(null); libraryPhoto.current?.click(); }} className="w-full rounded-xl border px-4 py-3 font-semibold disabled:opacity-50">اختيار صورة من ذاكرة الجوال</button>
          <p className="text-sm text-muted-foreground">كاميرا التصوير هنا لا تقرأ QR أو الباركود. دعوة QR تُفتح من كاميرا الهاتف كرابط آمن، ثم تُستهلك مرة واحدة. ابدأ بصورة المدخل والواجهة كاملة.</p>
          <input ref={firstPhoto} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (!file || starting) return;
              if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
                setStartError("اختر صورة JPEG أو PNG أو WEBP لا تتجاوز 8MB."); return;
              }
              setSelectedPhoto(file); setStartError(null);
            }} />
          <input ref={libraryPhoto} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (!file || starting) return;
              if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
                setStartError("اختر صورة JPEG أو PNG أو WEBP لا تتجاوز 8MB."); return;
              }
              setSelectedPhoto(file); setStartError(null);
            }} />
          {selectedPhoto && <section className="space-y-3 rounded-xl border p-3">
            {photoPreview && <img src={photoPreview} alt="الصورة المختارة محلياً" className="max-h-64 w-full rounded-lg object-contain" />}
            <p className="text-sm">{selectedPhoto.name} · الصورة على جهازك ولم تُرفع بعد.</p>
            <button type="button" disabled={starting || start.isPending || title.trim().length < 2 || !readiness.data?.capture.startAllowed}
              onClick={async () => {
                setStarting(true); setStartError(null);
                try {
                  await beginCapture(selectedPhoto, () => start.mutateAsync({ title: title.trim(), targetType, ...(new URLSearchParams(window.location.search).get("siteId") ? {siteId:Number(new URLSearchParams(window.location.search).get("siteId"))} : {}) }),
                    (slotKey, createdId) => uploadBaseline(slotKey, selectedPhoto, createdId));
                  setSelectedPhoto(null);
                } catch (error) { const message = smartCaptureErrorMessage(error); setStartError(message); window.alert(message); }
                finally { setStarting(false); }
              }} className="w-full rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50">
              {starting ? "جارٍ حفظ الصورة…" : "حفظ الصورة وبدء الجولة"}
            </button>
            {!readiness.data?.capture.startAllowed && <p className="text-sm">احتفظ بالصورة على جهازك؛ الرفع ينتظر تفعيل تخزين الصور ومتطلبات المؤسسة.</p>}
            {title.trim().length < 2 && <p className="text-sm">أدخل اسم الموقع لحفظ الجولة.</p>}
          </section>}
          {startError && <p role="alert" className="text-sm text-destructive">{startError}</p>}
        </div>
      </div>
    );
  }

  if (baseline.isError) {
    return (
      <div dir="rtl" className="mx-auto max-w-xl p-8 text-center">
        <p>تعذر فتح جلسة التصوير المحفوظة.</p>
        <button
          type="button"
          className="mt-4 rounded-xl border px-4 py-2"
          onClick={() => {
            try { if (sessionKey) window.localStorage.removeItem(sessionKey); } catch { /* Clear in-memory session regardless. */ }
            setSessionId(null);
          }}
        >
          بدء جلسة جديدة
        </button>
      </div>
    );
  }

  if (baseline.isLoading || !baseline.data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  const baselineProgress = baseline.data.session.completionPercent;
  const discovered = spatialData?.session.discoveryStatus === "DISCOVERED";

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div className="rounded-2xl border p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">تصوير الموقع الذكي</h1>
            <p className="mt-1 text-muted-foreground">
              {baseline.data.session.title}
            </p>
          </div>
          <div className="text-left">
            <div className="text-3xl font-bold">
              {discovered
                ? Math.round(spatialData?.session.readinessPercent ?? 0)
                : Math.round(baselineProgress)}
              %
            </div>
            <div className="text-xs text-muted-foreground">
              {discovered ? "جاهزية الموقع" : "جولة الاكتشاف"}
            </div>
          </div>
        </div>
        <div className="mt-4">
          <ProgressBar
            value={
              discovered
                ? spatialData?.session.readinessPercent ?? 0
                : baselineProgress
            }
          />
        </div>
        {user?.role === "admin" && (
          <section className="mt-5 space-y-3 border-t pt-4">
            <div>
              <h2 className="font-semibold">دعوة QR للجلسة</h2>
              <p className="text-sm text-muted-foreground">
                صالحة 15 دقيقة ولمرة واحدة، وتعمل فقط بعد دخول عضو من المؤسسة نفسها.
              </p>
            </div>
            <button
              type="button"
              disabled={issueInvite.isPending}
              onClick={() => {
                setInviteQrDataUrl(null);
                setInviteError(null);
                issueInvite.mutate({ sessionId: baseline.data.session.sessionId, expiresInMinutes: 15 });
              }}
              className="rounded-xl border px-4 py-2 font-semibold disabled:opacity-50"
            >
              {issueInvite.isPending ? "جارٍ إنشاء الدعوة…" : "إنشاء QR لمرة واحدة"}
            </button>
            {inviteQrDataUrl && (
              <div className="space-y-2">
                <img
                  src={inviteQrDataUrl}
                  alt="رمز QR لدعوة جلسة التصوير"
                  className="h-64 w-64 rounded-xl border bg-white p-2"
                />
                <p className="text-xs text-muted-foreground">
                  تنتهي: {inviteExpiresAt ? new Date(inviteExpiresAt).toLocaleString("ar-SA") : "—"}
                </p>
              </div>
            )}
            {inviteError && <p role="alert" className="text-sm text-destructive">{inviteError}</p>}
          </section>
        )}

      </div>

      {!discovered && (
        <>
          <div className="rounded-2xl border p-4">
            <h2 className="font-bold">المرحلة 1 — اكتشاف الموقع</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              هذه اللقطات لا تعتبر المسح النهائي؛ تستخدم لاكتشاف الأدوار والمساحات
              وبناء خطة تصوير ديناميكية.
            </p>
          </div>

          <div className="space-y-3">
            {baseline.data.items.map((item) => {
              const done = item.status === "CAPTURED";
              return (
                <div key={item.captureId} className="rounded-2xl border p-4">
                  <div className="flex gap-3">
                    {done ? (
                      <CheckCircle2 className="mt-1 h-6 w-6 shrink-0" />
                    ) : (
                      <Circle className="mt-1 h-6 w-6 shrink-0" />
                    )}
                    <div className="flex-1">
                      <div className="font-semibold">
                        {item.sequence}. {item.labelAr}
                      </div>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {item.instructionAr}
                      </p>
                      <label
                        className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-3"
                        onClick={(event) => {
                          if (!hasNativeCamera()) return;
                          event.preventDefault();
                          void captureNativePhotoFile(`hrb-${item.slotKey}`).then((file) => {
                            if (file) return uploadBaseline(item.slotKey, file);
                          }).catch((error) => {
                            console.error(error);
                            window.alert("تعذر فتح كاميرا التطبيق. يمكنك استخدام اختيار الصورة كبديل.");
                          });
                        }}
                      >
                        {uploadingSlot === item.slotKey ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Camera className="h-5 w-5" />
                        )}
                        {done ? "إعادة التصوير" : "التقاط الصورة"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void uploadBaseline(item.slotKey, file);
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {baselineProgress >= 100 && (
            <div className="rounded-2xl border p-5">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={aiApproved}
                  onChange={(e) => setAiApproved(e.target.checked)}
                  className="mt-1 h-5 w-5"
                />
                <span className="text-sm leading-6">
                  أوافق على تحليل صور الموقع لدى مزود AI المعتمد في HRB لإنشاء
                  خريطة المناطق وخطة المسح الديناميكية.
                </span>
              </label>
              <button
                type="button"
                disabled={!aiApproved || discover.isPending}
                onClick={() =>
                  discover.mutate({
                    sessionId,
                    externalProcessingApproved: true,
                  })
                }
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
              >
                {discover.isPending ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Layers3 className="h-5 w-5" />
                )}
                اكتشاف الأدوار والمساحات وبناء الخطة
              </button>
            </div>
          )}
        </>
      )}

      {discovered && spatialData && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ["البنية", spatialData.session.structurePercent],
              ["التغطية", spatialData.session.coveragePercent],
              ["القياسات", spatialData.session.measurementPercent],
              ["فحص الفجوات", spatialData.session.auditPercent],
              ["الجاهزية", spatialData.session.readinessPercent],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-2xl border p-4">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 text-2xl font-bold">
                  {Math.round(Number(value))}%
                </div>
              </div>
            ))}
          </div>

          <label className="flex items-start gap-3 rounded-2xl border p-4">
            <input
              type="checkbox"
              checked={aiApproved}
              onChange={(e) => setAiApproved(e.target.checked)}
              className="mt-1 h-5 w-5"
            />
            <span className="text-sm leading-6">
              أوافق على فحص جودة كل لقطة بالذكاء الاصطناعي. اللقطة المكررة أو غير المطابقة لا تُحتسب ضمن نسبة التغطية.
            </span>
          </label>

          {!spatialData.session.structureConfirmed && (
            <div className="rounded-2xl border p-5">
              <h2 className="font-bold">اعتماد بنية الموقع</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                AI لا يستطيع معرفة غرفة مغلقة أو دوراً لم يظهر في الصور. راجع القائمة
                وأضف أي مستودع أو غرفة إنتاج أو محل أو حوش أو دور أو مساحة لم تظهر.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                <input
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  placeholder="اسم المنطقة"
                  className="rounded-lg border bg-background px-3 py-2"
                />
                <input
                  inputMode="numeric"
                  value={newZoneFloor}
                  onChange={(e) => setNewZoneFloor(e.target.value)}
                  placeholder="رقم الدور"
                  className="rounded-lg border bg-background px-3 py-2"
                />
                <select
                  value={newZoneType}
                  onChange={(e) => setNewZoneType(e.target.value)}
                  className="rounded-lg border bg-background px-3 py-2"
                >
                  <option value="room">غرفة</option>
                  <option value="warehouse">مستودع</option>
                  <option value="production">إنتاج</option>
                  <option value="shop">محل</option>
                  <option value="yard">حوش / ساحة</option>
                  <option value="office">مكتب</option>
                  <option value="field">حقل / مزرعة</option>
                  <option value="construction">منطقة إنشاء</option>
                  <option value="utility">خدمات</option>
                  <option value="other">أخرى</option>
                </select>
                <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={newZoneIndoor}
                    onChange={(e) => setNewZoneIndoor(e.target.checked)}
                  />
                  داخلي
                </label>
              </div>
              <button
                type="button"
                disabled={!newZoneName.trim() || addZone.isPending}
                onClick={() =>
                  addZone.mutate({
                    sessionId,
                    floorNo: Number(newZoneFloor) || 0,
                    nameAr: newZoneName.trim(),
                    zoneType: newZoneType,
                    indoor: newZoneIndoor,
                    requiresDimensions: true,
                    criticality: "NORMAL",
                  })
                }
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                إضافة منطقة ناقصة
              </button>

              <label className="mt-4 flex items-start gap-3 rounded-xl bg-muted p-3">
                <input
                  type="checkbox"
                  checked={attested}
                  onChange={(e) => setAttested(e.target.checked)}
                  className="mt-1 h-5 w-5"
                />
                <span className="text-sm leading-6">
                  أؤكد أني راجعت جميع الأدوار والمساحات والمداخل ولم أترك منطقة
                  تشغيلية أو غرفة أو حوشاً أو مستودعاً دون إدراج.
                </span>
              </label>
              <button
                type="button"
                disabled={!attested || zones.length === 0 || confirmStructure.isPending}
                onClick={() =>
                  confirmStructure.mutate({
                    sessionId,
                    floorCount: Math.max(1, floorCount),
                    zoneCount: zones.length,
                    attestedAllAreasVisited: true,
                  })
                }
                className="mt-3 w-full rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
              >
                اعتماد البنية وبدء المسح الكامل
              </button>
            </div>
          )}

          <div className="space-y-4">
            {zones.map((zone) => (
              <ZonePanel
                key={zone.zoneId}
                sessionId={sessionId}
                zone={zone}
                tasks={tasks.filter((t) => t.zoneId === zone.zoneId)}
                onChanged={async () => {
                  await spatial.refetch();
                }}
                aiApproved={aiApproved}
              />
            ))}
          </div>

          {spatialData.session.readinessPercent >= 100 && !report && (
            <div className="rounded-2xl border p-5">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-5 w-5" />
                المسح مكتمل 100%
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                اكتملت البنية والتغطية والقياسات واجتازت جميع المناطق فحص الفجوات.
                يمكن الآن إنتاج تقرير الكاميرات والفجوات والأصول والبضاعة والعمالة
                الظاهرة والسلامة والإدارة.
              </p>
              <label className="mt-4 flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={aiApproved}
                  onChange={(e) => setAiApproved(e.target.checked)}
                  className="mt-1 h-5 w-5"
                />
                <span className="text-sm">
                  أوافق على التحليل النهائي لصور الموقع.
                </span>
              </label>
              <button
                type="button"
                disabled={!aiApproved || finalize.isPending}
                onClick={() =>
                  finalize.mutate({
                    sessionId,
                    externalProcessingApproved: true,
                  })
                }
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-50"
              >
                {finalize.isPending ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <ScanSearch className="h-5 w-5" />
                )}
                إنتاج التقرير التنفيذي الآن
              </button>
            </div>
          )}

          {report && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-2xl border p-4">
                  <Camera className="h-5 w-5" />
                  <div className="mt-2 text-2xl font-bold">
                    {report.camera_summary?.visible_camera_observations ?? 0}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    كاميرات ظاهرة
                  </div>
                </div>
                <div className="rounded-2xl border p-4">
                  <ShieldAlert className="h-5 w-5" />
                  <div className="mt-2 text-2xl font-bold">
                    {report.camera_summary?.blind_spot_count ?? 0}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    فجوات تغطية
                  </div>
                </div>
                <div className="rounded-2xl border p-4">
                  <Camera className="h-5 w-5" />
                  <div className="mt-2 text-2xl font-bold">
                    {report.camera_summary?.recommended_camera_count_estimate ?? 0}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    كاميرات مقترحة
                  </div>
                </div>
                <div className="rounded-2xl border p-4">
                  <Ruler className="h-5 w-5" />
                  <div className="mt-2 text-2xl font-bold">
                    {report.total_measured_area_m2 ?? 0}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    م² موثقة
                  </div>
                </div>
              </div>

              {report.executive?.executive_summary_ar && (
                <div className="rounded-2xl border p-5">
                  <h2 className="text-xl font-bold">النتيجة التنفيذية</h2>
                  <p className="mt-3 leading-7">
                    {report.executive.executive_summary_ar}
                  </p>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border p-5">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="h-5 w-5" />
                    فجوات الكاميرات
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    {(report.blind_spots ?? []).length === 0
                      ? "لم تُرصد فجوة مؤكدة من الصور المتاحة."
                      : (report.blind_spots ?? []).map((x: any, i: number) => (
                          <div key={i} className="rounded-lg bg-muted p-3">
                            <b>{x.zone}</b> — {x.area_ar}: {x.reason_ar}
                          </div>
                        ))}
                  </div>
                </div>

                <div className="rounded-2xl border p-5">
                  <div className="flex items-center gap-2 font-bold">
                    <Boxes className="h-5 w-5" />
                    البضاعة والأصول المرئية
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    {(report.inventory_estimates ?? []).slice(0, 12).map(
                      (x: any, i: number) => (
                        <div key={i} className="rounded-lg bg-muted p-3">
                          {x.zone} — {x.category_ar}:{" "}
                          {x.quantity_estimate ?? "غير محسوم"} {x.unit_ar ?? ""}
                          {" "}· ثقة {Math.round(Number(x.confidence ?? 0) * 100)}%
                        </div>
                      ),
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border p-5">
                  <div className="flex items-center gap-2 font-bold">
                    <Users className="h-5 w-5" />
                    الأشخاص الظاهرون
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    {(report.visible_people_estimates_by_zone ?? []).map(
                      (x: any, i: number) => (
                        <div key={i} className="rounded-lg bg-muted p-3">
                          {x.zone}: {x.min ?? 0}–{x.max ?? 0} ظاهرين · ثقة{" "}
                          {Math.round(Number(x.confidence ?? 0) * 100)}%
                        </div>
                      ),
                    )}
                  </div>
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    لا توجد مطابقة هوية، وقد يظهر الشخص نفسه في أكثر من لقطة.
                  </p>
                </div>

                <div className="rounded-2xl border p-5">
                  <div className="font-bold">إجراءات الإدارة والتشغيل</div>
                  <div className="mt-3 space-y-2 text-sm">
                    {(report.management_actions ?? []).slice(0, 15).map(
                      (x: any, i: number) => (
                        <div key={i} className="rounded-lg bg-muted p-3">
                          <b>{x.priority}</b> · {x.zone}: {x.action_ar}
                        </div>
                      ),
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border p-5 text-xs leading-6 text-muted-foreground">
                اكتمال 100% يعني اكتمال متطلبات المسح المسجلة: البنية والتغطية
                والقياسات. تقديرات مجال رؤية الكاميرات والكميات والأشخاص تبقى
                استدلالاً بصرياً بدرجة ثقة، وليست بديلاً عن جرد رسمي أو معايرة
                هندسية لمواصفات العدسات.
              </div>

              <details className="rounded-2xl border p-5">
                <summary className="cursor-pointer font-bold">
                  التقرير الفني الكامل
                </summary>
                <pre className="mt-4 max-h-[700px] overflow-auto whitespace-pre-wrap rounded-xl bg-muted p-4 text-xs">
                  {JSON.stringify(report, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </>
      )}
    </div>
  );
}
