// Shared by the ownership bridge, n8n verifier and offline transport tests.
// Runtime callers must pass the id they dispatched, never derive it from the reply.
export function finalReceipt(value, expectedId, expectedAgent, expectedChildren) {
  const token = value => typeof value === 'string' && /^[\w:.-]{1,160}$/.test(value)
  const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
  const evidence = value?.receipt
  if (!token(expectedId) || value?.request_id !== expectedId || !token(value.execution_id)
    || !token(value.agent_id) || (expectedAgent !== undefined && value.agent_id !== expectedAgent)
    || value.status !== 'SUCCEEDED' || typeof value.answer !== 'string' || !value.answer.trim()
    || evidence?.final !== true || evidence.request_id !== expectedId
    || evidence.execution_id !== value.execution_id
    || (evidence.agent_id !== undefined && evidence.agent_id !== value.agent_id)
    || (evidence.status !== undefined && evidence.status !== 'SUCCEEDED')
    || (value.answer_status !== undefined && value.answer_status !== 'ANSWERABLE')) return false
  if (expectedChildren === undefined && evidence.children === undefined) return true
  const children = evidence.children
  return Array.isArray(children) && children.length === (expectedChildren ?? children.length)
    && children.length > 0 && children.length <= 29
    && children.every(c => c?.status === 'SUCCEEDED' && c.agent_id === value.agent_id
      && token(c.operation_id) && digest(c.input_sha256) && digest(c.output_sha256))
    && new Set(children.map(c => c.operation_id)).size === children.length
}

export function dailySummary(body, allowedAgents) {
  const results = body?.results
  if (!Array.isArray(results) || results.length !== 29
    || !/^\d{4}-\d{2}-\d{2}$/.test(body.day) || !/^[a-f0-9]{64}$/.test(body.build)
    || !results.every(x => finalReceipt(x,x?.request_id,x?.agent_id,29)
        && allowedAgents.includes(x.agent_id))
    || ['request_id','agent_id','execution_id'].some(k => new Set(results.map(x => x[k])).size !== 29)
    || new Set(results.flatMap(x => x.receipt.children.map(c => c.operation_id))).size !== 841)
    throw Error('DAILY_RECEIPT_INVALID')
  return {
    status:'SUCCEEDED', day:body.day, build:body.build, count:29, operations:841,
    receipts:results.map(({request_id,agent_id,execution_id}) => ({request_id,agent_id,execution_id}))
  }
}
export function validSummary(value, day) {
  const id = s => typeof s === 'string' && /^[\w:.-]{1,160}$/.test(s)
  return value?.status === 'SUCCEEDED' && value.day === day
    && typeof value.build === 'string' && /^[a-f0-9]{64}$/.test(value.build)
    && value.count === 29 && value.operations === 841
    && Array.isArray(value.receipts) && value.receipts.length === 29
    && ['request_id','agent_id','execution_id'].every(k =>
      value.receipts.every(r => id(r?.[k])) && new Set(value.receipts.map(r => r[k])).size === 29)
}
