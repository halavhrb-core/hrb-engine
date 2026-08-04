export const SERVICE_STATUSES = [
  "AVAILABLE",
  "ENABLED",
  "NEEDS_SETUP",
  "NEEDS_CONNECTOR",
  "NEEDS_SUBSCRIPTION",
  "DISABLED",
  "FORBIDDEN",
] as const;

export type ServiceStatus = (typeof SERVICE_STATUSES)[number];
export type ProviderKind =
  | "ai"
  | "image"
  | "video"
  | "audio"
  | "translation"
  | "maps"
  | "email"
  | "whatsapp"
  | "sms"
  | "storage"
  | "signature";

export interface ServiceDefinition {
  key: string;
  name: { ar: string; en: string };
  requiredPermission: string;
  providerKind?: ProviderKind;
  requiresConnector?: boolean;
  requiresSubscription?: boolean;
  estimatedUnitCost?: { currency: string; amount: number; unit: string };
}

export interface TenantServiceConfig {
  tenantId: string;
  serviceKey: string;
  enabled: boolean;
  forbidden: boolean;
  connectorReady: boolean;
  subscriptionReady: boolean;
  providerId?: string;
}

export interface AuditEvent {
  tenantId: string;
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: "ALLOWED" | "DENIED" | "FAILED";
  metadata?: Record<string, string | number | boolean | null>;
  occurredAt: Date;
}

export interface UsageEntry {
  tenantId: string;
  userId: string;
  jobId: string;
  providerId: string;
  quantity: number;
  unit: string;
  costMinor: number;
  currency: string;
}
