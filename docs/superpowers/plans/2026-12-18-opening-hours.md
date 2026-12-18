# Horários de Funcionamento — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir configurar horários de funcionamento por dia, pausar a loja e exibir status.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, React Hook Form + Zod, shadcn/ui, Vitest.

## Task 1: Migração (schema)

**Files:**
- Modify: `api/src/db/schema/restaurants.ts`
- Create: `api/src/db/schema/restaurant-opening-hours.ts`
- Modify: `api/src/db/schema/index.ts`
- Generate migration via drizzle-kit.

- [ ] **Step 1:** Adicionar `isManuallyClosed boolean not null default false` a `restaurants`.
- [ ] **Step 2:** Criar tabela `restaurant_opening_hours` (id, restaurantId FK cascade, dayOfWeek int, openTime text, closeTime text, closed boolean default false, createdAt, updatedAt, unique restaurantId+dayOfWeek).
- [ ] **Step 3:** Exportar no index.
- [ ] **Step 4:** `bun run generate` e commit.

## Task 2: Endpoints `GET`/`PUT /opening-hours`

**Files:**
- Create: `api/src/http/routes/opening-hours.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/opening-hours.test.ts`

- [ ] **Step 1:** Escrever testes (gerente recebe 7 dias default; 401 sem cookie; PUT atualiza; validação de formato).
- [ ] **Step 2:** Implementar GET com upsert de defaults (08:00–22:00) se ausentes.
- [ ] **Step 3:** Implementar PUT com validação Zod/Elysia t.Object (isManuallyClosed optional, hours array 7).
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
- [ ] **Step 3:** UI: tabela 7 dias, inputs time, toggle fechado por dia, switch pausar loja, salvar.
- [ ] **Step 4:** Status (Aberto/Fechado) exibido.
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