import { describe, expect, it } from "vitest";
import { assertPolicy, freshness, continuousBreach, dueExpiryThreshold, evidenceBackedAnswer } from "./policy";

const now=new Date('2026-10-10T06:00:00Z');
const p={liveSeconds:600,unknownSeconds:3600,maxGapSeconds:300,breachSeconds:900,upperLimit:8,lowerLimit:null};
const time=(minutes:number)=>new Date(now.getTime()-minutes*60000).toISOString();
const rows=(values:number[]= [9,9,9,9])=>values.map((value,i)=>({id:`r${i}`,time:time(15-i*5),value}));
describe('evidence policy',()=>{
  it('never treats absent, future or old readings as live',()=>{
    expect(freshness(null,p,now)).toBe('UNKNOWN');
    expect(freshness('invalid',p,now)).toBe('UNKNOWN');
    expect(freshness(time(-1),p,now)).toBe('UNKNOWN');
    expect(freshness(time(61),p,now)).toBe('UNKNOWN');
    expect(freshness(time(11),p,now)).toBe('STALE');
    expect(freshness(time(10),p,now)).toBe('LIVE');
  });
  it('requires temporal coverage instead of three clustered hot readings',()=>{
    expect(continuousBreach([0,1,2].map(i=>({id:String(i),time:time(i/60),value:9})),p,now)).toBeNull();
    expect(continuousBreach(rows(),p,now)?.evidenceIds).toEqual(['r0','r1','r2','r3']);
  });
  it('rejects gaps, cooled samples, stale samples and absent thresholds',()=>{
    expect(continuousBreach(rows().filter(r=>r.id!=='r1'),p,now)).toBeNull();
    expect(continuousBreach(rows([9,7,9,9]),p,now)).toBeNull();
    const lagged=rows().slice(0,3); lagged[2].time=time(6);
    expect(continuousBreach(lagged,p,now)).toBeNull();
    expect(continuousBreach(rows(),{...p,upperLimit:null},now)).toBeNull();
  });
  it('covers the window from the immediate predecessor and handles out-of-order input',()=>{
    const samples=rows(); samples[0].time=time(16);
    samples.push({id:'boundary',time:time(14),value:9});
    expect(continuousBreach(samples.reverse(),p,now)?.durationSeconds).toBe(900);
    samples.find(r=>r.id==='r0')!.time=time(21);
    expect(continuousBreach(samples,p,now)).toBeNull();
  });
  it('detects a configured low threshold and rejects invalid policy',()=>{
    expect(continuousBreach(rows([1,1,1,1]),{...p,lowerLimit:2},now)?.direction).toBe('LOW');
    expect(()=>assertPolicy({...p,liveSeconds:0})).toThrow();
    expect(()=>assertPolicy({...p,upperLimit:NaN})).toThrow();
    expect(()=>assertPolicy({...p,lowerLimit:10})).toThrow();
  });
  it('catches missed expiry days without resending or flooding',()=>{
    expect(dueExpiryThreshold(28,[])).toBe(30);
    expect(dueExpiryThreshold(28,[30])).toBeNull();
    expect(dueExpiryThreshold(6,[30])).toBe(7);
    expect(dueExpiryThreshold(-1,[])).toBeNull();
    expect(dueExpiryThreshold(91,[])).toBeNull();
  });
  it('requires same tenant, entity, freshness, support and no revocation for every AI citation',()=>{
    const ref={id:'p1',tenantId:'A',entityRef:'truck1',validUntil:time(-10),revoked:false,supportsClaim:true};
    const call=(refs=[ref],ids=['p1'])=>evidenceBackedAnswer('A','truck1','supported claim',ids,refs,now);
    expect(call().status).toBe('SUPPORTED');
    expect(call([ref],['p1','missing']).status).toBe('UNKNOWN');
    for(const change of [{tenantId:'B'},{entityRef:'truck2'},{validUntil:time(1)},{revoked:true},{supportsClaim:false}])
      expect(call([{...ref,...change}]).status).toBe('UNKNOWN');
    expect(call([],[]).evidence_ids).toEqual([]);
  });
});
