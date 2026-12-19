# Avaliações com Resposta — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir ao parceiro listar, responder, moderar e destacar avaliações em uma página dedicada do painel.

**Tech Stack:** ElysiaJS 0.7.29, Drizzle ORM 0.29, PostgreSQL, React 18, React Query 5, React Router 7, Vitest.

**Convenções de erro:** erros de schema (`t`/Typebox: tipo, faixa, enum, `id`/query inválidos) retornam **422**; regras de negócio validadas no handler retornam **400** (`BadRequestError`); autenticação/escopo retornam **401** (`UNAUTHORIZED`/`NOT_A_MANAGER`); recurso inexistente/de outra loja retorna **404**.

## Task 1: Migração e schema `evaluations`

**Files:**
- Modify: `api/src/db/schema/evaluations.ts`
- Create: `api/drizzle/0009_*.sql` (gerado)
- Modify: `api/drizzle/meta/*` (gerado)

- [ ] **Step 1:** Adicionar `evaluationStatusEnum = pgEnum('evaluation_status', ['published', 'hidden'])`.
- [ ] **Step 2:** Adicionar colunas em `evaluations`: `response: text('response')`, `respondedAt: timestamp('responded_at')`, `status: evaluationStatusEnum('status').default('published').notNull()`, `featured: boolean('featured').default(false).notNull()`, `updatedAt: timestamp('updated_at').defaultNow().notNull()`. Não alterar nulabilidade de `customerId`, `restaurantId` e `createdAt`.
- [ ] **Step 3:** Rodar `cd api && bun run generate`; revisar o SQL gerado para confirmar enum + `DEFAULT 'published'`/`false`/`now()` em `NOT NULL` (compatível com linhas existentes) e aplicar em dev (`bun run migrate`).
- [ ] **Step 4:** Typecheck (`bun run typecheck`).

## Task 2: API — listagem de avaliações com metadados

**Files:**
- Modify: `api/src/http/routes/get-evaluations.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Escrever/atualizar testes para o contrato `{ evaluations, meta: { pageIndex, perPage, totalCount, totalEvaluations, averageRating, respondedCount } }`:
  - filtro `status` afeta `evaluations` e `totalCount`, mas não `totalEvaluations`/`respondedCount`/`averageRating`;
  - `averageRating` é `number` (ex.: `4.5`), calculado só com publicadas (oculta não entra) e `0` sem publicadas;
  - `respondedCount` global (`response is not null`), independente do filtro;
  - ordenação `featured desc, createdAt desc`;
  - `customerName` via `leftJoin` (fallback `null` quando usuário ausente/nome nulo);
  - paginação 10/página;
  - `pageIndex` default 0, `pageIndex=-1`, `pageIndex=10001`, `pageIndex=abc` → 422; `pageIndex=1.5` → 400 (`BAD_REQUEST`); `pageIndex=2` funciona e retorna a página 2.
- [ ] **Step 2:** Validar query com Elysia `t`:
  ```ts
  query: t.Object({
    pageIndex: t.Optional(t.Numeric({ minimum: 0, maximum: 10000 })),
    status: t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')])),
  })
  ```
  Usar `const pageIndex = query.pageIndex ?? 0`; validar `if (!Number.isInteger(pageIndex)) throw new BadRequestError('pageIndex deve ser inteiro.')`; `perPage = 10` fixo. Não usar `t.Integer` puro na query (não converte `"2"` para número no Elysia 0.7).
- [ ] **Step 3:** Implementar consultas parametrizadas:
  - `totalCount`: count das avaliações do restaurante com filtro de `status` (quando presente);
  - `totalEvaluations`: count de todas as avaliações do restaurante (sem filtro);
  - `respondedCount`: count do restaurante com `response IS NOT NULL` (sem filtro);
  - `averageRating`: `AVG(rate)` do restaurante com `status = 'published'`, converter com `Number(row?.averageRating ?? 0)` **no servidor** (Postgres retorna string); não arredondar;
  - `evaluations`: `leftJoin(users)` selecionando todos os campos + `customerName: users.name`, filtro de status, `orderBy(desc(featured), desc(createdAt))`, `offset(pageIndex * 10)`, `limit(10)`.
- [ ] **Step 4:** Manter `getManagedRestaurantId()` para autorização/escopo; cliente/outros papéis → 401 (`NOT_A_MANAGER`), sem sessão → 401 (`UNAUTHORIZED`).
- [ ] **Step 5:** Rodar testes da API e typecheck.

## Task 3: API — `PATCH /evaluations/:id`

**Files:**
- Create: `api/src/http/routes/update-evaluation.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Escrever testes:
  - responder: string com espaços é trimada, preenche `response`/`respondedAt`, retorna avaliação completa com `customerName`;
  - editar: altera `response`, atualiza `respondedAt`;
  - remover com `response: null`: zera `response` e `respondedAt`;
  - resposta vazia/só espaços → 400; resposta com >500 chars após trim (incluindo `"  " + 500 chars`) → 400; `response` não-string (ex.: número) → 422;
  - corpo `{}` → 400; body `{ foo: 'bar' }` (campo desconhecido) → 400 (nenhuma chave conhecida);
  - `status` inválido/`featured` não-boolean → 422; `id` com >64 chars → 422;
  - `status: 'hidden'` (sem `featured`) limpa `featured`; `{ status: 'hidden', featured: true }` → 400; `{ featured: true }` em avaliação oculta → 400; `{ featured: true }` em publicada destaca;
  - `respondedAt` não muda em moderação/destaque; `updatedAt` muda em toda alteração;
  - id inexistente/outro restaurante → 404; cliente/cozinha → 401; manager de outra loja não altera (404).
