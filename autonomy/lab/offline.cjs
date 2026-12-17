// Isolated n8n test runner. Reject outbound client sockets before DNS lookup.
const net = require('node:net')
const old = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  const p = Array.isArray(args[0]) ? args[0][0] : args[0]
  const host = typeof p === 'object' ? p.host : typeof args[1] === 'string' ? args[1] : undefined
  if (host && !['127.0.0.1','::1','localhost'].includes(host)) {
    require('node:fs').appendFileSync(process.env.SCRATCH+'/network-denied','BLOCKED\n')
    throw Error('LOOPBACK_ONLY')
  }
  return old.apply(this,args)
}
