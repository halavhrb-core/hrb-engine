import type { SyntheticFixture, SyntheticStageRecord } from './types';

export function createSparePartsSynthetic(count = 10_000): SyntheticFixture {
  const records: SyntheticStageRecord[] = [];
  for (let index = 1; index <= count; index += 1) {
    const sku = `SP-SYN-${String(index).padStart(6, '0')}`;
    records.push({
      recordOrdinal: index,
      externalId: sku,
      entityType: 'SPARE_PART',
      rawPayload: {
        sku,
        name: `قطعة اختبار ${index}`,
        quantity: index % 250,
        barcode: `628${String(index).padStart(10, '0')}`,
        brand: `BRAND-${index % 20}`,
        category: `CAT-${index % 12}`,
        costPrice: Number((10 + index / 100).toFixed(2)),
        sellPrice: Number((15 + index / 100).toFixed(2)),
      },
      provenance: { fixture: true, generator: 'spare-parts.synthetic.v1', case: 'VALID' },
    });
  }
  return {
    records,
    duplicateCases: [{ ...records[0]!, recordOrdinal: count + 1, provenance: { fixture: true, generator: 'spare-parts.synthetic.v1', case: 'DUPLICATE' } }],
    invalidCases: [{ recordOrdinal: count + 2, externalId: 'SP-SYN-INVALID', entityType: 'SPARE_PART', rawPayload: { sku: '', name: '', quantity: -1 }, provenance: { fixture: true, generator: 'spare-parts.synthetic.v1', case: 'INVALID' } }],
  };
}
