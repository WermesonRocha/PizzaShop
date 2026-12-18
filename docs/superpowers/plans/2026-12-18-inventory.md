# Gestão de Estoque — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Controlar estoque de produtos, decrementar ao vender, alertar baixo.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, Vitest.

## Task 1: Migração `stock` em products

**Files:**
- Modify: `api/src/db/schema/products.ts`
- Generate migration.

- [ ] **Step 1:** Adicionar `stock: integer('stock').notNull().default(0)`.
- [ ] **Step 2:** `bun run generate` e commit.

## Task 2: API — `GET/PUT /menu` com stock

**Files:**
- Modify: `api/src/http/routes/update-menu.ts`
- Modify: `api/src/http/routes/get-menu.ts` (já retorna tudo via db.query; ensure stock included)
- Test: `api/test/menu.test.ts`

- [ ] **Step 1:** Adicionar `stock: t.Optional(t.Integer({ minimum: 0 }))` ao productSchema.
- [ ] **Step 2:** Persistir `stock` no insert/update.
- [ ] **Step 3:** Garantir `GET /menu` retorna `stock`.
- [ ] **Step 4:** Testes e commit.

## Task 3: API — validação/decremento em `create-order`

**Files:**
- Modify: `api/src/http/routes/create-order.ts`
- Test: `api/test/create-order.test.ts`

- [ ] **Step 1:** Escrever teste (estoque insuficiente → 400 `PRODUCT_OUT_OF_STOCK`; sucesso decrementa).
- [ ] **Step 2:** Validar estoque antes de criar; decrementar em transação (usar `sql` decremento atômico ou SELECT FOR UPDATE).
- [ ] **Step 3:** Commit.

## Task 4: UI de estoque no cardápio

**Files:**
- Modify: `web/src/pages/app/menu/menu-table.tsx`
- Modify: `web/src/pages/app/menu/product-form-dialog.tsx`

- [ ] **Step 1:** Exibir estoque na tabela.
- [ ] **Step 2:** Input de estoque no formulário.
- [ ] **Step 3:** Indicador de estoque baixo (≤ 5).
- [ ] **Step 4:** Commit.

## Task 5: Alerta no dashboard (opcional)

**Files:**
- Modify: `web/src/pages/app/dashboard/dashboard.tsx`

- [ ] **Step 1:** Card/lista de produtos com estoque baixo (se API disponível; pode ser via `/menu`).
- [ ] **Step 2:** Commit.

## Task 6: Testes + Verificação

- [ ] **Step 1:** `bun run test && typecheck`; `npm test -- --run && build && lint`.
- [ ] **Step 2:** Screenshots.
- [ ] **Step 3:** Commit final `feat(inventory): stock management`.