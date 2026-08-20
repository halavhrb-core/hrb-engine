import type { SectorDataContract } from './types';

export const manufacturingProductContract: SectorDataContract = {
  sectorCode: 'MANUFACTURING',
  version: 1,
  entityType: 'MANUFACTURING_PRODUCT',
  requiredFields: ['sku', 'name'],
  mappingRules: [
    { entityType: 'MANUFACTURING_PRODUCT', sourceField: 'sku', targetField: 'sku', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'MANUFACTURING_PRODUCT', sourceField: 'name', targetField: 'name', transformCode: 'TRIM', isRequired: true },
    { entityType: 'MANUFACTURING_PRODUCT', sourceField: 'category', targetField: 'category', transformCode: 'TRIM' },
    { entityType: 'MANUFACTURING_PRODUCT', sourceField: 'unit', targetField: 'unit', transformCode: 'LOWERCASE' },
  ],
  canonicalWrite: {
    targetEntityType: 'MANUFACTURING_PRODUCT',
    table: 'manufacturing_products',
    columns: ['tenant_id', 'sku', 'name', 'category', 'unit'],
  },
};

export const productionBatchContract: SectorDataContract = {
  sectorCode: 'MANUFACTURING',
  version: 1,
  entityType: 'PRODUCTION_BATCH',
  requiredFields: ['batchCode', 'productSku'],
  mappingRules: [
    { entityType: 'PRODUCTION_BATCH', sourceField: 'batchCode', targetField: 'batchCode', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'PRODUCTION_BATCH', sourceField: 'productSku', targetField: 'productSku', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'PRODUCTION_BATCH', sourceField: 'plannedQuantity', targetField: 'plannedQuantity', transformCode: 'NUMBER' },
    { entityType: 'PRODUCTION_BATCH', sourceField: 'producedQuantity', targetField: 'producedQuantity', transformCode: 'NUMBER' },
    { entityType: 'PRODUCTION_BATCH', sourceField: 'status', targetField: 'status', transformCode: 'UPPERCASE' },
  ],
  canonicalWrite: {
    targetEntityType: 'PRODUCTION_BATCH',
    table: 'production_batches',
    columns: ['tenant_id', 'batch_code', 'product_id', 'planned_quantity', 'produced_quantity', 'status'],
  },
};
