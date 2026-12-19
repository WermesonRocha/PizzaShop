# Avaliações com Resposta — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Permitir ao parceiro listar, responder, moderar e destacar avaliações em uma página dedicada do painel.

**Tech Stack:** ElysiaJS 0.7.29, Drizzle ORM 0.29, PostgreSQL, React 18, React Query 5, React Router 7, Vitest, Playwright MCP.

**Convenções de erro:** erros de schema Elysia/Typebox (tipo, formato, enum, campo/query desconhecido, JSON malformado) → **422** `{ code: 'VALIDATION' }` sem detalhes (comportamento global atual via `onError` de `register-restaurant`; testar o corpo); regras de negócio no handler → **400** `{ code: 'BAD_REQUEST', message }`; autenticação/escopo → **401** (`UNAUTHORIZED`/`NOT_A_MANAGER`); recurso inexistente/de outra loja → **404** (`NOT_FOUND`).

## Task 1: Migração e schema `evaluations`

**Files:**
- Modify: `api/src/db/schema/evaluations.ts`
- Create: `api/drizzle/0009_*.sql` (gerado)
- Modify: `api/drizzle/meta/*` (gerado)
- Test: `api/test/db-integrity.test.ts`

- [ ] **Step 1:** Adicionar `evaluationStatusEnum = pgEnum('evaluation_status', ['published', 'hidden'])`.
- [ ] **Step 2:** Adicionar colunas em `evaluations`: `response: text('response')`, `respondedAt: timestamp('responded_at')`, `status: evaluationStatusEnum('status').default('published').notNull()`, `featured: boolean('featured').default(false).notNull()`, `updatedAt: timestamp('updated_at').defaultNow().notNull()`. Não alterar nulabilidade de `customerId`, `restaurantId` e `createdAt`.
- [ ] **Step 3:** Adicionar constraint `CHECK` no schema (`check('evaluations_featured_requires_published', sql`${table.status} = 'published' OR ${table.featured} = false`)`), gerando a constraint na migration `0009`.
- [ ] **Step 4:** Rodar `cd api && bun run generate`; revisar o SQL gerado (enum com bloco `DO $$`, `DEFAULT` + `NOT NULL`, constraint) e aplicar em dev (`bun run migrate`). Registrar no commit o risco de `ADD COLUMN ... DEFAULT` em tabela grande.
- [ ] **Step 5:** Adicionar teste em `db-integrity.test.ts`: enum `evaluation_status` existe, defaults (`status = published`, `featured = false`), `INSERT` com `status='hidden', featured=true` é rejeitado pela constraint, e linha existente migrada recebe defaults.
- [ ] **Step 6:** Typecheck (`bun run typecheck`).

## Task 2: API — listagem de avaliações com metadados

