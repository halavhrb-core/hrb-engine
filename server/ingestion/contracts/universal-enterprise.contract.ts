import type { SectorDataContract } from './types';

export const UNIVERSAL_ENTERPRISE_ENTITY_TYPES = [
  'BUSINESS',
  'BRANCH',
  'LICENSE',
  'USER',
  'EMPLOYEE',
  'EMPLOYEE_CREDENTIAL',
  'CUSTOMER',
  'SUPPLIER',
  'ACCOUNT',
  'JOURNAL',
  'INVOICE',
  'PAYMENT',
  'WAREHOUSE',
  'INVENTORY_ITEM',
  'STOCK_MOVEMENT',
  'POS_DEVICE',
  'CASHIER_SHIFT',
  'CAMERA',
  'CAMERA_EVENT',
  'GPS_DEVICE',
  'VEHICLE',
  'DOCUMENT',
  'COMPLIANCE_CREDENTIAL',
] as const;

export type UniversalEnterpriseEntityType = (typeof UNIVERSAL_ENTERPRISE_ENTITY_TYPES)[number];

type Definition = Readonly<{
  entityType: UniversalEnterpriseEntityType;
  requiredFields: readonly string[];
}>;

const definitions: readonly Definition[] = [
  { entityType: 'BUSINESS', requiredFields: ['legalName'] },
  { entityType: 'BRANCH', requiredFields: ['name'] },
  { entityType: 'LICENSE', requiredFields: ['credentialType'] },
  { entityType: 'USER', requiredFields: ['externalId'] },
  { entityType: 'EMPLOYEE', requiredFields: ['externalId', 'name'] },
  { entityType: 'EMPLOYEE_CREDENTIAL', requiredFields: ['employeeExternalId', 'credentialType'] },
  { entityType: 'CUSTOMER', requiredFields: ['externalId', 'name'] },
  { entityType: 'SUPPLIER', requiredFields: ['externalId', 'name'] },
  { entityType: 'ACCOUNT', requiredFields: ['externalId', 'name'] },
  { entityType: 'JOURNAL', requiredFields: ['externalId', 'date'] },
  { entityType: 'INVOICE', requiredFields: ['externalId'] },
  { entityType: 'PAYMENT', requiredFields: ['externalId'] },
  { entityType: 'WAREHOUSE', requiredFields: ['name'] },
  { entityType: 'INVENTORY_ITEM', requiredFields: ['externalId', 'name'] },
  { entityType: 'STOCK_MOVEMENT', requiredFields: ['externalId', 'movementType'] },
  { entityType: 'POS_DEVICE', requiredFields: ['externalId'] },
  { entityType: 'CASHIER_SHIFT', requiredFields: ['externalId'] },
  { entityType: 'CAMERA', requiredFields: ['externalId'] },
  { entityType: 'CAMERA_EVENT', requiredFields: ['externalId', 'occurredAt'] },
  { entityType: 'GPS_DEVICE', requiredFields: ['externalId'] },
  { entityType: 'VEHICLE', requiredFields: ['externalId'] },
  { entityType: 'DOCUMENT', requiredFields: ['externalId', 'documentType'] },
  { entityType: 'COMPLIANCE_CREDENTIAL', requiredFields: ['externalId', 'credentialType'] },
];

/**
 * Every requested enterprise entity can use the canonical raw/staging/mapping/
 * validation/dry-run/reconciliation pipeline. `staging_only` explicitly prevents
 * an unsafe generic write; an entity is promoted only after a tenant-safe
 * allowlisted writer and its own tests are added.
 */
export const universalEnterpriseContracts: readonly SectorDataContract[] = definitions.map((definition) => ({
  sectorCode: 'UNIVERSAL_ENTERPRISE',
  version: 1,
  entityType: definition.entityType,
  requiredFields: definition.requiredFields,
  mappingRules: definition.requiredFields.map((field) => ({
    entityType: definition.entityType,
    sourceField: field,
    targetField: field,
    transformCode: 'TRIM',
    isRequired: true,
  })),
  canonicalWrite: {
    targetEntityType: definition.entityType,
    table: 'staging_only',
    columns: [],
  },
}));
