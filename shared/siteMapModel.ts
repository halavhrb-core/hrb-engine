import {
  calculateRectangularAreaM2,
  isPersistedMeasurementCalibrationValid,
  normalizeMeasurementDimensions,
} from "./measurementAccuracy";

export type MeasurementState = "MEASURED" | "ESTIMATED" | "NOT_MEASURED";
export type VisibilityState = "VERIFIED" | "PARTIAL" | "NOT_VISIBLE";

export type SiteMapInput = {
  sites: Array<{
    id: number;
    code: string;
    name: string;
    address: string | null;
    profile: Record<string, unknown> | null;
  }>;
  sessions: Array<{
    siteId: number;
    sessionId: string;
    title: string;
    status: string;
    readinessPercent: number;
    updatedAt: string;
  }>;
  zones: Array<{
    sessionId: string;
    zoneId: string;
    floorNo: number;
    nameAr: string;
    zoneType: string;
    areaM2: number | null;
    lengthM?: number | null;
    widthM?: number | null;
    heightM?: number | null;
    estimatedAreaM2?: number | null;
    measurementSource: string | null;
    measurementConfirmed: boolean;
    coveragePercent: number;
    auditStatus: string;
    auditReport?: unknown;
  }>;
  accessPoints: Array<{
    sessionId: string;
    zoneId: string;
    taskId: string;
    labelAr: string;
    status: string;
    qualityStatus: string | null;
  }>;
  cameraFindings: Array<{
    sessionId: string;
    zoneId: string;
    findingId: string;
    findingType: string;
    labelAr: string;
    riskLevel: string;
    confidence: number;
  }>;
  devices: Array<{
    siteId: number;
    zoneId: string | null;
    id: string;
    name: string;
    deviceType: string;
    connectionMethod: string;
    status: string;
  }>;
};

function hasConsistentPersistedDimensions(
  zone: SiteMapInput["zones"][number],
): boolean {
  if (zone.lengthM == null || zone.widthM == null || zone.areaM2 == null) {
    return false;
  }
  try {
    const dimensions = normalizeMeasurementDimensions({
      lengthM: Number(zone.lengthM),
      widthM: Number(zone.widthM),
      heightM: zone.heightM == null ? null : Number(zone.heightM),
      areaM2: Number(zone.areaM2),
    });
    return (
      dimensions.areaM2 ===
      calculateRectangularAreaM2(dimensions.lengthM, dimensions.widthM)
    );
  } catch {
    return false;
  }
}

function measurementState(zone: SiteMapInput["zones"][number]): MeasurementState {
  if (
    zone.measurementConfirmed &&
    hasConsistentPersistedDimensions(zone) &&
    isPersistedMeasurementCalibrationValid(
      zone.measurementSource,
      zone.auditReport,
      {
        sessionId: zone.sessionId,
        zoneId: zone.zoneId,
        dimensions: {
          lengthM: Number(zone.lengthM),
          widthM: Number(zone.widthM),
          heightM: zone.heightM == null ? null : Number(zone.heightM),
          areaM2: Number(zone.areaM2),
        },
      },
    )
  ) {
    return "MEASURED";
  }
  if (Number(zone.estimatedAreaM2) > 0) return "ESTIMATED";
  return "NOT_MEASURED";
}

function visibilityState(zone: SiteMapInput["zones"][number]): VisibilityState {
  if (zone.coveragePercent >= 100 && zone.auditStatus === "PASS") return "VERIFIED";
  if (zone.coveragePercent > 0) return "PARTIAL";
  return "NOT_VISIBLE";
}

export function buildLocalSiteMaps(input: SiteMapInput) {
  return input.sites.map(site => {
    const session = input.sessions
      .filter(candidate => candidate.siteId === site.id)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] ?? null;
    const sessionId = session?.sessionId;
    const devices = input.devices.filter(device => device.siteId === site.id);
    const zones = sessionId
      ? input.zones.filter(zone => zone.sessionId === sessionId).map(zone => {
          const measure = measurementState(zone);
          return {
            zoneId: zone.zoneId,
            floorNo: zone.floorNo,
            nameAr: zone.nameAr,
            zoneType: zone.zoneType,
            areaM2:
              measure === "MEASURED"
                ? zone.areaM2
                : measure === "ESTIMATED"
                  ? zone.estimatedAreaM2 ?? null
                  : null,
            measurementState: measure,
            measurementSource: zone.measurementSource,
            coveragePercent: zone.coveragePercent,
            visibilityState: visibilityState(zone),
            devices: devices.filter(device => device.zoneId === zone.zoneId),
            accessPoints: input.accessPoints
              .filter(point => point.sessionId === sessionId && point.zoneId === zone.zoneId)
              .map(point => ({
                ...point,
                evidenceState:
                  point.status === "CAPTURED" && point.qualityStatus === "ACCEPTED"
                    ? ("VERIFIED" as const)
                    : ("UNVERIFIED" as const),
              })),
            cameraFindings: input.cameraFindings.filter(
              finding => finding.sessionId === sessionId && finding.zoneId === zone.zoneId,
            ),
          };
        })
      : [];
    const floors = [...new Set(zones.map(zone => zone.floorNo))]
      .sort((a, b) => a - b)
      .map(floorNo => ({ floorNo, zones: zones.filter(zone => zone.floorNo === floorNo) }));
    const currentZoneIds = new Set(zones.map(zone => zone.zoneId));
    const unmappedDevices = devices.filter(
      device => device.zoneId == null || !currentZoneIds.has(device.zoneId),
    );

    return {
      ...site,
      session,
      floors,
      devices,
      unmappedDevices,
      summary: {
        zoneCount: zones.length,
        measuredZones: zones.filter(zone => zone.measurementState === "MEASURED").length,
        estimatedZones: zones.filter(zone => zone.measurementState === "ESTIMATED").length,
        notMeasuredZones: zones.filter(zone => zone.measurementState === "NOT_MEASURED").length,
        verifiedVisibleZones: zones.filter(zone => zone.visibilityState === "VERIFIED").length,
        partialVisibleZones: zones.filter(zone => zone.visibilityState === "PARTIAL").length,
        notVisibleZones: zones.filter(zone => zone.visibilityState === "NOT_VISIBLE").length,
        accessPointCount: zones.reduce((sum, zone) => sum + zone.accessPoints.length, 0),
        blindSpotCount: zones.reduce(
          (sum, zone) => sum + zone.cameraFindings.filter(f => f.findingType === "BLIND_SPOT").length,
          0,
        ),
        deviceCount: devices.length,
        mappedDeviceCount: devices.length - unmappedDevices.length,
        unmappedDeviceCount: unmappedDevices.length,
      },
    };
  });
}



