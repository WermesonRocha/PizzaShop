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

- [ ] **Step 1: Adicionar coluna ao schema** — `available: boolean('available').notNull().default(true)`.
- [ ] **Step 2: Criar migração SQL** com `ALTER TABLE products ADD COLUMN available boolean NOT NULL DEFAULT true;`.
- [ ] **Step 3: Registrar no journal** (idx 3) e snapshot.
- [ ] **Step 4: Commit** `feat(api): add available column to products`.

## Task 2: Endpoint `GET /menu`

**Files:**
- Create: `api/src/http/routes/get-menu.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/menu.test.ts`

- [ ] **Step 1: Escrever teste** (gerente autenticado recebe lista ordenada por nome; 401 sem cookie; 403 se cliente).
- [ ] **Step 2: Implementar** `GET /menu` usando `getManagedRestaurantId()` e `db.query.products.findMany({ where: eq(products.restaurantId, restaurantId), orderBy: asc(products.name) })`.
- [ ] **Step 3: Montar rota** em `app.ts`.
- [ ] **Step 4: Executar testes** e commit.

## Task 3: Atualizar `PUT /menu` para `available`

**Files:**
- Modify: `api/src/http/routes/update-menu.ts`

- [ ] **Step 1: Adicionar `available: t.Optional(t.Boolean())` ao `productSchema`.**
- [ ] **Step 2: Persistir `available` no insert e update (default true).**
- [ ] **Step 3: Atualizar testes existentes se necessário.**
- [ ] **Step 4: Commit**.

## Task 4: Página `/menu` no web

**Files:**
- Create: `web/src/pages/app/menu/menu.tsx`
- Create: `web/src/pages/app/menu/menu-table.tsx`
- Create: `web/src/pages/app/menu/product-form-dialog.tsx`
- Modify: `web/src/routes.tsx`
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1: Adicionar rota `/menu` e nav link "Cardápio" (ícone `Utensils` ou `BookOpen`).**
- [ ] **Step 2: Implementar listagem com React Query (`useQuery` → `GET /menu`), estados loading/erro/vazio.**
- [ ] **Step 3: Implementar dialog de criação/edição com React Hook Form + Zod (nome, descrição, preço, disponível).**
- [ ] **Step 4: Implementar exclusão com confirmação e toggle de disponibilidade via `PUT /menu`.**
- [ ] **Step 5: Feedback via toast e invalidação de cache.**
- [ ] **Step 6: Responsividade (mobile-first) e acessibilidade.**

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

**Goal:** Resolver todos os quick wins listados no roadmap.

**Files:** diversos em `web/src`.

- [ ] **19.1 Busca global e atalhos de teclado** — componente de command palette (`Cmd+K`) para navegar entre rotas e ações rápidas.
- [ ] **19.2 Filtros salvos** — persistir filtros de pedidos no `localStorage` e restaurar ao abrir.
- [ ] **19.3 Paginação com "itens por página"** — seletor 10/20/50 na tabela de pedidos.
- [ ] **19.4 Exportação rápida** — botão "Exportar CSV" na lista de pedidos.
- [ ] **19.5 Skeletons/estados vazios padronizados** — revisar consistência em todas as páginas (já feito no audit; validar).
- [ ] **19.6 Testes + build + lint + screenshots** para os quick wins.
- [ ] **19.7 Commit** `feat(ux): quick wins (search, saved filters, pagination size, export)`.

---

## Ordem de execução sugerida

1 → 2 → 3 → 4 → 5 → 6 → 7 (item 1 completo) → 19 (quick wins).  
Após isso, seguir com item 2 do roadmap (Horários de funcionamento), criando spec + plano próprios.