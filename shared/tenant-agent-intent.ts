import { normalizeCommandText } from "./tenant-commands.ts";

// The first words must name an agent. A mention in a question isn't an invocation.
const invocation = /^(?:(?:يا|استدعي?|استدعاء|شغل|فعل|نادي?)(?: لي)? )?(?:(?:مسؤول|مسئول|مسوول|مسول|وكيل) (الصيان[هة]|الاستدعاءات)|(?:وكيل )?(المحرك الذكي))(?=$|[\s،,:؛؟.!-])/u;

export function parseTenantAgentInvocation(message: string) {
  const text = normalizeCommandText(message)
    .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ").trim();
  const match = invocation.exec(text);
  if (!match) return null;
  const role = match[2] ? "engine" : match[1].startsWith("الصيان") ? "maintenance" : "dispatcher";
  return { role, detail: text.slice(match[0].length).trim() };
}

export function isTenantAgentInvocation(message: string): boolean {
  return parseTenantAgentInvocation(message) !== null;
}
