import { describe, expect, it } from 'vitest';
import { createGrocerySynthetic, createLogisticsSynthetic, createSparePartsSynthetic } from './index';

describe('sector synthetic fixtures', () => {
  it('produces the agreed volume and separate anomaly cases without client data', () => {
    const spare = createSparePartsSynthetic();
    const grocery = createGrocerySynthetic();
    const logistics = createLogisticsSynthetic();
    expect(spare.records).toHaveLength(10_000);
    expect(grocery.records).toHaveLength(10_000);
    expect(logistics.records).toHaveLength(5_000);
    for (const fixture of [spare, grocery, logistics]) {
      expect(fixture.duplicateCases).toHaveLength(1);
      expect(fixture.invalidCases).toHaveLength(1);
      expect(fixture.records.every(record => record.provenance.fixture)).toBe(true);
      expect(new Set(fixture.records.map(record => record.externalId)).size).toBe(fixture.records.length);
    }
  });
});
