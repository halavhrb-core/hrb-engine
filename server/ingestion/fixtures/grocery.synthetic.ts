import type { SyntheticFixture, SyntheticStageRecord } from './types';

export function createGrocerySynthetic(count = 10_000): SyntheticFixture {
  const records: SyntheticStageRecord[] = [];
  for (let index = 1; index <= count; index += 1) {
    const barcode = `629${String(index).padStart(10, '0')}`;
    records.push({
      recordOrdinal: index,
      externalId: `GR-SYN-${String(index).padStart(6, '0')}`,
      entityType: 'GROCERY_ITEM',
      rawPayload: {
        barcode,
        name: `منتج سوبرماركت اختباري ${index}`,
        quantity: index % 300,
        unit: index % 3 === 0 ? 'kg' : index % 3 === 1 ? 'piece' : 'liter',
        category: `GROCERY-CAT-${index % 18}`,
        batchNumber: `LOT-${2026 + (index % 2)}-${String(index).padStart(6, '0')}`,
        expiryDate: `202${7 + (index % 2)}-${String((index % 12) + 1).padStart(2, '0')}-28`,
        costPrice: Number((2 + index / 1000).toFixed(2)),
        sellPrice: Number((3 + index / 1000).toFixed(2)),
      },
      provenance: { fixture: true, generator: 'grocery.synthetic.v1', case: 'VALID' },
    });
  }
  return {
    records,
    duplicateCases: [{ ...records[0]!, recordOrdinal: count + 1, provenance: { fixture: true, generator: 'grocery.synthetic.v1', case: 'DUPLICATE' } }],
    invalidCases: [{ recordOrdinal: count + 2, externalId: 'GR-SYN-INVALID', entityType: 'GROCERY_ITEM', rawPayload: { barcode: '', name: '', quantity: -3, expiryDate: 'not-a-date' }, provenance: { fixture: true, generator: 'grocery.synthetic.v1', case: 'INVALID' } }],
  };
}
