import { Skeleton } from '@/components/ui/skeleton'

export interface MetricCardSkeletonProps {}

export function MetricCardSkeleton() {
  return (
    <>
      <Skeleton className="mt-1 h-7 w-36" />
      <Skeleton className="h-4 w-52" />
    </>
  )
}

export interface MetricCardErrorProps {
  onRetry: () => void
}

export function MetricCardError({ onRetry }: MetricCardErrorProps) {
  return (
    <div className="space-y-1">
      <span className="text-2xl font-bold tracking-tight">—</span>
      <p className="text-xs text-muted-foreground">
        Não foi possível carregar.{' '}
        <button
          type="button"
          onClick={onRetry}
          className="font-medium text-primary underline underline-offset-4"
        >
          Tentar novamente
        </button>
      </p>
    </div>
  )
}
