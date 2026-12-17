import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {TOPICS} from '../../../shared/private-work-agents.mjs'
import {snapshot,conflicts,deniedText,digest} from '../../../server/_core/localSearch.mjs'

export function materialize(){
  const now=Date.now()
  return Object.keys(TOPICS).map(topic=>{
    const {source,body,sha256,revision,authority,readAt}=snapshot(topic,now)
    return {topic,source,body,sha256,revision,authority,readAt}
  })
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const corpus=materialize()
  writeFileSync(new URL('./corpus.json',import.meta.url),JSON.stringify(corpus,null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify(Object.fromEntries(corpus.map(s=>[s.topic,s.sha256])),null,2))
}

const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_.:-]{1,63}$/i.test(x)&&!['1','default'].includes(x.toLowerCase())
// Only the server supplies membership and the source store. No browser token,
// client approval, or returned metadata is sufficient for a verified hit.
export function loadLocalCorpus() {
  try { return JSON.parse(readFileSync(new URL('./corpus.json',import.meta.url))) }
  catch (error) {
    if (error.code!=='ENOENT') throw error
    // Build from the installed sources. PostgreSQL approval and content pins still apply.
    return materialize()
  }
}
export function localConnector(pool,{tenantId,agentId},corpus=loadLocalCorpus()){
  if(!id(tenantId)||!['saudi-compliance','accounting','market-research'].includes(agentId))throw Error('NOT_AUTHORIZED')
  return Object.freeze({kind:'HRB_LOCAL_V1',approved:true,costMode:'NO_EXTRA_CHARGE',
    async search({topic,scope}){
      if(!Object.hasOwn(TOPICS,topic)||scope?.tenantId!==tenantId||scope?.agentId!==agentId)return null
      if(agentId==='accounting'&&!['accounting','invoice','tax'].includes(topic))return null
      const docs=corpus.filter(x=>x.topic===topic)
      if(!docs.length || docs.length>40)return null
      // Reject divergent copies even if one copy still matches the pin.
      if(conflicts(docs.map(x=>x.body)).length||new Set(docs.map(x=>x.body)).size!==1)throw Error('G4_CONSISTENCY')
      const original=docs[0],canonical=snapshot(topic)
      if(original.source!==canonical.source||original.body!==canonical.body||original.sha256!==canonical.sha256||
        original.revision!==canonical.sha256||deniedText(original.body)||original.authority!=='HRB_REPOSITORY_ONLY')return null
      const c=await pool.connect()
      try{
        await c.query('BEGIN READ ONLY')
        await c.query("SELECT set_config('hrb.search_tenant',$1,true)",[tenantId])
        const {rows}=await c.query(`SELECT x.version,x.sha256,x.body,x.read_at,x.revision,r.expires_at
          FROM hrb_search_text x JOIN source_registry r USING(tenant_id,source_id)
          JOIN source_versions v ON v.tenant_id=x.tenant_id AND v.source_id=x.source_id AND v.version=x.version
          WHERE x.tenant_id=$1 AND x.source_id=$2 AND x.sha256=$3 AND v.sha256=x.sha256 AND x.revision=x.sha256
            AND x.authority='HRB_REPOSITORY_ONLY' AND r.classification='CANONICAL_REPOSITORY_SOURCE'
            AND x.version=r.current_version AND r.status='VERIFIED' AND v.status='VERIFIED'
            AND v.verified_by IS NOT NULL AND r.revoked_at IS NULL
            AND r.expires_at>extract(epoch FROM clock_timestamp())*1000
            AND r.tags::jsonb ? $4 AND r.tags::jsonb ? $5
            AND (SELECT count(DISTINCT gate_id)=5 AND bool_and(status='PASS') FROM source_gate_results g
                 WHERE g.tenant_id=x.tenant_id AND g.source_id=x.source_id AND g.version=x.version
                  AND gate_id IN ('G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT'))`,
          [tenantId,original.source,original.sha256,topic,agentId==='market-research'?'research':agentId==='accounting'?'accounting':'compliance'])
        await c.query('COMMIT')
        if(rows.length!==1||rows[0].body!==original.body||digest(rows[0].body)!==original.sha256)return null
        const r=rows[0]
        return {...original,version:r.version,readAt:Number(r.read_at),expiresAt:Number(r.expires_at),
          tenantId,agentId,status:'VERIFIED',verified:true}
      }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
    }
  })
}
