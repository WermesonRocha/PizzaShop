# Impressão de Comanda/Cozinha — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir imprimir comanda de pedido com layout otimizado.

**Tech Stack:** React, CSS print, Vitest, Playwright.

## Task 1: Componente `OrderReceipt`

**Files:**
- Create: `web/src/components/order-receipt.tsx`
- Create: `web/src/components/order-receipt.spec.tsx`

- [ ] **Step 1:** Implementar layout de ticket (cabeçalho, cliente, itens, total, rodapé).
- [ ] **Step 2:** Props: `order` (dados do pedido).
- [ ] **Step 3:** Teste de renderização dos dados.
- [ ] **Step 4:** Commit.

## Task 2: Botão "Imprimir" no `OrderDetails`

**Files:**
- Modify: `web/src/pages/app/orders/order-details.tsx`

- [ ] **Step 1:** Adicionar botão "Imprimir comanda" que abre dialog com `OrderReceipt` e chama `window.print()`.
- [ ] **Step 2:** Feedback via toast.
- [ ] **Step 3:** Commit.

## Task 3: CSS de impressão

**Files:**
- Modify: `web/src/global.css`

- [ ] **Step 1:** Adicionar `@media print` ocultando nav, header, sidebar, botões; exibindo apenas `.print-receipt`.
- [ ] **Step 2:** Suporte 80mm e A4 via classes.
- [ ] **Step 3:** Commit.

## Task 4: Opção "Imprimir ao aprovar"

**Files:**
- Modify: `web/src/pages/app/orders/order-table-row.tsx`

- [ ] **Step 1:** Checkbox em configurações locais (`localStorage`) para auto-print.
- [ ] **Step 2:** Ao aprovar pedido, se habilitado, abrir impressão.
- [ ] **Step 3:** Commit.

## Task 5: Testes + Verificação

- [ ] **Step 1:** Executar `npm test -- --run`, `npm run build`, `npm run lint`.
- [ ] **Step 2:** Screenshots do ticket (dark/light, desktop/mobile).
- [ ] **Step 3:** Commit final `feat(print): add order receipt printing`.