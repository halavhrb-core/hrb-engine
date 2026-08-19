import type { SectorDataContract } from './types';

export const sparePartsContract: SectorDataContract = {
  sectorCode: 'SPARE_PARTS',
  version: 1,
  entityType: 'SPARE_PART',
  requiredFields: ['sku', 'name', 'quantity'],
  mappingRules: [
    { entityType: 'SPARE_PART', sourceField: 'sku', targetField: 'sku', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'SPARE_PART', sourceField: 'name', targetField: 'name', transformCode: 'TRIM', isRequired: true },
    { entityType: 'SPARE_PART', sourceField: 'quantity', targetField: 'quantity', transformCode: 'NUMBER', isRequired: true },
    { entityType: 'SPARE_PART', sourceField: 'barcode', targetField: 'barcode', transformCode: 'TRIM' },
    { entityType: 'SPARE_PART', sourceField: 'brand', targetField: 'brand', transformCode: 'TRIM' },
    { entityType: 'SPARE_PART', sourceField: 'category', targetField: 'category', transformCode: 'TRIM' },
    { entityType: 'SPARE_PART', sourceField: 'costPrice', targetField: 'costPrice', transformCode: 'NUMBER' },
    { entityType: 'SPARE_PART', sourceField: 'sellPrice', targetField: 'sellPrice', transformCode: 'NUMBER' },
  ],
  canonicalWrite: {
    targetEntityType: 'SPARE_PART',
    table: 'spare_parts',
    columns: ['sku', 'name', 'quantity', 'barcode', 'brand', 'category', 'costPrice', 'sellPrice'],
  },
};
