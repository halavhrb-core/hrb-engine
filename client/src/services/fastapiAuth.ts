const API_BASE_URL = (import.meta.env.VITE_FASTAPI_API_URL || '/api/v1').replace(/\/$/, '')

export interface OtpChallenge {
  challenge_id: string
  expires_in: number
  destination_hint: string
}

export interface AuthenticatedSession {
  access_token: string
  token_type: 'bearer'
  user: {
    id: string
    email: string
    full_name: string | null
    role: 'admin' | 'manager' | 'driver' | 'client'
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = typeof payload?.detail === 'string' ? payload.detail : 'تعذر إكمال الطلب حالياً'
    throw new Error(message)
  }
  return payload as T
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return parseResponse<T>(response)
}

export const fastapiAuth = {
  register(data: { email: string; username: string; password: string; full_name: string }) {
    return post<OtpChallenge>('/auth/register', data)
  },

  requestOtp(email: string, password: string) {
    return post<OtpChallenge>('/auth/login', { email, password })
  },

  verifyOtp(challengeId: string, email: string, code: string) {
    return post<AuthenticatedSession>('/auth/verify-otp', {
      challenge_id: challengeId,
      email,
      code,
    })
  },

  async me(accessToken: string) {
    const response = await fetch(`${API_BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    return parseResponse<AuthenticatedSession['user']>(response)
  },
}
