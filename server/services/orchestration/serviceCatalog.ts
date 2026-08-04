import type {
  ServiceDefinition,
  ServiceStatus,
  TenantServiceConfig,
} from "./contracts";

export class ServiceCatalog {
  private readonly definitions = new Map<string, ServiceDefinition>();
  private readonly tenantConfigs = new Map<string, TenantServiceConfig>();

  register(definition: ServiceDefinition): void {
    if (this.definitions.has(definition.key))
      throw new Error(`Service already registered: ${definition.key}`);
    this.definitions.set(definition.key, structuredClone(definition));
  }

  configure(config: TenantServiceConfig): void {
    if (!this.definitions.has(config.serviceKey))
      throw new Error(`Unknown service: ${config.serviceKey}`);
    this.tenantConfigs.set(
      `${config.tenantId}:${config.serviceKey}`,
      structuredClone(config)
    );
  }

  list(tenantId: string): Array<ServiceDefinition & { status: ServiceStatus }> {
    return Array.from(this.definitions.values()).map(definition => ({
      ...structuredClone(definition),
      status: this.status(tenantId, definition.key),
    }));
  }

  status(tenantId: string, serviceKey: string): ServiceStatus {
    const definition = this.definitions.get(serviceKey);
    if (!definition) throw new Error(`Unknown service: ${serviceKey}`);
    const config = this.tenantConfigs.get(`${tenantId}:${serviceKey}`);
    if (!config)
      return definition.requiresSubscription
        ? "NEEDS_SUBSCRIPTION"
        : definition.requiresConnector
          ? "NEEDS_CONNECTOR"
          : "AVAILABLE";
    if (config.forbidden) return "FORBIDDEN";
    if (!config.enabled) return "DISABLED";
    if (definition.requiresSubscription && !config.subscriptionReady)
      return "NEEDS_SUBSCRIPTION";
    if (definition.requiresConnector && !config.connectorReady)
      return "NEEDS_CONNECTOR";
    if (definition.providerKind && !config.providerId) return "NEEDS_SETUP";
    return "ENABLED";
  }
}
