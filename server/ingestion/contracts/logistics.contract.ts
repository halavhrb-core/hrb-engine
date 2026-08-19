import type { SectorDataContract } from './types';

export const logisticsContract: SectorDataContract = {
  sectorCode: 'LOGISTICS',
  version: 1,
  entityType: 'SHIPMENT',
  requiredFields: ['trackingNumber', 'originCity', 'destinationCity'],
  mappingRules: [
    { entityType: 'SHIPMENT', sourceField: 'trackingNumber', targetField: 'trackingNumber', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'SHIPMENT', sourceField: 'originCity', targetField: 'originCity', transformCode: 'TRIM', isRequired: true },
    { entityType: 'SHIPMENT', sourceField: 'destinationCity', targetField: 'destinationCity', transformCode: 'TRIM', isRequired: true },
    { entityType: 'SHIPMENT', sourceField: 'cargoType', targetField: 'cargoType', transformCode: 'TRIM' },
    { entityType: 'SHIPMENT', sourceField: 'cargoDescription', targetField: 'cargoDescription', transformCode: 'TRIM' },
    { entityType: 'SHIPMENT', sourceField: 'weight', targetField: 'weight', transformCode: 'NUMBER' },
    { entityType: 'SHIPMENT', sourceField: 'value', targetField: 'value', transformCode: 'NUMBER' },
    { entityType: 'SHIPMENT', sourceField: 'piecesCount', targetField: 'piecesCount', transformCode: 'NUMBER' },
  ],
  canonicalWrite: {
    targetEntityType: 'SHIPMENT',
    table: 'shipments',
    columns: ['trackingNumber', 'originCity', 'destinationCity', 'cargoType', 'cargoDescription', 'weight', 'value', 'piecesCount'],
  },
};

export const tripEventContract: SectorDataContract = {
  sectorCode: 'LOGISTICS', version: 1, entityType: 'TRIP_EVENT',
  requiredFields: ['eventType', 'occurredAt'],
  mappingRules: [
    { entityType: 'TRIP_EVENT', sourceField: 'eventType', targetField: 'eventType', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'TRIP_EVENT', sourceField: 'occurredAt', targetField: 'occurredAt', transformCode: 'NUMBER', isRequired: true },
    { entityType: 'TRIP_EVENT', sourceField: 'eventCode', targetField: 'eventCode', transformCode: 'TRIM' },
    { entityType: 'TRIP_EVENT', sourceField: 'shipmentId', targetField: 'shipmentId', transformCode: 'NUMBER' },
    { entityType: 'TRIP_EVENT', sourceField: 'tripId', targetField: 'tripId', transformCode: 'NUMBER' },
  ],
  canonicalWrite: { targetEntityType: 'TRIP_EVENT', table: 'trip_events', columns: ['eventType', 'occurredAt', 'eventCode', 'shipmentId', 'tripId'] },
};

export const coldChainProfileContract: SectorDataContract = {
  sectorCode: 'LOGISTICS', version: 1, entityType: 'COLD_CHAIN_PROFILE',
  requiredFields: ['shipmentId'],
  mappingRules: [
    { entityType: 'COLD_CHAIN_PROFILE', sourceField: 'shipmentId', targetField: 'shipmentId', transformCode: 'NUMBER', isRequired: true },
    { entityType: 'COLD_CHAIN_PROFILE', sourceField: 'minTemperatureC', targetField: 'minTemperatureC', transformCode: 'NUMBER' },
    { entityType: 'COLD_CHAIN_PROFILE', sourceField: 'maxTemperatureC', targetField: 'maxTemperatureC', transformCode: 'NUMBER' },
    { entityType: 'COLD_CHAIN_PROFILE', sourceField: 'sensorReference', targetField: 'sensorReference', transformCode: 'TRIM' },
  ],
  canonicalWrite: { targetEntityType: 'COLD_CHAIN_PROFILE', table: 'cold_chain_profiles', columns: ['shipmentId', 'minTemperatureC', 'maxTemperatureC', 'sensorReference'] },
};

export const deliveryEvidenceContract: SectorDataContract = {
  sectorCode: 'LOGISTICS', version: 1, entityType: 'DELIVERY_EVIDENCE',
  requiredFields: ['shipmentId', 'evidenceType', 'evidenceReference', 'capturedAt'],
  mappingRules: [
    { entityType: 'DELIVERY_EVIDENCE', sourceField: 'shipmentId', targetField: 'shipmentId', transformCode: 'NUMBER', isRequired: true },
    { entityType: 'DELIVERY_EVIDENCE', sourceField: 'evidenceType', targetField: 'evidenceType', transformCode: 'UPPERCASE', isRequired: true },
    { entityType: 'DELIVERY_EVIDENCE', sourceField: 'evidenceReference', targetField: 'evidenceReference', transformCode: 'TRIM', isRequired: true },
    { entityType: 'DELIVERY_EVIDENCE', sourceField: 'capturedAt', targetField: 'capturedAt', transformCode: 'NUMBER', isRequired: true },
  ],
  canonicalWrite: { targetEntityType: 'DELIVERY_EVIDENCE', table: 'delivery_evidence', columns: ['shipmentId', 'evidenceType', 'evidenceReference', 'capturedAt'] },
};
