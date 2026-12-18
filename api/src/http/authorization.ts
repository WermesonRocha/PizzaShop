import { ForbiddenError } from './routes/errors/forbidden-error'

export type UserRole = 'admin' | 'manager' | 'kitchen' | 'delivery' | 'customer'

export function requireRole(currentRole: UserRole | undefined, ...allowed: UserRole[]) {
  if (!currentRole || !allowed.includes(currentRole)) {
    throw new ForbiddenError()
  }
}