import { describe, expect, it } from 'vitest';
import { parseCoordinatorStatus } from './coordinatorStatus';
const agents=[{id:'a',name_ar:'مختص'},{id:'coordinator',name_ar:'المنسق'}];
const state=()=>({agent_id:'coordinator',observed_at:'2026-10-10T12:00:00Z',model_status:'VERIFIED_LOCAL_RESPONSE',schedules:{a:{interval_hours:2,next_due:1791637200,tool:'audit_registered_sources'}},observations:{a:{status:'KNOWLEDGE_GAPS',sources:[]}},proposals:{}});
describe('owner coordinator status',()=>{
  it('never promotes stale or future evidence to fresh',()=>{
    expect(parseCoordinatorStatus(state(),agents,Date.parse('2026-10-10T13:00:00Z')).fresh).toBe(false);
    expect(parseCoordinatorStatus(state(),agents,Date.parse('2026-10-10T11:00:00Z')).fresh).toBe(false);
  });
  it('returns only registered specialists and excludes coordinator',()=>{
    expect(parseCoordinatorStatus(state(),agents).specialists.map(a=>a.id)).toEqual(['a']);
  });
  it('does not turn source presence into business execution',()=>{
    const r=parseCoordinatorStatus(state(),agents);expect(r.scope).toBe('SOURCE_AUDIT_AND_KNOWLEDGE_PLANNING');expect(r.specialists[0].sourceStatus).toBe('KNOWLEDGE_GAPS');
  });
  it('does not refresh old specialist evidence with a new controller receipt',()=>{
    const s=state();const r=parseCoordinatorStatus(s,agents,Date.parse(s.observed_at));
    expect(r.fresh).toBe(true);expect(r.specialists[0].observationFresh).toBe(false);
  });
  it('rejects an executable tool masquerading as a schedule',()=>{
    const s=state();s.schedules.a.tool='shell';expect(()=>parseCoordinatorStatus(s,agents)).toThrow();
  });
});
