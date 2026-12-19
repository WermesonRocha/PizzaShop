# Avaliações com Resposta — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir ao parceiro listar, responder, moderar e destacar avaliações em uma página dedicada do painel.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, React Router, Vitest.

## Task 1: Migração e schema `evaluations`

**Files:**
- Modify: `api/src/db/schema/evaluations.ts`
- Create: `api/drizzle/0009_*.sql` (gerado)
- Modify: `api/drizzle/meta/*` (gerado)

- [ ] **Step 1:** Adicionar `evaluationStatusEnum = pgEnum('evaluation_status', ['published', 'hidden'])`.
- [ ] **Step 2:** Adicionar colunas em `evaluations`: `response: text('response')`, `respondedAt: timestamp('responded_at')`, `status: evaluationStatusEnum('status').default('published').notNull()`, `featured: boolean('featured').default(false).notNull()`, `updatedAt: timestamp('updated_at').defaultNow().notNull()`.
- [ ] **Step 3:** Rodar `cd api && bun run generate`; revisar SQL gerado (defaults seguros para linhas existentes) e aplicar em dev (`bun run migrate`).
- [ ] **Step 4:** Typecheck (`bun run typecheck`).

## Task 2: API — listagem de avaliações com metadados

**Files:**
- Modify: `api/src/http/routes/get-evaluations.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Atualizar testes existentes para o novo contrato `{ evaluations, meta: { pageIndex, perPage, totalCount, averageRating, respondedCount } }` e adicionar casos: filtro `status` (afeta lista/`totalCount`), ordenação `featured desc, createdAt desc`, `customerName` via join, média apenas de publicadas (0 sem publicadas), `respondedCount`/`averageRating` globais do restaurante, paginação 10/página.
- [ ] **Step 2:** Validar query com Elysia `t`: `pageIndex` opcional numérico ≥ 0 (default 0), `status` opcional união `published|hidden`. Ignorar `perPage` (fixo 10).
- [ ] **Step 3:** Implementar count filtrado para `totalCount`, `respondedCount` global (`response is not null`), média global das publicadas (`avg(rate)` filtrado por `restaurantId` e `status = published`, `coalesce`/fallback 0), e select com filtro de status + `leftJoin(users)` para `customerName` (apenas nome). Ordenar `featured desc, createdAt desc`.
- [ ] **Step 4:** Manter `getManagedRestaurantId()` para autorização/escopo; garantir que cliente/papéis sem permissão continuem 401.
- [ ] **Step 5:** Rodar testes da API e typecheck.

## Task 3: API — `PATCH /evaluations/:id`

**Files:**
- Create: `api/src/http/routes/update-evaluation.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Escrever testes: responder (preenche `response`/`respondedAt`), editar resposta, remover com `null` (zera `respondedAt`), resposta vazia/só espaços → 400, >500 chars → 400, body sem campos → 400, `status: hidden` limpa `featured`, `featured: true` com `status: hidden` → 400, `featured: true` em avaliação oculta → 400, `updatedAt` alterado, id inexistente/de outro restaurante → 404, cliente/cozinha → 401, manager de outra loja não altera (404).
- [ ] **Step 2:** Implementar rota `PATCH /evaluations/:id` com `authentication` + `getManagedRestaurantId()`; validar `params.id` (1–64) e body (`response` `t.Optional(t.NullableCredit)` equivalente: string ≤ 500 ou null; `status` enum; `featured` boolean), rejeitando body sem nenhum campo com `BadRequestError`.
- [ ] **Step 3:** Buscar avaliação por `and(eq(id), eq(restaurantId))`; não encontrada → `NotFoundError`.
- [ ] **Step 4:** Aplicar regras: trim da resposta; vazia → `BadRequestError`; `null` remove resposta e `respondedAt`; string define `response`/`respondedAt = now`; `status === 'hidden'` força `featured = false`; se `featured === true` e status resultante for hidden → `BadRequestError`; atualizar `updatedAt`. Retornar avaliação atualizada com `customerName` (join) ou campos atualizados.
- [ ] **Step 5:** Registrar rota em `api/src/http/app.ts`; rodar testes e typecheck.

## Task 4: API — limite de comentário na criação

