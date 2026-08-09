import { afterEach, describe, expect, it, vi } from 'vitest'

import { fastapiAuth } from './fastapiAuth'

describe('fastapiAuth', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('requests an OTP challenge using the FastAPI contract', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ challenge_id: 'challenge', expires_in: 300, destination_hint: 'ad***@example.com' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fastapiAuth.requestOtp('admin@example.com', 'secret')).resolves.toMatchObject({ expires_in: 300 })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', password: 'secret' }),
    }))
  })

  it('sends the challenge id when verifying the OTP', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ access_token: 'token', token_type: 'bearer', user: { role: 'admin' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await fastapiAuth.verifyOtp('challenge-id', 'admin@example.com', '123456')
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/verify-otp', expect.objectContaining({
      body: JSON.stringify({ challenge_id: 'challenge-id', email: 'admin@example.com', code: '123456' }),
    }))
  })

  it('surfaces FastAPI validation errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ detail: 'Invalid credentials' }),
    }))

    await expect(fastapiAuth.requestOtp('admin@example.com', 'wrong')).rejects.toThrow('Invalid credentials')
  })
})
