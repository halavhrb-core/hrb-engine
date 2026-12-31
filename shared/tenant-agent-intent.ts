import { containsCommandSecret, normalizeCommandText, parseTenantCommand } from "./tenant-commands.ts";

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

// Commands and delegated operations may contain internal names or fields.
// Keep the same exclusion at both ends of the advisor's history boundary.
export function localAdvisorText(content: string): boolean {
  return containsCommandSecret(content) || isTenantAgentInvocation(content) || content.split(/\r?\n/).some(line =>
    isTenantAgentInvocation(line) || parseTenantCommand(line) !== null
  );
}

type Turn = { role: "user" | "assistant"; content: string };
type AdvisorTurn = Turn & {
  advisorQuestion?: string;
  localOnly?: boolean;
  command?: unknown;
  receipt?: unknown;
};

// The server accepts a 1,800-character new question, but only 1,600
// characters per historical turn. Drop the whole pair instead of sending
// a fragment, an unmatched answer or metadata from a command card.
export function advisorHistory(turns: readonly AdvisorTurn[]): Turn[] {
  const output: Turn[] = [];
  for (let i = turns.length - 1; i >= 0 && output.length < 8; i--) {
    const turn = turns[i];
    if (turn.role !== "assistant" || turn.localOnly || turn.command || turn.receipt) continue;
    const question = turn.advisorQuestion?.trim();
    const answer = turn.content.trim();
    if (!question || !answer || question.length > 1600 || answer.length > 1600) continue;
    if (localAdvisorText(question) || localAdvisorText(answer)) continue;
    output.unshift({ role: "user", content: question }, { role: "assistant", content: answer });
  }
  return output;
}
