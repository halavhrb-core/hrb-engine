/**
 * HRB · محرك المطابقة — الرؤية
 * مصفوفة صريحة: من يرى من — بناءً على العلاقة والحالة
 */

export enum Visibility {
  PUBLIC = "public",
  NETWORK = "network",
  PRIVATE = "private",
  OWNER_ONLY = "owner_only",
}

export enum Availability {
  FREE = "free",
  BUSY = "busy",
  RESERVED = "reserved",
  MAINTENANCE = "maintenance",
  OUT_OF_SERVICE = "out_of_service",
}

export enum Relation {
  SELF = "self",
  CONTRACTED = "contracted",
  PARTNER = "partner",
  MARKET = "market",
}

export interface VisibilityDecision {
  allowed: boolean;
  reason: string;
  advanceBookingOnly: boolean;
}

/**
 * مصفوفة الرؤية الصريحة — لا شروط متداخلة.
 * الأولوية: الحالة أولاً، ثم مستوى الرؤية، ثم العلاقة.
 */
export function canSee(
  visibility: Visibility,
  availability: Availability,
  relation: Relation,
  immediateDispatch: boolean
): VisibilityDecision {
  // ── الحالة تُغلق الأصل بغض النظر عن أي شيء ──
  if (availability === Availability.MAINTENANCE) {
    return { allowed: false, reason: "availability:maintenance", advanceBookingOnly: false };
  }
  if (availability === Availability.OUT_OF_SERVICE) {
    return { allowed: false, reason: "availability:out", advanceBookingOnly: false };
  }

  // ── مشغول أو محجوز: يُقبل للحجز المسبق فقط ──
  if (availability === Availability.BUSY || availability === Availability.RESERVED) {
    if (immediateDispatch) {
      return {
        allowed: false,
        reason: `busy_for_immediate:${availability}`,
        advanceBookingOnly: false,
      };
    }
    // حجز مسبق — نكمل فحص الرؤية
    const vis = _checkVisibility(visibility, relation);
    if (!vis.allowed) return vis;
    return { allowed: true, reason: "advance_booking", advanceBookingOnly: true };
  }

  // ── متاح — فحص الرؤية فقط ──
  return _checkVisibility(visibility, relation);
}

function _checkVisibility(
  visibility: Visibility,
  relation: Relation
): VisibilityDecision {
  const deny = (r: string): VisibilityDecision => ({
    allowed: false, reason: r, advanceBookingOnly: false,
  });
  const allow = (): VisibilityDecision => ({
    allowed: true, reason: "allowed", advanceBookingOnly: false,
  });

  switch (visibility) {
    case Visibility.OWNER_ONLY:
      return relation === Relation.SELF ? allow() : deny("visibility:owner_only");

    case Visibility.PRIVATE:
      return relation === Relation.SELF || relation === Relation.CONTRACTED
        ? allow()
        : deny("visibility:private");

    case Visibility.NETWORK:
      return relation === Relation.SELF ||
        relation === Relation.CONTRACTED ||
        relation === Relation.PARTNER
        ? allow()
        : deny("visibility:network");

    case Visibility.PUBLIC:
      return allow();
  }
}
