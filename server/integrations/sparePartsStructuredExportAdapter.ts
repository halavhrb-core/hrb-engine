import type { SparePartsSourceConnectorId } from './sparePartsSources';
import { getSparePartsSourceConnector } from './sparePartsSources';

export type SparePartCanonicalField =
  | 'sku'
  | 'name'
  | 'quantity'
  | 'barcode'
  | 'brand'
  | 'category'
  | 'costPrice'
  | 'sellPrice';

export type StructuredExportFormat = 'csv' | 'xlsx' | 'json' | 'xml' | 'read_only_db_view';

export interface SparePartsFieldMapping {
  sourceField: string;
  targetField: SparePartCanonicalField;
}

export interface StructuredSparePartsAdapterConfig {
  sourceSystem: Extract<SparePartsSourceConnectorId, 'new_point_2026' | 'aman_alshamel'>;
  sourceVersion: string;
  exportFormat: StructuredExportFormat;
  mappingRevision: string;
  externalIdSourceField: string;
  fieldMappings: readonly SparePartsFieldMapping[];
}

export interface IngestionCoreStageRecord {
  recordOrdinal: number;
  externalId: string;
  entityType: 'SPARE_PART';
  rawPayload: Record<string, unknown>;
  provenance: Record<string, unknown>;
}

const REQUIRED_TARGETS: readonly SparePartCanonicalField[] = ['sku', 'name', 'quantity'];
const ALLOWED_TARGETS = new Set<SparePartCanonicalField>([
  'sku',
  'name',
  'quantity',
  'barcode',
  'brand',
  'category',
  'costPrice',
  'sellPrice',
]);

function requireText(name: string, value: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${name} is required`);
  return normalized;
}

function validateConfig(config: StructuredSparePartsAdapterConfig): void {
  const connector = getSparePartsSourceConnector(config.sourceSystem);
  if (!connector || connector.domain !== 'business_system') {
    throw new Error('unsupported structured business source');
  }
  if (connector.customerDataAllowed || connector.writeBackEnabled) {
    throw new Error('source connector must remain fail-closed before customer connection approval');
  }

  requireText('sourceVersion', config.sourceVersion);
  requireText('mappingRevision', config.mappingRevision);
  requireText('externalIdSourceField', config.externalIdSourceField);

  if (!config.fieldMappings.length) throw new Error('fieldMappings are required');

  const sourceFields = new Set<string>();
  const targetFields = new Set<SparePartCanonicalField>();
  for (const mapping of config.fieldMappings) {
    const sourceField = requireText('sourceField', mapping.sourceField);
    if (!ALLOWED_TARGETS.has(mapping.targetField)) throw new Error(`unsupported target field:${mapping.targetField}`);
    if (sourceFields.has(sourceField)) throw new Error(`duplicate source field mapping:${sourceField}`);
    if (targetFields.has(mapping.targetField)) throw new Error(`duplicate target field mapping:${mapping.targetField}`);
    sourceFields.add(sourceField);
    targetFields.add(mapping.targetField);
  }

  for (const required of REQUIRED_TARGETS) {
    if (!targetFields.has(required)) throw new Error(`required canonical mapping missing:${required}`);
  }
}

function externalIdFor(row: Record<string, unknown>, sourceField: string): string {
  const value = row[sourceField];
  if (value === null || value === undefined) throw new Error(`external id missing:${sourceField}`);
  const externalId = String(value).trim();
  if (!externalId) throw new Error(`external id empty:${sourceField}`);
  if (externalId.length > 255) throw new Error('external id exceeds ingestion-core limit');
  return externalId;
}

export function prepareSparePartsStageRecords(
  config: StructuredSparePartsAdapterConfig,
  rows: readonly Record<string, unknown>[],
): IngestionCoreStageRecord[] {
  validateConfig(config);
  if (!rows.length) throw new Error('structured export contains no rows');
  if (rows.length > 1_000) throw new Error('structured export chunk exceeds ingestion-core stage limit');

  const externalIds = new Set<string>();

  return rows.map((row, index) => {
    const externalId = externalIdFor(row, config.externalIdSourceField);
    if (externalIds.has(externalId)) throw new Error(`duplicate external id in export chunk:${externalId}`);
    externalIds.add(externalId);

    const rawPayload: Record<string, unknown> = {};
    for (const mapping of config.fieldMappings) {
      rawPayload[mapping.targetField] = row[mapping.sourceField];
    }

    return {
      recordOrdinal: index + 1,
      externalId,
      entityType: 'SPARE_PART',
      rawPayload,
      provenance: {
        sourceSystem: config.sourceSystem,
        sourceVersion: config.sourceVersion,
        exportFormat: config.exportFormat,
        mappingRevision: config.mappingRevision,
        sourceExternalIdField: config.externalIdSourceField,
        sandboxOnly: true,
        customerDataAllowed: false,
        writeBackEnabled: false,
      },
    };
  });
}
