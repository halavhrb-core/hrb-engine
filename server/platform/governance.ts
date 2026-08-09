export type Actor = {
  tenantId: string;
  userId: string;
  permissions: ReadonlySet<string>;
};

export class PlatformError extends Error {
  constructor(
    public readonly code: string,
    message = code
  ) {
    super(message);
  }
}

export function authorize(
  actor: Actor,
  tenantId: string,
  permission: string
): void {
  if (actor.tenantId !== tenantId) throw new PlatformError("TENANT_MISMATCH");
  if (!actor.permissions.has("*") && !actor.permissions.has(permission)) {
    throw new PlatformError("FORBIDDEN");
  }
}

export type DomainEvent<T = unknown> = Readonly<{
  id: string;
  type: string;
  tenantId: string;
  occurredAt: Date;
  payload: T;
  correlationId?: string;
  causationId?: string;
}>;

/** Transactional outbox boundary. Persistence adapters insert these beside state changes. */
export class EventOutbox {
  readonly events: DomainEvent[] = [];
  emit<T>(tenantId: string, type: string, payload: T): DomainEvent<T> {
    const event = Object.freeze({
      id: crypto.randomUUID(),
      tenantId,
      type,
      payload,
      occurredAt: new Date(),
    });
    this.events.push(event);
    return event;
  }
}

export function page<T>(rows: readonly T[], limit = 50, offset = 0) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new PlatformError("INVALID_PAGE_SIZE");
  if (!Number.isInteger(offset) || offset < 0)
    throw new PlatformError("INVALID_OFFSET");
  return {
    items: rows.slice(offset, offset + limit),
    limit,
    offset,
    total: rows.length,
  };
}

export function assertVersion(actual: number, expected: number): void {
  if (actual !== expected) throw new PlatformError("VERSION_CONFLICT");
}