**Files:**
- Modify: `api/src/http/routes/get-evaluations.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Escrever/atualizar testes para `{ evaluations, meta: { pageIndex, perPage, totalCount, totalEvaluations, averageRating, respondedCount } }`:
  - contrato e corpo de erro de validação `{ code: 'VALIDATION' }` sem detalhes;
  - `pageIndex` ausente → default 0; `pageIndex=-1`, `1.5`, `10001`, `Infinity` → **400**; `pageIndex=abc` → **422**; `pageIndex=2` retorna página 2;
  - `status` inválido/vazio → **422**; query extra (`perPage`, `restaurantId`) → **422**;
  - filtro `status` afeta `evaluations` e `totalCount`, mas não `totalEvaluations`/`respondedCount`/`averageRating`;
  - `averageRating` é `number` (ex.: `4.5`); oculta não entra; `0` sem publicadas e com só ocultas; publicada + oculta calcula só publicada;
  - `respondedCount` global (`response is not null`), independente do filtro;
  - ordenação `featured desc, createdAt desc nulls last, id desc`; empate de `createdAt` determinístico; paginação 10/página;
  - projeção exata: chaves esperadas, sem `email`/`phone`/`role`/colisão de `id`/`createdAt`/`updatedAt`; `leftJoin` mantém avaliação com `customerId` nulo e `customerName: null`.
- [ ] **Step 2:** Validar query:
  ```ts
  query: t.Object({
    pageIndex: t.Optional(t.Numeric()),
    status: t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')])),
  })
  ```
  Não usar `minimum`/`maximum` em `t.Numeric` (no Elysia 0.7 valores fora de faixa geram 500 com detalhes). No handler:
  ```ts
  const pageIndex = query.pageIndex ?? 0
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex > 10000) {
    throw new BadRequestError('pageIndex inválido.')
  }
  const perPage = 10
  ```
  Query extra é rejeitada pelo schema (422); `perPage` fixo em 10.
- [ ] **Step 3:** Queries parametrizadas:
  - `totalCount`: count com filtro de `status` (se presente);
  - `totalEvaluations`: count sem filtro;
  - `respondedCount`: count com `isNotNull(evaluations.response)` sem filtro;
  - `averageRating`: `AVG(rate)` com `status = 'published'` sem filtro; converter `Number(row?.averageRating ?? 0)` no servidor; sem arredondar;
  - `evaluations`: projeção explícita listada na spec, `leftJoin(users, eq(users.id, evaluations.customerId))`, filtro de status, `orderBy(sql`${evaluations.featured} DESC`, sql`${evaluations.createdAt} DESC NULLS LAST`, desc(evaluations.id))`, `offset(pageIndex * perPage)`, `limit(perPage)`. Nunca usar `select()` sem projeção nem `with: { customer: true }`.
- [ ] **Step 4:** Manter `getManagedRestaurantId()`; anônimo → 401 `UNAUTHORIZED`; customer/kitchen/delivery → 401 `NOT_A_MANAGER`; admin sem `restaurantId` → 401; manager só vê sua loja.
- [ ] **Step 5:** Rodar testes da API e typecheck.

## Task 3: API — `PATCH /evaluations/:id`

**Files:**
- Create: `api/src/http/routes/update-evaluation.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Escrever testes:
  - responder: string com espaços é trimada, preenche `response`/`respondedAt`, retorna avaliação completa com `customerName` e projeção exata;
  - editar: altera `response` e atualiza `respondedAt` (usar timestamps antigos inseridos no teste para comprovar);
  - remover com `response: null`: zera `response` e `respondedAt`;
  - resposta vazia/só espaços → 400; 500 chars após trim aceito; 501 → 400; `"  " + 500` aceito; `response` não-string/número → 422;
  - corpo `{}` → 400; `{ foo: 'bar' }` → 422; body ausente/`null`/JSON malformado → 422; `{ featured: false }` → 200; `{ response: null }` → 200;
  - `status` inválido/`featured` não-boolean → 422; `id` 1 e 64 aceitos; `id` 65 → 422;
  - `status: 'hidden'` (sem `featured`) limpa `featured`; `{ status: 'hidden', featured: true }` → 400; `{ featured: true }` em oculta → 400; `{ status: 'published', featured: true }` em oculta → 200; `{ featured: true }` em publicada destaca;
  - `respondedAt` preservado em moderação/destaque; `updatedAt` muda em todo PATCH efetivo;
  - `customerName: null` quando cliente ausente (não omitir chave);
  - id inexistente/outro restaurante → 404; manager de outra loja não altera (404) e banco permanece inalterado; anônimo 401 `UNAUTHORIZED`; customer/kitchen/delivery/admin sem `restaurantId` → 401 `NOT_A_MANAGER`.
