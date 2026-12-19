# Avaliações com Resposta — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Executado (2026-12-19; commits 7c43f21..1b353c8; API 117 testes, Web 36 testes)
- **Escopo**: Web (`web/`) + API (`api/`) — gestão de avaliações no painel do parceiro
- **Prioridade**: Média (item 9 do roadmap)

## 1. Objetivo

Permitir ao parceiro visualizar as avaliações recebidas, responder publicamente, moderar (ocultar/publicar) e destacar avaliações relevantes, em uma página dedicada do painel.

## 2. Contexto

- A tabela `evaluations` (`id`, `customerId` nullable, `restaurantId` nullable, `rate`, `comment`, `createdAt` nullable) existe desde a migration inicial (`0000`, com ajustes de FK em `0002`); a `0008` é a de cupons.
- `POST /evaluations` (cliente autenticado) cria avaliação com nota 1–5 e comentário opcional. `comment` é nullable e hoje sem limite de tamanho.
- `GET /evaluations?pageIndex=` (admin/manager) retorna um array paginado (10 por página) das avaliações do restaurante gerenciado, ordenado por `createdAt desc`; `pageIndex` usa `t.Numeric` (aceita fração).
- O app mapeia erros de validação do Elysia para `422 { code: 'VALIDATION' }` sem detalhes (via `onError` do plugin `register-restaurant`); erros lançados manualmente passam por `authentication.onError`.
- Não existe UI no painel para avaliações, nem campos de resposta, moderação ou destaque.
- `getManagedRestaurantId()` exige `restaurantId` e `role` em `['admin', 'manager']`, lançando `NotAManagerError` (HTTP 401) para os demais papéis.
- O seed atual não cria avaliações e o login da UI depende de e-mail (Resend com chave de teste); a validação visual precisará de fixtures e login via `auth_links` (ver plano).
- O app do cliente (leitura/exibição pública de avaliações) não faz parte deste repositório.

## 3. Escopo

### Em escopo
- Evoluir `evaluations`: resposta do parceiro, status de moderação e destaque.
- API:
  - `GET /evaluations` com `pageIndex`, filtro opcional `status`, nome do cliente e metadados (`meta`).
  - `PATCH /evaluations/:id` para responder/remover resposta, publicar/ocultar e destacar/remover destaque.
- Web:
  - Página `/evaluations` (admin/manager) com resumo (média, total, respondidas), filtro por status, lista paginada, ações de responder, moderar e destacar.
  - Nav link "Avaliações" no header para admin/manager.
- Seed/fixtures de avaliações, testes API + Web e validação visual.

### Fora de escopo
- Exibição pública das avaliações no app do cliente.
- Respostas automáticas/sugestão por IA.
- Notificação ao cliente quando avaliado/respondido (item 12).
- Denúncias ou fluxo de aprovação prévia (pré-moderação).

## 4. Requisitos

### R1 — Dados e migration
- Novos campos em `evaluations`:
  - `response`: texto nullable (resposta do parceiro).
  - `respondedAt`: timestamp nullable.
  - `status`: enum `evaluation_status` (`published` | `hidden`), default `published`, not null.
  - `featured`: boolean default `false`, not null.
  - `updatedAt`: timestamp default `now()`, not null.
- Constraint `CHECK` no banco garantindo o invariante: `status = 'published' OR featured = false` (nome ex.: `evaluations_featured_requires_published`), como defesa em profundidade contra `hidden + featured`.
- Migration `0009` adiciona enum, colunas e constraint com defaults seguros para registros existentes (`status = published`, `featured = false`; `updatedAt NOT NULL DEFAULT now()` preenche linhas existentes no PostgreSQL).
- Colunas já existentes (`customerId`, `restaurantId`, `createdAt`) permanecem como estão; não há backfill nem alteração de nulabilidade.
- Revisar o SQL gerado (bloco `DO $$` do enum, defaults e constraint) antes de aplicar; em produção, `ADD COLUMN ... DEFAULT` em tabela grande pode causar lock/rewrite (registrar risco operacional).

### R1.1 — Segurança de entrada e autorização

