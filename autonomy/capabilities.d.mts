export function resolveLocal(id:string): (host: {
  tenantId:string; actorId:string|number; permissions:readonly string[];
  [name:string]:unknown;
}, input:unknown)=>Promise<unknown>;
