import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import {
  getManagedRestaurant,
  GetManagedRestaurantResponse,
} from '@/api/get-managed-restaurant'
import { updateProfile } from '@/api/update-profile'
import { updateSchedulingSettings } from '@/api/update-scheduling-settings'
import { updateTrackingSettings } from '@/api/update-tracking-settings'

import { Button } from './ui/button'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Textarea } from './ui/textarea'

const storeProfileSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullable(),
  autoPrintOnApprove: z.boolean().optional(),
  schedulingEnabled: z.boolean().optional(),
  schedulingCapacityPerWindow: z.number().int().min(1).max(100),
  trackingEnabled: z.boolean().optional(),
})

type StoreProfileSchema = z.infer<typeof storeProfileSchema>

export function StoreProfileDialog() {
  const queryClient = useQueryClient()
  const { data: managedRestaurant } = useQuery({
    queryKey: ['managed-restaurant'],
    queryFn: getManagedRestaurant,
    // Utilizado para o ReactQuery não invalidar essa requisição
    staleTime: Infinity,
  })

  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<StoreProfileSchema>({
    resolver: zodResolver(storeProfileSchema),
    values: {
      autoPrintOnApprove: managedRestaurant?.autoPrintOnApprove ?? false,
      description: managedRestaurant?.description ?? '',
      name: managedRestaurant?.name ?? '',
      schedulingCapacityPerWindow:
        managedRestaurant?.schedulingCapacityPerWindow ?? 5,
      schedulingEnabled: managedRestaurant?.schedulingEnabled ?? false,
      trackingEnabled: managedRestaurant?.trackingEnabled ?? false,
    },
  })

  function updateManagedRestaurantCache({
    autoPrintOnApprove,
    description,
    name,
  }: Pick<StoreProfileSchema, 'autoPrintOnApprove' | 'description' | 'name'>) {
    const cached = queryClient.getQueryData<GetManagedRestaurantResponse>([
      'managed-restaurant',
    ])
    if (cached) {
      queryClient.setQueryData<GetManagedRestaurantResponse>(
        ['managed-restaurant'],
        {
          ...cached,
          autoPrintOnApprove: autoPrintOnApprove ?? cached.autoPrintOnApprove,
          description,
          name,
        },
      )
    }
    return { cached }
  }

  const { mutateAsync: updateProfileFn } = useMutation({
    mutationFn: updateProfile,
    onMutate(data) {
      const { cached } = updateManagedRestaurantCache(data)
      return { previousProfile: cached }
    },
    onError(_, __, context) {
      if (context?.previousProfile) {
        updateManagedRestaurantCache(context.previousProfile)
      }
    },
  })

  const { mutateAsync: updateSchedulingSettingsFn } = useMutation({
    mutationFn: updateSchedulingSettings,
    onMutate(data) {
      const previousSettings =
        queryClient.getQueryData<GetManagedRestaurantResponse>([
          'managed-restaurant',
        ])
      if (previousSettings) {
        queryClient.setQueryData<GetManagedRestaurantResponse>(
          ['managed-restaurant'],
          {
            ...previousSettings,
            ...(data.enabled !== undefined && {
              schedulingEnabled: data.enabled,
            }),
            ...(data.capacityPerWindow !== undefined && {
              schedulingCapacityPerWindow: data.capacityPerWindow,
            }),
          },
        )
      }
      return { previousSettings }
    },
    onError(_, __, context) {
      if (context?.previousSettings) {
        queryClient.setQueryData(
          ['managed-restaurant'],
          context.previousSettings,
        )
      }
    },
    async onSuccess() {
      await queryClient.invalidateQueries({
        queryKey: ['managed-restaurant'],
      })
    },
  })

  const { mutateAsync: updateTrackingSettingsFn } = useMutation({
    mutationFn: updateTrackingSettings,
    onMutate(data) {
      const previousSettings =
        queryClient.getQueryData<GetManagedRestaurantResponse>([
          'managed-restaurant',
        ])
      if (previousSettings) {
        queryClient.setQueryData<GetManagedRestaurantResponse>(
          ['managed-restaurant'],
          {
            ...previousSettings,
            trackingEnabled: data.enabled,
          },
        )
      }
      return { previousSettings }
    },
    onError(_, __, context) {
      if (context?.previousSettings) {
        queryClient.setQueryData(
          ['managed-restaurant'],
          context.previousSettings,
        )
      }
    },
    async onSuccess() {
      await queryClient.invalidateQueries({
        queryKey: ['managed-restaurant'],
      })
    },
  })

  async function handleUpdateProfile({
    autoPrintOnApprove,
    description,
    name,
    schedulingCapacityPerWindow,
    schedulingEnabled,
    trackingEnabled,
  }: StoreProfileSchema) {
    try {
      await Promise.all([
        updateProfileFn({ autoPrintOnApprove, description, name }),
        updateSchedulingSettingsFn({
          enabled: schedulingEnabled ?? false,
          capacityPerWindow: schedulingCapacityPerWindow,
        }),
        updateTrackingSettingsFn({ enabled: trackingEnabled ?? false }),
      ])
      toast.success('Perfil atualizado com sucesso!')
    } catch {
      toast.error(
        'Ocorreu um erro ao atualizar perfil, tente novamente em instantes.',
      )
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Perfil da loja</DialogTitle>
        <DialogDescription>
          Atualiza as informações do seu estabelecimento visíveis ao seu cliente
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit(handleUpdateProfile)}>
        <div className="space-y-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="name">
              Nome
            </Label>
            <Input className="col-span-3" id="name" {...register('name')} />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="description">
              Descrição
            </Label>
            <Textarea
              className="col-span-3"
              id="description"
              {...register('description')}
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="autoPrintOnApprove">
              Imprimir ao aprovar
            </Label>
            <div className="col-span-3 flex items-center gap-2">
              <input
                id="autoPrintOnApprove"
                type="checkbox"
                className="h-4 w-4"
                {...register('autoPrintOnApprove')}
              />
              <span className="text-sm text-muted-foreground">
                Imprime a comanda automaticamente ao aprovar um pedido.
              </span>
            </div>
          </div>

          <div className="space-y-4 border-t pt-4">
            <h3 className="text-sm font-semibold">Agendamento</h3>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label className="text-right" htmlFor="schedulingEnabled">
                Ativar agendamento
              </Label>
              <div className="col-span-3 flex items-center gap-2">
                <input
                  id="schedulingEnabled"
                  type="checkbox"
                  role="switch"
                  className="h-4 w-4"
                  {...register('schedulingEnabled')}
                />
                <span className="text-sm text-muted-foreground">
                  Permite que clientes agendem pedidos para hoje.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label
                className="text-right"
                htmlFor="schedulingCapacityPerWindow"
              >
                Capacidade por janela
              </Label>
              <Input
                className="col-span-3"
                id="schedulingCapacityPerWindow"
                type="number"
                min={1}
                max={100}
                {...register('schedulingCapacityPerWindow', {
                  valueAsNumber: true,
                })}
              />
            </div>
          </div>

          <div className="space-y-4 border-t pt-4">
            <h3 className="text-sm font-semibold">Rastreamento de entrega</h3>

            <div className="grid grid-cols-4 items-center gap-4">
              <Label className="text-right" htmlFor="trackingEnabled">
                Ativar rastreamento
              </Label>
              <div className="col-span-3 flex items-center gap-2">
                <input
                  id="trackingEnabled"
                  type="checkbox"
                  role="switch"
                  className="h-4 w-4"
                  {...register('trackingEnabled')}
                />
                <span className="text-sm text-muted-foreground">
                  Permite o acompanhamento da posição do entregador no painel.
                </span>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="submit" variant="success" disabled={isSubmitting}>
              Salvar
            </Button>
          </DialogClose>

          <DialogClose asChild>
            <Button variant="ghost" type="button">
              Cancelar
            </Button>
          </DialogClose>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
