import type { AuditEvent, ProviderKind, UsageEntry } from "./contracts";

export interface ProviderRequest<T> {
  tenantId: string;
  userId: string;
  jobId: string;
  idempotencyKey: string;
  payload: T;
}
export interface ProviderResult<T> {
  value: T;
  usage: Omit<UsageEntry, "tenantId" | "userId" | "jobId" | "providerId">;
}
export interface ProviderAdapter<I = unknown, O = unknown> {
  id: string;
  kind: ProviderKind;
  healthCheck(): Promise<boolean>;
  execute(
    request: ProviderRequest<I>,
    signal: AbortSignal
  ): Promise<ProviderResult<O>>;
}
export interface ProviderPolicy {
  timeoutMs: number;
  maxAttempts: number;
  failureThreshold: number;
  cooldownMs: number;
}

type State = { failures: number; openUntil: number };

export class ProviderTimeoutError extends Error {
  constructor(providerId: string, timeoutMs: number) {
    super(`Provider ${providerId} exceeded ${timeoutMs}ms timeout`);
    this.name = "ProviderTimeoutError";
  }
}

export class ProviderRegistry {
  private readonly adapters = new Map<string, ProviderAdapter>();
  private readonly states = new Map<string, State>();
  private readonly completed = new Map<string, ProviderResult<unknown>>();
  private readonly inFlight = new Map<
    string,
    Promise<ProviderResult<unknown>>
  >();
  readonly usage: UsageEntry[] = [];
  readonly audit: AuditEvent[] = [];

  constructor(
    private readonly policy: ProviderPolicy = {
      timeoutMs: 5_000,
      maxAttempts: 2,
      failureThreshold: 3,
      cooldownMs: 30_000,
    }
  ) {}

  register(adapter: ProviderAdapter): void {
    if (this.adapters.has(adapter.id))
      throw new Error(`Provider already registered: ${adapter.id}`);
    this.adapters.set(adapter.id, adapter);
    this.states.set(adapter.id, { failures: 0, openUntil: 0 });
  }

  async invoke<I, O>(
    kind: ProviderKind,
    request: ProviderRequest<I>,
    preferredIds: string[]
  ): Promise<ProviderResult<O>> {
    const cacheKey = `${request.tenantId}:${kind}:${request.idempotencyKey}`;
    const cached = this.completed.get(cacheKey);
    if (cached) return cached as ProviderResult<O>;
    const running = this.inFlight.get(cacheKey);
    if (running) return running as Promise<ProviderResult<O>>;
    const invocation = this.invokeOnce<I, O>(
      kind,
      request,
      preferredIds,
      cacheKey
    );
    this.inFlight.set(cacheKey, invocation);
    try {
      return await invocation;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  private async invokeOnce<I, O>(
    kind: ProviderKind,
    request: ProviderRequest<I>,
    preferredIds: string[],
    cacheKey: string
  ): Promise<ProviderResult<O>> {
    let lastError: unknown = new Error(`No healthy provider for ${kind}`);
    for (const id of preferredIds) {
      const adapter = this.adapters.get(id);
      const state = this.states.get(id);
      if (
        !adapter ||
        adapter.kind !== kind ||
        !state ||
        state.openUntil > Date.now()
      )
        continue;
      try {
        if (!(await adapter.healthCheck())) continue;
      } catch {
        continue;
      }
      for (let attempt = 1; attempt <= this.policy.maxAttempts; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          this.policy.timeoutMs
        );
        try {
          const result = (await Promise.race([
            adapter.execute(request, controller.signal),
            new Promise<never>((_, reject) => {
              controller.signal.addEventListener(
                "abort",
                () =>
                  reject(new ProviderTimeoutError(id, this.policy.timeoutMs)),
                { once: true }
              );
            }),
          ])) as ProviderResult<O>;
          clearTimeout(timer);
          state.failures = 0;
          this.completed.set(cacheKey, result);
          this.usage.push({
            tenantId: request.tenantId,
            userId: request.userId,
            jobId: request.jobId,
            providerId: id,
            ...result.usage,
          });
          this.audit.push({
            tenantId: request.tenantId,
            actorId: request.userId,
            action: "provider.invoke",
            resourceType: kind,
            resourceId: request.jobId,
            outcome: "ALLOWED",
            metadata: { providerId: id, attempt },
            occurredAt: new Date(),
          });
          return result;
        } catch (error) {
          clearTimeout(timer);
          lastError = error;
          state.failures++;
          if (state.failures >= this.policy.failureThreshold)
            state.openUntil = Date.now() + this.policy.cooldownMs;
        }
      }
    }
    this.audit.push({
      tenantId: request.tenantId,
      actorId: request.userId,
      action: "provider.invoke",
      resourceType: kind,
      resourceId: request.jobId,
      outcome: "FAILED",
      occurredAt: new Date(),
    });
    throw lastError;
  }
}
