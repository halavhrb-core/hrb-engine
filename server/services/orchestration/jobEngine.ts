export type JobStatus =
  | "PENDING_APPROVAL"
  | "QUEUED"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELLED";

export interface ServiceJob {
  id: string;
  tenantId: string;
  userId: string;
  serviceKey: string;
  idempotencyKey: string;
  status: JobStatus;
  attempt: number;
  maxAttempts: number;
  approvalId?: string;
  errorCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobRepository {
  create(job: ServiceJob): Promise<ServiceJob>;
  findByIdempotency(
    tenantId: string,
    serviceKey: string,
    key: string
  ): Promise<ServiceJob | undefined>;
  get(tenantId: string, jobId: string): Promise<ServiceJob | undefined>;
  update(job: ServiceJob): Promise<void>;
}

const ALLOWED: Record<JobStatus, JobStatus[]> = {
  PENDING_APPROVAL: ["QUEUED", "CANCELLED"],
  QUEUED: ["RUNNING", "CANCELLED"],
  RUNNING: ["SUCCEEDED", "FAILED", "CANCELLED"],
  SUCCEEDED: [],
  FAILED: ["QUEUED", "CANCELLED"],
  CANCELLED: [],
};

export class JobEngine {
  constructor(private readonly repository: JobRepository) {}

  async create(
    input: Omit<
      ServiceJob,
      "status" | "attempt" | "createdAt" | "updatedAt"
    > & { approvalRequired: boolean }
  ): Promise<ServiceJob> {
    const existing = await this.repository.findByIdempotency(
      input.tenantId,
      input.serviceKey,
      input.idempotencyKey
    );
    if (existing) return existing;
    const now = new Date();
    const { approvalRequired, ...jobInput } = input;
    return this.repository.create({
      ...jobInput,
      status: approvalRequired ? "PENDING_APPROVAL" : "QUEUED",
      attempt: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  async transition(
    tenantId: string,
    jobId: string,
    status: JobStatus,
    errorCode?: string
  ): Promise<ServiceJob> {
    const job = await this.repository.get(tenantId, jobId);
    if (!job) throw new Error("Job not found");
    if (!ALLOWED[job.status].includes(status))
      throw new Error(`Invalid job transition: ${job.status} -> ${status}`);
    if (
      status === "QUEUED" &&
      job.status === "FAILED" &&
      job.attempt >= job.maxAttempts
    )
      throw new Error("Job retry limit reached");
    job.status = status;
    if (status === "RUNNING") job.attempt++;
    job.errorCode = errorCode;
    job.updatedAt = new Date();
    await this.repository.update(job);
    return job;
  }
}

/** Test/development repository only. Production composition must inject a durable repository. */
export class MemoryJobRepository implements JobRepository {
  private readonly jobs = new Map<string, ServiceJob>();
  async create(job: ServiceJob): Promise<ServiceJob> {
    const unique = `${job.tenantId}:${job.serviceKey}:${job.idempotencyKey}`;
    if (
      Array.from(this.jobs.values()).some(
        item =>
          `${item.tenantId}:${item.serviceKey}:${item.idempotencyKey}` ===
          unique
      )
    )
      throw new Error("Duplicate idempotency key");
    this.jobs.set(`${job.tenantId}:${job.id}`, structuredClone(job));
    return structuredClone(job);
  }
  async findByIdempotency(tenantId: string, serviceKey: string, key: string) {
    const job = Array.from(this.jobs.values()).find(
      item =>
        item.tenantId === tenantId &&
        item.serviceKey === serviceKey &&
        item.idempotencyKey === key
    );
    return job && structuredClone(job);
  }
  async get(tenantId: string, jobId: string) {
    const job = this.jobs.get(`${tenantId}:${jobId}`);
    return job && structuredClone(job);
  }
  async update(job: ServiceJob) {
    if (!this.jobs.has(`${job.tenantId}:${job.id}`))
      throw new Error("Job not found");
    this.jobs.set(`${job.tenantId}:${job.id}`, structuredClone(job));
  }
}
