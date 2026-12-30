const mailbox = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/;

// Both SMTP and Resend are reachable from the owner test as well as OTP.
// A held release must make neither path usable, even with valid credentials.
function mailAllowed() {
  const env = process.env;
  if (env.HRB_MADAR_MAIL_MODE !== undefined && env.HRB_MADAR_MAIL_MODE !== "enabled") return false;
  if (env.VITE_HRB_APP_SCOPE !== undefined && env.VITE_HRB_APP_SCOPE !== "business") return false;
  if (env.HRB_APP_SCOPE !== "business") {
    // Keep unscoped local tests, never allow an explicit non-business scope.
    return env.HRB_APP_SCOPE === undefined && env.NODE_ENV === "test" && !env.K_SERVICE &&
      !env.RESEND_FROM?.toLowerCase().includes("madar.hrb.it.com");
  }
  if (env.K_SERVICE && env.K_SERVICE !== "hrb-engine") return false;
  return true;
}

function smtpConfig(recipient?: string) {
  if (!mailAllowed()) return null;
  const host = process.env.SMTP_HOST?.trim();
  const portText = process.env.SMTP_PORT?.trim() || "587";
  const port = Number(portText);
  if (!host || /[\s/@\\?#]/.test(host) || !/^\d{1,5}$/.test(portText) ||
      port < 1 || port > 65535) return null;

  // Mailpit-style capture is restricted to development and loopback only.
  const localCapture = !!recipient && process.env.NODE_ENV !== "production" &&
    process.env.HRB_TEST_SMTP_CAPTURE === "true" &&
    (host === "127.0.0.1" || host === "localhost") &&
    recipient.toLowerCase() === process.env.HRB_TEST_EMAIL_RECIPIENT?.toLowerCase();
  if (localCapture) return { host, port, from: "otp@example.invalid", auth: undefined };

  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!user || /[\r\n]/.test(user) || !pass?.trim()) return null;
  // Some services use an API key name as the SMTP username. They need an
  // explicit sender. Never invent an address on an unrelated domain.
  const from = process.env.SMTP_FROM?.trim() || user;
  const address = from.match(/^[^<>\r\n]*<([^<>]+)>$/)?.[1] ?? from;
  if (/[\r\n]/.test(from) || !mailbox.test(address)) return null;
  return { host, port, from, auth: { user, pass } };
}


function resendConfig() {
  if (!mailAllowed()) return null;
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM?.trim();
  if (!key || /\s/.test(key) || !from || !mailbox.test(from)) return null;
  if (process.env.NODE_ENV === "production" || process.env.K_SERVICE ||
      from.toLowerCase().endsWith("@madar.hrb.it.com")) {
    if (process.env.HRB_MADAR_MAIL_MODE !== "enabled" ||
        from !== "no-reply@madar.hrb.it.com") return null;
  }
  return { key, from };
}

// An account-only sender must never be offered to subscribers.
const trialAddress = (from: string) => /@resend\.dev>?$/i.test(from);

export function emailReadiness() {
  const smtp = smtpConfig();
  const api = resendConfig();
  const provider = smtp ? "smtp" : api ? "resend" : null;
  const from = smtp?.from ?? api?.from;
  const trialOnly = !!from && trialAddress(from);
  return { provider, trialOnly, configured: !!provider && !trialOnly };
}

export function emailConfigured() { return emailReadiness().configured; }

export function canIssueMail(recipient: string) {
  const smtp = smtpConfig(recipient);
  return smtp ? !trialAddress(smtp.from) : emailConfigured();
}

export const MAIL_UNAVAILABLE = {
  error: "EMAIL_OTP_UNAVAILABLE",
  message: "الإرسال بالبريد غير متاح حاليًا. استخدم إحدى طرق الدخول الأخرى.",
};

export async function deliverMail(
  recipient: string,
  message: { subject: string; text: string; html?: string },
  idempotencyKey: string,
  ownerTest = false,
): Promise<boolean> {
  if (!mailbox.test(recipient) || (!ownerTest && !canIssueMail(recipient))) return false;
  const config = smtpConfig(recipient);
  try {
    if (!config) {
      const api = resendConfig();
      if (!api) return false;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: "Bearer " + api.key,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from: api.from, to: [recipient], ...message }),
      });
      if (!response.ok) return false;
      const receipt = await response.json() as { id?: unknown };
      return typeof receipt?.id === "string" && receipt.id.trim().length > 0;
    }
    const secure = config.port === 465;
    const { default: nodemailer } = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure,
      // Port 465 starts inside TLS. Other real relays must offer STARTTLS.
      requireTLS: !!config.auth && !secure,
      tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
      auth: config.auth,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });

    const result = await transporter.sendMail({ from: config.from, to: recipient, ...message });
    return result.accepted.length === 1 &&
      String(result.accepted[0]).toLowerCase() === recipient.toLowerCase();
  } catch {
    // Transport errors can include credentials and message contents.
    console.error("[Madar mail] Provider did not confirm acceptance");
    return false;
  }
}
