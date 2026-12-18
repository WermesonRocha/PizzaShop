# Impressão de Comanda/Cozinha — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir imprimir comanda de pedido com layout otimizado.

**Tech Stack:** React, CSS print, Vitest.

## Task 1: Componente `OrderReceipt`

**Files:**
- Create: `web/src/components/order-receipt.tsx`
- Create: `web/src/components/order-receipt.spec.tsx`

- [ ] **Step 1:** Definir `OrderReceiptProps`:
  ```ts
  interface OrderReceiptProps {
    order: GetOrderDetailsResponse
    restaurantName: string
    paperSize?: '80mm' | 'a4'
  }
  ```
  Root class: `print-receipt receipt-80mm` (default) ou `print-receipt receipt-a4`.
- [ ] **Step 2:** Implementar layout de ticket:
  - Cabeçalho: restaurante, data/hora (`format(parseISO(createdAt), 'dd/MM/yyyy HH:mm', { locale: ptBR })`).
  - Cliente: nome, telefone.
  - Itens: nome, qtd, preço unitário, subtotal.
  - Total.
  - Status (texto simples).
  - Rodapé: "Obrigado!" + id.
- [ ] **Step 3:** Teste de renderização com mock de `GetOrderDetailsResponse` e restaurante.
- [ ] **Step 4:** Commit.

## Task 2: Botão "Imprimir" no `OrderDetails`

**Files:**
- Modify: `web/src/pages/app/orders/order-details.tsx`

- [ ] **Step 1:** Adicionar botão "Imprimir comanda" (disabled até `order` carregar, aria-label).
- [ ] **Step 2:** Preview dialog aninhado contendo `OrderReceipt` (busca `getManagedRestaurant` para nome).
- [ ] **Step 3:** Botão "Imprimir" no preview chama `window.print()` e toast.
- [ ] **Step 4:** Commit.

## Task 3: CSS de impressão

**Files:**
- Modify: `web/src/global.css`

- [ ] **Step 1:** Padrão de impressão:
  ```css
  @media print {
    body * { visibility: hidden; }
    .print-receipt, .print-receipt * { visibility: visible; position: absolute; left: 0; top: 0; }
    .print-receipt.receipt-80mm { width: 80mm; }
    .print-receipt.receipt-a4 { width: 210mm; }
    .print-receipt { color: #000; background: #fff; }
  }
  ```
- [ ] **Step 2:** Ocultar nav/header/buttons.
- [ ] **Step 3:** Commit.

## Task 4: Opção "Imprimir ao aprovar"

**Files:**
- Modify: `web/src/pages/app/orders/order-table-row.tsx`
- Create: `web/src/hooks/use-auto-print-preference.ts` (localStorage key `pizzashop:auto-print-on-approve`)
- Modify: `web/src/pages/app/orders/orders.tsx` (checkbox na toolbar)

- [ ] **Step 1:** Hook para ler/gravar preferência.
- [ ] **Step 2:** Checkbox "Imprimir automaticamente ao aprovar" na toolbar de Pedidos.
- [ ] **Step 3:** Ao aprovar, se habilitado, buscar `getOrderDetails` + `getManagedRestaurant`, renderizar `OrderReceipt` em dialog/container e `window.print()` via `useEffect` (limpar após). Documentar risco de popup blocker; considerar prefetch.
- [ ] **Step 4:** Commit.

## Task 5: Testes + Verificação

- [ ] **Step 1:** Executar `npm test -- --run`, `npm run build`, `npm run lint`.
- [ ] **Step 2:** Screenshots do ticket (dark/light, desktop/mobile) via Playwright MCP.
- [ ] **Step 3:** Commit final `feat(print): add order receipt printing`.