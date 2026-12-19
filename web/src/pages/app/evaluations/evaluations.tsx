import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Eye, EyeOff, MessageSquare, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'

import type { Evaluation, EvaluationStatus } from '@/api/get-evaluations'
import { getEvaluations } from '@/api/get-evaluations'
import { updateEvaluation } from '@/api/update-evaluation'
import { Pagination } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { EvaluationResponseDialog } from './evaluation-response-dialog'

const PER_PAGE = 10

type StatusFilter = 'all' | EvaluationStatus

const statusFilterLabels: Record<StatusFilter, string> = {
  all: 'Todas',
  published: 'Publicadas',
  hidden: 'Ocultas',
}

function formatAverageRating(value: number | null | undefined) {
  const numericValue = Number(value ?? 0)
  const safeValue = Number.isFinite(numericValue) ? numericValue : 0

  return `${safeValue.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })} / 5`
}

function formatDate(value: string | null) {
  if (!value) return '—'

  const parsedDate = parseISO(value)

  if (Number.isNaN(parsedDate.getTime())) return '—'

  return format(parsedDate, "dd 'de' MMM 'de' yyyy", { locale: ptBR })
}

function getCustomerName(evaluation: Evaluation) {
  return evaluation.customerName ?? 'Cliente'
}

function EvaluationRating({ rate }: { rate: number }) {
  const filledStars = Math.min(5, Math.max(0, Math.round(rate)))

  return (
    <span
      role="img"
      aria-label={`Nota ${rate} de 5`}
      className="flex shrink-0 items-center gap-0.5"
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <Star
          key={index}
          aria-hidden="true"
          className={cn(
            'h-4 w-4',
            index < filledStars
              ? 'fill-amber-400 text-amber-400'
              : 'text-muted-foreground/40',
          )}
        />
      ))}
    </span>
  )
}

function EvaluationBadges({ evaluation }: { evaluation: Evaluation }) {
  return (
    <>
      {evaluation.featured && (
        <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
          Em destaque
        </span>
      )}
      {evaluation.status === 'hidden' && (
        <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          Oculta
        </span>
      )}
    </>
  )
}

interface EvaluationCardProps {
  evaluation: Evaluation
  isUpdating: boolean
  onEditResponse: (evaluation: Evaluation) => void
  onToggleFeatured: (evaluation: Evaluation) => void
  onToggleStatus: (evaluation: Evaluation) => void
}

