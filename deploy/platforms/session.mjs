// This function is serialized into one build. Everything that identifies the
// user remains at the engine, including the host-only HttpOnly session cookie.
export async function startSession(scope, endpoint, login, logout) {
  const gate = document.getElementById('hrb-gate')
  const panel = document.getElementById('hrb-access')
  const message = document.getElementById('hrb-session-state')
  const heading = document.getElementById('hrb-headline')
  const actions = document.getElementById('hrb-actions')
  const enter = document.getElementById('hrb-enter')
  const leave = document.getElementById('hrb-leave')
  const retry = document.getElementById('hrb-retry')
  const template = document.getElementById('hrb-product')
  const request = { credentials: 'include', redirect: 'error', cache: 'no-store' }
  let binding, timer, ticket = 0, signingOut = false, closed = false
  enter.href = login

  function cover() {
    document.documentElement.classList.add('hrb-locked')
    panel.hidden = false
    document.querySelectorAll('audio,video').forEach(media => media.pause())
    if (window.speechSynthesis?.speaking) window.speechSynthesis.cancel()
  }
  function lock(state, title, reason, allowLogout = false) {
    cover()
    const busy = state === 'busy'
    gate.dataset.state = state
    panel.setAttribute('aria-busy', String(busy))
    heading.textContent = title
    message.textContent = reason
    enter.hidden = state !== 'login'
    retry.hidden = busy
    leave.hidden = !allowLogout
    if (leave.parentElement !== actions) actions.append(leave)
  }
  function reset() {
    // Discard the whole context, including audio buffers, drafts and handlers.
    closed = true
    ticket++
    clearTimeout(timer)
    cover()
    document.body.replaceChildren()
    location.replace(location.origin + '/')
  }
  async function verify() {
    if (closed || signingOut) return false
    const id = ++ticket
    clearTimeout(timer)
    const timeout = new AbortController()
    const until = setTimeout(() => timeout.abort(), 10000)
    try {
      const reply = await fetch(endpoint, { ...request, signal: timeout.signal })
      const data = reply.ok ? (await reply.json())?.result?.data?.json : null
      if (id !== ticket) return false
      if (reply.status === 401) {
        if (binding) reset()
        else lock('login', 'أهلًا بك', 'استخدم حسابك في HRB. ستعود إلى هذه المنصة بعد التحقق من صلاحياتك.')
        return false
      }
      if (reply.status === 403 || reply.status === 412 ||
          (data?.scope === scope && data.signedIn === true && data.allowed === false)) {
        if (binding) reset()
        else lock('denied', 'الوصول غير متاح لهذا الحساب',
          'اطلب من مسؤول المنشأة مراجعة عضويتك واشتراك المنصة، ثم أعد التحقق. لاستخدام حساب آخر، سجّل الخروج أولًا.', true)
        return false
      }
      if (!reply.ok || data?.scope !== scope || data.signedIn !== true ||
          data.allowed !== true || typeof data.binding !== 'string' ||
          !/^[a-f0-9]{64}$/.test(data.binding)) throw new Error('Unverified session')
      if (binding && binding !== data.binding) {
        reset()
        return false
      }
      if (!binding) {
        binding = data.binding
        document.body.append(template.content)
        template.remove()
      }
      panel.hidden = true
      gate.dataset.state = 'ready'
      if (leave.parentElement !== gate) gate.append(leave)
      leave.hidden = false
      if (!document.hidden) document.documentElement.classList.remove('hrb-locked')
      timer = setTimeout(verify, 60000)
      return true
    } catch {
      if (id === ticket) lock('offline', 'تعذّر التحقق من الجلسة',
        'تحقّق من اتصالك بالإنترنت ثم أعد المحاولة. إذا استمرت المشكلة، راجع مسؤول المنشأة.', !!binding)
      return false
    } finally {
      clearTimeout(until)
    }
  }
  retry.onclick = () => {
    lock('busy', 'جارٍ التحقق من حسابك…', 'قد يستغرق هذا بضع ثوانٍ.')
    if (!binding) location.reload()
    else void verify()
  }
  leave.onclick = async () => {
    if (signingOut || !confirm('تسجيل الخروج من حساب HRB في هذا المتصفح؟ ستفقد المسودات المحلية غير المحفوظة.')) return
    signingOut = true
    ticket++
    clearTimeout(timer)
    lock('busy', 'جارٍ تسجيل الخروج…', 'انتظر تأكيد الخروج قبل ترك هذا الجهاز.')
    const cancel = new AbortController()
    const until = setTimeout(() => cancel.abort(), 10000)
    try {
      const reply = await fetch(logout, {
        ...request, method: 'POST', signal: cancel.signal, headers: { 'X-HRB-Logout': '1' }
      })
      if (!reply.ok || (await reply.json())?.success !== true) throw new Error()
      reset()
    } catch {
      signingOut = false
      lock('exit', 'لم يتأكد تسجيل الخروج',
        'تحقق من الاتصال وأعد تسجيل الخروج قبل ترك هذا الجهاز.', true)
    } finally {
      clearTimeout(until)
    }
  }
  const suspend = () => {
    if (!binding || signingOut || closed) return
    ticket++
    clearTimeout(timer)
    lock('busy', 'جارٍ التحقق من الجلسة…', 'تظل أدواتك مخفية حتى يكتمل التحقق.')
  }
  window.addEventListener('pagehide', suspend)
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
  document.addEventListener('visibilitychange', () => {
    if (!binding) return
    // Do not reveal a previous account's tools while waiting for a fresh grant.
    if (gate.dataset.state === 'exit') return
    suspend()
    if (!document.hidden) void verify()
  })
  gate.hidden = false
  lock('busy', 'جارٍ التحقق من حسابك…', 'قد يستغرق هذا بضع ثوانٍ.')
  if (!await verify()) return null
  return {
    expire: reset,
    accepts(value) {
      if (closed || signingOut || document.hidden || !panel.hidden) return false
      if (binding !== value) {
        reset()
        return false
      }
      return true
    }
  }
}

