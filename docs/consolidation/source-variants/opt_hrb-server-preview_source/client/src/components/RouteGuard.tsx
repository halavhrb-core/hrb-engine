import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

/**
 * RouteGuard — checks RBAC permissions server-side before rendering children.
 * If the user doesn't have permission, redirects to / or shows forbidden.
 */
export default function RouteGuard({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [status, setStatus] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    const token = localStorage.getItem('hrb_token');
    // DEMO MODE: Allow all access
    if (token === 'demo_session') { setStatus('allowed'); return; }
    if (!token) { setStatus('denied'); return; }

    // Check permissions from sessionStorage first (fast path)
    const permissions = JSON.parse(sessionStorage.getItem('hrb_permissions') || '[]');
    const module = location.pathname.replace(/^\//, '').split('/')[0] || 'dashboard';

    if (permissions.includes('*') || permissions.includes(module)) {
      setStatus('allowed');
      return;
    }

    // Server-side check (authoritative)
    fetch('/api/auth/check-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ route: location.pathname }),
    })
      .then(r => r.json())
      .then(data => setStatus(data.allowed ? 'allowed' : 'denied'))
      .catch(() => setStatus('denied'));
  }, [location.pathname]);

  if (status === 'loading') return <div className="flex items-center justify-center h-32"><div className="w-6 h-6 border-2 rounded-full animate-spin border-blue-600 border-t-transparent" /></div>;
  if (status === 'denied') return <Navigate to="/" replace />;
  return <>{children}</>;
}