#### Códigos de erro
- Erros de **schema** (tipo, formato, enum, campo desconhecido, query extra, JSON malformado) → **422** `{ "code": "VALIDATION" }`, sem repassar `error.message`/valores recebidos. Garantir que o handler de erro de validação do app cobre as novas rotas (testar corpo da resposta).
- Erros de **regra de negócio** validados no handler (vazio, tamanho após trim, corpo `{}`, conflito destaque/ocultação, `pageIndex` fora da faixa/inteiro) → **400** `{ code: 'BAD_REQUEST', message }` via `BadRequestError`.
- Autenticação/escopo: sem usuário → 401 (`UNAUTHORIZED`); papel fora de admin/manager ou admin sem `restaurantId` → 401 (`NOT_A_MANAGER`); recurso de outro restaurante/inexistente → 404 (`NOT_FOUND`).
- O interceptor web derruba a sessão em qualquer 401; para o painel do parceiro isso é aceitável (papéis sem acesso nem são renderizados pelo `RoleGuard`), mas o comportamento deve estar documentado nos testes.

#### `GET /evaluations`
- Query validada por Elysia `t`:
  - `pageIndex`: `t.Optional(t.Numeric())` **sem** `minimum`/`maximum` no schema (no Elysia 0.7, `t.Numeric({ minimum: 0 })` com valor negativo/`Infinity` retorna 500 com detalhes internos). No handler: `const pageIndex = query.pageIndex ?? 0`; se `!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex > 10000` → `BadRequestError` 400.
  - `-1`, `1.5`, `10001`, `Infinity` → 400 no handler; `abc` → 422 do schema; ausente → default 0.
  - `status`: `t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')]))`; valor inválido/vazio → 422.
  - `perPage` fixo em 10 e **não aceito** na query; chaves extras (`perPage`, `restaurantId`) são rejeitadas pelo schema → 422.
- Queries Drizzle parametrizadas; `getManagedRestaurantId()` para autorização/escopo.

#### `PATCH /evaluations/:id`
- `params.id`: `t.String({ minLength: 1, maxLength: 64 })` → violação resulta em 422.
- Corpo (todos opcionais no schema TypeBox; campos extras são rejeitados → 422; JSON ausente/`null`/malformado → 422):
  - `response`: `t.Optional(t.Union([t.String(), t.Null()]))` — sem `maxLength` no schema (o limite é avaliado **após** o trim no handler).
  - `status`: `t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')]))`.
  - `featured`: `t.Optional(t.Boolean())`.
- Presença de campos deve ser checada por `!== undefined` (`response: null`, `featured: false` contam como presentes):
  ```ts
  const hasKnownField =
    body.response !== undefined ||
    body.status !== undefined ||
    body.featured !== undefined
  if (!hasKnownField) throw new BadRequestError('Nenhum campo para atualizar.')
  ```
  Isso rejeita `{}` com 400; `{ response: null }` e `{ featured: false }` são válidos. `{ foo: 'bar' }` cai em 422 do schema.
- `response` é trimado no handler:
  - string vazia/só espaços → 400 (`BAD_REQUEST`);
  - comprimento > 500 caracteres **após o trim** → 400 (`BAD_REQUEST`);
  - `null` remove a resposta (`response = null`, `respondedAt = null`);
  - string não vazia (inclusive edição de resposta existente) define `response` e `respondedAt = now()`.
- Semântica de `respondedAt`: só muda quando `response` é enviado; `response: null` → `null`; string → agora; edição de resposta atualiza o instante; moderação/destaque nunca alteram `respondedAt`.
- `updatedAt` é atualizado em todo PATCH efetivo (inclusive idempotente com mesmo valor enviado).
- Atualização atômica e escopada:
  - executar leitura + validação + escrita em `db.transaction`;
  - selecionar a avaliação com `and(eq(id), eq(restaurantId))` e `.for('update')` (Drizzle 0.29 `PgSelect.for('update')`); não encontrada → 404;
  - `UPDATE` também com `where(and(eq(id), eq(restaurantId)))` e verificação de retorno; nunca atualizar apenas por `id`.
- Regras de consistência (precedência explícita):
  - `nextStatus = body.status ?? current.status`;
  - `nextFeatured = body.featured ?? current.featured`;
  - se `nextFeatured === true && nextStatus === 'hidden'` → 400 (`BadRequestError`) — cobre `{ status: 'hidden', featured: true }` e `{ featured: true }` em avaliação já oculta;
  - senão, se `nextStatus === 'hidden'` → `nextFeatured = false` (ocultar limpa destaque);
  - exemplos: `{ status: 'hidden' }` em destacada → 200 e limpa destaque; `{ status: 'published', featured: true }` em oculta → 200; `{ featured: false }` → 200.
- Constraint `CHECK` no banco é a última linha de defesa; a transação com lock evita corrida entre `{ featured: true }` e `{ status: 'hidden' }`.
- Mensagens de erro sem detalhes internos.