// Select one local illustration at build time. The other identities are not
// present in the page or browser script. The app's own UI stays in its template.
const scenes = {
  'HRB Farms': ['pine', `
    <circle cx="98" cy="84" r="37" fill="currentColor"/>
    <path d="M0 137Q80 103 152 116T290 89T420 100V230H0Z" fill="#326553"/>
    <path d="M-20 119Q85 97 160 137T440 120V230H-20Z" fill="#578063"/>
    <path d="M-10 138Q90 105 238 164Q332 201 420 180V230H0Z" fill="#214638"/>
    <g fill="none" stroke="currentColor" stroke-width="2" opacity=".76">
      <path d="M0 145Q95 110 247 168M0 161Q95 118 216 157M0 182Q95 125 195 151M0 210Q95 133 187 150M42 220Q113 147 176 149M116 220Q143 161 174 150"/>
      <path d="M152 220Q195 135 420 127M206 220Q259 146 420 141M272 220Q320 165 420 159M352 220Q366 194 420 181"/>
    </g>
    <path d="M263 127V60M266 130V46M303 113V71M328 110V47" stroke="#b1bc82" stroke-width="4"/>
    <path d="M263 27Q230 118 264 109Q298 111 263 27 M303 57Q278 108 303 104Q327 106 303 57 M328 23Q301 100 328 98Q357 101 328 23" fill="#163c2d"/>
  `],
  'HRB Office': ['ink', `
    <g transform="rotate(-10 185 119)"><rect x="92" y="28" width="163" height="190" rx="8" fill="#395586" stroke="#8ca6c8"/><rect x="108" y="46" width="120" height="7" rx="3" fill="#809ac2"/></g>
    <g transform="rotate(5 208 113)"><path d="M141 20H257L291 54V221H141Z" fill="#f9f6eb"/><path d="M257 20V54H291" fill="#d8deeb"/>
      <path d="M161 53H211M161 87H268M161 105H268M161 123H235M161 141H249" fill="none" stroke="#5e7296" stroke-width="5" stroke-linecap="round"/>
      <circle cx="243" cy="179" r="20" fill="none" stroke="#b18139" stroke-width="3"/><path d="M233 179L240 186L253 171" stroke="#a5752b" stroke-width="4" fill="none"/>
    </g><g transform="rotate(26 310 135)"><path d="M298 40H316V179L307 204L298 179Z" fill="currentColor"/><path d="M298 75H316V173H298Z" fill="#819bba"/><path d="M307 199V207" stroke="#fff" stroke-width="3"/></g>
  `],
  'HRB Ledger': ['brass', `
    <g fill="none" stroke="currentColor" stroke-linecap="round">
      <circle cx="200" cy="121" r="104" opacity=".25"/><circle cx="200" cy="121" r="88" opacity=".33"/>
      <path d="M200 41V194M153 201H247M169 192H231" stroke-width="8"/>
      <path d="M76 82L324 53" stroke-width="7"/>
      <path d="M50 150L95 80L140 150M259 129L303 56L348 129" stroke-width="3"/>
    </g>
    <g fill="currentColor"><path d="M46 151H144C134 194 56 194 46 151M254 130H352C342 173 264 173 254 130"/><circle cx="200" cy="67" r="13"/></g>
    <circle cx="200" cy="67" r="6" fill="#103e35"/>
  `],
  'HRB Smart House': ['jade', `
    <circle cx="291" cy="64" r="36" fill="#ffce91"/>
    <path d="M0 147Q60 137 113 167T205 160T400 138V220H0Z" fill="#2c6b65"/>
    <path d="M55 137L177 39L297 137V216H55Z" fill="#133835"/>
    <path d="M57 137L178 41L295 137M177 41H258L369 137H295V212H369V137" fill="#256056" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
    <path d="M58 133V212H295M136 212V124H213V212" stroke="currentColor" stroke-width="3" fill="none"/>
    <path d="M80 149H112V183H80ZM237 149H269V183H237ZM316 149H347V183H316Z" fill="#ffcf91"/>
    <path d="M157 165L170 178L194 151" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  `],
  'HRB Sawti': ['iris', Array.from({ length: 51 }, (_, i) => {
    const height = 9 + Math.sin(i * Math.PI / 50) ** 2 * (48 + 104 * Math.cos(i * 0.31) ** 2 + 32 * Math.cos(i * 1.25) ** 2)
    return `<rect x="${i * 8}" y="${Math.round((220-height)/2)}" width="4" height="${Math.round(height)}" rx="2" fill="${i < 29 ? 'currentColor' : '#8ee7d8'}"/>`
  }).join('')],
}

