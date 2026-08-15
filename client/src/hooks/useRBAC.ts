import { useCallback, useEffect, useMemo } from 'react';
import { trpc } from '@/lib/trpc';

/**
 * Role and permissions for the signed-in user, read from the server.
 *
 * This hook used to call `/api/auth/me` with `Authorization: Bearer
 * ${localStorage.hrb_token}` and seed its initial state from
 * `sessionStorage.hrb_permissions`. Both were wrong, and together they are why a
 * successful sign-in still showed an empty platform.
 *
 * Password sign-in mints a signed session cookie (`passwordLoginRoutes.ts` calls
 * `sdk.createSessionToken` and sets `COOKIE_NAME`); it never issues a bearer
 * token, so `localStorage.hrb_token` is absent and the fetch was skipped
 * entirely by the `if (!token) return` guard. Permissions therefore stayed at
 * whatever sessionStorage happened to hold — normally nothing — and every
 * permission-gated element in the sidebar and dashboard rendered as forbidden
 * while the session was in fact valid and privileged.
 *
 * `/api/auth/me` could not have helped either: it reads only the Authorization
 * header and answers 401 to a cookie-authenticated caller.
 *
 * The authoritative source already existed. `modules.current` resolves the
 * tenant from the session cookie and returns `access.role` and
 * `access.permissions` computed by `getUserPermissions` against
 * `role_permissions` — 22 named permissions for this owner, and never `["*"]`.
 * This hook now reads that, so the client's view of authority is the server's
 * view of authority.
 *
 * sessionStorage is still written, but only as a mirror for the two components
 * that read it synchronously during first paint (Layout.tsx). It is never read
 * back as truth here: a value the user can edit in devtools must not decide what
 * the user may do.
 */

export interface RBACState {
  role: string;
  permissions: string[];
  loading: boolean;
  hasPermission: (module: string) => boolean;
  refreshPermissions: () => void;
}

export function useRBAC(): RBACState {
  const query = trpc.modules.current.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const role = query.data?.access?.role ?? 'user';
  const permissions = useMemo(
    () => query.data?.access?.permissions ?? [],
    [query.data],
  );

  // Mirror for components that read sessionStorage during first paint. Written
  // only from the server's answer, and cleared when there is no session, so a
  // stale mirror cannot outlive the authority it reflects.
  useEffect(() => {
    if (query.isLoading) return;
    try {
      if (query.data?.access) {
        sessionStorage.setItem('hrb_role', role);
        sessionStorage.setItem('hrb_permissions', JSON.stringify(permissions));
      } else {
        sessionStorage.removeItem('hrb_role');
        sessionStorage.removeItem('hrb_permissions');
      }
    } catch {
      // Storage may be unavailable (private mode, quota). The hook's own state
      // is already correct, so this is not a failure path.
    }
  }, [query.data, query.isLoading, role, permissions]);

  const refreshPermissions = useCallback(() => {
    void query.refetch();
  }, [query]);

  const hasPermission = useCallback(
    (module: string) => permissions.includes(module),
    [permissions],
  );

  return {
    role,
    permissions,
    loading: query.isLoading,
    hasPermission,
    refreshPermissions,
  };
}
