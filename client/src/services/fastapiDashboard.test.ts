import { afterEach, describe, expect, it, vi } from 'vitest'

import { getFastApiDashboard } from './fastapiDashboard'

describe('getFastApiDashboard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the protected dashboard summary', async () => {
    const summary = {
      shipments: { total: 10, active: 3, secondary: 6 },
      fleet: { total: 4, active: 2, secondary: 1 },
      users: { total: 8, active: 7, secondary: 2 },
      recent_shipments: [],
    }
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(summary) })
    vi.stubGlobal('fetch', fetchMock)

    await expect(getFastApiDashboard('jwt')).resolves.toEqual(summary)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/dashboard/summary', expect.objectContaining({
      headers: { Authorization: 'Bearer jwt' },
    }))
  })

  it('returns the API error to the dashboard', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ detail: 'Not allowed' }),
    }))

    await expect(getFastApiDashboard('jwt')).rejects.toThrow('Not allowed')
  })
})
