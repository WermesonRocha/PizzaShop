import { Pizza } from 'lucide-react'
import { Outlet } from 'react-router-dom'

export function AuthLayout() {
  return (
    <div className="grid min-h-screen antialiased lg:grid-cols-2">
      <div className="hidden h-full flex-col justify-between border-r border-foreground/5 bg-muted p-10 text-muted-foreground lg:flex">
        <div className="flex items-center gap-3 text-lg text-foreground">
          <Pizza className="h-5 w-5" />
          <span className="font-semibold">pizza.shop</span>
        </div>

        <footer className="text-sm">
          Painel do parceiro &copy; pizza.shop - {new Date().getFullYear()}
        </footer>
      </div>

      <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-16">
        <div className="absolute inset-x-4 top-6 flex items-center gap-3 text-lg text-foreground lg:hidden">
          <Pizza className="h-5 w-5" />
          <span className="font-semibold">pizza.shop</span>
        </div>

        <Outlet />

        <footer className="absolute inset-x-4 bottom-4 text-center text-xs text-muted-foreground lg:hidden">
          Painel do parceiro &copy; pizza.shop - {new Date().getFullYear()}
        </footer>
      </div>
    </div>
  )
}
