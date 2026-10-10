import fs from 'node:fs';
import { z } from 'zod';

const text = z.string().max(1600);
const snapshot = z.object({
  agent_id: z.literal('coordinator'),
  observed_at: z.string().datetime({ offset: true }),
  model_status: z.string().max(100),
  schedules: z.record(z.string(), z.object({ interval_hours: z.number().int().min(1).max(24), next_due: z.number().finite().nonnegative(), tool: z.literal('audit_registered_sources') })),
  observations: z.record(z.string(), z.object({ status: z.string().max(100), observed_at: z.string().datetime({ offset: true }).optional(), sources: z.array(z.object({ status: z.string().max(100) })).max(100) })),
  proposals: z.record(z.string(), z.object({
    version: z.number().int().positive(), status: z.literal('MODEL_PROPOSAL_NOT_BUSINESS_EXECUTION'),
    plan: z.object({ agent_id: z.string().max(80), reason: text, instruction: text, knowledge: z.array(z.string().max(300)).max(5), interval_hours: z.number().int().min(1).max(24) }),
  })),
});

export function parseCoordinatorStatus(raw: unknown, agents: Array<{id: string; name_ar: string}>, now = Date.now()) {
  const data = snapshot.parse(raw);
  const elapsed = now - Date.parse(data.observed_at);
  const fresh = elapsed >= 0 && elapsed <= 15 * 60_000;
  return {
    available: true as const, fresh, observedAt: data.observed_at, modelStatus: data.model_status,
    scope: 'SOURCE_AUDIT_AND_KNOWLEDGE_PLANNING' as const,
    specialists: agents.filter(a => a.id !== 'coordinator').map(a => {
      const schedule = data.schedules[a.id];
      const proposal = data.proposals[a.id];
      const observationTime = data.observations[a.id]?.observed_at;
      const age = observationTime ? now - Date.parse(observationTime) : Infinity;
      const observationFresh = age >= 0 && age <= (schedule?.interval_hours ?? 24) * 3_600_000;
      const validProposal = proposal?.plan.agent_id === a.id ? proposal : undefined;
      return {
        id: a.id, name: a.name_ar, observationFresh, observationAt: observationTime ?? null, sourceStatus: data.observations[a.id]?.status ?? 'UNVERIFIED',
        sourceCount: data.observations[a.id]?.sources.length ?? 0,
        intervalHours: schedule?.interval_hours ?? null,
        nextDue: schedule && schedule.next_due <= 8.64e12 ? new Date(schedule.next_due * 1000).toISOString() : null,
        proposal: validProposal ? { version: validProposal.version, ...validProposal.plan } : null,
      };
    }),
  };
}

export function readCoordinatorStatus(agents: Array<{id: string; name_ar: string}>) {
  try {
    const file = '/var/lib/hrb-coordinator/state.json';
    if (fs.statSync(file).size > 1024 * 1024) throw new Error('RECEIPT_TOO_LARGE');
    return parseCoordinatorStatus(JSON.parse(fs.readFileSync(file, 'utf8')), agents);
  } catch {
    return { available: false as const, fresh: false, observedAt: null, modelStatus: 'UNVERIFIED', scope: 'SOURCE_AUDIT_AND_KNOWLEDGE_PLANNING' as const, specialists: [] };
  }
}