**Files:**
- Modify: `api/src/http/routes/create-evaluation.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Adicionar teste: comentário com >1000 chars → 400; comentário com espaços é trimado; comentário vazio vira `null` (ou rejeitado — manter opcional).
- [ ] **Step 2:** Ajustar schema (`comment` string ≤ 1000) e trim no handler, preservando criação 201 e validações atuais.
- [ ] **Step 3:** Rodar testes e typecheck.

## Task 5: Web — clients e tipos

**Files:**
- Create: `web/src/api/get-evaluations.ts`
- Create: `web/src/api/update-evaluation.ts`

- [ ] **Step 1:** `getEvaluations({ pageIndex, status })` com tipos `Evaluation` (`id`, `customerId`, `restaurantId`, `rate`, `comment`, `response`, `respondedAt`, `status`, `featured`, `createdAt`, `updatedAt`, `customerName`) e `GetEvaluationsResponse` (`evaluations`, `meta`).
- [ ] **Step 2:** `updateEvaluation({ id, response?, status?, featured? })` via `api.patch`, normalizando campos `undefined`.
- [ ] **Step 3:** Typecheck.

## Task 6: Web — página `/evaluations`

**Files:**
- Create: `web/src/pages/app/evaluations/evaluations.tsx`
- Create: `web/src/pages/app/evaluations/evaluation-response-dialog.tsx` (ou inline no controller, se mais simples)
- Modify: `web/src/routes.tsx`
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1:** Rota `/evaluations` com `RoleGuard allowed={['admin', 'manager']}`; nav link "Avaliações" com ícone `Star`, `aria-label`, texto responsivo igual aos demais itens admin.
- [ ] **Step 2:** Ler `page` e `status` de `useSearchParams` (status estrito, default todos); query `['evaluations', pageIndex, status]` com `getEvaluations`; manter dados anteriores em transição se já padrão do app (ou skeleton).
- [ ] **Step 3:** Cards de resumo: média (`meta.averageRating.toLocaleString('pt-BR', {maximumFractionDigits:1})` + "/ 5"), total (`meta.totalCount`) e respondidas (`meta.respondedCount`).
- [ ] **Step 4:** Filtro de status (Todas/Publicadas/Ocultas) e `Pagination` (`pageIndex`, `totalCount`, `perPage: 10`) via search params, resetando página ao trocar filtro.
- [ ] **Step 5:** Card de avaliação: nome/fallback, data pt-BR, estrelas (1–5, `aria-label`), comentário com `whitespace-pre-line break-words`, badges "Em destaque"/"Oculta", resposta e data; ações: "Responder"/"Editar resposta", "Destacar"/"Remover destaque", "Ocultar"/"Publicar" (botões `size="sm"` com `aria-label` e ícones).
- [ ] **Step 6:** Dialog de resposta controlado com `Textarea` (maxLength 500 + contador), validação de não-vazio, botão salvar (disabled durante mutation), "Remover resposta" quando existente; mutations invalidam `['evaluations']` e emitem toast de sucesso/erro.
- [ ] **Step 7:** Mutations de moderação/destaque invalidam `['evaluations']`, com toast; ocultar destaca visualmente e remove badge de destaque ao refetch.
- [ ] **Step 8:** Estados loading (skeleton), erro com "Tentar novamente", vazio (sem avaliações vs nenhuma com filtro); layout flexível sem overflow em 320–1920px.
- [ ] **Step 9:** Typecheck + lint.

## Task 7: Testes Web

**Files:**
- Create: `web/src/pages/app/evaluations/evaluations.spec.tsx`

- [ ] **Step 1:** Teste de renderização com mocks (`getEvaluations`, `updateEvaluation`) e `QueryClientProvider` + `MemoryRouter`: título, cards de resumo, lista com nome/nota/comentário/resposta/badges.
- [ ] **Step 2:** Testes de ação: abrir dialog de resposta, enviar resposta chama `updateEvaluation` com `{ id, response }`; ocultar chama `{ id, status: 'hidden' }`; destacar chama `{ id, featured: true }`.
- [ ] **Step 3:** Testes de estados: loading, erro, vazio, filtro sem resultados.
- [ ] **Step 4:** Rodar `npm test -- --run`.

## Task 8: Verificação e validação visual

- [ ] **Step 1:** API: `cd api && bun run typecheck && bun test --preload ./test/setup.ts`.
- [ ] **Step 2:** Web: `cd web && npx tsc --noEmit && npm run lint && npm run build && npm test -- --run`.
- [ ] **Step 3:** Playwright: acessar `/evaluations` com sessão manager; validar responder, editar, remover, ocultar/publicar, destacar/remover e filtro; capturar screenshots em 320/390/768/1440/1920 × dark/light; verificar overflow horizontal, erros de console e estados vazios.
- [ ] **Step 4:** Corrigir achados visuais e reexecutar checks.
- [ ] **Step 5:** Atualizar status da spec para "Executado" e registrar acompanhamento no roadmap.

## Task 9: Commit final

```bash
git add api web docs
git commit -m "feat(evaluations): add partner replies, moderation and featured reviews"
git push
```
