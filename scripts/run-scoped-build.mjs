import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { apps, selectScope } from '../shared/app-scopes.mjs'

const [target, mode, ...extra] = process.argv.slice(2)
const scope = selectScope(target)
const root = resolve(import.meta.dirname, '..')
const env = { ...process.env, VITE_HRB_APP_SCOPE: scope }
let command = process.execPath
let args = [resolve(root, 'apps', apps[scope], 'build.mjs')]
if (extra.length) throw new Error('One build target at a time')
if (mode !== undefined) {
  if (scope === 'business' && mode === '--production') {
    command = 'vite'
    args = ['build']
  } else if (scope === 'business' && mode === '--dev') {
    env.NODE_ENV = 'development'
    command = 'tsx'
    args = ['watch', 'server/_core/index.ts']
  } else if (scope === 'sawti' && mode === '--local') {
    args.push(mode)
  } else throw new Error('Unsupported scoped build')
}
const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' })
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('exit', code => { process.exitCode = code ?? 1 })
