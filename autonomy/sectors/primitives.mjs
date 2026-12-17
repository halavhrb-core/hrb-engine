import { createHash } from 'node:crypto'
export function check(condition, message='INVALID_INPUT') {
  if (!condition) throw new Error(message)
}
export function text(x) {
  check(typeof x === 'string' && x.trim().length && x.length <= 8192, 'TEXT_REQUIRED')
  return x
}
export function uint(x, min=0) {
  check(Number.isSafeInteger(x) && x >= min, 'INVALID_QUANTITY')
  return x
}
export function integer(x) {
  check(Number.isSafeInteger(x), 'UNSAFE_INTEGER')
  return x
}
export function rows(items, field='id', min=1) {
  check(Array.isArray(items) && items.length >= min && items.length <= 5000, 'INVALID_ROW_COUNT')
  const keys=items.map(row=>text(row[field]))
  check(new Set(keys).size===keys.length, 'DUPLICATE')
  return items
}
export function day(value) {
  check(/^\d{4}-\d{2}-\d{2}$/.test(text(value)), 'INVALID_DAY')
  const t=Date.parse(value+'T00:00:00Z')
  check(Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===value, 'INVALID_DAY')
  return t / 86400000
}
export function sha(data) {
  return createHash('sha256').update(typeof data==='string' ? data : JSON.stringify(data)).digest('hex')
}
export function digest(value) {
  check(/^[a-f0-9]{64}$/.test(text(value)), 'BAD_DIGEST')
  return value
}
export function scope(value, tenant, depth=0) {
  check(depth < 40,'NESTING')
  if (value && typeof value === 'object') {
    check(Object.getPrototypeOf(value)===Object.prototype || Array.isArray(value),'INVALID_RECORD')
    for (const [k,v] of Object.entries(value)) {
      check(!['__proto__','prototype','constructor'].includes(k),'INVALID_PROPERTY')
      if (/^tenant(_?id|_?ref)?$/i.test(k)) check(v===tenant,'TENANT_MISMATCH')
      scope(v,tenant,depth+1)
    }
  } else if (typeof value==='number') {
    check(Number.isFinite(value))
  } else check(['boolean','string'].includes(typeof value) || value===null)
}
