import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { createCoupon } from '@/api/create-coupon'
import { deleteCoupon } from '@/api/delete-coupon'
import { getCoupons } from '@/api/get-coupons'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export function Coupons() {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['coupons'],
    queryFn: getCoupons,
  })

  const [code, setCode] = useState('')
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>(
    'percentage',
  )
  const [discountValue, setDiscountValue] = useState(0)
  const [minOrderValue, setMinOrderValue] = useState(0)
  const [usageLimit, setUsageLimit] = useState('')

  const { mutateAsync: create, isPending: isCreating } = useMutation({
    mutationFn: createCoupon,
    onSuccess: () => {
      toast.success('Cupom criado!')
      queryClient.invalidateQueries({ queryKey: ['coupons'] })
      setCode('')
    },
    onError: () => toast.error('Não foi possível criar o cupom.'),
  })

  const { mutateAsync: remove, isPending: isDeleting } = useMutation({
    mutationFn: deleteCoupon,
    onSuccess: () => {
      toast.success('Cupom removido!')
      queryClient.invalidateQueries({ queryKey: ['coupons'] })
    },
    onError: () => toast.error('Não foi possível remover o cupom.'),
  })

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-12 w-full animate-pulse rounded-md bg-muted" />
        <div className="h-12 w-full animate-pulse rounded-md bg-muted" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
        <p className="text-sm text-muted-foreground">
          Não foi possível carregar os cupons.
        </p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Cupons</h1>

      <div className="space-y-3 rounded-md border p-4">
        <h2 className="text-lg font-semibold">Novo cupom</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="code">Código</Label>
            <Input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="type">Tipo</Label>
            <Select
              value={discountType}
              onValueChange={(v) =>
                setDiscountType(v as 'percentage' | 'fixed')
              }
            >
              <SelectTrigger id="type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="percentage">Percentual</SelectItem>
                <SelectItem value="fixed">Valor fixo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="value">Valor</Label>
            <Input
              id="value"
              type="number"
              value={discountValue}
              onChange={(e) => setDiscountValue(Number(e.target.value))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="min">Valor mínimo (R$)</Label>
            <Input
              id="min"
              type="number"
              value={minOrderValue}
              onChange={(e) => setMinOrderValue(Number(e.target.value))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="limit">Limite de uso</Label>
            <Input
              id="limit"
              type="number"
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
            />
          </div>
        </div>
        <Button
          disabled={isCreating || !code}
          onClick={() =>
            create({
              code,
              discountType,
              discountValue,
              minOrderValue,
              usageLimit: usageLimit ? Number(usageLimit) : undefined,
            })
          }
        >
          {isCreating ? 'Criando...' : 'Criar cupom'}
        </Button>
      </div>

      {data && data.coupons.length === 0 ? (
        <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
          <p className="text-sm text-muted-foreground">
            Nenhum cupom cadastrado.
          </p>
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Valor</TableHead>
                <TableHead>Usos</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.coupons.map((coupon) => (
                <TableRow key={coupon.id}>
                  <TableCell className="font-medium">{coupon.code}</TableCell>
                  <TableCell>
                    {coupon.discountType === 'percentage'
                      ? 'Percentual'
                      : 'Fixo'}
                  </TableCell>
                  <TableCell>
                    {coupon.discountType === 'percentage'
                      ? `${coupon.discountValue}%`
                      : (coupon.discountValue / 100).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                  </TableCell>
                  <TableCell>
                    {coupon.usedCount}
                    {coupon.usageLimit ? `/${coupon.usageLimit}` : ''}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="destructive"
                      size="xs"
                      disabled={isDeleting}
                      onClick={() => remove(coupon.id)}
                    >
                      Remover
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
