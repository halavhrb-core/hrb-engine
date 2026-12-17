import type { ModuleCode } from "./enterprise-modules";

export type CommandField = {
  key: string;
  label: string;
  required?: boolean;
  type?: "text" | "number" | "date" | "select";
  options?: Array<{ value: string; label: string }>;
  reference?: "site" | "warehouse";
  min?: number;
  max?: number;
  integer?: boolean;
};
export type TenantCommand = {
  id: string;
  label: string;
  aliases: string[];
  module: ModuleCode;
  writes: boolean;
  fields: CommandField[];
};
const text = (key: string, label: string, required = true): CommandField => ({
  key,
  label,
  required,
});
const number = (
  key: string,
  label: string,
  required = true,
  min = 0,
  max = 100000000
): CommandField => ({ key, label, required, type: "number", min, max });
const choice = (
  key: string,
  label: string,
  entries: Record<string, string>
): CommandField => ({
  key,
  label,
  required: true,
  type: "select",
  options: Object.entries(entries).map(([value, label]) => ({ value, label })),
});
const site: CommandField = {
  key: "siteId",
  label: "الموقع",
  required: true,
  type: "select",
  reference: "site",
  integer: true,
  min: 1,
};
const warehouse: CommandField = {
  key: "warehouseId",
  label: "المستودع",
  required: true,
  type: "select",
  reference: "warehouse",
  integer: true,
  min: 1,
};
const date = (key: string, label: string): CommandField => ({
  key,
  label,
  required: true,
  type: "date",
});
export const TENANT_COMMANDS: TenantCommand[] = [
  {
    id: "inventory.list",
    label: "اعرض المخزون",
    aliases: ["اعرض المخزون", "افحص المخزون", "ابحث في المخزون"],
    module: "inventory",
    writes: false,
    fields: [text("search", "البحث", false)],
  },
  {
    id: "inventory.create",
    label: "أضف صنف",
    aliases: ["أضف صنف", "اضافة صنف", "سجل صنف", "أضف مخزون"],
    module: "inventory",
    writes: true,
    fields: [
      text("name", "الاسم"),
      text("sku", "الرمز"),
      warehouse,
      choice("unit", "الوحدة", {
        piece: "حبة",
        kg: "كيلوجرام",
        liter: "لتر",
        box: "كرتون",
        pack: "عبوة",
      }),
      number("quantity", "الكمية"),
      number("unitCost", "تكلفة الوحدة"),
      number("sellPrice", "سعر البيع"),
      number("vatRate", "نسبة الضريبة", true, 0, 100),
    ],
  },
  {
    id: "warehouse.create",
    label: "أنشئ مستودع",
    aliases: ["أنشئ مستودع", "أضف مستودع", "سجل مستودع"],
    module: "inventory",
    writes: true,
    fields: [
      text("name", "الاسم"),
      text("code", "الرمز"),
      site,
      text("address", "العنوان", false),
    ],
  },
  {
    id: "site.create",
    label: "أضف موقع",
    aliases: ["أضف موقع", "أنشئ موقع", "سجل موقع", "عرف الموقع", "عرّف الموقع"],
    module: "locations",
    writes: true,
    fields: [
      text("name", "الاسم"),
      text("code", "الرمز"),
      choice("type", "نوع الموقع", {
        factory: "مصنع",
        warehouse: "مستودع",
        store: "متجر",
        office: "مكتب",
        branch: "فرع",
      }),
      text("address", "العنوان", false),
      number("areaM2", "المساحة بالمتر المربع", false, 0.01),
    ],
  },
  {
    id: "device.register",
    label: "سجل جهاز",
    aliases: ["سجل جهاز", "أضف جهاز"],
    module: "monitoring",
    writes: true,
    fields: [
      text("name", "الاسم"),
      site,
      choice("deviceType", "نوع الجهاز", {
        DVR: "مسجل DVR",
        NVR: "مسجل NVR",
        IP_CAMERA: "كاميرا شبكة",
        ANALOG_CAMERA: "كاميرا تناظرية",
        SENSOR: "حساس",
        BARCODE_SCANNER: "قارئ باركود",
        COMPUTER: "كمبيوتر",
        PRINTER: "طابعة",
        POS: "نقطة بيع",
        IOT: "جهاز ذكي",
      }),
      text("manufacturer", "الشركة", false),
      text("model", "الموديل", false),
    ],
  },
  {
    id: "camera.inspect",
    label: "افحص الكاميرات",
    aliases: [
      "افحص الكاميرات",
      "اربط الكاميرات",
      "اربط كاميرات",
      "ربط الكاميرات",
      "لم يتم ربط الكاميرات",
    ],
    module: "monitoring",
    writes: false,
    fields: [],
  },
  {
    id: "live.invite",
    label: "اربط بث الهاتف",
    aliases: ["اربط بث الهاتف", "أنشئ دعوة بث", "انشئ دعوة ربط الهاتف"],
    module: "monitoring",
    writes: true,
    fields: [
      text("name", "الاسم"),
      site,
      choice("source", "مصدر البث", {
        BROWSER_CAMERA: "كاميرا الهاتف",
        BROWSER_SCREEN: "شاشة متصفح يدعم المشاركة",
      }),
      choice("allowRecording", "السماح بالتسجيل", { false: "لا", true: "نعم" }),
    ],
  },
  {
    id: "capture.start",
    label: "ابدأ المسح الذكي",
    aliases: ["ابدأ المسح الذكي", "ابدأ مسح الموقع", "جهز المسح الذكي"],
    module: "locations",
    writes: true,
    fields: [
      text("title", "عنوان الجولة"),
      site,
      choice("targetType", "نوع الموقع", {
        factory: "مصنع",
        warehouse: "مستودع",
        store: "متجر",
        office: "مكتب",
        farm: "مزرعة",
        site: "موقع",
      }),
    ],
  },
  {
    id: "capture.status",
    label: "اعرض حالة المسح",
    aliases: ["اعرض حالة المسح", "افحص المسح الذكي"],
    module: "locations",
    writes: false,
    fields: [],
  },
  {
    id: "accounting.trial",
    label: "اعرض ميزان المراجعة",
    aliases: ["اعرض ميزان المراجعة", "جهز ميزان المراجعة"],
    module: "accounting",
    writes: false,
    fields: [date("asOf", "حتى تاريخ")],
  },
  {
    id: "accounting.income",
    label: "اعرض قائمة الدخل",
    aliases: ["اعرض قائمة الدخل", "جهز قائمة الدخل"],
    module: "accounting",
    writes: false,
    fields: [date("dateFrom", "من تاريخ"), date("dateTo", "إلى تاريخ")],
  },
];
export function commandById(id: string) {
  return TENANT_COMMANDS.find(command => command.id === id);
}
export function normalizeCommandText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .trim()
    .toLowerCase();
}
export type CommandPlan = {
  id: string;
  values: Record<string, string>;
  requestId: string;
  issues: string[];
};
export type CommandReceipt = {
  actionId: string;
  commandId: string;
  status:
    | "EXECUTED"
    | "READ_ONLY"
    | "WAITING_USER"
    | "BLOCKED"
    | "PROCESSING"
    | "UNVERIFIED";
  response: string;
  resourceId?: string;
  path?: string;
  at: string;
  deduplicated?: boolean;
  details?: Record<string, string | number | boolean | null>;
  // Transient device grant is never included in persisted receipts or AI history.
  invitePath?: string;
  liveId?: string;
};
export type TenantCommandReply = {
  status: string;
  response: string;
  provider: string | null;
  correlationId: string | null;
  command?: CommandPlan;
  receipt?: CommandReceipt;
};
export function containsCommandSecret(text: string): boolean {
  return (
    /(?:password|api[_ -]?key|access[_ -]?token|client[_ -]?secret|كلمة\s*(?:ال)?مرور|رمز\s*(?:ال)?تحقق)\s*[:=]\s*\S+/i.test(
      text
    ) ||
    /\b(?:sk-[A-Za-z0-9_-]{12,}|[a-f0-9]{64})\b/i.test(text) ||
    /\bBearer\s+\S+/i.test(text) ||
    /-----BEGIN [A-Z0-9 ]+-----/.test(text)
  );
}
/** Only explicit, single allowlisted commands can authorize an operation. History is never authority. */
export function parseTenantCommand(message: string): {
  command: TenantCommand;
  values: Record<string, string>;
  issues: string[];
} | null {
  const parts = message
    .split(/[;؛|\n]+/)
    .map(x => x.trim())
    .filter(Boolean);
  const first = normalizeCommandText(parts[0] || "");
  let found: { command: TenantCommand; alias: string } | undefined;
  for (const command of TENANT_COMMANDS)
    for (const alias of command.aliases) {
      const normalized = normalizeCommandText(alias);
      if (
        first === normalized ||
        first.startsWith(normalized + " ") ||
        first.startsWith(normalized + ":")
      ) {
        if (
          !found ||
          normalized.length > normalizeCommandText(found.alias).length
        )
          found = { command, alias };
      }
    }
  if (!found) return null;
  const values: Record<string, string> = {};
  const issues: string[] = [];
  const suffix = (parts[0] || "")
    .slice(found.alias.length)
    .replace(/^\s*[:：]\s*/, "")
    .trim();
  if (suffix) {
    if (
      found.command.fields.some(f => f.key === "name") &&
      !/[:：]|(?:^|\s)(?:ثم|وعدل|واحذف|ونفذ)(?:\s|$)/.test(suffix)
    )
      values.name = suffix;
    else if (found.command.id === "inventory.list") values.search = suffix;
    else issues.push("اكتب طلبًا واحدًا في كل رسالة وحدد بياناته في البطاقة.");
  }
  for (const part of parts.slice(1)) {
    const colon = part.search(/[:：]/);
    if (colon < 1) {
      issues.push("استخدم اسم الحقل: القيمة، أو أكمل البطاقة.");
      continue;
    }
    const label = normalizeCommandText(part.slice(0, colon));
    const field = found.command.fields.find(
      f =>
        normalizeCommandText(f.label) === label ||
        normalizeCommandText(f.key) === label
    );
    if (!field) {
      issues.push("يوجد حقل غير مدعوم في هذا الطلب.");
      continue;
    }
    if (values[field.key] !== undefined) {
      issues.push("الحقل مكرر: " + field.label);
      continue;
    }
    values[field.key] = part.slice(colon + 1).trim();
  }
  return { command: found.command, values, issues };
}
export function validateCommandValues(
  command: TenantCommand,
  values: Record<string, string>
): { values: Record<string, string>; issues: string[] } {
  const normalized: Record<string, string> = {};
  const issues: string[] = [];
  if (
    Object.keys(values).some(
      key => !command.fields.some(field => field.key === key)
    )
  )
    issues.push("لا يسمح بإضافة حقول خارج العملية المحددة.");
  for (const field of command.fields) {
    let value = String(values[field.key] ?? "").trim();
    if (!value) {
      if (field.required) issues.push(field.label);
      continue;
    }
    if (value.length > 500) {
      issues.push(field.label + ": النص طويل");
      continue;
    }
    if (field.options) {
      const option = field.options.find(
        o =>
          o.value === value ||
          normalizeCommandText(o.label) === normalizeCommandText(value)
      );
      if (!option) {
        issues.push(field.label + ": اختر قيمة من القائمة");
        continue;
      }
      value = option.value;
    }
    if (field.type === "number" || field.reference) {
      value = normalizeCommandText(value).replace(/٫/g, ".");
      const n = Number(value);
      if (
        !/^\d+(?:\.\d+)?$/.test(value) ||
        !Number.isFinite(n) ||
        (field.integer && !Number.isSafeInteger(n)) ||
        n < (field.min ?? 0) ||
        n > (field.max ?? 100000000)
      ) {
        issues.push(field.label + ": رقم غير صالح");
        continue;
      }
      value = String(n);
    }
    if (field.type === "date") {
      value = normalizeCommandText(value);
      const parsed = new Date(value + "T00:00:00Z");
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== value
      ) {
        issues.push(field.label + ": تاريخ غير صالح");
        continue;
      }
    }
    normalized[field.key] = value;
  }
  if (Object.values(values).some(containsCommandSecret))
    issues.push("لا تُدخل كلمات مرور أو رموز تحقق في المحادثة.");
  return { values: normalized, issues };
}