- [ ] **Step 2:** Criar rota `PATCH /evaluations/:id` com `authentication` e `getManagedRestaurantId()`; schemas:
  ```ts
  params: t.Object({ id: t.String({ minLength: 1, maxLength: 64 }) }),
  body: t.Object({
    response: t.Optional(t.Union([t.String(), t.Null()])),
    status: t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')])),
    featured: t.Optional(t.Boolean()),
  })
  ```
  Sem `maxLength` no schema de `response` (limite após trim). Checar presença por `!== undefined`:
  ```ts
  const hasKnownField =
    body.response !== undefined ||
    body.status !== undefined ||
    body.featured !== undefined
  if (!hasKnownField) throw new BadRequestError('Nenhum campo para atualizar.')
  ```
  Campos extras são rejeitados pelo schema (422); `{ response: null }`/`{ featured: false }` são válidos.
- [ ] **Step 3:** Executar dentro de `db.transaction`:
  - `SELECT` da avaliação com `and(eq(evaluations.id, id), eq(evaluations.restaurantId, restaurantId))` e `.for('update')`; não encontrada → `NotFoundError('Evaluation not found.')`;
  - calcular `updates`:
    - `response !== undefined`: `null` → `{ response: null, respondedAt: null }`; string → `trimmed = response.trim()`; vazio → `BadRequestError`; `trimmed.length > 500` → `BadRequestError`; senão `{ response: trimmed, respondedAt: new Date() }`;
    - `nextStatus = body.status ?? current.status`; `nextFeatured = body.featured ?? current.featured`;
    - se `nextFeatured === true && nextStatus === 'hidden'` → `BadRequestError`;
    - se `nextStatus === 'hidden'` → `nextFeatured = false`;
    - se `body.status !== undefined || body.featured !== undefined` → `updates.status = nextStatus`, `updates.featured = nextFeatured`;
    - `updates.updatedAt = new Date()`;
  - `UPDATE ... SET updates WHERE id = id AND restaurantId = restaurantId RETURNING` (escopo no WHERE); verificar linha retornada (se 0 → NotFoundError);
  - buscar `customerName` em `users` por `customerId` (se não nulo) e retornar o objeto com **a mesma projeção** do GET (`customerName: null` quando ausente).
- [ ] **Step 4:** Registrar rota em `api/src/http/app.ts`; rodar testes e typecheck.

## Task 4: API — limite de comentário na criação

**Files:**
- Modify: `api/src/http/routes/create-evaluation.ts`
- Test: `api/test/evaluations.test.ts`

- [ ] **Step 1:** Adicionar testes:
  - `"  ótimo  "` salvo como `"ótimo"`;
  - `""`/`"   "` salvos como `null`;
  - 1000 chars aceito; 1001 → 400; `"  " + 1000` aceito (limite após trim);
  - `comment` não-string/`null` → 422;
  - criação válida continua 201; não-customer continua 403.
- [ ] **Step 2:** Manter schema `comment: t.Optional(t.String())` (sem `maxLength`); no handler:
  ```ts
  const normalizedComment =
    comment === undefined ? undefined : comment.trim() || null
  if (normalizedComment && normalizedComment.length > 1000) {
    throw new BadRequestError('Comentário muito longo.')
  }
  ```
  Inserir `comment: normalizedComment ?? null`.
- [ ] **Step 3:** Rodar testes e typecheck.

## Task 5: Web — clients e tipos

**Files:**
- Create: `web/src/api/get-evaluations.ts`
- Create: `web/src/api/update-evaluation.ts`

- [ ] **Step 1:** `getEvaluations({ pageIndex, status })`:
  - `Evaluation`: `id: string`, `customerId: string | null`, `restaurantId: string | null`, `rate: number`, `comment: string | null`, `createdAt: string | null`, `response: string | null`, `respondedAt: string | null`, `status: 'published' | 'hidden'`, `featured: boolean`, `updatedAt: string`, `customerName: string | null`.
  - `GetEvaluationsResponse`: `{ evaluations: Evaluation[]; meta: { pageIndex: number; perPage: number; totalCount: number; totalEvaluations: number; averageRating: number; respondedCount: number } }`.
  - Enviar `status` apenas quando definido; `pageIndex` sempre.
