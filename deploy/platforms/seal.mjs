import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { gateCss, gateHtml, startSession } from './session.mjs'
import { originOf, selectScope, sessionPath, logoutPath, summaryPath } from '../../shared/app-scopes.mjs'

// Build-time configuration only. Never ship the directory of peer tools.
const projections = {
  office: { readyCampaigns: 'مسودات حملاتي الجاهزة للمراجعة' },
  farm: { postedEntries: 'قيود الحقول المعتمدة' },
  ledger: {
    activeFields: 'الحقول النشطة المرتبطة بالدفتر',
    openShipmentInvoices: 'فواتير الشحن غير المسددة'
  },
  house: { completedTranscriptions: 'المقاطع المنزلية المكتمل تفريغها' },
  sawti: { homeAudioSources: 'التسجيلات المتاحة للتفريغ' }
}

export function requireScope(expected) {
  return selectScope(expected, process.env, true)
}

// Scope checks run before the session check and before the product starts.
function checkPage(scope, origin, offline) {
  if (typeof document === 'undefined') return
  const valid = location.origin === origin || (offline && location.protocol === 'file:')
  const markers = document.querySelectorAll('meta[name="hrb-app-scope"]')
  if (!valid || markers.length !== 1 || markers[0].content !== scope) {
    document.body.replaceChildren()
    throw new Error('App scope mismatch')
  }
  document.body.hidden = false
}

export function metricPanel(session, labels, endpoint) {
  if (typeof document === 'undefined') return
  const button = document.querySelector('#scope-read')
  const result = document.querySelector('#scope-result')
  let pending, expiry
  function clear() {
    pending?.abort()
    pending = undefined
    clearTimeout(expiry)
    result.textContent = ''
    button.disabled = false
  }
  window.addEventListener('pagehide', clear)
  // Clear immediately while any session challenge obscures the app.
  const visibility = new MutationObserver(() => {
    if (document.documentElement.classList.contains('hrb-locked')) clear()
  })
  visibility.observe(document.documentElement, {attributes: true, attributeFilter: ['class']})
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear() })
  button.addEventListener('click', async () => {
    clear()
    const call = pending = new AbortController()
    button.disabled = true
    result.textContent = 'جارٍ التحقق…'
    const timeout = setTimeout(() => call.abort(), 10000)
    const unavailable = 'تعذّرت قراءة المؤشرات الآن. أعد المحاولة.'
    const empty = 'لا توجد مؤشرات متاحة لحسابك ضمن صلاحيات الاشتراك الحالية.'
    try {
      const reply = await fetch(endpoint, {
        credentials: 'include', cache: 'no-store', redirect: 'error', signal: call.signal
      })
      if (pending !== call || document.hidden || call.signal.aborted) return
      if (reply.status === 401) {
        session.expire()
        return
      }
      if (reply.status === 403 || reply.status === 412) {
        result.textContent = empty
        return
      }
      if (!reply.ok) throw new Error()
      const data = (await reply.json())?.result?.data?.json
      if (pending !== call || document.hidden || call.signal.aborted) return
      const rows = data?.metrics
      if (!Array.isArray(rows) || rows.length > Object.keys(labels).length) throw new Error()
      if (!rows.length) {
        result.textContent = empty
        return
      }
      const counts = new Map()
      for (const row of rows) {
        if (typeof row?.key !== 'string' || !Object.hasOwn(labels, row.key) || counts.has(row.key) ||
            !Number.isSafeInteger(row.count) || row.count <= 0) throw new Error()
        counts.set(row.key, row.count)
      }
      if (!session.accepts(data.binding)) return
      const items = []
      for (const [key, label] of Object.entries(labels)) {
        if (!counts.has(key)) continue
        const line = document.createElement('span')
        line.textContent = label + ' — ' + counts.get(key).toLocaleString('ar-SA')
        items.push(line)
      }
      result.replaceChildren(...items)
      expiry = setTimeout(clear, 60000)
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
    + invoke(checkPage, scope, originOf(scope), offline)
  if (!offline) {
    const host = originOf('business')
    const args = [scope, host + sessionPath, host + '/login?app=' + scope, host + logoutPath]
    script += 'const hrbSession = await (' + startSession.toString() + ')(...' + JSON.stringify(args) + ');\n'
      + 'if (!hrbSession) await new Promise(() => {});\n'
  }
  script += app + '\n'
  if (!offline && projections[scope]) {
    assert.equal(page.split('</main>').length, 2)
    const labels = projections[scope]
    const anchor = scope === 'farm' ? '<footer>' : '</main>'
    assert.equal(page.split(anchor).length, 2)
    page = page.replace(anchor,
      '<section class="scope-metric" aria-label="مؤشرات المنشأة">' +
      '<button type="button" id="scope-read" aria-controls="scope-result">تحديث مؤشرات المنشأة' +
      '</button><output id="scope-result" aria-live="polite" aria-atomic="true"></output></section>\n' + anchor)
    const style = join(dir, 'styles.css')
    await writeFile(style, await readFile(style, 'utf8') +
      '\n.scope-metric{box-sizing:border-box;grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.8rem 1.25rem;align-items:center;margin:1rem auto;max-width:100%;padding:.95rem 1rem;border-radius:1rem;background:color-mix(in srgb,currentColor 5%,transparent)}.scope-metric button{cursor:pointer;min-height:44px;font:inherit;border-radius:.7rem;padding:.6rem .95rem}.scope-metric output{display:grid;gap:.4rem;overflow-wrap:anywhere}.scope-metric output:empty{display:none}.scope-metric output span{font-weight:600;line-height:1.65}\n')
    const args = [labels, originOf('business') + summaryPath]
    script += ';(' + metricPanel.toString() + ')(hrbSession,...' + JSON.stringify(args) + ');\n'
  }
  if (!offline) {
    const title = page.match(/<title>([^<]+)<\/title>/)?.[1]
    assert(title && !page.includes('<template id="hrb-product"'))
    page = page.replace('<script defer src="./app.js">', '<script type="module" src="./app.js">')
      .replace('<body hidden>', '<body hidden>' + gateHtml(title) + '<template id="hrb-product">')
      .replace('</body>', '</template></body>')
    assert(page.includes('<script type="module" src="./app.js">') && page.includes('id="hrb-gate"'))
    const style = join(dir, 'styles.css')
    await writeFile(style, await readFile(style, 'utf8') + gateCss)
  }
  await writeFile(js, script)
  await writeFile(html, page)
}
