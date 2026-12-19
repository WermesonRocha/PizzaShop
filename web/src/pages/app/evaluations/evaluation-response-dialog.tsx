import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import type { Evaluation } from '@/api/get-evaluations'
import { updateEvaluation } from '@/api/update-evaluation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const MAX_RESPONSE_LENGTH = 500

interface EvaluationResponseDialogProps {
  evaluation: Evaluation | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function EvaluationResponseDialog({
  evaluation,
  open,
  onOpenChange,
}: EvaluationResponseDialogProps) {
  const queryClient = useQueryClient()
  const [response, setResponse] = useState('')

  const { mutate, isPending } = useMutation({
    mutationFn: updateEvaluation,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['evaluations'] })
      onOpenChange(false)
      toast.success(
        variables.response === null ? 'Resposta removida!' : 'Resposta salva!',
      )
    },
    onError: () => {
      toast.error('Não foi possível salvar a resposta.')
    },
  })

  useEffect(() => {
    if (open) {
      setResponse(evaluation?.response ?? '')
    } else {
      setResponse('')
    }
  }, [open, evaluation?.id, evaluation?.response])

  const trimmedResponse = response.trim()
  const hasExistingResponse = Boolean(evaluation?.response)
  const isSaveDisabled = isPending || trimmedResponse.length === 0

  function handleSave() {
    if (!evaluation || trimmedResponse.length === 0) return

    mutate({ id: evaluation.id, response: trimmedResponse })
  }

  function handleRemove() {
    if (!evaluation) return

    mutate({ id: evaluation.id, response: null })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {hasExistingResponse ? 'Editar resposta' : 'Responder avaliação'}
          </DialogTitle>
          <DialogDescription className="break-words">
            {evaluation?.customerName ?? 'Cliente'} verá sua resposta
            publicamente.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="evaluation-response">Resposta</Label>
          <Textarea
            id="evaluation-response"
            value={response}
            maxLength={MAX_RESPONSE_LENGTH}
            placeholder="Escreva uma resposta pública para o cliente."
            className="min-h-[120px] resize-y"
            disabled={isPending}
            onChange={(event) => setResponse(event.target.value)}
          />
          <p className="self-end text-xs text-muted-foreground">
            {response.length}/{MAX_RESPONSE_LENGTH}
          </p>
        </div>

        <DialogFooter className="gap-2">
          {hasExistingResponse && (
            <Button
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={handleRemove}
            >
              Remover resposta
            </Button>
          )}
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isPending}>
              Cancelar
            </Button>
          </DialogClose>
          <Button type="button" disabled={isSaveDisabled} onClick={handleSave}>
            {isPending ? 'Salvando...' : 'Salvar resposta'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
