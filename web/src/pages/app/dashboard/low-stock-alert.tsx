import { useQuery } from '@tanstack/react-query'

import { getMenu } from '@/api/get-menu'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function LowStockAlert() {
  const { data } = useQuery({ queryKey: ['menu'], queryFn: getMenu })
  const lowStock = data?.products.filter((p) => p.stock <= 5) ?? []

  if (lowStock.length === 0) return null

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-base font-medium text-destructive">
          Produtos com estoque baixo
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1 text-sm">
          {lowStock.map((p) => (
            <li key={p.id} className="flex justify-between">
              <span>{p.name}</span>
              <span className="font-medium">{p.stock}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
