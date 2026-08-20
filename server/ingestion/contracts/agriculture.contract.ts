import type { SectorDataContract } from './types';

export const farmFieldContract: SectorDataContract = {
  sectorCode: 'AGRICULTURE',
  version: 1,
  entityType: 'FARM_FIELD',
  requiredFields: ['fieldCode', 'name'],
  mappingRules: [
    { entityType: 'FARM_FIELD', sourceField: 'fieldCode', targetField: 'fieldCode', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'FARM_FIELD', sourceField: 'name', targetField: 'name', transformCode: 'TRIM', isRequired: true },
    { entityType: 'FARM_FIELD', sourceField: 'region', targetField: 'region', transformCode: 'TRIM' },
    { entityType: 'FARM_FIELD', sourceField: 'areaHectares', targetField: 'areaHectares', transformCode: 'NUMBER' },
    { entityType: 'FARM_FIELD', sourceField: 'irrigationType', targetField: 'irrigationType', transformCode: 'UPPERCASE' },
  ],
  canonicalWrite: {
    targetEntityType: 'FARM_FIELD',
    table: 'farm_fields',
    columns: ['tenant_id', 'field_code', 'name', 'region', 'area_hectares', 'irrigation_type'],
  },
};

export const cropCycleContract: SectorDataContract = {
  sectorCode: 'AGRICULTURE',
  version: 1,
  entityType: 'CROP_CYCLE',
  requiredFields: ['cycleCode', 'fieldCode', 'cropType', 'cultivationMode'],
  mappingRules: [
    { entityType: 'CROP_CYCLE', sourceField: 'cycleCode', targetField: 'cycleCode', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'CROP_CYCLE', sourceField: 'fieldCode', targetField: 'fieldCode', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'CROP_CYCLE', sourceField: 'cropType', targetField: 'cropType', transformCode: 'TRIM', isRequired: true },
    { entityType: 'CROP_CYCLE', sourceField: 'cultivationMode', targetField: 'cultivationMode', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'CROP_CYCLE', sourceField: 'plantedAt', targetField: 'plantedAt', transformCode: 'TRIM' },
    { entityType: 'CROP_CYCLE', sourceField: 'expectedHarvestAt', targetField: 'expectedHarvestAt', transformCode: 'TRIM' },
  ],
  canonicalWrite: {
    targetEntityType: 'CROP_CYCLE',
    table: 'crop_cycles',
    columns: ['tenant_id', 'cycle_code', 'field_id', 'crop_type', 'cultivation_mode', 'planted_at', 'expected_harvest_at'],
  },
};
