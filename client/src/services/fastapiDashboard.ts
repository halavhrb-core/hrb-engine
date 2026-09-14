const API_BASE_URL = (import.meta.env.VITE_FASTAPI_API_URL || '/api/v1').replace(/\/$/, '')

export interface DashboardMetric {
  total: number
  active: number
  secondary: number
}

export interface DashboardSummary {
  shipments: DashboardMetric
  fleet: DashboardMetric
  users: DashboardMetric
  recent_shipments: Array<{
    id: string
    from_location: string | null
    to_location: string | null
    status: 'pending' | 'loading' | 'in_transit' | 'delivered' | 'cancelled'
    progress: number
    created_at: string
  }>
}

export async function getFastApiDashboard(accessToken: string, signal?: AbortSignal): Promise<DashboardSummary> {
  const response = await fetch(`${API_BASE_URL}/dashboard/summary`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : 'تعذر تحميل لوحة التحكم')
  }
  return payload as DashboardSummary
}
