import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { inviteStaff } from '@/api/staff'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export function Users() {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'manager' | 'kitchen' | 'delivery'>(
    'kitchen',
  )

  const { mutateAsync, isPending } = useMutation({
    mutationFn: inviteStaff,
    onSuccess: () => toast.success('Convite enviado!'),
    onError: () => toast.error('Não foi possível enviar o convite.'),
  })

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Equipe</h1>
      <div className="flex flex-col gap-4 rounded-md border p-4">
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input
            id="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="role">Papel</Label>
          <Select
            value={role}
            onValueChange={(v) =>
              setRole(v as 'manager' | 'kitchen' | 'delivery')
            }
          >
            <SelectTrigger id="role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="manager">Gerente</SelectItem>
              <SelectItem value="kitchen">Cozinha</SelectItem>
              <SelectItem value="delivery">Entregador</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button
          onClick={() => mutateAsync({ email, role })}
          disabled={isPending || !email}
        >
          {isPending ? 'Enviando...' : 'Convidar'}
        </Button>
      </div>
    </div>
  )
}
