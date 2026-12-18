# Gestão de Cardápio (UI) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) ou superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Criar a tela de gestão de cardápio no painel do parceiro, consumindo a API existente `PUT /menu` e um novo `GET /menu`, com CRUD completo, validações e testes.

**Architecture:** Adicionar campo `available` ao schema de produtos (migração 0003), endpoint `GET /menu`, e página `/menu` no web com React Query, dialog de formulário e confirmação de exclusão. Por último, resolver os Quick wins de UX (item 19).

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, React Hook Form + Zod, shadcn/ui, Vitest, Playwright.

## Global Constraints

- Manter padrões do projeto: TS strict, ESM, alias `@/*`.
- API: testes com banco `pizzashop_test`, `bun run test`/`typecheck`.
- Web: `npm test -- --run`, `npm run build`, `npm run lint`.
- Sem commitar segredos; formatação via `npm run fix`/`bun run fix`.

## Task 1: Migração `available` em products

**Files:**
- Modify: `api/src/db/schema/products.ts`
- Create: `api/drizzle/0003_add_product_available.sql`
- Create: `api/drizzle/meta/0003_snapshot.json`
- Modify: `api/drizzle/meta/_journal.json`

- [ ] **Step 1: Adicionar coluna ao schema** — importar `boolean` de `drizzle-orm/pg-core` e adicionar `available: boolean('available').notNull().default(true)`.
- [ ] **Step 2: Gerar migração** — rodar `bun run generate` (Drizzle-kit) para produzir `0003_*.sql`, snapshot e entrada no `_journal.json`. **Não** editar manualmente snapshot/journal.
- [ ] **Step 3: Revisar SQL gerado** e commitar artefatos gerados.
- [ ] **Step 4: Commit** `feat(api): add available column to products`.

## Task 2: Endpoint `GET /menu`

**Files:**
- Create: `api/src/http/routes/get-menu.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/menu.test.ts`

- [ ] **Step 1: Escrever teste** (gerente autenticado recebe lista ordenada por nome; 401 sem cookie; 401 se cliente — alinhado a `getManagedRestaurantId`/`NotAManagerError`).
- [ ] **Step 2: Implementar** `GET /menu` usando `getManagedRestaurantId()` e `db.query.products.findMany({ where: (fields, { eq }) => eq(fields.restaurantId, restaurantId), orderBy: (fields, { asc }) => asc(fields.name) })`, retornando `{ products }` com campos `id, name, description, priceInCents, available, createdAt`.
- [ ] **Step 3: Montar rota** em `app.ts`: adicionar `import { getMenu } from './routes/get-menu'` e `.use(getMenu)` em `buildApp()`.
- [ ] **Step 4: Executar testes** e commit.

## Task 3: Atualizar `PUT /menu` para `available`

**Files:**
- Modify: `api/src/http/routes/update-menu.ts`

- [ ] **Step 1: Adicionar `available: t.Optional(t.Boolean())` ao `productSchema`.**
- [ ] **Step 2: Validação R3** — `name: t.String({ minLength: 1, maxLength: 80 })`, `description: t.Optional(t.String({ maxLength: 500 }))`, `price: t.Number({ minimum: 0, maximum: 100000 })`.
- [ ] **Step 3: Persistir `available`** — insert: `available: product.available ?? true`; update: spread condicional `...(product.available !== undefined && { available: product.available })`.
- [ ] **Step 4: Atualizar testes** e commit.

## Task 4: Página `/menu` no web

**Files:**
- Create: `web/src/api/get-menu.ts`
- Create: `web/src/api/update-menu.ts`
- Create: `web/src/pages/app/menu/menu.tsx`
- Create: `web/src/pages/app/menu/menu-table.tsx`
- Create: `web/src/pages/app/menu/product-form-dialog.tsx`
- Create: `web/src/pages/app/menu/delete-product-dialog.tsx`
- Modify: `web/src/routes.tsx`
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1: Criar client `get-menu.ts`** (GET `/menu` → `{ products }`) e `update-menu.ts` (PUT `/menu` com envelope `{ products: { newOrUpdatedProducts, deletedProductIds } }`), convertendo `priceInCents ↔ reais`.
- [ ] **Step 2: Adicionar rota `/menu`** em `routes.tsx` e nav link "Cardápio" em `header.tsx` (importar ícone escolhido, ex.: `BookOpen`).
- [ ] **Step 3: Implementar listagem** com React Query, estados loading/erro/vazio com texto exato "Nenhum produto cadastrado." e botão "Adicionar produto".
- [ ] **Step 4: Implementar dialog de criação/edição** (React Hook Form + Zod) e dialog de exclusão.
- [ ] **Step 5: Toggle de disponibilidade** via PUT enviando apenas o produto alterado com `deletedProductIds: []`, invalidando cache ao sucesso.
- [ ] **Step 6: Feedback via toast**, responsividade e acessibilidade.

## Task 5: Testes Vitest

**Files:**
- Create: `web/src/pages/app/menu/product-form-dialog.spec.tsx`

- [ ] **Step 1: Testar validação** (nome obrigatório, preço ≥ 0).
- [ ] **Step 2: Testar submit chama mutation com payload correto.**
- [ ] **Step 3: Executar** `npm test -- --run`, `npm run build`, `npm run lint`.

## Task 6: Verificação visual

- [ ] Capturar screenshots em 5 resoluções × dark/light para `/menu`.
- [ ] Confirmar ausência de overflow e estados.

## Task 7: Commit final do item 1

```bash
git add api web
git commit -m "feat(menu): add menu management UI"
```

---

## Task 19: Quick wins de UX

Os Quick wins foram extraídos para spec/plan dedicados:
- `docs/superpowers/specs/2026-12-18-ux-quick-wins-design.md`
- `docs/superpowers/plans/2026-12-18-ux-quick-wins.md`

Executar somente após a conclusão do item 1 (menu management). Ver Task 19 no plano de quick wins.

---

## Ordem de execução sugerida

1 → 2 → 3 → 4 → 5 → 6 → 7 (item 1 completo) → 19 (quick wins).  
Após isso, seguir com item 2 do roadmap (Horários de funcionamento), criando spec + plano próprios.