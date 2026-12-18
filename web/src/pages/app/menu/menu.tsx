import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'

import { getMenu } from '@/api/get-menu'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

import { MenuTable } from './menu-table'
import { ProductFormDialog } from './product-form-dialog'

export function Menu() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['menu'],
    queryFn: getMenu,
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Cardápio</h1>
        <ProductFormDialog
          trigger={
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Adicionar produto
            </Button>
          }
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : isError ? (
        <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
          <p className="text-sm text-muted-foreground">
            Não foi possível carregar o cardápio.
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : (
        <MenuTable products={data?.products ?? []} />
      )}
    </div>
  )
}
