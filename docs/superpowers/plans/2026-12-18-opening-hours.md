# Horários de Funcionamento — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir configurar horários de funcionamento por dia, pausar a loja e exibir status.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, React Hook Form + Zod, shadcn/ui, Vitest.

## Task 1: Migração (schema)

**Files:**
- Modify: `api/src/db/schema/restaurants.ts`
- Create: `api/src/db/schema/restaurant-opening-hours.ts`
- Modify: `api/src/db/schema/index.ts`
- Modify: `api/test/helpers/db.ts` (resetDatabase TRUNCATE list)
- Generate migration via drizzle-kit.

- [ ] **Step 1:** Adicionar `isManuallyClosed boolean not null default false` a `restaurants`.
- [ ] **Step 2:** Criar tabela `restaurant_opening_hours`: id, restaurantId `notNull()` FK cascade, dayOfWeek int, openTime text, closeTime text, closed boolean default false, createdAt, updatedAt; unique (restaurantId, dayOfWeek). Adicionar relation em `restaurantsRelations` se usado.
- [ ] **Step 3:** Exportar no index.
- [ ] **Step 4:** Adicionar `restaurant_opening_hours` ao TRUNCATE em `resetDatabase`.
- [ ] **Step 5:** `bun run generate` e commit.

## Task 2: Endpoints `GET`/`PUT /opening-hours`

**Files:**
- Create: `api/src/http/routes/opening-hours.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/opening-hours.test.ts`

- [ ] **Step 1:** Escrever testes (gerente recebe 7 dias default ordenados; 401 sem cookie; 401/NOT_A_MANAGER para cliente; PUT atualiza; validação de formato/ordem).
- [ ] **Step 2:** Implementar GET com criação transacional dos dias faltantes (default 08:00–22:00, closed false), retornando `{ isManuallyClosed, status, hours }` ordenado por `dayOfWeek`.
- [ ] **Step 3:** Implementar PUT com validação: exatamente 7 entradas, dayOfWeek único 0–6, openTime/closeTime `HH:mm`, openTime < closeTime se não fechado; isManuallyClosed opcional preservando existente; upsert em transação escopado ao restaurante.
- [ ] **Step 4:** Montar rota e commit.

## Task 3: Página `/opening-hours` no web

**Files:**
- Create: `web/src/api/get-opening-hours.ts`
- Create: `web/src/api/update-opening-hours.ts`
- Create: `web/src/pages/app/opening-hours/opening-hours.tsx`
- Modify: `web/src/routes.tsx`
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1:** Clients GET/PUT.
- [ ] **Step 2:** Rota + nav link "Horários".
- [ ] **Step 3:** UI: tabela 7 dias, inputs time, toggle fechado por dia (checkbox nativo `role="switch"`), switch pausar loja (checkbox nativo), salvar.
- [ ] **Step 4:** Status (Aberto/Fechado) exibido na página (não no Header).
- [ ] **Step 5:** Responsividade + acessibilidade.

## Task 4: Testes Vitest

**Files:**
- Create: `web/src/pages/app/opening-hours/opening-hours.spec.tsx`

- [ ] **Step 1:** Teste renderização e validação básica.
- [ ] **Step 2:** Executar testes/build/lint.

## Task 5: Verificação visual

- [ ] Screenshots dark/light em 5 resoluções para `/opening-hours`.

## Task 6: Commit final

```bash
git add api web
git commit -m "feat(opening-hours): add opening hours management"
```