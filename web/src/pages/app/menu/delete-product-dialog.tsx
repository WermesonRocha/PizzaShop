import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { updateMenu } from '@/api/update-menu'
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

export interface DeleteProductDialogProps {
  productId: string
  trigger: React.ReactNode
}

export function DeleteProductDialog({
  productId,
  trigger,
}: DeleteProductDialogProps) {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()

  const { mutateAsync: deleteProduct, isPending } = useMutation({
    mutationFn: async () => {
      await updateMenu({
        products: {
          newOrUpdatedProducts: [],
          deletedProductIds: [productId],
        },
      })
    },
    onSuccess: () => {
      toast.success('Produto removido!')
      queryClient.invalidateQueries({ queryKey: ['menu'] })
      setOpen(false)
    },
    onError: () => {
      toast.error('Não foi possível remover o produto.')
    },
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remover produto</DialogTitle>
          <DialogDescription>
            Tem certeza que deseja remover este produto? Esta ação não pode ser
            desfeita.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={() => deleteProduct()}
            disabled={isPending}
          >
            {isPending ? 'Removendo...' : 'Remover'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
