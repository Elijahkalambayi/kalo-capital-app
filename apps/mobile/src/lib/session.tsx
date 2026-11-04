import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AuthResponse, LoginBody, SignupBody } from '@kalo/shared'
import { api, logout as apiLogout, newIdempotencyKey, session } from './api'
import { queryClient } from './queryClient'

type Status = 'loading' | 'signedOut' | 'signedIn'
interface SessionCtx {
  status: Status
  signup(body: SignupBody): Promise<void>
  login(body: LoginBody): Promise<void>
  logout(): Promise<void>
}

const Ctx = createContext<SessionCtx | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading')

  useEffect(() => {
    let alive = true
    void session.restore().then((ok) => alive && setStatus(ok ? 'signedIn' : 'signedOut'))
    const off = session.onChange((signedIn) => {
      setStatus(signedIn ? 'signedIn' : 'signedOut')
      if (!signedIn) queryClient.clear() // never show the previous user's data
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  const signup = useCallback(async (body: SignupBody) => {
    const r = await api<AuthResponse>('POST', '/v1/auth/signup', { body, auth: false, idempotencyKey: newIdempotencyKey() })
    queryClient.clear()
    await session.set(r.tokens)
  }, [])
  const login = useCallback(async (body: LoginBody) => {
    const r = await api<AuthResponse>('POST', '/v1/auth/login', { body, auth: false })
    queryClient.clear()
    await session.set(r.tokens)
  }, [])
  const logout = useCallback(() => apiLogout(), [])

  const value = useMemo(() => ({ status, signup, login, logout }), [status, signup, login, logout])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside SessionProvider')
  return v
}