- [ ] **Step 2:** `updateEvaluation({ id, response, status, featured })` via `api.patch<Evaluation>(`/evaluations/${encodeURIComponent(id)}`, body)`. Montar `body` incluindo apenas chaves com valor `!== undefined`, **preservando `null`**.
- [ ] **Step 3:** Typecheck.

## Task 6: Web — página `/evaluations`

**Files:**
- Create: `web/src/pages/app/evaluations/evaluations.tsx`
- Create: `web/src/pages/app/evaluations/evaluation-response-dialog.tsx` (ou inline se mais simples)
- Modify: `web/src/routes.tsx`
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1:** Rota `/evaluations` com `RoleGuard allowed={['admin', 'manager']}`; nav link "Avaliações" com ícone `Star`, `aria-label="Avaliações"`, `shrink-0`, `hidden md:inline` (padrão dos itens admin).
- [ ] **Step 2:** Parsing robusto de search params:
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
  Query `['evaluations', pageIndex, status]`; chamar `getEvaluations({ pageIndex, status: status === 'all' ? undefined : status })`.
- [ ] **Step 3:** `<Helmet title="Avaliações" />`. Cards de resumo usando meta global: média (`Number(meta.averageRating ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 }) + ' / 5'`), total (`meta.totalEvaluations`), respondidas (`meta.respondedCount`). Não usar `totalCount` nos cards.
- [ ] **Step 4:** Filtro de status (Todas/Publicadas/Ocultas) atualizando `status` e resetando `page` para `1`; `<Pagination pageIndex={pageIndex} totalCount={meta.totalCount} perPage={10} onPageChange={...} />`.
  - Clamp de página: quando `data` carregar, se `meta.totalCount > 0` e `pageIndex >= Math.ceil(meta.totalCount / 10)`, chamar `setSearchParams` substituindo `page` pela última página válida (`Math.ceil(meta.totalCount / 10)`); se `meta.totalCount === 0` e `pageIndex > 0`, voltar para `page=1`. Usar `replace: true` e evitar loop.
  - Após mutation que reduza o total no filtro atual, o refetch/`data` dispara o mesmo clamp.
- [ ] **Step 5:** Card de avaliação: nome/fallback "Cliente", data formatada pt-BR (`format(parseISO(createdAt), "dd 'de' MMM 'de' yyyy", { locale: ptBR })`, `createdAt` nulo → "—"), estrelas 1–5 com `aria-label="Nota X de 5"` e ícones decorativos `aria-hidden`, comentário com `whitespace-pre-line break-words min-w-0`, badges "Em destaque" e "Oculta"; resposta e data; ações "Responder"/"Editar resposta", "Destacar"/"Remover destaque", "Ocultar"/"Publicar" (`Button size="sm"`, nomes acessíveis contextuais com nome do cliente ou `aria-labelledby` do card).
- [ ] **Step 6:** Dialog de resposta com `DialogTitle` e `DialogDescription`; estado selecionado com prefill `response ?? ''` e reset ao abrir/fechar/outro card; `Textarea maxLength={500}` + contador; validação não-vazio após trim; botão salvar `disabled` durante mutation; "Remover resposta" quando `response` existe (envia `response: null`). Mutation: `onSuccess` fecha dialog, invalida `['evaluations']` e toast de sucesso; `onError` mantém aberto e toast genérico (sem `error.message`).
- [ ] **Step 7:** Mutations de moderação/destaque chamam `updateEvaluation({ id, status })` / `{ id, featured }`, invalidam `['evaluations']` e emitem toast; refetch reflete (ocultar limpa `featured`).
- [ ] **Step 8:** Estados: loading (skeleton), erro com "Tentar novamente" (`refetch`), vazio (sem avaliações vs "Nenhuma avaliação encontrada para este filtro" com limpar filtro); layout flexível sem overflow em 320–1920px (`min-w-0 break-words`).
- [ ] **Step 9:** Typecheck + lint.

