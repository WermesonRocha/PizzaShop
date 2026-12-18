# Quick Wins de UX — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Resolver os quick wins (busca global, filtros salvos, paginação com itens por página, exportação CSV, padronização de skeletons/estados vazios).

**Dependência:** Item 1 (Gestão de cardápio) concluído.

## Task 1: API — `perPage` em `GET /orders`

**Files:**
- Modify: `api/src/http/routes/get-orders.ts`
- Modify: `web/src/api/get-orders.ts`
- Modify: `web/src/pages/app/orders/orders.tsx`
- Test: `api/test/orders.test.ts` (criar se ausente).

- [ ] **Step 1:** Adicionar `perPage: t.Optional(t.Numeric({ enum: [10, 20, 50] }))` ao schema de query (coerção numérica validada).
- [ ] **Step 2:** Desestruturar `perPage` e usar `const perPage = query.perPage ?? 10`, `offset: pageIndex * perPage`, `limit: perPage`, `meta.perPage: perPage`.
- [ ] **Step 3:** Comportamento padrão: valor ausente/inválido → 10.
- [ ] **Step 4:** Incluir `perPage` em `GetOrdersQuery`, params e query key no web.
- [ ] **Step 5:** URL param `perPage` com parse no `Orders`; seletor 10/20/50 com handler que atualiza `perPage` e `page=1` (search params + cache).
- [ ] **Step 6:** Testes + commit `feat(orders): support perPage query param`.

## Task 2: Command palette

**Files:**
- Create: `web/src/components/command-palette.tsx`
- Modify: `web/src/pages/_layouts/app.tsx` (montagem + listener global)

- [ ] **Step 1:** Implementar dialog com listener global `Cmd/Ctrl+K` montado no `AppLayout` (não apenas header).
- [ ] **Step 2:** v1: navegação entre rotas (`/`, `/orders`, `/menu`); "Novo produto" apenas se dialog controlado globalmente (opcional).
- [ ] **Step 3:** Filtragem por texto e navegação por teclado (Enter seleciona, Esc fecha).
- [ ] **Step 4:** Testes de abertura/fechamento/navegação + commit.

## Task 3: Filtros salvos (Pedidos)

**Files:**
- Modify: `web/src/pages/app/orders/order-table-filters.tsx`
- Modify: `web/src/pages/app/orders/orders.tsx`

- [ ] **Step 1:** Chave `pizzashop:orders:filters:v1` no localStorage.
- [ ] **Step 2:** Precedência no mount: URL sobrescreve; localStorage é fallback. Restaurar apenas uma vez (guard de mount inicial).
- [ ] **Step 3:** Incluir `perPage` na persistência; definir quem atualiza perPage (selector em `Orders`).
- [ ] **Step 4:** "Limpar filtros" limpa chave (ou reset para defaults) e URL.
- [ ] **Step 5:** Evitar loops de reset inicializando form uma vez.
- [ ] **Step 6:** Testes + commit.

## Task 4: Exportação CSV

**Files:**
- Create: `web/src/lib/export-csv.ts`
- Modify: `web/src/pages/app/orders/orders.tsx`

- [ ] **Step 1:** Função `exportOrdersToCsv(orders: Order[]): string` com colunas definidas, BRL a partir de centavos, data formatada, escape de campos (aspas duplas).
- [ ] **Step 2:** Botão "Exportar CSV" cria Blob e download; desabilitado se carregando ou sem linhas.
- [ ] **Step 3:** Escopo v1: página atual filtrada.
- [ ] **Step 4:** Testes unitários + commit.

## Task 5: Padronização de skeletons/estados vazios

**Files:**
- Modify: `web/src/pages/app/dashboard/*`
- Modify: `web/src/pages/app/orders/*`
- Modify/Create: `web/src/pages/app/menu/*` (incluindo skeleton do menu)

- [ ] **Step 1:** Checklist de páginas `/`, `/orders`, `/menu` e componentes (`MetricCardSkeleton`, `OrderTableSkeleton`, `OrderDetailsSkeleton`, skeleton do menu).
- [ ] **Step 2:** Normalizar textos de vazio e ações de retry.
- [ ] **Step 3:** Screenshots como aceite manual.

## Task 6: Verificação final

- [ ] `cd api && bun run test && bun run typecheck`
- [ ] `cd web && npm test -- --run && npm run build && npm run lint`
- [ ] Commit `feat(ux): quick wins (search, saved filters, pagination size, export, skeletons)`