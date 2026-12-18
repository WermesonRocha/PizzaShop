# Gestão de Estoque — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Controlar estoque de produtos, decrementar ao vender, alertar baixo.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, Vitest.

## Task 1: Migração `stock` em products

**Files:**
- Modify: `api/src/db/schema/products.ts`
- Generate migration.

- [ ] **Step 1:** Adicionar `stock: integer('stock').notNull().default(0)` e `CHECK (stock >= 0)` (via SQL/migration).
- [ ] **Step 2:** `bun run generate` e revisar SQL.
- [ ] **Step 3:** Commit.

## Task 2: API — `GET/PUT /menu` com stock

**Files:**
- Modify: `api/src/http/routes/update-menu.ts`
- Modify: `api/src/http/routes/get-menu.ts`
- Modify: `web/src/api/get-menu.ts`, `web/src/api/update-menu.ts`
- Test: `api/test/menu.test.ts`

- [ ] **Step 1:** Adicionar `stock: t.Optional(t.Integer({ minimum: 0 }))` ao productSchema.
- [ ] **Step 2:** Persistir `stock`: insert `stock: product.stock ?? 0`; update `...(product.stock !== undefined && { stock: product.stock })`.
- [ ] **Step 3:** Garantir `GET /menu` retorna `stock: product.stock`.
- [ ] **Step 4:** Web types: `stock: number` em `MenuProduct`, `stock?: number` em `UpdateMenuProduct`.
- [ ] **Step 5:** Testes e commit.

## Task 3: API — validação/decremento em `create-order`

**Files:**
- Modify: `api/src/http/routes/create-order.ts`
- Modify: `api/test/create-order.test.ts`
- Modify: `api/src/db/seed.ts`

- [ ] **Step 1:** Atualizar testes existentes para fornecer `stock` suficiente nos produtos.
- [ ] **Step 2:** Escrever teste (estoque insuficiente → 400 `PRODUCT_OUT_OF_STOCK`; sucesso decrementa).
- [ ] **Step 3:** Agregar quantidade por `productId` antes de validar.
- [ ] **Step 4:** Dentro da transação: para cada produto, executar decremento atômico `UPDATE products SET stock = stock - qty WHERE id = ? AND stock >= qty RETURNING id`; se não retornar linha, lançar `PRODUCT_OUT_OF_STOCK`.
- [ ] **Step 5:** Setar stock alto (ex.: 100) nos produtos seedados.
- [ ] **Step 6:** Commit.

## Task 4: UI de estoque no cardápio

**Files:**
- Modify: `web/src/pages/app/menu/menu-table.tsx`
- Modify: `web/src/pages/app/menu/product-form-dialog.tsx`

- [ ] **Step 1:** Exibir coluna "Estoque" na tabela.
- [ ] **Step 2:** Input de estoque no formulário (min 0) e envio no `updateMenu`.
- [ ] **Step 3:** Indicador de estoque baixo (≤ 5) (badge/texto).
- [ ] **Step 4:** Passar `stock` ao dialog de edição.
- [ ] **Step 5:** Commit.

## Task 5: Alerta no dashboard

**Files:**
- Modify: `web/src/pages/app/dashboard/dashboard.tsx` (ou componente novo)

- [ ] **Step 1:** Usar query `['menu']`, filtrar `stock <= 5`, exibir lista/card com estado vazio.
- [ ] **Step 2:** Commit.

## Task 6: Testes + Verificação

- [ ] **Step 1:** `bun run test && typecheck`; `npm test -- --run && build && lint`.
- [ ] **Step 2:** Screenshots.
- [ ] **Step 3:** Commit final `feat(inventory): stock management`.