#### `POST /evaluations`
- `comment` opcional (`t.Optional(t.String())`, sem `maxLength` no schema; `comment: null`/número → 422).
- No handler: trim; vazio/só espaços → `null` (não rejeita); > 1000 caracteres após trim → 400 (`BadRequestError`); limite exato: 1000 aceito, 1001 rejeitado; `"  " + 1000 chars` aceito após trim.
- Preservar criação 201, validação de `rate` 1–5 e papel `customer` (403 para não-cliente).

#### Saída e projeção
- `GET` e `PATCH` devem projetar colunas explicitamente (nunca `select()` sem projeção e nunca `with: { customer: true }`):
  ```ts
  {
    id: evaluations.id,
    customerId: evaluations.customerId,
    restaurantId: evaluations.restaurantId,
    rate: evaluations.rate,
    comment: evaluations.comment,
    response: evaluations.response,
    respondedAt: evaluations.respondedAt,
    status: evaluations.status,
    featured: evaluations.featured,
    createdAt: evaluations.createdAt,
    updatedAt: evaluations.updatedAt,
    customerName: users.name,
  }
  ```
  `leftJoin(users, eq(users.id, evaluations.customerId))` para não descartar avaliações com `customerId` nulo. Nunca retornar `email`, `phone`, `role` ou colunas de `users` que colidam com `id`/`createdAt`/`updatedAt`.
- Renderização via React (sem `dangerouslySetInnerHTML`); conteúdo do cliente e da resposta nunca é interpretado como HTML.

### R2 — API
- `GET /evaluations?pageIndex&status`:
  - Resposta: `{ evaluations, meta: { pageIndex, perPage, totalCount, totalEvaluations, averageRating, respondedCount } }`.
  - `evaluations[]`: projeção exata acima; `customerName: string | null`.
  - `perPage`: 10.
  - `totalCount`: total de avaliações respeitando o filtro `status` (usado na paginação).
  - `totalEvaluations`: total de avaliações do restaurante, independente do filtro `status` (card "Total").
  - `averageRating`: `number` (converter `avg(rate)` de string numérica do Postgres com `Number(...)`, fallback 0) das notas **publicadas** de todo o restaurante (independente do filtro `status`); `0` quando não há publicadas ou só há ocultas; não arredondar no servidor (o front formata 1 casa). O front também normaliza com `Number(meta?.averageRating ?? 0)`.
  - `respondedCount`: total de avaliações do restaurante com `response is not null`, independente do filtro `status` (card "Respondidas").
  - Ordenação determinística: `featured desc, createdAt desc nulls last, id desc` (evita `NULLS FIRST` e empate de timestamps na paginação).
  - Índice recomendado na migration (se volume justificar): `(restaurant_id, status, featured DESC, created_at DESC)`.
- `PATCH /evaluations/:id`:
  - Retorna a avaliação atualizada completa com a **mesma projeção** de `evaluations[]` (incluindo `customerName`), sempre via select/retorno escopado por `id` + `restaurantId`.
  - Se `customerName` for `null` (cliente ausente ou `customerId` nulo), retornar `customerName: null` (não omitir a chave).
- Manter `POST /evaluations` e comportamento de criação.

### R3 — Web
- Página `/evaluations`, protegida por `RoleGuard allowed={['admin', 'manager']}`, com `<Helmet title="Avaliações" />`.
- Nav link "Avaliações" (ícone `Star`) no bloco admin/manager do header, com o mesmo tratamento responsivo (`hidden md:inline`, `shrink-0`, `aria-label`) dos demais links.
- Parsing seguro dos search params da página:
  - `page` 1-based: `z.coerce.number().int().min(1).catch(1).transform(page => page - 1)`; valores inválidos (`abc`, `0`, `-1`, fração, vazio) caem para página 1 (índice 0).
  - `status`: restrito a `all | published | hidden`, com `.catch('all')`; valores inválidos/vazios caem para `all`. Nunca enviar `status=all`/vazio à API (map para `undefined`).
  - Query key `['evaluations', pageIndex, status]`; `getEvaluations({ pageIndex, status: status === 'all' ? undefined : status })`.
  - Trocar o filtro de status reseta `page` para 1.
  - Página além da última: se `meta.totalCount > 0` e `pageIndex >= Math.ceil(meta.totalCount / 10)`, ajustar search params para a última página válida (sem loop de render); se `totalCount === 0` e página > 1, voltar para página 1.
  - Após mutation que reduza o total no filtro atual (ex.: ocultar o único item de "Publicadas"), revalidar/clamp da página.
