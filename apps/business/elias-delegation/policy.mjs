// The trusted signer reads the owner session, registry, approval and durable
// ledger itself. It must NEVER sign a caller-provided object or chat message.
// Self-contained so the exact same function can run in an n8n Code node.
export function planDelegation(envelope, pinnedPublicKey, crypto, now = Date.now()) {
  const receipt = (status, data = {}) => ({
    policy: "madar.elias.plan.v1", stage: "DRAFT", executed: false, status, ...data,
  });
  const exact = (obj, keys) => obj !== null && typeof obj === "object" &&
    !Array.isArray(obj) && Object.keys(obj).length === keys.length &&
    keys.every(k => Object.hasOwn(obj, k));
  const uuid = value => typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
  if (!pinnedPublicKey || !crypto) return receipt("BLOCKED_UNCONFIGURED");
  if (!exact(envelope, ["signed", "signature"]) || typeof envelope.signed !== "string" ||
      envelope.signed.length > 2048 || typeof envelope.signature !== "string" ||
      !/^[A-Za-z0-9_-]{86}$/.test(envelope.signature)) return receipt("DENIED");
  let job;
  try {
    const key = crypto.createPublicKey(pinnedPublicKey);
    const signature = Buffer.from(envelope.signature, "base64url");
    if (key.asymmetricKeyType !== "ed25519" ||
        signature.toString("base64url") !== envelope.signature ||
        !crypto.verify(null, Buffer.from(envelope.signed), key, signature)) return receipt("DENIED");
    job = JSON.parse(envelope.signed);
  } catch {
    return receipt("DENIED");
  }
  if (!exact(job, ["purpose", "scope", "principal", "coordinator", "requestId",
    "artifactSha256", "operation", "lease", "approvalId", "noProgress",
    "issuedAt", "expiresAt", "availableAgents"]) ||
    job.purpose !== "madar.elias.plan.v1" || job.scope !== "business" ||
    job.principal !== "active-platform-owner" || job.coordinator !== "coordinator" ||
    !uuid(job.requestId) || typeof job.artifactSha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(job.artifactSha256) ||
    !Number.isSafeInteger(job.noProgress) || job.noProgress < 0 ||
    !Number.isSafeInteger(job.issuedAt) || !Number.isSafeInteger(job.expiresAt) ||
    !Number.isSafeInteger(now) || job.issuedAt > now || now >= job.expiresAt ||
    job.expiresAt - job.issuedAt > 60000 ||
    (job.approvalId !== null && !uuid(job.approvalId)) ||
    !exact(job.lease, ["state", "id"]) || !uuid(job.lease.id) ||
    !Array.isArray(job.availableAgents) || job.availableAgents.length > 4 ||
    new Set(job.availableAgents).size !== job.availableAgents.length ||
    job.availableAgents.some(id => !["platform-maintenance", "quality-review",
      "integrations", "ai-automation"].includes(id))) return receipt("DENIED");

  // Allow-list only. Google data remains in Madar. No connector tokens or
  // mailbox/Drive content can be sent in this protocol.
  const routes = new Map([
    ["gmail.connection.read", "integrations"],
    ["drive.connection.read", "integrations"],
    ["build.verify", "platform-maintenance"],
    ["quality.review", "quality-review"],
    ["automation.review", "ai-automation"],
    ["web.design", null], ["video.create", null], ["image.create", null],
    ["asset.3d", null], ["grok.brief", null], ["build.create", null],
    ["release.public", null], ["budget.spend", null],
  ]);
  if (!routes.has(job.operation)) return receipt("DENIED");
  const task = { requestId: job.requestId, operation: job.operation };
  if (job.noProgress >= 2) return receipt("STOPPED", task);
  if (job.lease.state === "DUPLICATE") return receipt("DUPLICATE", task);
  if (job.lease.state !== "RESERVED") return receipt("BLOCKED_LEDGER", task);
  if (["release.public", "budget.spend"].includes(job.operation) && !job.approvalId)
    return receipt("AWAITING_OWNER_APPROVAL", task);
  const agentId = routes.get(job.operation);
  if (!agentId || !job.availableAgents.includes(agentId))
    return receipt("QUEUE_MISSING_CAPABILITY", task);
  // A proposal cannot be consumed without an atomic ledger transition by
  // the trusted parent. No writes, agent calls, or claims of execution here.
  return receipt("NEEDS_LEDGER_COMMIT", {
    ...task, agentId, permission: job.operation, leaseId: job.lease.id,
    artifactSha256: job.artifactSha256, expiresAt: job.expiresAt,
  });
}

// Internal parent only. Recompute locally rather than trusting a workflow
// response. The PostgreSQL adapter must check expiry, policy, canonical
// operation key, artifact, owner and lease in the SAME transaction as CAS.
// Commit the plan only; never grant a permission or execute from this return.
export async function commitPlan(envelope, pin, crypto, ledger) {
  const plan = planDelegation(envelope, pin, crypto);
  if (plan.status !== "NEEDS_LEDGER_COMMIT") return plan;
  const { policy, stage, executed, requestId, operation } = plan;
  const result = status => ({ policy, stage, executed, requestId, operation, status });
  try {
    const state = await ledger.commitPlanOnce(Object.freeze(plan));
    if (state === "COMMITTED") return { ...result("PLAN_RECORDED"), agentId: plan.agentId };
    if (state === "DUPLICATE") return result("DUPLICATE");
  } catch {
    // A lost reply can hide a successful commit. Query the receipt before retry.
  }
  return result("BLOCKED_LEDGER");
}