## Task 7: Testes Web

**Files:**
- Create: `web/src/pages/app/evaluations/evaluations.spec.tsx`

- [ ] **Step 1:** Configurar `QueryClient` com `retry: false` e mocks de `sonner` (ou asserts de toast); usar `fireEvent` (não há `@testing-library/user-event` nas deps).
- [ ] **Step 2:** Renderização + contrato: título, cards usando `meta.totalEvaluations`/`averageRating`/`respondedCount` (distintos de `totalCount` quando filtrado), lista com nome/nota/comentário/resposta/badges; fallback "Cliente" e "—" com `customerName`/`createdAt` nulos; comentário/resposta com `<img src=x onerror=...>` aparece como texto e nenhum `<img>` é criado.
- [ ] **Step 3:** Dialog: abre com prefill, envia `{ id, response: '...' }`; "Remover resposta" envia `{ id, response: null }`; vazio/só espaços bloqueia; `onError` mantém aberto; `onSuccess` fecha; fechar e abrir outro card não mantém estado residual.
- [ ] **Step 4:** Ações: ocultar `{ id, status: 'hidden' }`, publicar `{ id, status: 'published' }`, destacar `{ id, featured: true }`, remover destaque `{ id, featured: false }`.
- [ ] **Step 5:** URL/estados: `?page=abc&status=foo` cai para página 0/todas e chama `getEvaluations` com `{ pageIndex: 0, status: undefined }`; filtro altera URL e reseta página; paginação altera `page`; página além da última faz clamp para a última; loading, erro (botão refetch), vazio global e filtrado.
- [ ] **Step 6:** Rodar `npm test -- --run`.

## Task 8: Fixtures e validação visual (Playwright MCP)

**Files:**
- Modify: `api/src/db/seed.ts` (avaliações de exemplo)
- Create: script/fixture de teste se necessário (ex.: `api/scripts/seed-evaluations.ts`) ou usar `db` direto nos testes

- [ ] **Step 1:** Estender `api/src/db/seed.ts` com avaliações variadas para o restaurante do manager (`wermesonrocha2@gmail.com`): publicadas/ocultas, destacadas, com e sem resposta, notas 1–5, comentário/resposta longos e uma com `customerId` nulo (se permitido pelo schema/seed). Rodar `bun run seed` em dev.
- [ ] **Step 2:** Autenticação para Playwright: obter `code` de `auth_links` para o manager (via endpoint `/authenticate`/DEBUG_AUTH_LINK ou insert no banco) e navegar para `http://localhost:3333/auth-links/authenticate?code=<code>&redirect=http://localhost:5173`; confirmar cookie `auth` e sessão manager.
- [ ] **Step 3:** API: `cd api && bun run typecheck && bun test --preload ./test/setup.ts`.
- [ ] **Step 4:** Web: `cd web && npx tsc --noEmit && npm run lint && npm run build && npm test -- --run`.
- [ ] **Step 5:** Playwright MCP em `http://localhost:5173/evaluations`:
  - validar responder, editar, remover, ocultar/publicar, destacar/remover destaque, filtro e paginação com clamp;
  - capturar screenshots em 320/390/768/1440/1920 × dark/light, incluindo dialog aberto em 320px;
  - verificar overflow (`document.documentElement.scrollWidth > clientWidth`), erros de console e estados vazios/filtrados;
  - validar cenário de erro (ex.: interceptar rota com 500) sem quebrar layout.
- [ ] **Step 6:** Corrigir achados visuais e reexecutar checks.
- [ ] **Step 7:** Atualizar status da spec para "Executado" e registrar acompanhamento no roadmap (seção de avaliações).

## Task 9: Commit final

```bash
git add api web docs
git commit -m "feat(evaluations): add partner replies, moderation and featured reviews"
git push
```
