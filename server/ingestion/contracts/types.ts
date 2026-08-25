export type SectorCode =
  | 'SPARE_PARTS'
  | 'GROCERY'
  | 'LOGISTICS'
  | 'MANUFACTURING'
  | 'AGRICULTURE'
  | 'UNIVERSAL_ENTERPRISE';

export type MappingRuleTemplate = {
  entityType: string;
  sourceField: string;
  targetField: string;
  transformCode?: 'IDENTITY' | 'TRIM' | 'UPPERCASE' | 'LOWERCASE' | 'NUMBER';
  isRequired?: boolean;
};

export type CanonicalWrite = {
  targetEntityType: string;
  table:
    | 'spare_parts'
    | 'grocery_items'
    | 'shipments'
    | 'trip_events'
    | 'cold_chain_profiles'
    | 'delivery_evidence'
    | 'payments'
    | 'manufacturing_products'
    | 'production_batches'
    | 'farm_fields'
    | 'crop_cycles'
    /** Registry/mapping is available, but no generic SQL write is authorised. */
    | 'staging_only';
  // Allowlisted columns only. No dynamic table or arbitrary payload key reaches SQL.
  columns: readonly string[];
};

export type SectorDataContract = {
  sectorCode: SectorCode;
  version: 1;
  entityType: string;
  requiredFields: readonly string[];
  mappingRules: readonly MappingRuleTemplate[];
  canonicalWrite: CanonicalWrite;
};

export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`REQUIRED_${field}`);
  return value.trim();
}

export function requireNonNegativeInteger(value: unknown, field: string): number {
  const numberValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(numberValue) || numberValue < 0) throw new Error(`INVALID_${field}`);
  return numberValue;
}

export function optionalNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const numberValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numberValue) || numberValue < 0) throw new Error(`INVALID_${field}`);
  return numberValue;
}

export function optionalFiniteNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const numberValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numberValue)) throw new Error(`INVALID_${field}`);
  return numberValue;
}