- Resumo no topo (valores globais do restaurante, independentes do filtro): média formatada em pt-BR com 1 casa (`4,5 / 5`), total (`meta.totalEvaluations`), respondidas (`meta.respondedCount`). **Não** usar `totalCount` nos cards.
- Filtro por status (Todas / Publicadas / Ocultas) com paginação via search params, integrado ao componente `Pagination` usando `meta.totalCount` e `perPage: 10`.
- Lista de avaliações em cards (responsiva):
  - Nome do cliente (fallback "Cliente" quando `null`), data em pt-BR com date-fns/ptBR (quando `createdAt` for `null`, exibir "—"), estrelas da nota (1–5, `aria-label="Nota 4 de 5"` e ícones decorativos com `aria-hidden`), comentário com `whitespace-pre-line break-words min-w-0`, badges "Em destaque" e "Oculta" quando aplicável.
  - Resposta do parceiro exibida abaixo, com data; botão "Responder" ou "Editar resposta".
  - Ações: destacar/remover destaque, ocultar/publicar, com nomes acessíveis contextuais (ex.: `aria-label="Ocultar avaliação de Ana"` / `aria-labelledby` do card).
- Dialog de resposta:
  - Radix com `DialogTitle` e `DialogDescription` obrigatórios (evita erro de acessibilidade em runtime/testes);
  - prefill `evaluation.response ?? ''` ao abrir; reset ao abrir outro card/fechar; `maxLength={500}` com contador;
  - validação de não-vazio após trim; botão salvar `disabled` durante mutation;
  - botão "Remover resposta" quando `evaluation.response` existe (envia `response: null`);
  - `onSuccess` fecha e invalida `['evaluations']`; `onError` mantém aberto e mostra toast genérico (sem `error.message` cru).
- Client `updateEvaluation` monta o body incluindo apenas chaves `!== undefined`, preservando `null` explicitamente.
- Ação de ocultar/publicar direta com feedback via toast (sem confirmação bloqueante); atualização otimista não é necessária — invalidar `['evaluations']`; feedback visual vem do refetch.
- Estados: loading (skeleton), erro com "Tentar novamente" (refetch), vazio (sem avaliações vs "Nenhuma avaliação encontrada para este filtro" com botão limpar filtro).
- Strings longas: `min-w-0 break-words` em cards, nomes e comentários para evitar overflow em 320px.
- Acessibilidade: labels no dialog, `aria-label` contextual em botões de ícone, estrelas com um único rótulo textual.

### R4 — Testes e validação
- API (`api/test/evaluations.test.ts` + `api/test/db-integrity.test.ts`):
  - **GET:** contrato completo; sem `pageIndex` (default 0); `pageIndex` ausente/`0`; `-1`/`1.5`/`10001`/`Infinity` → 400; `abc` → 422; `pageIndex=2` funciona; `status` inválido/vazio → 422; query extra (`perPage`, `restaurantId`) → 422; corpo de erro de validação `{code:'VALIDATION'}` sem detalhes.
  - **Meta:** filtro `published`/`hidden` muda lista/`totalCount`, mas mantém `totalEvaluations`/`respondedCount`/`averageRating`; `averageRating` é `number`; oculta não entra na média; 0 sem publicadas e com só ocultas; publicada + oculta calcula só publicada; `respondedCount` global com/sem filtro.
  - **Ordenação/paginação:** `featured desc, createdAt desc nulls last, id desc`; empate de `createdAt` determinístico; página 2 com 10/página.
  - **Projeção/leftJoin:** chaves exatas, sem `email`/`phone`/`role`; cliente nulo mantém a avaliação com `customerName: null`.
  - **PATCH resposta:** criar (trim), editar (atualiza `respondedAt`), remover com `null` (zera `respondedAt`), vazia/só espaços → 400, >500 após trim → 400, 500 aceito, 501 rejeitado, `response` não-string → 422.
  - **PATCH body:** `{}` → 400; `{foo:'bar'}` → 422; ausente/`null`/JSON malformado → 422; `{featured:false}` → 200; `{response:null}` → 200.
  - **PATCH regras:** `status: hidden` limpa `featured`; `{status:'hidden', featured:true}` → 400; `{featured:true}` em oculta → 400; `{status:'published', featured:true}` em oculta → 200; `respondedAt` preservado em moderação/destaque; `updatedAt` muda em todo PATCH; retorno do PATCH completo com `customerName`.
  - **Autorização/IDOR:** anônimo → 401 `UNAUTHORIZED`; customer/kitchen/delivery → 401 `NOT_A_MANAGER`; admin sem `restaurantId` → 401; manager de outra loja em GET/PATCH não vê/altera (404) e banco permanece inalterado; admin/manager da loja funcionam.
  - **POST:** comentário 1000 aceito, 1001 → 400, `"  " + 1000` aceito, trim, vazio/só espaços → `null`, `comment` não-string → 422, 201 preservado, não-customer → 403.
  - **Migration/integridade:** enum `evaluation_status` e CHECK impedem `hidden + featured=true`; colunas `NOT NULL/DEFAULT`; registro existente recebe defaults ao migrar (teste de integridade).
