import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { originOf, selectScope, summaryPath } from '../../shared/app-scopes.mjs'

// Build-time configuration only. Never ship the directory of peer tools.
const projections = {
  farm: ['postedEntries', 'قيود الحقول المعتمدة'],
  ledger: ['activeFields', 'الحقول النشطة المرتبطة بالدفتر'],
  house: ['completedTranscriptions', 'المقاطع المنزلية المكتمل تفريغها'],
  sawti: ['homeAudioSources', 'التسجيلات المتاحة للتفريغ']
}

export function requireScope(expected) {
  return selectScope(expected, process.env, true)
}

// These two functions are serialized into ONE app, without their build context.
function checkPage(scope, origin, offline) {
  if (typeof document === 'undefined') return
  const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const valid = location.origin === origin || preview || (offline && location.protocol === 'file:')
  const markers = document.querySelectorAll('meta[name="hrb-app-scope"]')
  if (!valid || markers.length !== 1 || markers[0].content !== scope) {
    document.body.replaceChildren()
    throw new Error('App scope mismatch')
  }
  document.body.hidden = false
}

function metricPanel(key, label, endpoint) {
  if (typeof document === 'undefined') return
  const button = document.querySelector('#scope-read')
  const result = document.querySelector('#scope-result')
  let pending, expiry
  function clear() {
    pending?.abort()
    clearTimeout(expiry)
    result.textContent = ''
    button.disabled = false
  }
  window.addEventListener('pagehide', clear)
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear() })
  button.addEventListener('click', async () => {
    clear()
    const call = pending = new AbortController()
    button.disabled = true
    result.textContent = 'جارٍ التحقق…'
    const timeout = setTimeout(() => call.abort(), 10000)
    const unavailable = 'لا توجد مؤشرات متاحة لهذه الجلسة. يتطلب العرض تسجيل الدخول وصلاحية الاشتراك.'
    try {
      const reply = await fetch(endpoint, {
        credentials: 'include', cache: 'no-store', redirect: 'error', signal: call.signal
      })
      if (!reply.ok) throw new Error()
      const rows = (await reply.json())?.result?.data?.json?.metrics
      if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.key !== key ||
          !Number.isSafeInteger(rows[0].count) || rows[0].count <= 0) throw new Error()
      if (pending === call && !call.signal.aborted) {
        result.textContent = label + ' — ' + rows[0].count.toLocaleString('ar-SA')
        expiry = setTimeout(clear, 60000)
      }
    } catch {
      if (pending === call && !document.hidden) result.textContent = unavailable
    } finally {
      clearTimeout(timeout)
      if (pending === call) button.disabled = false
    }
  })
}

export async function seal(dir, scope, offline = false) {
  requireScope(scope)
  const html = join(dir, 'index.html')
  const js = join(dir, 'app.js')
  let page = await readFile(html, 'utf8')
  const app = await readFile(js, 'utf8')
  assert.doesNotMatch(page, /hrb-app-scope|id="scope-(?:read|result)"/i)
  assert.match(page, /<head>/)
  assert.match(page, /<body\b/)
  page = page.replace('<head>', '<head>\n<meta name="hrb-app-scope" content="' + scope + '">')
    .replace('<body', '<body hidden')
  const invoke = (fn, ...args) => ';(' + fn.toString() + ')(...' + JSON.stringify(args) + ');\n'
  let script = '// HRB_APP_SCOPE:' + scope + '\n"use strict";\n'
    + invoke(checkPage, scope, originOf(scope), offline) + app + '\n'
  if (!offline && projections[scope]) {
    assert.equal(page.split('</main>').length, 2)
    const [key, label] = projections[scope]
    const anchor = scope === 'farm' ? '<footer>' : '</main>'
    assert.equal(page.split(anchor).length, 2)
    page = page.replace(anchor,
      '<section class="scope-metric"><button type="button" id="scope-read">تحديث مؤشرات الاشتراك' +
      '</button><output id="scope-result" aria-live="polite"></output></section>\n' + anchor)
    const style = join(dir, 'styles.css')
    await writeFile(style, await readFile(style, 'utf8') +
      '\n.scope-metric{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;margin-block:1rem}.scope-metric button{font:inherit;cursor:pointer}.scope-metric output{overflow-wrap:anywhere}\n')
    script += invoke(metricPanel, key, label, originOf('business') + summaryPath)
  }
  await writeFile(js, script)
  await writeFile(html, page)
}