export function gateHtml(title) {
  const [name, brand, extra] = title.split(' | ')
  if (extra !== undefined || !Object.hasOwn(scenes, brand) || !name || /[<>&"]/.test(name)) throw new Error('Invalid login brand')
  const [skin, scene] = scenes[brand]
  return `<div id="hrb-gate" data-skin="${skin}" hidden>
  <div id="hrb-access" role="region" aria-labelledby="hrb-name hrb-headline" aria-busy="true">
    <div id="hrb-identity">
      <div><h1 id="hrb-name">${name}</h1><bdi dir="ltr" lang="en">${brand}</bdi></div>
      <svg viewBox="0 0 400 220" focusable="false" aria-hidden="true">${scene}</svg>
    </div>
    <div id="hrb-prompt">
      <svg id="hrb-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/></svg>
      <div role="status" aria-live="polite" aria-atomic="true">
        <h2 id="hrb-headline">جارٍ التحقق من حسابك…</h2>
        <p id="hrb-session-state"></p>
      </div>
      <div id="hrb-actions">
        <a id="hrb-enter" referrerpolicy="no-referrer" hidden>تسجيل الدخول الموحّد<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><path d="M21 12H4m7-7-7 7 7 7"/></svg></a>
        <button type="button" id="hrb-retry" hidden>إعادة التحقق</button>
        <button type="button" id="hrb-leave" hidden>تسجيل الخروج</button>
      </div>
    </div>
  </div>
</div>`
}

export const gateCss = `
#hrb-gate [hidden],#hrb-gate[hidden],html.hrb-locked body>:not(#hrb-gate){display:none!important}
#hrb-gate{box-sizing:border-box;direction:rtl;display:flex;justify-content:flex-end;padding:.5rem 5%;align-items:center;gap:1rem;flex-wrap:wrap}
#hrb-gate[data-skin=pine]{--bg:#10392d;--tone:#efc973;--hue:#eef3e9;--key:#16573f}
#hrb-gate[data-skin=ink]{--bg:#1c345d;--tone:#f4ca80;--hue:#e9edf5;--key:#203d72}
#hrb-gate[data-skin=brass]{--bg:#103e35;--tone:#efce87;--hue:#eff3ee;--key:#103e35}
#hrb-gate[data-skin=jade]{--bg:#103e38;--tone:#a4f0bd;--hue:#234943;--key:#a4f0bd}
#hrb-gate[data-skin=iris]{--bg:#271f43;--tone:#c1aeff;--hue:#39314f;--key:#c1aeff}
#hrb-gate{--surface:#fff;--paragraph:#465763;--action-text:#fff}
#hrb-gate:is([data-skin=iris],[data-skin=jade]){--surface:#141620;--paragraph:#dedeea;--action-text:#131621}
#hrb-gate[data-skin=jade]{--surface:#0e292a;--paragraph:#c6e2d9}
html.hrb-locked #hrb-gate{min-height:100vh;min-height:100svh;justify-content:center;padding:clamp(16px,4vw,48px);font:16px/1.7 Tahoma,Arial,sans-serif}
#hrb-access{display:grid;grid-template-columns:45% 55%;max-width:920px;width:100%;overflow:hidden;border-radius:26px;background:var(--surface);box-shadow:0 28px 76px #051b191a,0 1px 8px #051b190c;border:1px solid var(--hue)}
#hrb-identity{min-width:0;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(150deg,#ffffff10,transparent 65%),var(--bg);color:var(--tone);gap:40px}
#hrb-identity>div{padding:clamp(28px,4vw,58px) clamp(24px,3.7vw,50px) 0}
#hrb-name,#hrb-headline{margin:0;font:700 clamp(1.45rem,2.8vw,2rem)/1.5 Tahoma,Arial,sans-serif;overflow-wrap:anywhere}
#hrb-name{font-size:clamp(2rem,4.5vw,3.15rem);color:#fff}
#hrb-identity bdi{font:600 .94rem/1.6 Arial,sans-serif;letter-spacing:.055em}
#hrb-identity svg{display:block;width:100%;height:auto}
#hrb-prompt{min-width:0;display:flex;flex-direction:column;justify-content:center;padding:clamp(30px,5vw,66px);align-items:stretch;gap:16px}
#hrb-mark{width:46px;height:46px;padding:10px;border-radius:15px;background:var(--hue);color:var(--key)}
#hrb-session-state{font:400 1rem/1.9 Tahoma,Arial,sans-serif;margin:8px 0 0;color:var(--paragraph);overflow-wrap:anywhere}
#hrb-actions{display:grid;gap:8px;margin-top:10px}
#hrb-gate a,#hrb-gate button{display:inline-flex;align-items:center;justify-content:center;gap:12px;box-sizing:border-box;cursor:pointer;min-height:48px;max-width:100%;padding:10px 15px;font:600 1rem/1.5 Tahoma,Arial,sans-serif;text-decoration:none;border:1px solid transparent;border-radius:12px;text-align:center;white-space:normal;overflow-wrap:anywhere}
#hrb-gate a,#hrb-gate:not([data-state=login]) #hrb-retry{background:var(--key);color:var(--action-text)}
#hrb-gate button{background:transparent;color:var(--key)}
#hrb-gate #hrb-leave{font-size:.9rem;border:1px solid currentColor;min-height:44px}
#hrb-gate[data-state=ready] #hrb-leave{color:inherit}
#hrb-gate a:hover,#hrb-gate button:hover{filter:brightness(1.1);text-decoration:underline}
#hrb-gate :focus-visible{outline:3px solid var(--key);outline-offset:3px}
@media(max-width:720px){
  #hrb-access{max-width:460px;grid-template-columns:minmax(0,1fr);border-radius:20px}
  #hrb-identity{display:grid;grid-template-columns:minmax(0,1fr) 43%;align-items:end;gap:0;min-height:132px}
  #hrb-identity>div{padding:24px 22px 24px 0;align-self:center}
  #hrb-name{font-size:clamp(1.45rem,6vw,1.95rem)}
  #hrb-identity bdi{font-size:.8rem}
  #hrb-prompt{padding:clamp(20px,7vw,32px);gap:12px}
  #hrb-mark{width:40px;height:40px;padding:8px}
  #hrb-actions{margin-top:4px}
}
`
