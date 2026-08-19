export type SyntheticStageRecord = {
  recordOrdinal: number;
  externalId: string;
  entityType: string;
  rawPayload: Record<string, unknown>;
  provenance: { fixture: true; generator: string; case: 'VALID' | 'INVALID' | 'DUPLICATE' };
};

export type SyntheticFixture<T extends SyntheticStageRecord = SyntheticStageRecord> = {
  records: T[];
  duplicateCases: T[];
  invalidCases: T[];
};
