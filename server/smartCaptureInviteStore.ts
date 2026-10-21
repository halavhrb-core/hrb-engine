import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";

type InviteDatabase = {
  execute(query: any): PromiseLike<{ rows: unknown[] }>;
};

export type ConsumedSmartCaptureInvite = {
  inviteId: string;
  sessionId: string;
  expiresAt: Date | string;
  redeemedAt: Date | string;
};

export function hashSmartCaptureInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function consumeSmartCaptureInvite(
  db: InviteDatabase,
  input: { tenantId: string; userId: number; token: string },
): Promise<ConsumedSmartCaptureInvite | null> {
  const tokenHash = hashSmartCaptureInviteToken(input.token);
  const changed = await db.execute(sql`
    UPDATE smart_capture_invites AS invite
    SET redeemed_at = now(),
        redeemed_by_user_id = ${input.userId}
    WHERE invite.tenant_id = ${input.tenantId}
      AND invite.token_hash = ${tokenHash}
      AND invite.redeemed_at IS NULL
      AND invite.revoked_at IS NULL
      AND invite.expires_at > now()
      AND EXISTS (
        SELECT 1
        FROM users AS redeemer
        JOIN tenant_memberships AS membership
          ON membership.user_open_id = redeemer.openid
         AND membership.tenant_id = invite.tenant_id
         AND membership.status = 'active'
        WHERE redeemer.id = ${input.userId}
      )
      AND EXISTS (
        SELECT 1
        FROM smart_capture_sessions AS session
        WHERE session.tenant_id = invite.tenant_id
          AND session.session_id = invite.session_id
          AND session.status <> 'COMPLETED'
      )
    RETURNING invite.invite_id, invite.session_id, invite.expires_at, invite.redeemed_at
  `);
  const row = changed.rows[0] as
    | { invite_id: string; session_id: string; expires_at: Date | string; redeemed_at: Date | string }
    | undefined;
  if (!row) return null;
  return {
    inviteId: String(row.invite_id),
    sessionId: String(row.session_id),
    expiresAt: row.expires_at,
    redeemedAt: row.redeemed_at,
  };
}
