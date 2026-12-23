// This function is serialized into one build. Everything that identifies the
// user remains at the engine, including the host-only HttpOnly session cookie.
export async function startSession(scope, endpoint, login, logout) {
  const gate = document.getElementById('hrb-gate')
  const panel = document.getElementById('hrb-access')
  const message = document.getElementById('hrb-session-state')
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
  function lock(reason, allowLogin, allowLogout) {
    cover()
    message.textContent = reason
    enter.hidden = !allowLogin
    leave.hidden = !allowLogout
    retry.hidden = false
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
        else lock('سجّل الدخول بحسابك الموحّد للوصول إلى أدواتك.', true, false)
        return false
      }
      if (reply.status === 403 || reply.status === 412 ||
          (data?.scope === scope && data.signedIn === true && data.allowed === false)) {
        if (binding) reset()
        else lock('لا توجد صلاحية فعّالة لهذا الحساب على هذه المنصة. راجع عضوية المنشأة واشتراكها.', false, true)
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
      leave.hidden = false
      if (!document.hidden) document.documentElement.classList.remove('hrb-locked')
      timer = setTimeout(verify, 60000)
      return true
    } catch {
      if (id === ticket) lock('تعذّر التحقق من الجلسة. تأكد من الاتصال ثم أعد المحاولة.', false, !!binding)
      return false
    } finally {
      clearTimeout(until)
    }
  }
  retry.onclick = () => {
    if (!binding) location.reload()
    else void verify()
  }
  leave.onclick = async () => {
    if (signingOut || !confirm('تسجيل الخروج من حساب HRB في هذا المتصفح؟ ستفقد المسودات المحلية غير المحفوظة.')) return
    signingOut = true
    ticket++
    clearTimeout(timer)
    lock('جارٍ تسجيل الخروج…', false, false)
    retry.hidden = true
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
      lock('لم يتأكد تسجيل الخروج. أعد المحاولة.', false, true)
    } finally {
      clearTimeout(until)
    }
  }
  const suspend = () => {
    if (!binding) return
    ticket++
    clearTimeout(timer)
    cover()
  }
  window.addEventListener('pagehide', suspend)
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload() })
  document.addEventListener('visibilitychange', () => {
    if (!binding) return
    if (document.hidden) suspend()
    else void verify()
  })
  gate.hidden = false
  if (!await verify()) return null
  return {
    accepts(value) {
      if (closed || signingOut || document.hidden) return false
      if (binding !== value) {
        reset()
        return false
      }
      return true
    }
  }
}

export function gateHtml(title) {
  return `<div id="hrb-gate" hidden>
  <div id="hrb-access">
    <strong>${title}</strong>
    <p role="status" id="hrb-session-state">جارٍ التحقق من حسابك…</p>
    <a id="hrb-enter" hidden>تسجيل الدخول الموحّد</a>
    <button type="button" id="hrb-retry" hidden>إعادة التحقق</button>
  </div>
  <button type="button" id="hrb-leave" hidden>تسجيل الخروج</button>
</div>`
}

export const gateCss = `
#hrb-gate [hidden],#hrb-gate[hidden],html.hrb-locked body>:not(#hrb-gate){display:none!important}
#hrb-gate{box-sizing:border-box;direction:rtl;display:flex;justify-content:flex-end;padding:.5rem 5%;align-items:center;gap:1rem;flex-wrap:wrap}
html.hrb-locked #hrb-gate{min-height:88vh;justify-content:center;align-content:center;text-align:center}
#hrb-access{width:100%;margin-inline:auto;line-height:1.85;padding:1.5rem 0}
#hrb-access strong{display:block;font-size:clamp(1.3rem,4vw,1.8rem);font-weight:750}
#hrb-session-state{margin:1rem auto;max-width:34rem;color:inherit;font-size:1rem}
#hrb-gate a,#hrb-gate button{display:inline-block;box-sizing:border-box;margin:.2rem;padding:.6rem 1rem;cursor:pointer;min-height:42px;max-width:100%;font:inherit;text-decoration:none;border-radius:.75rem}
#hrb-gate a{background:#126252;color:#fff;border:1px solid #126252}
#hrb-gate button{border:1px solid currentColor;background:transparent;color:inherit}
#hrb-gate #hrb-leave{font-size:.875rem}
#hrb-gate :focus-visible{outline:3px solid currentColor;outline-offset:3px}
`
