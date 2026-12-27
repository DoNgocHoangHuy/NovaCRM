import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { api, refreshSession, session, setSessionSyncHandler, setUnauthorizedHandler } from '../api/client'
import type { AuthResponse, UserInfo } from '../api/types'
import { AuthContext } from './useAuth'
import type { AuthState } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(() => session.get()?.user ?? null)
  const [initializing, setInitializing] = useState(() => !session.get())

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null))
    setSessionSyncHandler((syncedUser) => setUser(syncedUser))
    return () => setSessionSyncHandler(null)
  }, [])

  // Khôi phục phiên đăng nhập im lặng từ HttpOnly Cookie khi tải lại trang (F5)
  useEffect(() => {
    if (session.get()) return
    let active = true
    refreshSession()
      .then((ok) => {
        if (active && ok) setUser(session.get()?.user ?? null)
      })
      .finally(() => {
        if (active) setInitializing(false)
      })
    return () => {
      active = false
    }
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      user,
      initializing,
      isAdmin: !!user && user.roles.includes('Admin'),
      isManager: !!user && (user.roles.includes('Admin') || user.roles.includes('Manager')),
      async login(email, password) {
        const res = await api<AuthResponse>('/api/auth/login', { method: 'POST', body: { email, password }, anonymous: true })
        if (res.requiresTwoFactor && res.twoFactorChallengeToken) {
          return { requiresTwoFactor: true, challengeToken: res.twoFactorChallengeToken }
        }
        session.set(res)
        setUser(res.user)
        return { requiresTwoFactor: false }
      },
      async verifyTwoFactor(challengeToken, code) {
        const res = await api<AuthResponse>('/api/auth/login-2fa', {
          method: 'POST',
          body: { challengeToken, code },
          anonymous: true,
        })
        session.set(res)
        setUser(res.user)
      },
      async logout() {
        await api('/api/auth/logout', { method: 'POST', body: {}, anonymous: true }).catch(() => {})
        session.clear(true)
        setUser(null)
      },
      async refreshProfile() {
        const me = await api<UserInfo>('/api/auth/me')
        session.setUser(me)
        setUser(me)
      },
      applySession(res: AuthResponse) {
        session.set(res)
        setUser(res.user)
      },
    }),
    [user, initializing],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