- [ ] **Step 2:** Criar rota `PATCH /evaluations/:id` com `authentication` e `getManagedRestaurantId()`; schemas:
  ```ts
  params: t.Object({ id: t.String({ minLength: 1, maxLength: 64 }) }),
  body: t.Object({
    response: t.Optional(t.Union([t.String(), t.Null()])),
    status: t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')])),
    featured: t.Optional(t.Boolean()),
  })
  ```
  Não usar `maxLength` no schema de `response` (o limite é validado após trim). Após obter `body`, verificar explicitamente as chaves conhecidas:
  ```ts
  const hasKnownField =
    body.response !== undefined ||
    body.status !== undefined ||
    body.featured !== undefined
  if (!hasKnownField) throw new BadRequestError('Nenhum campo para atualizar.')
  ```
  Isso cobre `{}`, `{ foo: 'bar' }` (chaves desconhecidas são ignoradas/descartadas pelo Elysia) e garante que `{ response: null }` seja aceito (`null !== undefined`).
- [ ] **Step 3:** Buscar avaliação com `and(eq(evaluations.id, id), eq(evaluations.restaurantId, restaurantId))`; não encontrada → `NotFoundError('Evaluation not found.')`.
- [ ] **Step 4:** Aplicar regras e montar `updates`:
  - se `response !== undefined`:
    - `null` → `{ response: null, respondedAt: null }`;
    - string: `const trimmed = response.trim()`; se vazio → `BadRequestError`; se `trimmed.length > 500` → `BadRequestError`; senão `{ response: trimmed, respondedAt: new Date() }`;
  - resultado: `resultingStatus = body.status ?? evaluation.status`; `resultingFeatured = body.featured ?? evaluation.featured`;
  - se `body.status === 'hidden'` e `body.featured !== true` → `resultingFeatured = false`;
  - se `resultingFeatured === true` e `resultingStatus === 'hidden'` → `BadRequestError`;
  - se `body.status !== undefined || body.featured !== undefined`: definir `updates.status = resultingStatus` e `updates.featured = resultingFeatured`; caso contrário (somente resposta), não tocar em `status`/`featured`;
  - `updates.updatedAt = new Date()`.
- [ ] **Step 5:** Executar `db.update(evaluations).set(updates).where(and(eq(id), eq(restaurantId))).returning()` e retornar `{ ...updated, customerName }` (buscar nome via `leftJoin`/select simples em `users` por `customerId`, permitindo `null`). Garantir shape idêntico ao item de `GET`.
- [ ] **Step 6:** Registrar rota em `api/src/http/app.ts`; rodar testes e typecheck.

