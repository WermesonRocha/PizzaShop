import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { getOpeningHours, type OpeningHour } from '@/api/get-opening-hours'
import { updateOpeningHours } from '@/api/update-opening-hours'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'

const DAY_NAMES = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
]

export function OpeningHours() {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['opening-hours'],
    queryFn: getOpeningHours,
  })

  const [hours, setHours] = useState<OpeningHour[]>([])
  const [isManuallyClosed, setIsManuallyClosed] = useState(false)
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    if (data && !initialized) {
      setHours(data.hours)
      setIsManuallyClosed(data.isManuallyClosed)
      setInitialized(true)
    }
  }, [data, initialized])

  const { mutateAsync: save, isPending } = useMutation({
    mutationFn: async () => {
      await updateOpeningHours({ isManuallyClosed, hours })
    },
    onSuccess: () => {
      toast.success('Horários salvos!')
      setInitialized(false)
      queryClient.invalidateQueries({ queryKey: ['opening-hours'] })
    },
    onError: () => {
      toast.error('Não foi possível salvar os horários.')
    },
  })

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
        <p className="text-sm text-muted-foreground">
          Não foi possível carregar os horários.
        </p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Horários</h1>
        <span className="text-sm font-medium">
          Status: {data?.status === 'open' ? 'Aberto' : 'Fechado'}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <input
          id="manually-closed"
          type="checkbox"
          checked={isManuallyClosed}
          onChange={(e) => setIsManuallyClosed(e.target.checked)}
          className="h-4 w-4"
          role="switch"
          aria-label="Pausar loja"
        />
        <Label htmlFor="manually-closed">
          Pausar loja (fechado manualmente)
        </Label>
      </div>

      <div className="table-scroll overflow-x-auto rounded-md border">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b">
              <th className="p-2 text-left">Dia</th>
              <th className="p-2 text-left">Abertura</th>
              <th className="p-2 text-left">Fechamento</th>
              <th className="p-2 text-left">Fechado</th>
            </tr>
          </thead>
          <tbody>
            {hours.map((h, idx) => (
              <tr key={h.dayOfWeek} className="border-b">
                <td className="p-2">{DAY_NAMES[h.dayOfWeek]}</td>
                <td className="p-2">
                  <Input
                    type="time"
                    value={h.openTime}
                    disabled={h.closed}
                    onChange={(e) => {
                      const next = [...hours]
                      next[idx] = { ...next[idx], openTime: e.target.value }
                      setHours(next)
                    }}
                  />
                </td>
                <td className="p-2">
                  <Input
                    type="time"
                    value={h.closeTime}
                    disabled={h.closed}
                    onChange={(e) => {
                      const next = [...hours]
                      next[idx] = { ...next[idx], closeTime: e.target.value }
                      setHours(next)
                    }}
                  />
                </td>
                <td className="p-2">
                  <input
                    type="checkbox"
                    checked={h.closed}
                    onChange={(e) => {
                      const next = [...hours]
                      next[idx] = { ...next[idx], closed: e.target.checked }
                      setHours(next)
                    }}
                    aria-label={`Fechar ${DAY_NAMES[h.dayOfWeek]}`}
                    className="h-4 w-4"
                    role="switch"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Button onClick={() => save()} disabled={isPending}>
        {isPending ? 'Salvando...' : 'Salvar horários'}
      </Button>
    </div>
  )
}
