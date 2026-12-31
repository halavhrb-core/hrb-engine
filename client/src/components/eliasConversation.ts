export const checkText = "فحص الشات";

// This is a display hint in an Elias reply. It never changes task status.
export function teamSummary(answer: string) {
  const lines = answer.trimEnd().split(/\r?\n/u);
  if (lines.length < 4 || lines.at(-4) !== "حصيلة الفريق" ||
      lines.filter(line => line === "حصيلة الفريق").length !== 1) return;
  const labels = ["المشاركة", "الدليل", "المتابعة"];
  const fields = lines.slice(-3).map((line, i) => {
    const prefix = labels[i] + " — ";
    return line.startsWith(prefix) ? line.slice(prefix.length).trim() : "";
  });
  if (fields.some(value => !value || value.length > 600 ||
      /[\u202a-\u202e\u2066-\u2069]/u.test(value))) return;
  return {
    body: lines.slice(0, -4).join("\n").trimEnd(),
    items: labels.map((label, i) => ({ label, value: fields[i] })),
  };
}

type Message = { output: string; receipt: string; report?: string };

export class ChatIssue extends Error {
  readonly denied: boolean;
  readonly notSent: boolean;
  constructor(message: string, denied = false, notSent = false) {
    super(message);
    this.denied = denied;
    this.notSent = notSent;
  }
}

// Fail closed for editor URLs, query strings, webhooks or non-cloud destinations.
// The authenticated status endpoint selects the workspace and agent.
export function privateAgentLink(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 200) return;
  const nativeChat = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.app\.n8n\.cloud\/assistant\/agents\/[A-Za-z0-9_-]{1,64}$/;
  return nativeChat.test(value) ? value : undefined;
}

// Refresh is read-only. A successful GET never proves that the agent replied.
export async function readOwnerStatus(signal: AbortSignal) {
  const response = await fetch("/api/owner/chat/status", {
    method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error",
    referrerPolicy: "no-referrer", signal,
  });
  if (response.status === 401 || response.status === 403) {
    throw new ChatIssue("يلزم الدخول بحساب المالك.", true);
  }
  if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
    throw new ChatIssue("تعذّر قراءة حالة المحادثة. أعد فحص الإعدادات.");
  }
  const data = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!data || Array.isArray(data) || typeof data.configured !== "boolean" || typeof data.streaming !== "boolean") {
    throw new ChatIssue("تعذّر التحقق من إعدادات المحادثة.");
  }
  return { configured: data.configured, streaming: data.streaming, eliasUrl: data.eliasUrl };
}

export function readReply(value: unknown, check: boolean): Message {
  // A webhook may serialize its only result as a one-item list. Ambiguous
  // batches and nested lists cannot establish which receipt belongs to this turn.
  const item = Array.isArray(value) && value.length === 1 ? value[0] : value;
  const data = item && typeof item === "object" && !Array.isArray(item)
    ? item as Record<string, unknown>
    : null;
  if (
    data?.bridge !== "HRB_OWNER_ELIAS_V1" ||
    typeof data.receipt !== "string" || !/^[1-9][0-9]{0,19}$/.test(data.receipt) ||
    typeof data.output !== "string" || !data.output.trim() || data.output.length > 20000
  ) {
    throw new ChatIssue("لم يصل إيصال من إلياس. تحقّق من الاتصال قبل تكرار أي طلب.");
  }
  if (!check) return { output: data.output.trim(), receipt: data.receipt };
  const report = /^فحص شات إلياس رقم ([1-9][0-9]{0,19})(?=\s|$)/u.exec(data.output.trim())?.[1];
  if (!report || report === data.receipt) {
    throw new ChatIssue("وصل رد دون رقم فحص مستقل. أعد التحقق من الاتصال.");
  }
  return { output: data.output.trim(), receipt: data.receipt, report };
}

export async function postMessage(
  endpoint: Readonly<{ webhookUrl: "/api/owner/chat" }>,
  sessionId: string,
  question: string,
  signal: AbortSignal,
): Promise<Message> {
  const text = question.trim();
  if (!text || text.length > 8000) throw new ChatIssue("اكتب رسالة لا تتجاوز ٨٠٠٠ حرف.", false, true);
  const response = await fetch(endpoint.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    body: JSON.stringify({
      action: "sendMessage", sessionId, chatInput: text,
      metadata: { externalProcessingApproved: true },
    }),
  });
  if (response.status === 401 || response.status === 403) {
    throw new ChatIssue("يلزم الدخول بحساب المالك.", true);
  }
  if (response.status === 400 || response.status === 413) {
    throw new ChatIssue("لم تُرسل الرسالة. اختصرها واحذف البيانات الشخصية والمفاتيح والرموز.", false, true);
  }
  if (response.status === 503) throw new ChatIssue("اتصال مَدار بإلياس غير مهيّأ حاليًا.");
  if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
    throw new ChatIssue("تعذّر تأكيد الرد. تحقّق من الاتصال قبل تكرار أي طلب.");
  }
  return readReply(await response.json(), text === checkText);
}
