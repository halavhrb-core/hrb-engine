export type PaymentSimulationRuntimeInput = {
  nodeEnv?: string;
  simulationEnv?: string;
  databaseUrl?: string;
  configuredTenantId?: string;
  configuredActorOpenId?: string;
  requestTenantId: string;
  requestActorOpenId: string;
};

const SYNTHETIC_DATABASE = /(?:^|[_-])(simulation|test|acceptance)(?:[_-]|$)/i;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

/**
 * Keep payment simulation outside every production/customer session and
 * database. Identity still comes from the canonical signed session, but a
 * normal customer session is insufficient: the server must explicitly bind an
 * isolated loopback database, one synthetic tenant and one synthetic actor.
 */
export function assertIsolatedPaymentSimulationRuntime(input: PaymentSimulationRuntimeInput) {
  if (input.nodeEnv === "production") {
    throw new Error("PAYMENT_SIMULATION_PRODUCTION_DISABLED");
  }
  if (input.simulationEnv !== "isolated_test") {
    throw new Error("PAYMENT_SIMULATION_ISOLATED_ENV_REQUIRED");
  }

  let database: URL;
  try {
    database = new URL(input.databaseUrl || "");
  } catch {
    throw new Error("PAYMENT_SIMULATION_DATABASE_INVALID");
  }
  const databaseName = decodeURIComponent(database.pathname.replace(/^\//, ""));
  if (
    !/^postgres(?:ql)?:$/.test(database.protocol)
    || !LOOPBACK_HOSTS.has(database.hostname)
    || !SYNTHETIC_DATABASE.test(databaseName)
  ) {
    throw new Error("PAYMENT_SIMULATION_DATABASE_NOT_SYNTHETIC");
  }

  const configuredTenantId = input.configuredTenantId?.trim();
  if (!configuredTenantId || configuredTenantId !== input.requestTenantId) {
    throw new Error("PAYMENT_SIMULATION_TENANT_FORBIDDEN");
  }
  const configuredActorOpenId = input.configuredActorOpenId?.trim();
  if (!configuredActorOpenId || configuredActorOpenId !== input.requestActorOpenId) {
    throw new Error("PAYMENT_SIMULATION_ACTOR_FORBIDDEN");
  }

  return { databaseName, tenantId: configuredTenantId, actorOpenId: configuredActorOpenId };
}