## Task 4: API — limite de comentário na criação

**Files:**
- Modify: `api/src/http/routes/create-evaluation.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Adicionar testes:
  - comentário `"  ótimo  "` é salvo como `"ótimo"`;
  - comentário `""`/`"   "` é salvo como `null`;
  - comentário com >1000 caracteres após trim → 400 (`BAD_REQUEST`), incluindo `"  " + 1000 chars` (limite avaliado após trim);
  - `comment` não-string → 422;
  - criação válida continua 201 e papel não-customer continua 403.
- [ ] **Step 2:** Schema `comment` permanece `t.Optional(t.String())` (sem `maxLength`); no handler, normalizar:
  ```ts
  const normalizedComment = comment === undefined ? undefined : comment.trim() || null
  if (normalizedComment && normalizedComment.length > 1000) {
    throw new BadRequestError('Comentário muito longo.')
  }
  ```
  Inserir `comment: normalizedComment ?? null` (preservando ausência como `null`).
- [ ] **Step 3:** Rodar testes e typecheck.

## Task 5: Web — clients e tipos

**Files:**
- Create: `web/src/api/get-evaluations.ts`
- Create: `web/src/api/update-evaluation.ts`

- [ ] **Step 1:** `getEvaluations({ pageIndex, status })`:
  - `Evaluation`: `id: string`, `customerId: string | null`, `restaurantId: string | null`, `rate: number`, `comment: string | null`, `createdAt: string | null`, `response: string | null`, `respondedAt: string | null`, `status: 'published' | 'hidden'`, `featured: boolean`, `updatedAt: string`, `customerName: string | null`.
  - `GetEvaluationsResponse`: `{ evaluations: Evaluation[]; meta: { pageIndex: number; perPage: number; totalCount: number; totalEvaluations: number; averageRating: number; respondedCount: number } }`.
  - Enviar `status` apenas quando definido (ex.: `published`/`hidden`); `pageIndex` sempre.
- [ ] **Step 2:** `updateEvaluation({ id, response, status, featured })` via `api.patch<Evaluation>(`/evaluations/${id}`, body)`. Montar `body` incluindo apenas chaves com valor `!== undefined`, **preservando `null`** (`response: null` deve ser enviado). `id` via `encodeURIComponent(id)` ou path param direto (id CUID) — usar `encodeURIComponent`.
- [ ] **Step 3:** Typecheck.

## Task 6: Web — página `/evaluations`

**Files:**
- Create: `web/src/pages/app/evaluations/evaluations.tsx`
- Create: `web/src/pages/app/evaluations/evaluation-response-dialog.tsx` (ou inline se mais simples)
- Modify: `web/src/routes.tsx`
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1:** Rota `/evaluations` com `RoleGuard allowed={['admin', 'manager']}`; nav link "Avaliações" com ícone `Star`, `aria-label="Avaliações"`, `shrink-0`, `hidden md:inline` (mesmo padrão dos itens admin atuais).
- [ ] **Step 2:** Parsing robusto de search params (padrão de `orders.tsx`):
  ```ts
  const pageIndex = z.coerce
    .number()
    .int()
    .min(1)
    .catch(1)
    .transform((page) => page - 1)
    .parse(searchParams.get('page') ?? '1')
  const status = z
    .enum(['all', 'published', 'hidden'])
    .catch('all')
    .parse(searchParams.get('status') ?? 'all')
  ```
  Query `['evaluations', pageIndex, status]`; chamar `getEvaluations({ pageIndex, status: status === 'all' ? undefined : status })`; `enabled` não é necessário (sempre válido após fallback).
- [ ] **Step 3:** `<Helmet title="Avaliações" />`. Cards de resumo usando meta global: média (`meta.averageRating.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 }) + ' / 5'`), total (`meta.totalEvaluations`), respondidas (`meta.respondedCount`). Não usar `totalCount` nos cards.
- [ ] **Step 4:** Filtro de status (Todas/Publicadas/Ocultas) atualizando `status` via `setSearchParams` e resetando `page` para `1`; `<Pagination pageIndex={pageIndex} totalCount={meta.totalCount} perPage={10} onPageChange={...} />`.
- [ ] **Step 5:** Card de avaliação: nome/fallback "Cliente", data formatada pt-BR com date-fns (`format(parseISO(...), "dd 'de' MMM 'de' yyyy", { locale: ptBR })`, tratando `createdAt` nulo com "—"), estrelas 1–5 com `aria-label` (ex.: "Nota 4 de 5"), comentário com `whitespace-pre-line break-words`, badges "Em destaque" e "Oculta"; resposta e data; ações "Responder"/"Editar resposta", "Destacar"/"Remover destaque", "Ocultar"/"Publicar" (`Button size="sm"`, `aria-label` e ícones `MessageSquare`, `Star`, `Eye`/`EyeOff`).
- [ ] **Step 6:** Dialog de resposta controlado por avaliação selecionada: `Textarea` `maxLength={500}` com contador (`{value.length}/500`), validação de não-vazio após trim, botão salvar `disabled` durante mutation; botão "Remover resposta" quando `evaluation.response` existe (envia `response: null`). Mutations invalidam `['evaluations']` e emitem toast de sucesso/erro.
- [ ] **Step 7:** Mutations de moderação/destaque chamam `updateEvaluation({ id, status })` / `{ id, featured }`, invalidam `['evaluations']` e emitem toast; feedback visual virá do refetch (sem otimismo). Para ocultar, a API limpa `featured` e o refetch reflete.
- [ ] **Step 8:** Estados: loading (skeleton), erro com "Tentar novamente", vazio (sem avaliações vs "Nenhuma avaliação encontrada para este filtro" com botão limpar filtro); layout flexível sem overflow em 320–1920px.
- [ ] **Step 9:** Typecheck + lint.

## Task 7: Testes Web

**Files:**
- Create: `web/src/pages/app/evaluations/evaluations.spec.tsx`

- [ ] **Step 1:** Renderização com mocks (`getEvaluations`, `updateEvaluation`) + `QueryClientProvider` + `MemoryRouter` (rotas com search params): título, cards usando `meta.totalEvaluations`/`averageRating`/`respondedCount` (distintos de `totalCount` quando filtrado), lista com nome/nota/comentário/resposta/badges; fallback "Cliente" e "—" com `customerName`/`createdAt` nulos.
- [ ] **Step 2:** Ações: abrir dialog de resposta e enviar chama `updateEvaluation` com `{ id, response: '...' }`; "Remover resposta" chama `{ id, response: null }`; ocultar chama `{ id, status: 'hidden' }`; publicar chama `{ id, status: 'published' }`; destacar chama `{ id, featured: true }`; remover destaque chama `{ id, featured: false }`.
- [ ] **Step 3:** Estados: loading, erro, vazio, filtro sem resultados; URL com `page=abc`/`status=foo` cai para página 1/todas e chama `getEvaluations` com valores válidos (`pageIndex: 0`, `status: undefined`).
- [ ] **Step 4:** Rodar `npm test -- --run`.

## Task 8: Verificação e validação visual

- [ ] **Step 1:** API: `cd api && bun run typecheck && bun test --preload ./test/setup.ts`.
- [ ] **Step 2:** Web: `cd web && npx tsc --noEmit && npm run lint && npm run build && npm test -- --run`.
- [ ] **Step 3:** Playwright: acessar `/evaluations` com sessão manager; validar responder, editar, remover, ocultar/publicar, destacar/remover e filtro; capturar screenshots em 320/390/768/1440/1920 × dark/light; verificar overflow horizontal, erros de console e estados vazios.
- [ ] **Step 4:** Corrigir achados visuais e reexecutar checks.
- [ ] **Step 5:** Atualizar status da spec para "Executado" e registrar acompanhamento no roadmap (seção de avaliações).

## Task 9: Commit final

```bash
git add api web docs
git commit -m "feat(evaluations): add partner replies, moderation and featured reviews"
git push
```
