import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { roles, userRoles } from '../../drizzle/schema';
import { eq, and } from 'drizzle-orm';

/** RBAC — إدارة الأدوار والصلاحيات */
export const rbacRouter = router({
  listRoles: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    return db.select().from(roles).where(eq(roles.tenantId, tenantId));
  }),

  createRole: protectedProcedure
    .input(z.object({
      name: z.string().min(2).max(64),
      description: z.string().max(500).optional(),
      permissions: z.array(z.string()).default([]),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      return db.insert(roles).values({
        tenantId,
        name: input.name,
        description: input.description,
        permissions: input.permissions,
        isSystem: false,
      });
    }),

  assignRole: protectedProcedure
    .input(z.object({
      userId: z.number(),
      roleId: z.number(),
      expiresAt: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const grantedBy = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      return db.insert(userRoles).values({
        tenantId,
        userId: input.userId,
        roleId: input.roleId,
        grantedBy,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
      });
    }),

  revokeRole: protectedProcedure
    .input(z.object({ userId: z.number(), roleId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      return db.delete(userRoles)
        .where(and(eq(userRoles.tenantId, tenantId), eq(userRoles.userId, input.userId), eq(userRoles.roleId, input.roleId)));
    }),

  /** التحقق من صلاحية محددة للمستخدم الحالي */
  checkPermission: protectedProcedure
    .input(z.object({ permission: z.string() }))
    .query(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      const userRoleList = await db.select({ roleId: userRoles.roleId })
        .from(userRoles)
        .where(and(eq(userRoles.tenantId, tenantId), eq(userRoles.userId, userId)));
      if (userRoleList.length === 0) return { hasPermission: false };
      const roleIds = userRoleList.map((ur: any) => ur.roleId);
      const roleList = await db.select({ permissions: roles.permissions })
        .from(roles)
        .where(eq(roles.tenantId, tenantId));
      const allPerms = roleList.flatMap((r: any) => Array.isArray(r.permissions) ? r.permissions : []);
      return { hasPermission: allPerms.includes(input.permission) || allPerms.includes('*') };
    }),
});
