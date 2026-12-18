import { createContext, useContext } from 'react'

import type { GetProfileResponse } from '@/api/get-profile'

export type AuthUser = GetProfileResponse

export const AuthContext = createContext<AuthUser | null>(null)

export function useAuth() {
  return useContext(AuthContext)
}
