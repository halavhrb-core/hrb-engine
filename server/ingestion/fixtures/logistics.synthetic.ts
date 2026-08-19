import type { SyntheticFixture, SyntheticStageRecord } from './types';

export function createLogisticsSynthetic(count = 5_000): SyntheticFixture {
  const records: SyntheticStageRecord[] = [];
  for (let index = 1; index <= count; index += 1) {
    const trackingNumber = `LG-SYN-${String(index).padStart(7, '0')}`;
    records.push({
      recordOrdinal: index,
      externalId: trackingNumber,
      entityType: 'SHIPMENT',
      rawPayload: {
        trackingNumber,
        originCity: index % 2 ? 'الرياض' : 'جدة',
        destinationCity: index % 2 ? 'جدة' : 'الدمام',
        cargoType: index % 3 ? 'general' : 'temperature_controlled',
        cargoDescription: `شحنة اصطناعية ${index}`,
        weight: Number((50 + index / 10).toFixed(2)),
        value: Number((1000 + index * 20).toFixed(2)),
        piecesCount: (index % 12) + 1,
        // Model-only until the missing trip_events and delivery_evidence schemas
        // are introduced; the core does not write these to operations yet.
        tripEvents: [{ event: 'CREATED', at: `2026-08-${String((index % 28) + 1).padStart(2, '0')}T08:00:00Z` }],
        deliveryEvidence: { synthetic: true, reference: `POD-SYN-${index}` },
      },
      provenance: { fixture: true, generator: 'logistics.synthetic.v1', case: 'VALID' },
    });
  }
  return {
    records,
    duplicateCases: [{ ...records[0]!, recordOrdinal: count + 1, provenance: { fixture: true, generator: 'logistics.synthetic.v1', case: 'DUPLICATE' } }],
    invalidCases: [{ recordOrdinal: count + 2, externalId: 'LG-SYN-INVALID', entityType: 'SHIPMENT', rawPayload: { trackingNumber: '', originCity: '', destinationCity: '', weight: -1 }, provenance: { fixture: true, generator: 'logistics.synthetic.v1', case: 'INVALID' } }],
  };
}
