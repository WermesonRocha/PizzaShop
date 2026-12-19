import {
  Bell,
  BookOpen,
  Clock,
  Home,
  Pizza,
  Ticket,
  Users as UsersIcon,
  UtensilsCrossed,
} from 'lucide-react'

import { useAuth } from '@/hooks/use-auth'

import { AccountMenu } from './account-menu'
import { NavLink } from './nav-link'
import { ThemeToggle } from './theme/theme-toggle'
import { Separator } from './ui/separator'

export function Header({ unreadCount = 0 }: { unreadCount?: number }) {
  const user = useAuth()
  const isAdminOrManager = user?.role === 'admin' || user?.role === 'manager'

  return (
    <div className="border-b">
      <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Pizza className="h-6 w-6 shrink-0" />

        <Separator orientation="vertical" className="h-6" />

        <nav className="flex items-center space-x-4 lg:space-x-6">
          <NavLink to="/" aria-label="Início">
            <Home className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Início</span>
          </NavLink>

          <NavLink to="/orders" aria-label="Pedidos">
            <UtensilsCrossed className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Pedidos</span>
          </NavLink>

          {isAdminOrManager && (
            <>
              <NavLink to="/menu" aria-label="Cardápio">
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Cardápio</span>
              </NavLink>

              <NavLink to="/opening-hours" aria-label="Horários">
                <Clock className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Horários</span>
              </NavLink>

              <NavLink to="/users" aria-label="Equipe">
                <UsersIcon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Equipe</span>
              </NavLink>

              <NavLink to="/coupons" aria-label="Cupons">
                <Ticket className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Cupons</span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-2">
          <div className="relative">
            <Bell className="h-5 w-5" aria-label="Notificações" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </div>
          <ThemeToggle />
          <AccountMenu />
        </div>
      </div>
    </div>
  )
}
