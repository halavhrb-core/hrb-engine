import { INVENTORY, makeGroupSnapshot } from '../server/platform/groupRegistry.mjs';
console.log(JSON.stringify(makeGroupSnapshot(INVENTORY,{observedAt:new Date().toISOString()}),null,2));
