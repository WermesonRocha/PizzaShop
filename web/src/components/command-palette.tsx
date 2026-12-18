import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/hooks/use-auth'

const COMMANDS = [
  {
    label: 'Dashboard',
    path: '/',
    roles: ['admin', 'manager', 'kitchen', 'delivery'],
  },
  {
    label: 'Pedidos',
    path: '/orders',
    roles: ['admin', 'manager', 'kitchen', 'delivery'],
  },
  { label: 'Cardápio', path: '/menu', roles: ['admin', 'manager'] },
  { label: 'Horários', path: '/opening-hours', roles: ['admin', 'manager'] },
  { label: 'Equipe', path: '/users', roles: ['admin', 'manager'] },
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const user = useAuth()

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const filtered = COMMANDS.filter(
    (c) =>
      (!user?.role || c.roles.includes(user.role)) &&
      c.label.toLowerCase().includes(query.toLowerCase()),
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Buscar</DialogTitle>
        </DialogHeader>
        <Input
          placeholder="Digite para buscar..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <div className="mt-2 space-y-1">
          {filtered.map((c) => (
            <Button
              key={c.path}
              variant="ghost"
              className="w-full justify-start"
              onClick={() => {
                navigate(c.path)
                setOpen(false)
                setQuery('')
              }}
            >
              {c.label}
            </Button>
          ))}
          {filtered.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum resultado.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
