export const ASSET_STATUSES = ["ACTIVE", "IDLE", "MAINTENANCE", "RETIRED"] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const OPERATIONAL_ASSET_FIXTURE = "fixtures/operational-assets-147.csv";
export const OPERATIONAL_ASSET_COUNT = 147;

const STATUS_ALIASES: Record<string, AssetStatus> = {
  ACTIVE: "ACTIVE",
  IDLE: "IDLE",
  MAINTENANCE: "MAINTENANCE",
  RETIRED: "RETIRED",
  نشط: "ACTIVE",
  متوقف: "IDLE",
  صيانة: "MAINTENANCE",
  متقاعد: "RETIRED",
};

const HEADER_ALIASES: Record<string, keyof AssetCsvRow> = {
  رقم: "assetNumber",
  number: "assetNumber",
  asset_number: "assetNumber",
  نوع: "assetType",
  type: "assetType",
  asset_type: "assetType",
  لوحة: "plate",
  plate: "plate",
  حالة: "status",
  status: "status",
  موقع: "location",
  location: "location",
};

export interface AssetCsvRow {
  assetNumber: string;
  assetType: string;
  plate: string | null;
  status: AssetStatus;
  location: string;
}

export class AssetCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssetCsvError";
  }
}

export function normalizeAssetNumber(value: string): string {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

export function normalizePlate(value: string): string {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

export function canReadAssets(role: string, permissions: readonly string[]): boolean {
  return role === "admin" || permissions.includes("locations");
}

export function canWriteAssets(role: string): boolean {
  return role === "admin";
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (char === "," && !quoted) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (quoted) throw new AssetCsvError("صف CSV غير مغلق");
  cells.push(current.trim());
  return cells;
}

export function parseAssetCsv(text: string): AssetCsvRow[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) throw new AssetCsvError("ملف الأصول فارغ");
  const headers = splitCsvLine(lines[0]).map(header => HEADER_ALIASES[header.trim().toLowerCase()] ?? HEADER_ALIASES[header.trim()]);
  for (const required of ["assetNumber", "assetType", "plate", "status", "location"] as const) {
    if (!headers.includes(required)) throw new AssetCsvError("أعمدة الملف يجب أن تكون رقم ونوع ولوحة وحالة وموقع");
  }
  return lines.slice(1).map((line, index) => {
    const cells = splitCsvLine(line);
    const raw: Record<string, string> = {};
    headers.forEach((header, cell) => {
      if (header) raw[header] = cells[cell] ?? "";
    });
    const assetNumber = normalizeAssetNumber(raw.assetNumber ?? "");
    const assetType = (raw.assetType ?? "").trim();
    const plateText = (raw.plate ?? "").trim();
    const location = (raw.location ?? "").trim();
    const status = STATUS_ALIASES[(raw.status ?? "").trim()] ?? STATUS_ALIASES[(raw.status ?? "").trim().toUpperCase()];
    const rowNumber = index + 2;
    if (!assetNumber || assetNumber.length > 64) throw new AssetCsvError(`رقم الأصل غير صالح في الصف ${rowNumber}`);
    if (!assetType || assetType.length > 64) throw new AssetCsvError(`نوع الأصل غير صالح في الصف ${rowNumber}`);
    if (plateText.length > 40) throw new AssetCsvError(`اللوحة أطول من المسموح في الصف ${rowNumber}`);
    if (!location || location.length > 180) throw new AssetCsvError(`الموقع غير صالح في الصف ${rowNumber}`);
    if (!status) throw new AssetCsvError(`حالة الأصل غير معروفة في الصف ${rowNumber}`);
    return { assetNumber, assetType, plate: plateText ? normalizePlate(plateText) : null, status, location };
  });
}

export interface AssetImportRejection {
  row: number;
  assetNumber: string;
  reason: "DUPLICATE_NUMBER" | "DUPLICATE_PLATE";
}

export function planAssetImport(
  existing: { numbers: ReadonlySet<string>; plates: ReadonlySet<string> },
  rows: readonly AssetCsvRow[],
): { accepted: AssetCsvRow[]; rejected: AssetImportRejection[] } {
  const seenNumbers = new Set(existing.numbers);
  const seenPlates = new Set(existing.plates);
  const accepted: AssetCsvRow[] = [];
  const rejected: AssetImportRejection[] = [];
  rows.forEach((row, index) => {
    if (seenNumbers.has(row.assetNumber)) {
      rejected.push({ row: index + 2, assetNumber: row.assetNumber, reason: "DUPLICATE_NUMBER" });
      return;
    }
    if (row.plate && seenPlates.has(row.plate)) {
      rejected.push({ row: index + 2, assetNumber: row.assetNumber, reason: "DUPLICATE_PLATE" });
      return;
    }
    seenNumbers.add(row.assetNumber);
    if (row.plate) seenPlates.add(row.plate);
    accepted.push(row);
  });
  return { accepted, rejected };
}
