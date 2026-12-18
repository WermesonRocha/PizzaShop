import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { updateMenu, type UpdateMenuProduct } from '@/api/update-menu'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const productFormSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório').max(80, 'Máximo 80 caracteres'),
  description: z.string().max(500, 'Máximo 500 caracteres').optional(),
  price: z
    .number()
    .min(0, 'Preço deve ser ≥ 0')
    .max(100000, 'Preço máximo R$ 1.000,00'),
  stock: z.number().int().min(0, 'Estoque deve ser ≥ 0'),
  available: z.boolean(),
})

type ProductFormValues = z.infer<typeof productFormSchema>

export interface ProductFormDialogProps {
  product?: UpdateMenuProduct & { id?: string }
  trigger: React.ReactNode
}

export function ProductFormDialog({
  product,
  trigger,
}: ProductFormDialogProps) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: product?.name ?? '',
      description: product?.description ?? '',
      price: product?.price ?? 0,
      stock: product?.stock ?? 0,
      available: product?.available ?? true,
    },
  })

  const { mutateAsync: saveProduct, isPending } = useMutation({
    mutationFn: async (values: ProductFormValues) => {
      await updateMenu({
        products: {
          newOrUpdatedProducts: [
            {
              ...(product?.id ? { id: product.id } : {}),
              name: values.name,
              description: values.description || undefined,
              price: values.price,
              stock: values.stock,
              available: values.available,
            },
          ],
          deletedProductIds: [],
        },
      })
    },
    onSuccess: () => {
      toast.success(product?.id ? 'Produto atualizado!' : 'Produto criado!')
      queryClient.invalidateQueries({ queryKey: ['menu'] })
      setOpen(false)
      form.reset()
    },
    onError: () => {
      toast.error('Não foi possível salvar o produto.')
    },
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {product?.id ? 'Editar produto' : 'Novo produto'}
          </DialogTitle>
          <DialogDescription>Preencha os dados do produto.</DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => saveProduct(values))}
        >
          <div className="space-y-2">
            <Label htmlFor="name">Nome</Label>
            <Input id="name" {...form.register('name')} />
            {form.formState.errors.name && (
              <p className="text-xs text-destructive">
                {form.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição</Label>
            <Textarea id="description" {...form.register('description')} />
            {form.formState.errors.description && (
              <p className="text-xs text-destructive">
                {form.formState.errors.description.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="price">Preço (R$)</Label>
            <Input
              id="price"
              type="number"
              step="0.01"
              {...form.register('price', { valueAsNumber: true })}
            />
            {form.formState.errors.price && (
              <p className="text-xs text-destructive">
                {form.formState.errors.price.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="stock">Estoque</Label>
            <Input
              id="stock"
              type="number"
              min={0}
              {...form.register('stock', { valueAsNumber: true })}
            />
            {form.formState.errors.stock && (
              <p className="text-xs text-destructive">
                {form.formState.errors.stock.message}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              id="available"
              type="checkbox"
              className="h-4 w-4"
              {...form.register('available')}
            />
            <Label htmlFor="available">Disponível</Label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
