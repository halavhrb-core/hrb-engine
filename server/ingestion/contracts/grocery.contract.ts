import type { SectorDataContract } from './types';

export const groceryContract: SectorDataContract = {
  sectorCode: 'GROCERY',
  version: 1,
  entityType: 'GROCERY_ITEM',
  requiredFields: ['barcode', 'name', 'quantity'],
  mappingRules: [
    { entityType: 'GROCERY_ITEM', sourceField: 'barcode', targetField: 'barcode', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'GROCERY_ITEM', sourceField: 'name', targetField: 'name', transformCode: 'TRIM', isRequired: true },
    { entityType: 'GROCERY_ITEM', sourceField: 'quantity', targetField: 'quantity', transformCode: 'NUMBER', isRequired: true },
    { entityType: 'GROCERY_ITEM', sourceField: 'unit', targetField: 'unit', transformCode: 'LOWERCASE' },
    { entityType: 'GROCERY_ITEM', sourceField: 'category', targetField: 'category', transformCode: 'TRIM' },
    { entityType: 'GROCERY_ITEM', sourceField: 'batchNumber', targetField: 'batchNumber', transformCode: 'TRIM' },
    { entityType: 'GROCERY_ITEM', sourceField: 'expiryDate', targetField: 'expiryDate', transformCode: 'TRIM' },
    { entityType: 'GROCERY_ITEM', sourceField: 'costPrice', targetField: 'costPrice', transformCode: 'NUMBER' },
    { entityType: 'GROCERY_ITEM', sourceField: 'sellPrice', targetField: 'sellPrice', transformCode: 'NUMBER' },
  ],
  canonicalWrite: {
    targetEntityType: 'GROCERY_ITEM',
    table: 'grocery_items',
    columns: ['barcode', 'name', 'quantity', 'unit', 'category', 'batchNumber', 'expiryDate', 'costPrice', 'sellPrice'],
  },
};

export const groceryPaymentContract: SectorDataContract = {
  sectorCode: 'GROCERY', version: 1, entityType: 'PAYMENT',
  requiredFields: ['externalId', 'amount', 'paymentMethod'],
  mappingRules: [
    { entityType: 'PAYMENT', sourceField: 'externalId', targetField: 'externalId', transformCode: 'TRIM', isRequired: true },
    { entityType: 'PAYMENT', sourceField: 'amount', targetField: 'amount', transformCode: 'NUMBER', isRequired: true },
    { entityType: 'PAYMENT', sourceField: 'paymentMethod', targetField: 'paymentMethod', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'PAYMENT', sourceField: 'paymentStatus', targetField: 'paymentStatus', transformCode: 'UPPERCASE' },
    { entityType: 'PAYMENT', sourceField: 'referenceNumber', targetField: 'referenceNumber', transformCode: 'TRIM' },
    { entityType: 'PAYMENT', sourceField: 'paidAt', targetField: 'paidAt', transformCode: 'NUMBER' },
  ],
  canonicalWrite: { targetEntityType: 'PAYMENT', table: 'payments', columns: ['externalId', 'amount', 'paymentMethod', 'paymentStatus', 'referenceNumber', 'paidAt'] },
};