function EvaluationCard({
  evaluation,
  isUpdating,
  onEditResponse,
  onToggleFeatured,
  onToggleStatus,
}: EvaluationCardProps) {
  const customerName = getCustomerName(evaluation)
  const hasResponse = Boolean(evaluation.response)

  return (
    <Card className="min-w-0">
      <CardContent className="flex min-w-0 flex-col gap-3 p-4 sm:p-6">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="min-w-0 break-words text-base font-semibold">
                {customerName}
              </h2>
              <EvaluationBadges evaluation={evaluation} />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{formatDate(evaluation.createdAt)}</span>
              <span aria-hidden="true">•</span>
              <EvaluationRating rate={evaluation.rate} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isUpdating}
              aria-label={
                hasResponse
                  ? `Editar resposta de ${customerName}`
                  : `Responder avaliação de ${customerName}`
              }
              onClick={() => onEditResponse(evaluation)}
            >
              <MessageSquare className="mr-1 h-4 w-4" aria-hidden="true" />
              {hasResponse ? 'Editar resposta' : 'Responder'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isUpdating || evaluation.status === 'hidden'}
              title={
                evaluation.status === 'hidden'
                  ? 'Publique a avaliação para destacá-la.'
                  : undefined
              }
              aria-label={
                evaluation.featured
                  ? `Remover destaque da avaliação de ${customerName}`
                  : `Destacar avaliação de ${customerName}`
              }
              onClick={() => onToggleFeatured(evaluation)}
            >
              <Star
                className={cn(
                  'mr-1 h-4 w-4',
                  evaluation.featured && 'fill-amber-400 text-amber-400',
                )}
                aria-hidden="true"
              />
              {evaluation.featured ? 'Remover destaque' : 'Destacar'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isUpdating}
              aria-label={
                evaluation.status === 'published'
                  ? `Ocultar avaliação de ${customerName}`
                  : `Publicar avaliação de ${customerName}`
              }
              onClick={() => onToggleStatus(evaluation)}
            >
              {evaluation.status === 'published' ? (
                <EyeOff className="mr-1 h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="mr-1 h-4 w-4" aria-hidden="true" />
              )}
              {evaluation.status === 'published' ? 'Ocultar' : 'Publicar'}
            </Button>
          </div>
        </div>

        {evaluation.comment && (
          <p className="min-w-0 whitespace-pre-line break-words text-sm">
            {evaluation.comment}
          </p>
        )}

        {evaluation.response && (
          <div className="min-w-0 rounded-md bg-muted/50 p-3">
            <p className="text-xs font-medium text-muted-foreground">
              Sua resposta
            </p>
            <p className="min-w-0 whitespace-pre-line break-words text-sm">
              {evaluation.response}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatDate(evaluation.respondedAt)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function Evaluations() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [selectedEvaluation, setSelectedEvaluation] =
    useState<Evaluation | null>(null)

  const pageIndex = z.coerce
    .number()
    .int()
    .min(1)
    .catch(1)
    .transform((page) => page - 1)
    .parse(searchParams.get('page') ?? '1')

  const status = z
    .enum(['all', 'published', 'hidden'])
    .catch('all')
    .parse(searchParams.get('status') ?? 'all')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['evaluations', pageIndex, status],
    queryFn: () =>
      getEvaluations({
        pageIndex,
        status: status === 'all' ? undefined : status,
      }),
  })

  useEffect(() => {
    if (!data) return

    const { totalCount } = data.meta

    if (totalCount === 0) {
      if (pageIndex > 0) {
        setSearchParams(
          (state) => {
            state.set('page', '1')
            return state
          },
          { replace: true },
        )
      }

      return
    }

    const lastPageIndex = Math.max(Math.ceil(totalCount / PER_PAGE) - 1, 0)

    if (pageIndex > lastPageIndex) {
      setSearchParams(
        (state) => {
          state.set('page', String(lastPageIndex + 1))
          return state
        },
        { replace: true },
      )
    }
  }, [data, pageIndex, setSearchParams])

  const { mutate: updateEvaluationMutation, isPending: isUpdating } =
    useMutation({
      mutationFn: updateEvaluation,
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['evaluations'] })
      },
      onError: () => {
        toast.error('Não foi possível atualizar a avaliação.')
      },
    })

  function handlePageChange(nextPageIndex: number) {
    setSearchParams((state) => {
      state.set('page', String(nextPageIndex + 1))
      return state
    })
  }

  function handleStatusChange(nextStatus: StatusFilter) {
    setSearchParams((state) => {
      state.set('status', nextStatus)
      state.set('page', '1')
      return state
    })
  }

  function handleClearFilter() {
    handleStatusChange('all')
  }

  function handleToggleStatus(evaluation: Evaluation) {
    const nextStatus: EvaluationStatus =
      evaluation.status === 'published' ? 'hidden' : 'published'

    updateEvaluationMutation(
      { id: evaluation.id, status: nextStatus },
      {
        onSuccess: () => {
          toast.success(
            nextStatus === 'hidden'
              ? 'Avaliação ocultada!'
              : 'Avaliação publicada!',
          )
        },
      },
    )
  }

  function handleToggleFeatured(evaluation: Evaluation) {
    const nextFeatured = !evaluation.featured

    updateEvaluationMutation(
      { id: evaluation.id, featured: nextFeatured },
      {
        onSuccess: () => {
          toast.success(
            nextFeatured ? 'Avaliação destacada!' : 'Destaque removido!',
          )
        },
      },
    )
  }

  const meta = data?.meta
  const evaluations = data?.evaluations ?? []
  const hasFilter = status !== 'all'

  return (
    <>
      <Helmet title="Avaliações" />

      <div className="flex min-w-0 flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Avaliações</h1>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {isLoading ? (
            <>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </>
          ) : meta ? (
            <>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Média
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold">
                    {formatAverageRating(meta.averageRating)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Total
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold">{meta.totalEvaluations}</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Respondidas
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold">{meta.respondedCount}</p>
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold">Filtrar por status:</span>
          <div
            role="group"
            aria-label="Filtrar avaliações por status"
            className="flex flex-wrap gap-2"
          >
            {(Object.keys(statusFilterLabels) as StatusFilter[]).map(
              (statusOption) => (
                <Button
                  key={statusOption}
                  type="button"
                  size="sm"
                  variant={status === statusOption ? 'default' : 'outline'}
                  aria-pressed={status === statusOption}
                  onClick={() => handleStatusChange(statusOption)}
                >
                  {statusFilterLabels[statusOption]}
                </Button>
              ),
            )}
          </div>
        </div>

        {isError ? (
          <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
            <p className="text-sm text-muted-foreground">
              Não foi possível carregar as avaliações.
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : isLoading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : evaluations.length === 0 ? (
          <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border px-4 text-center">
            <p className="text-sm text-muted-foreground">
              {hasFilter
                ? 'Nenhuma avaliação encontrada para este filtro'
                : 'Nenhuma avaliação recebida ainda.'}
            </p>
            {hasFilter && (
              <Button variant="outline" size="sm" onClick={handleClearFilter}>
                Limpar filtro
              </Button>
            )}
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            {evaluations.map((evaluation) => (
              <EvaluationCard
                key={evaluation.id}
                evaluation={evaluation}
                isUpdating={isUpdating}
                onEditResponse={setSelectedEvaluation}
                onToggleFeatured={handleToggleFeatured}
                onToggleStatus={handleToggleStatus}
              />
            ))}
          </div>
        )}

        {meta && !isError && (
          <Pagination
            pageIndex={pageIndex}
            totalCount={meta.totalCount}
            perPage={PER_PAGE}
            onPageChange={handlePageChange}
          />
        )}
      </div>

      <EvaluationResponseDialog
        evaluation={selectedEvaluation}
        open={selectedEvaluation !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedEvaluation(null)
        }}
      />
    </>
  )
}
