import { createContext, useContext } from 'react'
import type { AuthResponse, UserInfo } from '../api/types'

export type LoginOutcome = { requiresTwoFactor: boolean; challengeToken?: string }

export type AuthState = {
  user: UserInfo | null
  initializing: boolean
  isAdmin: boolean
  isManager: boolean
  login: (email: string, password: string) => Promise<LoginOutcome>
  verifyTwoFactor?: (challengeToken: string, code: string) => Promise<void>
  logout: () => Promise<void>
  refreshProfile: () => Promise<void>
  applySession?: (res: AuthResponse) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải dùng bên trong AuthProvider')
  return ctx
}
