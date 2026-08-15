import { TRPCError } from "@trpc/server";
/**
 * HRB · tRPC Router — محرك المطابقة
 * يربط الواجهة بمحرك المطابقة TypeScript + قاعدة البيانات
 */
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { resolveTenantId } from "./_helpers";
import { vehicles, assetRatings, matchRequests, matchResults, marketZones } from "../../drizzle/schema";
import { eq, and, or, desc } from "drizzle-orm";
import {
  MatchingEngine,
  createShipmentRequest,
  Visibility,
  Availability,
  Relation,
  type AssetRecord,
  type ReputationProfile,
} from "../engine/matcher";
import {
  computeReputation,
  createRatingSample,
  Dimension,
} from "../engine/reputation";
import { createPoint, type MarketZone } from "../engine/geo";
import { TARIFF_TABLE } from "../engine/pricing";
import { randomUUID } from "crypto";

const engine = new MatchingEngine();

export const matchingRouter = router({
  // ── بحث عن أصول مطابقة ──────────────────────────────────
  search: protectedProcedure
    .input(
      z.object({
        originLat: z.number(),
        originLng: z.number(),
        destLat: z.number(),
        destLng: z.number(),
        weightTon: z.number().positive(),
        volumeM3: z.number().optional(),
        tempRequiredC: z.number().optional(),
        immediateDispatch: z.boolean().default(true),
        maxSearchRadiusKm: z.number().default(150),
        requiredCapabilities: z.array(z.string()).default(["FREIGHT"]),
        reeferHours: z.number().default(0),
        expectedWaitingHours: z.number().default(0),
        overnightNights: z.number().default(0),
        openDemandCount: z.number().default(0),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "قاعدة البيانات غير متاحة — لا يمكن تنفيذ المطابقة",
        });
      }
      const tenantId = resolveTenantId(ctx.user);
      const requestId = `REQ-${randomUUID().slice(0, 8).toUpperCase()}`;

      // حفظ الطلب في DB
      await db.insert(matchRequests).values({
        requestId,
        tenantId,
        originLat: String(input.originLat),
        originLng: String(input.originLng),
        destLat: String(input.destLat),
        destLng: String(input.destLng),
        weightTon: String(input.weightTon),
        volumeM3: input.volumeM3 ? String(input.volumeM3) : null,
        tempRequiredC: input.tempRequiredC ? String(input.tempRequiredC) : null,
        immediateDispatch: input.immediateDispatch,
        maxSearchRadiusKm: String(input.maxSearchRadiusKm),
        requiredCapabilities: JSON.stringify(input.requiredCapabilities),
        status: "searching",
        matchCount: 0,
      });

      // جلب الأصول من DB (المركبات النشطة)
      // The reserved version had no tenant predicate here, so a search would return a
      // competitor's fleet — plate numbers, live positions and prices. Whether HRB is a
      // shared marketplace or an internal tool is a decision for the owner; until then the
      // safe error is to show too little. Own tenant, plus assets whose owner has
      // explicitly published them. marketplace_visibility defaults to 'private', so today
      // this is own-tenant-only, and opening the market later is a data change, not a code
      // change.
      const dbVehicles = await db
        .select()
        .from(vehicles)
        .where(and(
          eq(vehicles.status, "active"),
          or(
            eq(vehicles.tenantId, tenantId),
            eq(vehicles.marketplaceVisibility, "public"),
          ),
        ))
        .limit(200);

      // تحويل المركبات إلى AssetRecord
      const assets: AssetRecord[] = dbVehicles
        .filter((v) => v.currentLat && v.currentLng)
        .map((v) => {
          const descriptor = v.vehicleType ?? v.type ?? "";
          const bodyCode = mapVehicleTypeToBodyCode(descriptor);
          return {
            assetId: String(v.id),
            ownerTenantId: String(v.tenantId),
            plateNo: v.plateNumber,
            chassisCode: v.vin ?? "UNKNOWN",
            bodyCode,
            capabilities: new Set(inferCapabilities(descriptor)),
            payloadTon: (v.maxPayloadKg ?? 3000) / 1000,
            // numeric columns arrive as strings; the engine works in numbers. Converted here at
            // the single boundary rather than loosening the engine's signature.
            currentPosition: createPoint(Number(v.currentLat), Number(v.currentLng)),
            visibility: Visibility.PUBLIC,
            availability:
              v.status === "active" ? Availability.FREE : Availability.MAINTENANCE,
            freeAtHours: 0,
          };
        });

      // جلب تقييمات الأصول
      // Reputation samples for the tenants whose assets are actually in scope. Reading
      // every rating in the platform would leak the existence and performance history of
      // tenants the caller cannot otherwise see.
      const visibleOwners = new Set(dbVehicles.map((v) => String(v.tenantId)));
      const ratingsRows = visibleOwners.size === 0
        ? []
        : (await db.select().from(assetRatings).limit(2000))
            .filter((r) => visibleOwners.has(r.ownerTenantId));
      const reputations = new Map<string, ReputationProfile>();
      const grouped = new Map<string, typeof ratingsRows>();
      for (const r of ratingsRows) {
        const g = grouped.get(r.ownerTenantId) ?? [];
        g.push(r);
        grouped.set(r.ownerTenantId, g);
      }
      for (const [tid, rows] of Array.from(grouped.entries())) {
        const samples = rows.map((r) =>
          createRatingSample(
            r.sampleId,
            {
              [Dimension.SATISFACTION]: r.scoreSatisfaction ? Number(r.scoreSatisfaction) : undefined,
              [Dimension.SPEED]: r.scoreSpeed ? Number(r.scoreSpeed) : undefined,
              [Dimension.DELIVERY]: r.scoreDelivery ? Number(r.scoreDelivery) : undefined,
              [Dimension.ENGAGEMENT]: r.scoreEngagement ? Number(r.scoreEngagement) : undefined,
            },
            // created_at is timestamptz, so Drizzle returns a Date. The reserved code subtracted
            // it as if it were epoch millis, which yields NaN and would have made every
            // rating weightless — silently flattening every reputation to the same score.
            Math.floor((Date.now() - new Date(r.createdAt).getTime()) / 86400000),
            r.verified
          )
        );
        reputations.set(tid, computeReputation(tid, samples));
      }

      // جلب مناطق السوق
      const zonesRows = await db.select().from(marketZones).limit(50);
      const zones: MarketZone[] = zonesRows.map((z) => ({
        zoneCode: z.zoneCode,
        labelAr: z.labelAr,
        center: createPoint(Number(z.centerLat), Number(z.centerLng)),
        radiusKm: Number(z.radiusKm),
        zoneType: z.zoneType,
        region: z.region,
      }));

      const engineWithZones = new MatchingEngine(undefined, zones);

      const req = createShipmentRequest({
        requestId,
        tenantId,
        origin: createPoint(input.originLat, input.originLng),
        destination: createPoint(input.destLat, input.destLng),
        requiredCapabilities: new Set(input.requiredCapabilities),
        weightTon: input.weightTon,
        volumeM3: input.volumeM3,
        tempRequiredC: input.tempRequiredC,
        immediateDispatch: input.immediateDispatch,
        maxSearchRadiusKm: input.maxSearchRadiusKm,
        reeferHours: input.reeferHours,
        expectedWaitingHours: input.expectedWaitingHours,
        overnightNights: input.overnightNights,
      });

      const relations = new Map<string, Relation>();
      const response = engineWithZones.match(
        req,
        assets,
        relations,
        reputations,
        input.openDemandCount
      );

      // حفظ النتائج في DB
      if (response.matches.length > 0) {
        await db.insert(matchResults).values(
          response.matches.slice(0, 20).map((m) => ({
            requestId,
            assetId: m.assetId,
            plateNo: m.plateNo ?? null,
            ownerTenantId: m.ownerTenantId,
            distanceToPickupKm: String(m.distanceToPickupKm),
            tripDistanceKm: String(m.tripDistanceKm),
            priceNet: String(m.price.net),
            priceVat: String(m.price.vat),
            priceTotal: String(m.price.total),
            totalScore: String(m.totalScore),
            advanceBookingOnly: m.advanceBookingOnly,
            status: "offered" as const,
          }))
        );
        await db
          .update(matchRequests)
          .set({ status: "matched", matchCount: response.matches.length })
          .where(eq(matchRequests.requestId, requestId));
      }

      return {
        requestId,
        matches: response.matches.map((m) => ({
          ...m,
          capabilities: Array.from(m.reputation.dimensionScores ? [] : []),
          price: {
            ...m.price,
            net: String(m.price.net),
            vat: String(m.price.vat),
            total: String(m.price.total),
          },
          actions: m.actions,
        })),
        exclusions: response.exclusions,
        marketSignal: response.marketSignal,
        isPriceEstimate: response.isPriceEstimate,
        searchedCount: response.searchedCount,
      };
    }),

  // ── جلب سجل الطلبات ──────────────────────────────────────
  getRequests: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "قاعدة البيانات غير متاحة — لا يمكن تنفيذ المطابقة",
        });
      }
    return db
      .select()
      .from(matchRequests)
      .where(eq(matchRequests.tenantId, resolveTenantId(ctx.user)))
      .orderBy(desc(matchRequests.createdAt))
      .limit(50);
  }),

  // ── التعرفات المتاحة ──────────────────────────────────────
  getTariffs: protectedProcedure.query(async () => {
    return Object.values(TARIFF_TABLE).map((t) => ({
      bodyCode: t.bodyCode,
      labelAr: t.labelAr,
      basis: t.basis,
      baseFee: t.baseFee,
      rate: t.rate,
      minCharge: t.minCharge,
    }));
  }),

  // ── إضافة تقييم ──────────────────────────────────────────
  addRating: protectedProcedure
    .input(
      z.object({
        ownerTenantId: z.string(),
        scoreSatisfaction: z.number().min(1).max(5).optional(),
        scoreSpeed: z.number().min(1).max(5).optional(),
        scoreDelivery: z.number().min(1).max(5).optional(),
        scoreEngagement: z.number().min(1).max(5).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "قاعدة البيانات غير متاحة — لا يمكن تنفيذ المطابقة",
        });
      }
      const sampleId = `RAT-${randomUUID().slice(0, 8).toUpperCase()}`;
      await db.insert(assetRatings).values({
        sampleId,
        ownerTenantId: input.ownerTenantId,
        scoreSatisfaction: input.scoreSatisfaction ? String(input.scoreSatisfaction) : null,
        scoreSpeed: input.scoreSpeed ? String(input.scoreSpeed) : null,
        scoreDelivery: input.scoreDelivery ? String(input.scoreDelivery) : null,
        scoreEngagement: input.scoreEngagement ? String(input.scoreEngagement) : null,
        verified: true,
      });
      return { sampleId };
    }),
});

// ── helpers ────────────────────────────────────────────────
function mapVehicleTypeToBodyCode(vehicleType: string): string {
  const map: Record<string, string> = {
    truck: "BDY_OPEN",
    van: "BDY_CLOSED",
    refrigerated: "BDY_CHILL",
    frozen: "BDY_FREEZE",
    flatbed: "TRL_FLAT",
    tow: "BDY_TOW_FULL",
    trailer: "TRL_FLAT",
    tipper: "TRL_TIP_H",
    lowbed: "TRL_LOWBED3",
    furniture: "BDY_FURNITURE",
  };
  const key = vehicleType.toLowerCase();
  for (const [k, v] of Object.entries(map)) {
    if (key.includes(k)) return v;
  }
  return "BDY_OPEN";
}

function inferCapabilities(vehicleType: string): string[] {
  const caps = ["FREIGHT"];
  const t = vehicleType.toLowerCase();
  if (t.includes("refrig") || t.includes("chill")) caps.push("REEFER");
  if (t.includes("frozen") || t.includes("freeze")) caps.push("REEFER", "FREEZE");
  if (t.includes("hazmat")) caps.push("HAZMAT");
  if (t.includes("heavy") || t.includes("lowbed")) caps.push("HEAVY");
  return caps;
}
