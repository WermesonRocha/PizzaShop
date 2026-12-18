import type React from 'react'
import { Navigate } from 'react-router-dom'

import { useAuth } from '@/hooks/use-auth'

export function RoleGuard({
  allowed,
  children,
}: {
  allowed: string[]
  children: React.ReactNode
}) {
  const user = useAuth()
  if (!user) return null
  if (!allowed.includes(user.role)) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}
