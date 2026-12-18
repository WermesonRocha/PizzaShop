import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import type { MenuProduct } from '@/api/get-menu'
import { updateMenu } from '@/api/update-menu'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import { DeleteProductDialog } from './delete-product-dialog'
import { ProductFormDialog } from './product-form-dialog'

export interface MenuTableProps {
  products: MenuProduct[]
}

export function MenuTable({ products }: MenuTableProps) {
  const queryClient = useQueryClient()

  const { mutate: toggleAvailable } = useMutation({
    mutationFn: async ({
      id,
      available,
    }: {
      id: string
      available: boolean
    }) => {
      const product = products.find((p) => p.id === id)
      if (!product) return
      await updateMenu({
        products: {
          newOrUpdatedProducts: [
            {
              id,
              name: product.name,
              description: product.description ?? undefined,
              price: product.priceInCents / 100,
              available,
            },
          ],
          deletedProductIds: [],
        },
      })
    },
    onSuccess: () => {
      toast.success('Disponibilidade atualizada!')
      queryClient.invalidateQueries({ queryKey: ['menu'] })
    },
    onError: () => {
      toast.error('Não foi possível atualizar a disponibilidade.')
    },
  })

  if (products.length === 0) {
    return (
      <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
        <p className="text-sm text-muted-foreground">
          Nenhum produto cadastrado.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead className="hidden sm:table-cell">Descrição</TableHead>
            <TableHead>Preço</TableHead>
            <TableHead>Estoque</TableHead>
            <TableHead>Disponível</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product) => (
            <TableRow key={product.id}>
              <TableCell className="font-medium">{product.name}</TableCell>
              <TableCell className="hidden text-muted-foreground sm:table-cell">
                {product.description ?? '—'}
              </TableCell>
              <TableCell>
                {(product.priceInCents / 100).toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                })}
              </TableCell>
              <TableCell>
                <span
                  className={
                    product.stock <= 5
                      ? 'font-medium text-destructive'
                      : 'text-muted-foreground'
                  }
                >
                  {product.stock}
                  {product.stock <= 5 && ' (baixo)'}
                </span>
              </TableCell>
              <TableCell>
                <input
                  type="checkbox"
                  checked={product.available}
                  onChange={(e) =>
                    toggleAvailable({
                      id: product.id,
                      available: e.target.checked,
                    })
                  }
                  aria-label={`Alternar disponibilidade de ${product.name}`}
                  className="h-4 w-4"
                />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <ProductFormDialog
                    product={{
                      id: product.id,
                      name: product.name,
                      description: product.description ?? undefined,
                      price: product.priceInCents / 100,
                      stock: product.stock,
                      available: product.available,
                    }}
                    trigger={
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Editar produto"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    }
                  />
                  <DeleteProductDialog
                    productId={product.id}
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remover produto"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    }
                  />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
