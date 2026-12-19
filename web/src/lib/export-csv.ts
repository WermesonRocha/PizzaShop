import type { Order } from '@/api/get-orders'

function escapeCsv(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export function exportOrdersToCsv(orders: Order[]): string {
  const header = [
    'ID',
    'Cliente',
    'Status',
    'Total (R$)',
    'Criado em',
    'scheduledAt',
  ]
  const rows = orders.map((order) => [
    escapeCsv(order.orderId),
    escapeCsv(order.customerName),
    escapeCsv(order.status),
    (order.total / 100).toFixed(2).replace('.', ','),
    escapeCsv(new Date(order.createdAt ?? '').toLocaleString('pt-BR')),
    escapeCsv(
      order.scheduledAt
        ? new Date(order.scheduledAt).toLocaleString('pt-BR')
        : '',
    ),
  ])
  return [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n')
}

export function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
