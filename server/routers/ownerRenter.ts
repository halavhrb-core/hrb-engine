import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, platformOwnerProcedure, router } from "../_core/trpc";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";

function hashReference(value: string): string {
  return createHash("sha256").update(value.normalize("NFKC").trim(), "utf8").digest("hex");
}

function lastFour(value?: string): string | null {
  if (!value) return null;
  const normalized = value.normalize("NFKC").trim();
  return normalized.length >= 4 ? normalized.slice(-4) : null;
}

function lastFourDigits(value?: string): string | null {
  if (!value) return null;
  const digits = value.normalize("NFKC").replace(/\\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

function conflict(message: string): never {
  throw new TRPCError({ code: "CONFLICT", message });
}

const ownerRenterProcedure = admittedEnterpriseProcedure("crm", "crm");

const partyRole = z.enum(["OWNER", "RENTER"]);
const partyType = z.enum(["INDIVIDUAL", "ORGANIZATION"]);
const verificationSource = z.enum(["EJAR", "BUSINESS_PLATFORM", "MANUAL_REVIEW"]);
const usageType = z.enum(["RESIDENTIAL", "COMMERCIAL", "MIXED", "WAREHOUSE"]);
const unitType = z.enum(["APARTMENT", "VILLA", "OFFICE", "SHOP", "WAREHOUSE", "OTHER"]);

export const ownerRenterRouter = router({
  readiness: ownerRenterProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT
        to_regclass('public.real_estate_parties') IS NOT NULL AS parties,
        to_regclass('public.real_estate_properties') IS NOT NULL AS properties,
        to_regclass('public.real_estate_units') IS NOT NULL AS units,
        to_regclass('public.property_ownerships') IS NOT NULL AS ownerships,
        to_regclass('public.real_estate_leases') IS NOT NULL AS leases
    `);
    return { tenantId: ctx.tenantId, ...(result.rows[0] as Record<string, unknown>) };
  }),

  createParty: ownerRenterProcedure
    .input(z.object({
      role: partyRole,
      type: partyType,
      displayName: z.string().trim().min(2).max(200),
      // Accepted only in transit; only SHA-256 and an optional last-four hint persist.
      identityReference: z.string().trim().min(4).max(128),
      mobile: z.string().trim().min(4).max(32).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      try {
        const inserted = await db.execute(sql`
          INSERT INTO real_estate_parties (
            tenant_id, party_role, party_type, display_name,
            identity_ref_hash, identity_last4, mobile_last4, created_by
          ) VALUES (
            ${ctx.tenantId}, ${input.role}, ${input.type}, ${input.displayName},
            ${hashReference(input.identityReference)}, ${lastFourDigits(input.identityReference)},
            ${lastFourDigits(input.mobile)}, ${ctx.user.id}
          )
          RETURNING id, party_role, party_type, display_name, identity_last4,
                    mobile_last4, verification_source, verification_status, record_status
        `);
        const party = inserted.rows[0] as Record<string, unknown>;
        await recordAuditEvent({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          action: "real_estate_party_created",
          entityType: "real_estate_party",
          entityId: Number(party.id),
          metadata: { role: input.role, type: input.type },
          auditStatus: "success",
        });
        return party;
      } catch (error) {
        if ((error as { code?: string }).code === "23505") conflict("PARTY_ALREADY_EXISTS_IN_TENANT");
        throw error;
      }
    }),


  verifyParty: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
      partyId: z.number().int().positive(),
      source: verificationSource,
      evidenceReference: z.string().trim().min(4).max(256),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const updated = await db.execute(sql`
        UPDATE real_estate_parties
        SET verification_source = ${input.source},
            verification_status = 'VERIFIED',
            verification_evidence_hash = ${hashReference(input.evidenceReference)},
            verified_by = ${ctx.user.id},
            verified_at = now(),
            updated_at = now()
        WHERE tenant_id = ${input.tenantId}
          AND id = ${input.partyId}
          AND record_status = 'ACTIVE'
          AND verification_status IN ('PENDING', 'VERIFIED')
        RETURNING id, party_role, party_type, display_name,
                  verification_source, verification_status, verified_at
      `);
      if (updated.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "PARTY_NOT_FOUND_FOR_VERIFICATION" });
      }
      await recordAuditEvent({
        tenantId: input.tenantId,
        userId: ctx.user.id,
        action: "real_estate_party_verified",
        entityType: "real_estate_party",
        entityId: input.partyId,
        metadata: { source: input.source },
        auditStatus: "success",
      });
      return updated.rows[0];
    }),

  createProperty: ownerRenterProcedure
    .input(z.object({
      propertyRef: z.string().trim().min(1).max(64),
      name: z.string().trim().min(2).max(200),
      city: z.string().trim().min(2).max(100),
      district: z.string().trim().max(120).optional(),
      nationalAddressShortCode: z.string().trim().max(16).optional(),
      usageType,
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      try {
        const inserted = await db.execute(sql`
          INSERT INTO real_estate_properties (
            tenant_id, property_ref, name, city, district,
            national_address_short_code, usage_type, created_by
          ) VALUES (
            ${ctx.tenantId}, ${input.propertyRef}, ${input.name}, ${input.city},
            ${input.district ?? null}, ${input.nationalAddressShortCode ?? null},
            ${input.usageType}, ${ctx.user.id}
          )
          RETURNING id, property_ref, name, city, district,
                    national_address_short_code, usage_type, record_status
        `);
        const property = inserted.rows[0] as Record<string, unknown>;
        await recordAuditEvent({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          action: "real_estate_property_created",
          entityType: "real_estate_property",
          entityId: Number(property.id),
          metadata: { propertyRef: input.propertyRef, usageType: input.usageType },
          auditStatus: "success",
        });
        return property;
      } catch (error) {
        if ((error as { code?: string }).code === "23505") conflict("PROPERTY_REFERENCE_ALREADY_EXISTS_IN_TENANT");
        throw error;
      }
    }),

  createUnit: ownerRenterProcedure
    .input(z.object({
      propertyId: z.number().int().positive(),
      unitRef: z.string().trim().min(1).max(64),
      unitType,
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const inserted = await db.execute(sql`
        INSERT INTO real_estate_units (
          tenant_id, property_id, unit_ref, unit_type, created_by
        )
        SELECT ${ctx.tenantId}, p.id, ${input.unitRef}, ${input.unitType}, ${ctx.user.id}
        FROM real_estate_properties p
        WHERE p.id = ${input.propertyId}
          AND p.tenant_id = ${ctx.tenantId}
          AND p.record_status = 'ACTIVE'
        RETURNING id, property_id, unit_ref, unit_type, occupancy_status, record_status
      `);
      if (inserted.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "PROPERTY_NOT_FOUND_IN_TENANT" });
      }
      const unit = inserted.rows[0] as Record<string, unknown>;
      await recordAuditEvent({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: "real_estate_unit_created",
        entityType: "real_estate_unit",
        entityId: Number(unit.id),
        metadata: { propertyId: input.propertyId, unitRef: input.unitRef },
        auditStatus: "success",
      });
      return unit;
    }),

  recordOwnership: ownerRenterProcedure
    .input(z.object({
      ownerPartyId: z.number().int().positive(),
      propertyId: z.number().int().positive(),
      validFrom: z.string().date(),
      evidenceReference: z.string().trim().min(4).max(256).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const inserted = await db.execute(sql`
        INSERT INTO property_ownerships (
          tenant_id, owner_party_id, property_id, valid_from,
          evidence_ref_hash, created_by
        )
        SELECT ${ctx.tenantId}, owner.id, property.id, ${input.validFrom}::date,
               ${input.evidenceReference ? hashReference(input.evidenceReference) : null},
               ${ctx.user.id}
        FROM real_estate_parties owner
        JOIN real_estate_properties property
          ON property.id = ${input.propertyId}
         AND property.tenant_id = owner.tenant_id
        WHERE owner.id = ${input.ownerPartyId}
          AND owner.tenant_id = ${ctx.tenantId}
          AND owner.party_role = 'OWNER'
          AND owner.record_status = 'ACTIVE'
          AND property.record_status = 'ACTIVE'
        RETURNING id, owner_party_id, property_id, ownership_status, valid_from
      `);
      if (inserted.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "OWNER_OR_PROPERTY_NOT_FOUND_IN_TENANT" });
      }
      const ownership = inserted.rows[0] as Record<string, unknown>;
      await recordAuditEvent({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: "property_ownership_recorded",
        entityType: "property_ownership",
        entityId: Number(ownership.id),
        metadata: { ownerPartyId: input.ownerPartyId, propertyId: input.propertyId },
        auditStatus: "success",
      });
      return ownership;
    }),

  createLease: ownerRenterProcedure
    .input(z.object({
      propertyId: z.number().int().positive(),
      unitId: z.number().int().positive(),
      ownerPartyId: z.number().int().positive(),
      renterPartyId: z.number().int().positive(),
      contractReference: z.string().trim().min(4).max(256),
      contractSource: z.enum(["EJAR", "INTERNAL"]),
      startDate: z.string().date(),
      endDate: z.string().date(),
      annualRent: z.number().finite().nonnegative().max(999_999_999_999),
    }).superRefine((value, refinement) => {
      if (Date.parse(value.endDate) < Date.parse(value.startDate)) {
        refinement.addIssue({ code: "custom", message: "LEASE_END_BEFORE_START", path: ["endDate"] });
      }
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const relationship = await db.execute(sql`
        SELECT unit.id
        FROM real_estate_units unit
        JOIN real_estate_properties property
          ON property.id = unit.property_id
         AND property.tenant_id = unit.tenant_id
        JOIN real_estate_parties owner
          ON owner.id = ${input.ownerPartyId}
         AND owner.tenant_id = unit.tenant_id
         AND owner.party_role = 'OWNER'
        JOIN real_estate_parties renter
          ON renter.id = ${input.renterPartyId}
         AND renter.tenant_id = unit.tenant_id
         AND renter.party_role = 'RENTER'
        JOIN property_ownerships ownership
          ON ownership.owner_party_id = owner.id
         AND ownership.property_id = property.id
         AND ownership.tenant_id = unit.tenant_id
         AND ownership.ownership_status = 'ACTIVE'
        WHERE unit.id = ${input.unitId}
          AND unit.property_id = ${input.propertyId}
          AND unit.tenant_id = ${ctx.tenantId}
          AND unit.record_status = 'ACTIVE'
          AND property.record_status = 'ACTIVE'
          AND owner.record_status = 'ACTIVE'
          AND renter.record_status = 'ACTIVE'
        LIMIT 1
      `);
      if (relationship.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "LEASE_RELATIONSHIP_NOT_FOUND_IN_TENANT" });
      }

      try {
        const inserted = await db.execute(sql`
          INSERT INTO real_estate_leases (
            tenant_id, property_id, unit_id, owner_party_id, renter_party_id,
            contract_ref_hash, contract_ref_last4, contract_source,
            certification_status, start_date, end_date, annual_rent,
            lease_status, created_by
          ) VALUES (
            ${ctx.tenantId}, ${input.propertyId}, ${input.unitId},
            ${input.ownerPartyId}, ${input.renterPartyId},
            ${hashReference(input.contractReference)}, ${lastFour(input.contractReference)},
            ${input.contractSource}, ${input.contractSource === "EJAR" ? "PENDING" : "UNVERIFIED"},
            ${input.startDate}::date, ${input.endDate}::date, ${input.annualRent},
            'DRAFT', ${ctx.user.id}
          )
          RETURNING id, property_id, unit_id, owner_party_id, renter_party_id,
                    contract_ref_last4, contract_source, certification_status,
                    start_date, end_date, annual_rent, currency, lease_status
        `);
        const lease = inserted.rows[0] as Record<string, unknown>;
        await recordAuditEvent({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          action: "real_estate_lease_draft_created",
          entityType: "real_estate_lease",
          entityId: Number(lease.id),
          metadata: {
            propertyId: input.propertyId,
            unitId: input.unitId,
            declaredContractSource: input.contractSource,
          },
          auditStatus: "success",
        });
        return lease;
      } catch (error) {
        if ((error as { code?: string }).code === "23505") conflict("LEASE_CONTRACT_REFERENCE_ALREADY_EXISTS_IN_TENANT");
        throw error;
      }
    }),

  certifyAndActivateLease: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
      leaseId: z.number().int().positive(),
      ejarContractReference: z.string().trim().min(4).max(256),
      evidenceReference: z.string().trim().min(4).max(256),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const lease = await db.transaction(async (tx) => {
        const candidate = await tx.execute(sql`
          SELECT lease.unit_id, lease.start_date, lease.end_date,
                 owner.verification_status AS owner_verification,
                 renter.verification_status AS renter_verification
          FROM real_estate_leases lease
          JOIN real_estate_parties owner
            ON owner.id = lease.owner_party_id
           AND owner.tenant_id = lease.tenant_id
           AND owner.party_role = 'OWNER'
          JOIN real_estate_parties renter
            ON renter.id = lease.renter_party_id
           AND renter.tenant_id = lease.tenant_id
           AND renter.party_role = 'RENTER'
          JOIN property_ownerships ownership
            ON ownership.owner_party_id = owner.id
           AND ownership.property_id = lease.property_id
           AND ownership.tenant_id = lease.tenant_id
           AND ownership.ownership_status = 'ACTIVE'
          JOIN real_estate_units unit
            ON unit.id = lease.unit_id
           AND unit.tenant_id = lease.tenant_id
          WHERE lease.tenant_id = ${input.tenantId}
            AND lease.id = ${input.leaseId}
            AND lease.lease_status = 'DRAFT'
            AND lease.certification_status IN ('UNVERIFIED', 'PENDING')
          FOR UPDATE OF lease, unit
        `);
        const row = candidate.rows[0] as {
          unit_id?: number;
          start_date?: string;
          end_date?: string;
          owner_verification?: string;
          renter_verification?: string;
        } | undefined;
        if (!row) {
          throw new TRPCError({ code: "NOT_FOUND", message: "LEASE_NOT_FOUND_FOR_EJAR_CERTIFICATION" });
        }
        if (row.owner_verification !== "VERIFIED" || row.renter_verification !== "VERIFIED") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "ACTIVE_LEASE_REQUIRES_VERIFIED_PARTIES" });
        }

        const overlap = await tx.execute(sql`
          SELECT 1
          FROM real_estate_leases
          WHERE tenant_id = ${input.tenantId}
            AND unit_id = ${Number(row.unit_id)}
            AND id <> ${input.leaseId}
            AND lease_status = 'ACTIVE'
            AND daterange(start_date, end_date, '[]') &&
                daterange(${String(row.start_date)}::date, ${String(row.end_date)}::date, '[]')
          LIMIT 1
        `);
        if (overlap.rows.length > 0) conflict("ACTIVE_LEASE_DATE_OVERLAP");

        const updated = await tx.execute(sql`
          UPDATE real_estate_leases
          SET contract_ref_hash = ${hashReference(input.ejarContractReference)},
              contract_ref_last4 = ${lastFour(input.ejarContractReference)},
              contract_source = 'EJAR',
              certification_status = 'CERTIFIED',
              certification_evidence_hash = ${hashReference(input.evidenceReference)},
              certified_by = ${ctx.user.id},
              certified_at = now(),
              lease_status = 'ACTIVE',
              updated_at = now()
          WHERE tenant_id = ${input.tenantId}
            AND id = ${input.leaseId}
          RETURNING id, property_id, unit_id, owner_party_id, renter_party_id,
                    contract_ref_last4, contract_source, certification_status,
                    certified_at, start_date, end_date, annual_rent, currency, lease_status
        `);
        await tx.execute(sql`
          UPDATE real_estate_units
          SET occupancy_status = 'OCCUPIED', updated_at = now()
          WHERE tenant_id = ${input.tenantId} AND id = ${Number(row.unit_id)}
        `);
        return updated.rows[0] as Record<string, unknown>;
      });

      await recordAuditEvent({
        tenantId: input.tenantId,
        userId: ctx.user.id,
        action: "real_estate_lease_ejar_certified_and_activated",
        entityType: "real_estate_lease",
        entityId: input.leaseId,
        metadata: { certificationSource: "EJAR" },
        auditStatus: "success",
      });
      return lease;
    }),

  snapshot: ownerRenterProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT lease.id, lease.contract_ref_last4, lease.contract_source,
             lease.certification_status, lease.start_date, lease.end_date,
             lease.annual_rent, lease.currency, lease.lease_status,
             property.property_ref, property.name AS property_name,
             unit.unit_ref, unit.unit_type, unit.occupancy_status,
             owner.display_name AS owner_name,
             renter.display_name AS renter_name
      FROM real_estate_leases lease
      JOIN real_estate_properties property
        ON property.id = lease.property_id AND property.tenant_id = lease.tenant_id
      JOIN real_estate_units unit
        ON unit.id = lease.unit_id AND unit.tenant_id = lease.tenant_id
      JOIN real_estate_parties owner
        ON owner.id = lease.owner_party_id AND owner.tenant_id = lease.tenant_id
      JOIN real_estate_parties renter
        ON renter.id = lease.renter_party_id AND renter.tenant_id = lease.tenant_id
      WHERE lease.tenant_id = ${ctx.tenantId}
      ORDER BY lease.created_at DESC
      LIMIT 200
    `);
    return result.rows;
  }),

  reconcile: ownerRenterProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT
        (SELECT count(*)::int FROM real_estate_leases l
          LEFT JOIN real_estate_units u ON u.id=l.unit_id AND u.tenant_id=l.tenant_id
          WHERE l.tenant_id=${ctx.tenantId} AND u.id IS NULL) AS orphan_units,
        (SELECT count(*)::int FROM real_estate_leases l
          LEFT JOIN real_estate_parties p ON p.id=l.owner_party_id AND p.tenant_id=l.tenant_id AND p.party_role='OWNER'
          WHERE l.tenant_id=${ctx.tenantId} AND p.id IS NULL) AS invalid_owners,
        (SELECT count(*)::int FROM real_estate_leases l
          LEFT JOIN real_estate_parties p ON p.id=l.renter_party_id AND p.tenant_id=l.tenant_id AND p.party_role='RENTER'
          WHERE l.tenant_id=${ctx.tenantId} AND p.id IS NULL) AS invalid_renters,
        (SELECT count(*)::int
          FROM real_estate_leases a
          JOIN real_estate_leases b
            ON b.tenant_id=a.tenant_id AND b.unit_id=a.unit_id AND b.id>a.id
           AND b.lease_status='ACTIVE' AND a.lease_status='ACTIVE'
           AND daterange(a.start_date,a.end_date,'[]') && daterange(b.start_date,b.end_date,'[]')
          WHERE a.tenant_id=${ctx.tenantId}) AS overlapping_active_leases
    `);
    const row = result.rows[0] as Record<string, unknown>;
    const failures = Object.values(row).reduce<number>(
      (sum, value) => sum + Number(value ?? 0),
      0,
    );
    return { ...row, pass: failures === 0 };
  }),
});
