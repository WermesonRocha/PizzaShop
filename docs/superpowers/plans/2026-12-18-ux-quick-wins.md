# Quick Wins de UX — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Resolver os quick wins (busca global, filtros salvos, paginação com itens por página, exportação CSV, padronização de skeletons/estados vazios).

**Dependência:** Item 1 (Gestão de cardápio) concluído.

## Task 1: API — `perPage` em `GET /orders`

**Files:**
- Modify: `api/src/http/routes/get-orders.ts`
- Modify: `web/src/api/get-orders.ts`
- Test: `api/test/orders.test.ts` (se existir) ou criar.

- [ ] **Step 1:** Adicionar `perPage: t.Optional(t.Union([t.Literal(10), t.Literal(20), t.Literal(50)]))` ao schema de query.
- [ ] **Step 2:** Usar `perPage ?? 10` no `offset`/`limit`.
- [ ] **Step 3:** Incluir `perPage` em `GetOrdersQuery` no web e na query key.
- [ ] **Step 4:** Resetar `page=1` ao mudar `perPage`.
- [ ] **Step 5:** Testes + commit `feat(orders): support perPage query param`.

## Task 2: Command palette

**Files:**
- Create: `web/src/components/command-palette.tsx`
- Modify: `web/src/components/header.tsx`
- Test: `web/src/components/command-palette.spec.tsx`

- [ ] **Step 1:** Implementar dialog com listener `Cmd/Ctrl+K`, lista de rotas/ações.
- [ ] **Step 2:** Incluir rotas `/`, `/orders`, `/menu` (disponível após item 1).
- [ ] **Step 3:** Testes de abertura/fechamento e navegação.
- [ ] **Step 4:** Commit.

## Task 3: Filtros salvos (Pedidos)

**Files:**
- Modify: `web/src/pages/app/orders/order-table-filters.tsx`
- Modify: `web/src/pages/app/orders/orders.tsx`

- [ ] **Step 1:** Definir chave `pizzashop:orders:filters:v1` e persistir filtros ao aplicar.
- [ ] **Step 2:** Precedência URL > localStorage no mount; restaurar apenas inicialmente.
- [ ] **Step 3:** Incluir `perPage` na persistência.
- [ ] **Step 4:** Testes + commit.

## Task 4: Exportação CSV

**Files:**
- Create: `web/src/lib/export-csv.ts`
- Modify: `web/src/pages/app/orders/orders.tsx`

- [ ] **Step 1:** Implementar função `exportOrdersToCsv(orders)` com escape e formatação BRL.
- [ ] **Step 2:** Botão "Exportar CSV" exportando a página atual filtrada.
- [ ] **Step 3:** Testes unitários + commit.

## Task 5: Padronização de skeletons/estados vazios

**Files:**
- Modify: `web/src/pages/app/dashboard/*`
- Modify: `web/src/pages/app/orders/*`
- Modify: `web/src/pages/app/menu/*`

- [ ] **Step 1:** Checklist de páginas `/`, `/orders`, `/menu` e componentes de skeleton.
- [ ] **Step 2:** Normalizar textos de vazio e ações de retry.
- [ ] **Step 3:** Validar com screenshots dark/light em 5 resoluções.

## Task 6: Verificação final

- [ ] `cd api && bun run test && bun run typecheck`
- [ ] `cd web && npm test -- --run && npm run build && npm run lint`
- [ ] Commit `feat(ux): quick wins (search, saved filters, pagination size, export, skeletons)`