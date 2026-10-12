import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "../_core/context";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";
import type {
  TenantCommand,
  CommandReceipt,
} from "../../shared/tenant-commands";
export type CommandOutcome = Omit<
  CommandReceipt,
  "actionId" | "commandId" | "at" | "deduplicated"
>;
async function readback(
  tenant: string,
  table: string,
  id: string,
  column = "id"
) {
  const db = await getDb();
  if (!db) throw new Error("COMMAND_READBACK_UNAVAILABLE");
  const rows = await db.execute(
    sql`SELECT ${sql.identifier(column)} FROM ${sql.identifier(table)} WHERE tenant_id=${tenant} AND ${sql.identifier(column)}::text=${id}`
  );
  if (rows.rows.length !== 1) throw new Error("COMMAND_READBACK_UNVERIFIED");
}
/** Only fixed native callers are reachable. No shell, arbitrary SQL, URL or model-selected function. */
export async function dispatchTenantCommand(
  ctx: TrpcContext,
  command: TenantCommand,
  v: Record<string, string>
): Promise<CommandOutcome> {
  const tenant = resolveTenantId(ctx.user);
  if (
    command.id.startsWith("inventory.") ||
    command.id === "warehouse.create"
  ) {
    const { inventoryRouter } = await import("../routers/inventory");
    const api = inventoryRouter.createCaller(ctx);
    if (command.id === "inventory.list") {
      const items = await api.listItems({ search: v.search || "", limit: 20 });
      const names = items.map(item => {
        const r = item as Record<string, unknown>;
        return `${r.sku}: ${r.name} — ${r.quantity} ${r.unit}`;
      });
      return {
        status: "READ_ONLY",
        path: "/inventory/items",
        response: items.length
          ? "قرأت المخزون الفعلي للمؤسسة (حتى 20 صنفًا):\n" + names.join("\n")
          : "لا توجد أصناف مطابقة في مخزون المؤسسة. لم أُنشئ أو أعدل أي سجل.",
        details: { "الأصناف المعروضة": items.length },
      };
    }
    if (command.id === "warehouse.create") {
      const result = await api.createWarehouse({
        name: v.name,
        code: v.code,
        branchId: Number(v.siteId),
        address: v.address,
      });
      await readback(tenant, "warehouses", String(result.id));
      return {
        status: "EXECUTED",
        path: "/locations/warehouses",
        response:
          "أُنشئ المستودع داخل المؤسسة، وتحققت من حفظه. لم أُضف أرصدة مخزون.",
        resourceId: String(result.id),
        details: { المستودع: v.name, الرمز: v.code },
      };
    }
    const warehouses = await api.listWarehouses();
    if (
      !warehouses.some(
        row =>
          Number((row as Record<string, unknown>).id) === Number(v.warehouseId)
      )
    )
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "المستودع غير متاح في المؤسسة",
      });
    const result = await api.createItem({
      name: v.name,
      sku: v.sku,
      warehouseId: Number(v.warehouseId),
      unit: v.unit,
      quantity: Number(v.quantity),
      unitCost: Number(v.unitCost),
      sellPrice: Number(v.sellPrice),
      vatRate: Number(v.vatRate),
    });
    await readback(tenant, "inventory_items", String(result.id));
    return {
      status: "EXECUTED",
      path: "/inventory/items",
      response:
        "أُضيف الصنف بالكمية والتكلفة اللتين حددتهما، وتحققت من حفظ السجل. هذه إضافة مخزون وليست ترحيل قيد محاسبي أو شراءً من مورد.",
      resourceId: String(result.id),
      details: {
        الصنف: v.name,
        الرمز: v.sku,
        الكمية: Number(v.quantity),
        الوحدة: v.unit,
        "تكلفة الوحدة": Number(v.unitCost),
      },
    };
  }
  if (command.id === "site.create") {
    const { siteOperationsRouter } = await import("../routers/siteOperations");
    const result = await siteOperationsRouter
      .createCaller(ctx)
      .saveSite({
        name: v.name,
        code: v.code,
        address: v.address,
        profile: {
          type: v.type as
            "factory" | "warehouse" | "store" | "office" | "branch",
          ...(v.areaM2 ? { areaM2: Number(v.areaM2) } : {}),
        },
      });
    await readback(tenant, "branches", String(result.id));
    return {
      status: "EXECUTED",
      path: "/locations",
      response:
        "سجلت الموقع داخل المؤسسة. المساحة، إن أُدخلت، هي إفادتك وليست قياسًا بصريًا أو نتيجة مسح.",
      resourceId: String(result.id),
      details: {
        الموقع: v.name,
        الرمز: v.code,
        "المساحة المصرح بها": v.areaM2 ? Number(v.areaM2) : null,
      },
    };
  }
  if (command.id === "device.register") {
    const { siteOperationsRouter } = await import("../routers/siteOperations");
    type Device = Parameters<
      ReturnType<typeof siteOperationsRouter.createCaller>["registerDevice"]
    >[0];
    const result = await siteOperationsRouter
      .createCaller(ctx)
      .registerDevice({
        name: v.name,
        siteId: Number(v.siteId),
        deviceType: v.deviceType as Device["deviceType"],
        manufacturer: v.manufacturer,
        model: v.model,
      });
    await readback(tenant, "tenant_devices", result.id);
    return {
      status: "EXECUTED",
      path: "/monitoring/cameras",
      response:
        "أُضيف الجهاز إلى سجل الموقع. الاتصال والبث غير متحققين؛ تسجيل الجهاز لا يعني أنه متصل.",
      resourceId: result.id,
      details: { الجهاز: v.name, "حالة الاتصال": "غير متحقق" },
    };
  }
  if (command.id === "camera.inspect") {
    const { siteOperationsRouter } = await import("../routers/siteOperations");
    const { siteLiveRouter } = await import("../routers/siteLive");
    const [devices, caps] = await Promise.all([
      siteOperationsRouter.createCaller(ctx).listDevices({}),
      siteLiveRouter.createCaller(ctx).capabilities(),
    ]);
    const cameras = devices.filter(d =>
      ["DVR", "NVR", "IP_CAMERA", "ANALOG_CAMERA"].includes(d.deviceType)
    );
    return {
      status: "READ_ONLY",
      path: "/monitoring/cameras",
      response: [
        `فحصت سجل أجهزة المؤسسة: ${cameras.length} كاميرا أو مسجل.`,
        ...cameras.slice(0, 10).map(d => `${d.name}: ${d.status}`),
        "هذه قراءة لآخر حالة محفوظة وليست اختبار بث جديدًا. ربط كاميرات الشركة يحتاج موصلًا وتفويضًا فعليين؛ لم أنشئ طلب ربط وهميًا.",
        "لبث كاميرا الهاتف من هذه المحادثة اكتب: اربط بث الهاتف.",
      ].join("\n"),
      details: {
        "الكاميرات والمسجلات": cameras.length,
        "خادم الترحيل مهيأ": caps.relayConfigured,
        "بث المصنع متحقق الآن": false,
      },
    };
  }
  if (command.id === "live.invite") {
    const { siteLiveRouter } = await import("../routers/siteLive");
    const result = await siteLiveRouter
      .createCaller(ctx)
      .create({
        siteId: Number(v.siteId),
        name: v.name,
        source: v.source as "BROWSER_CAMERA" | "BROWSER_SCREEN",
        allowRecording: v.allowRecording === "true",
      });
    await readback(tenant, "site_live_links", result.id);
    return {
      status: "WAITING_USER",
      path: "/monitoring/connect",
      response:
        "أنشأت دعوة بث للموقع. افتحها على جهاز المصدر واسمح بالكاميرا؛ لم يبدأ البث بعد. الدعوة مؤقتة، وليست تفويضًا لكاميرات تطبيق آخر.",
      resourceId: result.id,
      liveId: result.id,
      invitePath: `/monitoring/connect?id=${result.id}#invite=${result.token}`,
      details: { "صلاحية الدعوة بالدقائق": result.expiresInMinutes },
    };
  }
  if (command.id.startsWith("capture.")) {
    const { smartCaptureRouter } = await import("../routers/smartCapture");
    const api = smartCaptureRouter.createCaller(ctx);
    if (command.id === "capture.status") {
      const result = await api.latest();
      return {
        status: "READ_ONLY",
        path: "/smart-capture",
        response: result
          ? `جولة ${result.title}: الاكتمال ${result.completionPercent}%. الحالة ${result.status}.`
          : "لا توجد جولة مسح مسجلة لهذه المؤسسة.",
        ...(result
          ? {
              resourceId: result.sessionId,
              details: {
                الاكتمال: result.completionPercent,
                الحالة: result.status,
              },
            }
          : {}),
      };
    }
    const readiness = await api.readiness();
    if (!readiness.storageConfigured)
      return {
        status: "BLOCKED",
        response:
          "لم أبدأ جمع الصور لأن تخزين المسح الآمن غير جاهز. يلزم إصلاح التخزين أولًا، ولن أدّعي اكتمال المسح.",
      };
    const result = await api.start({
      title: v.title,
      siteId: Number(v.siteId),
      targetType: v.targetType as
        "factory" | "warehouse" | "store" | "office" | "farm" | "site",
    });
    await readback(
      tenant,
      "smart_capture_sessions",
      result.sessionId,
      "session_id"
    );
    return {
      status: "WAITING_USER",
      response:
        "أنشأت جولة المسح وخطة التصوير وربطتها بالموقع. المتبقي صور الموقع الفعلية وإذن الكاميرا؛ لم أستنتج مقاسات أو أكمل تحليلًا دون صور.",
      resourceId: result.sessionId,
      path: `/smart-capture?sessionId=${result.sessionId}`,
      details: { "الصور المطلوبة": result.requiredCount, الاكتمال: 0 },
    };
  }
  const { accountingBaselineRouter } =
    await import("../routers/accountingBaseline");
  const api = accountingBaselineRouter.createCaller(ctx);
  if (command.id === "accounting.trial") {
    const result = await api.trialBalance({ asOf: v.asOf });
    return {
      status: "READ_ONLY",
      path: "/accounting/trial-balance",
      response: `استخرجت ميزان المراجعة من القيود المرحلة حتى ${result.asOf}. لم أرحّل قيدًا جديدًا. لا يثبت التوازن وحده اكتمال المحاسبة.`,
      details: {
        مدين: result.totals.debit,
        دائن: result.totals.credit,
        متوازن: result.balanced,
        الحسابات: result.accounts.length,
      },
    };
  }
  if (command.id === "accounting.income") {
    const result = await api.incomeStatement({
      dateFrom: v.dateFrom,
      dateTo: v.dateTo,
    });
    return {
      status: "READ_ONLY",
      path: "/accounting/reports",
      response: `استخرجت قائمة الدخل للفترة ${result.dateFrom} إلى ${result.dateTo} من القيود المرحلة فقط. لا تمثل النتيجة ربحًا تشغيليًا نهائيًا ما لم تكتمل القيود والتسويات.`,
      details: {
        "إيرادات مسجلة": result.revenue,
        "مصروفات مسجلة": result.expenses,
        "صافي القيود للفترة": result.netProfit,
        "بنود مستندة إلى قيود": result.lines.length,
      },
    };
  }
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "العملية ليست ضمن الأدوات المنفذة",
  });
}
