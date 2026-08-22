export type ConnectorLifecycleState =
  | "DISCOVERED"
  | "DOCUMENTED"
  | "SANDBOXED"
  | "MAPPED"
  | "READ_ONLY_VERIFIED"
  | "RECONCILED"
  | "WRITE_DRY_RUN"
  | "WRITE_APPROVED"
  | "ACTIVE"
  | "SUSPENDED"
  | "REVOKED";

export type SparePartsSourceConnectorId =
  | "new_point_2026"
  | "aman_alshamel"
  | "hikvision_ids_7204huhi_m1_s";

export interface SparePartsSourceConnector {
  id: SparePartsSourceConnectorId;
  displayName: string;
  domain: "business_system" | "security_device";
  lifecycle: ConnectorLifecycleState;
  evidence: string[];
  allowedInterfaces: string[];
  blockedUntilVerified: string[];
  customerDataAllowed: false;
  writeBackEnabled: false;
}

/**
 * Field-surveyed source candidates for the spare-parts pilot.
 *
 * These entries are intentionally fail-closed. They document what was actually
 * observed and what interfaces may be evaluated; they do not authorize access
 * to customer data, credentials, or production writes.
 */
export const SPARE_PARTS_SOURCE_CONNECTORS: readonly SparePartsSourceConnector[] = [
  {
    id: "new_point_2026",
    displayName: "New Point 2026 V6.210",
    domain: "business_system",
    lifecycle: "DISCOVERED",
    evidence: [
      "Windows workstation shows New Point 2026 V6.210",
      "Shortcut points to C:\\New Point\\Data",
      "Database engine and file format are not yet verified",
    ],
    allowedInterfaces: [
      "official_api",
      "vendor_sdk",
      "approved_export_csv_excel_json_xml",
      "approved_read_only_database_view",
    ],
    blockedUntilVerified: [
      "database_engine",
      "vendor_export_specification",
      "field_dictionary",
      "sandbox_or_test_company",
      "licensing_permission",
    ],
    customerDataAllowed: false,
    writeBackEnabled: false,
  },
  {
    id: "aman_alshamel",
    displayName: "Aman Soft / AlShamel",
    domain: "business_system",
    lifecycle: "DISCOVERED",
    evidence: [
      "Aman Soft / AlShamel web login was observed",
      "Exact edition and version are not yet verified",
    ],
    allowedInterfaces: [
      "official_rest_soap_graphql_api",
      "vendor_sdk",
      "approved_export_csv_excel_json_xml",
      "approved_read_only_database_view",
    ],
    blockedUntilVerified: [
      "exact_product_edition",
      "exact_version",
      "official_api_or_export_specification",
      "field_dictionary",
      "sandbox_or_test_company",
      "licensing_permission",
    ],
    customerDataAllowed: false,
    writeBackEnabled: false,
  },
  {
    id: "hikvision_ids_7204huhi_m1_s",
    displayName: "Hikvision iDS-7204HUHI-M1/S",
    domain: "security_device",
    lifecycle: "DISCOVERED",
    evidence: [
      "Recorder model iDS-7204HUHI-M1/S observed",
      "At least Camera 01 through Camera 04 observed",
    ],
    allowedInterfaces: ["official_isapi", "official_hikvision_sdk"],
    blockedUntilVerified: [
      "firmware_version",
      "supported_official_interface",
      "least_privilege_service_account",
      "approved_event_metadata_scope",
    ],
    customerDataAllowed: false,
    writeBackEnabled: false,
  },
] as const;

export function getSparePartsSourceConnector(id: SparePartsSourceConnectorId) {
  return SPARE_PARTS_SOURCE_CONNECTORS.find((connector) => connector.id === id);
}

export function getBlockedDiscoveryItems(id: SparePartsSourceConnectorId): string[] {
  return [...(getSparePartsSourceConnector(id)?.blockedUntilVerified ?? [])];
}
