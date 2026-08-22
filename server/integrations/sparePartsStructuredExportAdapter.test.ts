import { describe, expect, it } from 'vitest';
import { prepareSparePartsStageRecords } from './sparePartsStructuredExportAdapter';

const config = {
  sourceSystem: 'new_point_2026' as const,
  sourceVersion: 'V6.210-test',
  exportFormat: 'csv' as const,
  mappingRevision: 'new-point-discovery-v1',
  externalIdSourceField: 'source_id',
  fieldMappings: [
    { sourceField: 'part_code', targetField: 'sku' as const },
    { sourceField: 'description', targetField: 'name' as const },
    { sourceField: 'on_hand', targetField: 'quantity' as const },
    { sourceField: 'barcode_value', targetField: 'barcode' as const },
    { sourceField: 'cost_value', targetField: 'costPrice' as const },
    { sourceField: 'sale_value', targetField: 'sellPrice' as const },
  ],
};

describe('structured spare-parts export adapter', () => {
  it('maps an explicitly described source export into the existing ingestion-core stage shape', () => {
    const records = prepareSparePartsStageRecords(config, [
      {
        source_id: 'row-001',
        part_code: 'sp-001',
        description: 'Synthetic Oil Filter',
        on_hand: 12,
        barcode_value: '6280000001001',
        cost_value: 20,
        sale_value: 30,
      },
    ]);

    expect(records).toEqual([
      {
        recordOrdinal: 1,
        externalId: 'row-001',
        entityType: 'SPARE_PART',
        rawPayload: {
          sku: 'sp-001',
          name: 'Synthetic Oil Filter',
          quantity: 12,
          barcode: '6280000001001',
          costPrice: 20,
          sellPrice: 30,
        },
        provenance: {
          sourceSystem: 'new_point_2026',
          sourceVersion: 'V6.210-test',
          exportFormat: 'csv',
          mappingRevision: 'new-point-discovery-v1',
          sourceExternalIdField: 'source_id',
          sandboxOnly: true,
          customerDataAllowed: false,
          writeBackEnabled: false,
        },
      },
    ]);
  });

  it('does not guess missing required mappings', () => {
    expect(() =>
      prepareSparePartsStageRecords(
        {
          ...config,
          fieldMappings: config.fieldMappings.filter(mapping => mapping.targetField !== 'quantity'),
        },
        [{ source_id: 'row-001' }],
      ),
    ).toThrow('required canonical mapping missing:quantity');
  });

  it('requires a stable source external id and rejects duplicates in one chunk', () => {
    expect(() => prepareSparePartsStageRecords(config, [{ part_code: 'sp-001' }])).toThrow(
      'external id missing:source_id',
    );

    expect(() =>
      prepareSparePartsStageRecords(config, [
        { source_id: 'same', part_code: 'a', description: 'A', on_hand: 1 },
        { source_id: 'same', part_code: 'b', description: 'B', on_hand: 2 },
      ]),
    ).toThrow('duplicate external id in export chunk:same');
  });

  it('enforces the ingestion-core 1000-record staging chunk boundary', () => {
    const rows = Array.from({ length: 1001 }, (_, index) => ({
      source_id: `row-${index}`,
      part_code: `sp-${index}`,
      description: `Synthetic ${index}`,
      on_hand: index,
    }));
    expect(() => prepareSparePartsStageRecords(config, rows)).toThrow(
      'structured export chunk exceeds ingestion-core stage limit',
    );
  });

  it('supports Aman/AlShamel only through the same explicit mapping contract', () => {
    const records = prepareSparePartsStageRecords(
      {
        ...config,
        sourceSystem: 'aman_alshamel',
        sourceVersion: 'test-edition',
        mappingRevision: 'aman-discovery-v1',
      },
      [{ source_id: 'aman-test-1', part_code: 'A1', description: 'Synthetic A1', on_hand: 5 }],
    );

    expect(records[0]?.provenance.sourceSystem).toBe('aman_alshamel');
    expect(records[0]?.entityType).toBe('SPARE_PART');
  });
});
