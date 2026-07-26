import { useState, useEffect, useCallback } from 'react';

export interface RBACState {
  role: string;
  permissions: string[];
  loading: boolean;
  hasPermission: (module: string) => boolean;
  refreshPermissions: () => void;
}

export function useRBAC(): RBACState {
  const [role, setRole] = useState(sessionStorage.getItem('hrb_role') || 'user');
  const [permissions, setPermissions] = useState<string[]>(() => {
    try { return JSON.parse(sessionStorage.getItem('hrb_permissions') || '[]'); } catch { return []; }
  });
  const [loading, setLoading] = useState(false);

  const refreshPermissions = useCallback(() => {
    const token = localStorage.getItem('hrb_token');
    if (!token) return;
    setLoading(true);
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (data.role) {
          setRole(data.role);
          setPermissions(data.permissions || []);
          sessionStorage.setItem('hrb_role', data.role);
          sessionStorage.setItem('hrb_permissions', JSON.stringify(data.permissions || []));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { refreshPermissions(); }, [refreshPermissions]);

  const hasPermission = useCallback((module: string) => {
    return permissions.includes('*') || permissions.includes(module);
  }, [permissions]);

  return { role, permissions, loading, hasPermission, refreshPermissions };
}
