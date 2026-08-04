import { createHash } from "node:crypto";
import type { AuditEvent } from "./contracts";

export interface ChainedAuditEvent extends AuditEvent {
  sequence: number;
  previousHash: string;
  hash: string;
}
export interface AuditRepository {
  last(tenantId: string): Promise<ChainedAuditEvent | undefined>;
  append(event: ChainedAuditEvent): Promise<void>;
  list(tenantId: string): Promise<ChainedAuditEvent[]>;
}

function digest(event: Omit<ChainedAuditEvent, "hash">): string {
  return createHash("sha256")
    .update(
      JSON.stringify({ ...event, occurredAt: event.occurredAt.toISOString() })
    )
    .digest("hex");
}

export class AuditTrail {
  constructor(private readonly repository: AuditRepository) {}
  async append(event: AuditEvent): Promise<ChainedAuditEvent> {
    const previous = await this.repository.last(event.tenantId);
    const unsigned = {
      ...event,
      sequence: (previous?.sequence ?? 0) + 1,
      previousHash: previous?.hash ?? "GENESIS",
    };
    const chained = { ...unsigned, hash: digest(unsigned) };
    await this.repository.append(chained);
    return chained;
  }
  async verify(tenantId: string): Promise<boolean> {
    const events = await this.repository.list(tenantId);
    return events.every((event, index) => {
      const { hash, ...unsigned } = event;
      return (
        event.sequence === index + 1 &&
        event.previousHash === (events[index - 1]?.hash ?? "GENESIS") &&
        hash === digest(unsigned)
      );
    });
  }
}

export class MemoryAuditRepository implements AuditRepository {
  private readonly events: ChainedAuditEvent[] = [];
  async last(tenantId: string) {
    return structuredClone(
      this.events.filter(event => event.tenantId === tenantId).at(-1)
    );
  }
  async append(event: ChainedAuditEvent) {
    this.events.push(structuredClone(event));
  }
  async list(tenantId: string) {
    return structuredClone(
      this.events.filter(event => event.tenantId === tenantId)
    );
  }
}