- Web (`web/src/pages/app/evaluations/evaluations.spec.tsx`):
  - `QueryClient` de teste com `retry: false`; usar `fireEvent` (não há `@testing-library/user-event` nas devDependencies) ou adicionar a dependência explicitamente; mockar `sonner` ou verificar toasts.
  - Renderização: título, cards usando `totalEvaluations`/`averageRating`/`respondedCount` (distintos de `totalCount` quando filtrado), lista com nome/nota/comentário/resposta/badges; fallback "Cliente" e "—" com `customerName`/`createdAt` nulos.
  - XSS: renderizar comentário/resposta contendo `<img src=x onerror=...>` e afirmar que aparece como texto e nenhum `<img>` é criado.
  - Ações: dialog abre com prefill, envia `{ id, response }`, "Remover resposta" envia `{ id, response: null }`, vazio/só espaços bloqueado, `onError` mantém aberto, `onSuccess` fecha e invalida; ocultar/publicar/destacar/remover destaque com payloads exatos; fechar e abrir outro card sem estado residual.
  - URL/estados: `?page=abc&status=foo` cai para página 0/todas; filtro altera `status` e reseta `page`; paginação atualiza `page`; página além da última faz clamp; loading/erro/vazio (global e filtrado); "Tentar novamente" chama refetch.
- Verificação: `bun run typecheck`, `bun test --preload ./test/setup.ts` na API; `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test -- --run` no web.
- Validação visual com Playwright MCP em 5 resoluções × dark/light, com fixtures e login via `auth_links` (ver plano), sem overflow horizontal nem erros de console.

## 5. Abordagens

1. **Colunas na tabela `evaluations` + um único `PATCH /evaluations/:id` (recomendada)**: menor número de endpoints, estado sempre consistente em uma única transação; UI chama o mesmo client para todas as ações. Trade-off: payload com campos opcionais e regra de consistência no servidor.
2. **Tabela separada de respostas/moderação**: mais histórico, porém complexidade desnecessária para um único parceiro responder e moderar; descartada.
3. **Endpoints separados por ação (`/response`, `/moderate`, `/feature`)**: mais explícitos, mas triplicam rotas/testes e clientes para o mesmo recurso; descartada nesta versão.

## 6. Riscos

- Mudança do formato de `GET /evaluations` (array → `{ evaluations, meta }`): nenhum consumidor web existe hoje; o único teste existente será atualizado. Consumidores externos hipotéticos devem ser avisados no changelog.
- Paginação por offset em grande volume: mitigada com teto de `pageIndex` (10.000) e `perPage` fixo; revisar índice/keyset se necessário.
- `evaluations.restaurantId`/`customerId` são nullable: linhas órfãs nunca aparecem no GET escopado e não são atualizáveis; `leftJoin` evita descartar avaliações sem usuário (nome cai para fallback).
- Sem pré-moderação: avaliações nascem publicadas; parceiro pode ocultar posteriormente.
- Seed atual sem avaliações e login dependente de e-mail: fixtures e autenticação de teste documentadas no plano.
- `PATCH` com lock por linha e migration com `ADD COLUMN` podem impactar concorrência/lock em tabelas grandes; aceitável no estágio atual, revisar em produção.

## 7. Critérios de aceite

- [ ] Migration aplicada (enum, colunas, CHECK) e schema atualizado.
- [ ] `GET /evaluations` retorna lista + meta com média numérica das publicadas, totais globais e contagem filtrada; projeção sem dados sensíveis.
- [ ] `PATCH /evaluations/:id` responde, modera e destaca com validações, precedência, transação/lock e escopo por restaurante.
- [ ] `POST /evaluations` com trim e limite de comentário.
- [ ] Página `/evaluations` funcional, responsiva, acessível, com estados, fallback/clamp de URL e ações.
- [ ] Testes API e Web verdes; typecheck/lint/build OK.
- [ ] Screenshots sem overflow nem erros.
