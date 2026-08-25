import { groceryContract, groceryPaymentContract } from './grocery.contract';
import { coldChainProfileContract, deliveryEvidenceContract, logisticsContract, tripEventContract } from './logistics.contract';
import { sparePartsContract } from './spare-parts.contract';
import { manufacturingProductContract, productionBatchContract } from './manufacturing.contract';
import { cropCycleContract, farmFieldContract } from './agriculture.contract';
import { universalEnterpriseContracts } from './universal-enterprise.contract';
import type { SectorCode, SectorDataContract } from './types';

const contracts: Record<SectorCode, readonly SectorDataContract[]> = {
  SPARE_PARTS: [sparePartsContract],
  GROCERY: [groceryContract, groceryPaymentContract],
  LOGISTICS: [logisticsContract, tripEventContract, coldChainProfileContract, deliveryEvidenceContract],
  MANUFACTURING: [manufacturingProductContract, productionBatchContract],
  AGRICULTURE: [farmFieldContract, cropCycleContract],
  UNIVERSAL_ENTERPRISE: universalEnterpriseContracts,
};

export { coldChainProfileContract, deliveryEvidenceContract, groceryContract, groceryPaymentContract, logisticsContract, sparePartsContract, tripEventContract, manufacturingProductContract, productionBatchContract, farmFieldContract, cropCycleContract };
export { UNIVERSAL_ENTERPRISE_ENTITY_TYPES, universalEnterpriseContracts } from './universal-enterprise.contract';
export { optionalFiniteNumber, optionalNumber, requireNonNegativeInteger, requireString } from './types';
export type { CanonicalWrite, MappingRuleTemplate, SectorCode, SectorDataContract } from './types';
export type { UniversalEnterpriseEntityType } from './universal-enterprise.contract';

export function contractFor(sectorCode: SectorCode): SectorDataContract {
  return contracts[sectorCode][0]!;
}

export function contractForEntity(sectorCode: SectorCode, entityType: string): SectorDataContract {
  const contract = contracts[sectorCode].find(candidate => candidate.entityType === entityType);
  if (!contract) throw new Error(`UNSUPPORTED_ENTITY_TYPE:${sectorCode}:${entityType}`);
  return contract;
}

export function sectorContracts(sectorCode?: SectorCode): readonly SectorDataContract[] {
  return sectorCode ? contracts[sectorCode] : Object.values(contracts).flat();
}
