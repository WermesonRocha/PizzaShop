# Avaliações com Resposta — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — gestão de avaliações no painel do parceiro
- **Prioridade**: Média (item 9 do roadmap)

## 1. Objetivo

Permitir ao parceiro visualizar as avaliações recebidas, responder publicamente, moderar (ocultar/publicar) e destacar avaliações relevantes, em uma página dedicada do painel.

## 2. Contexto

- A tabela `evaluations` (`id`, `customerId` nullable, `restaurantId` nullable, `rate`, `comment`, `createdAt` nullable) existe desde a migration inicial (`0000`, com ajustes de FK em `0002`); a `0008` é a de cupons.
- `POST /evaluations` (cliente autenticado) cria avaliação com nota 1–5 e comentário opcional. `comment` é nullable e hoje sem limite de tamanho.
- `GET /evaluations?pageIndex=` (admin/manager) retorna um array paginado (10 por página) das avaliações do restaurante gerenciado, ordenado por `createdAt desc`; `pageIndex` usa `t.Numeric` (aceita fração).
- Não existe UI no painel para avaliações, nem campos de resposta, moderação ou destaque.
- `getManagedRestaurantId()` avalia `role` em `['admin', 'manager']` e lança `NotAManagerError` (HTTP 401) para os demais papéis.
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
- Testes API + Web e validação visual.

### Fora de escopo
- Exibição pública das avaliações no app do cliente.
- Respostas automáticas/sugestão por IA.
- Notificação ao cliente quando avaliado/respondido (item 12).
- Denúncias ou fluxo de aprovação prévia (pré-moderação).

## 4. Requisitos

### R1 — Dados
- Novos campos em `evaluations`:
  - `response`: texto nullable (resposta do parceiro).
  - `respondedAt`: timestamp nullable.
  - `status`: enum `evaluation_status` (`published` | `hidden`), default `published`, not null.
  - `featured`: boolean default `false`, not null.
  - `updatedAt`: timestamp default `now()`, not null.
- Migration `0009` adiciona enum e colunas com defaults seguros para registros existentes (`status = published`, `featured = false`; `updatedAt NOT NULL DEFAULT now()` preenche linhas existentes no PostgreSQL).
- Colunas já existentes (`customerId`, `restaurantId`, `createdAt`) permanecem como estão; não há backfill nem alteração de nulabilidade.

### R1.1 — Segurança de entrada e autorização

#### Códigos de erro
- Erros de **schema** (tipo, faixa, enum, formato de `id`/query/body) são validação do Elysia → **422** (`VALIDATION`), quando mapeados como em `register-restaurant.ts` ou pelo handler padrão.
- Erros de **regra de negócio** validados no handler (vazio, tamanho após trim, body sem campos, regra de destaque/ocultação) → **400** (`BAD_REQUEST`), usando `BadRequestError`.
- Autenticação/escopo: sem usuário → 401 (`UNAUTHORIZED`); papel fora de admin/manager → 401 (`NOT_A_MANAGER` via `getManagedRestaurantId`); recurso de outro restaurante/inexistente → 404 (`NOT_FOUND`).

#### `GET /evaluations`
- Query validada por Elysia `t`:
  - `pageIndex`: `t.Optional(t.Numeric({ minimum: 0, maximum: 10000 }))` (query string é convertida pelo `Numeric` do Elysia; `t.Integer` puro não converte string de query e rejeitaria `?pageIndex=2`). Default 0 no handler. Valores não numéricos, negativos ou acima do teto → 422. Valores fracionários (`1.5`) passam pelo schema e são rejeitados no handler com `BadRequestError` → 400 (`Number.isInteger`).
  - `status`: `t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')]))`; valor inválido → 422.
  - `perPage` fixo em 10 (não aceito pela query).
- Queries Drizzle parametrizadas; `getManagedRestaurantId()` para autorização/escopo.

#### `PATCH /evaluations/:id`
- `params.id`: `t.String({ minLength: 1, maxLength: 64 })` → violação resulta em 422.
- Corpo (todos opcionais no schema TypeBox):
  - `response`: `t.Optional(t.Union([t.String(), t.Null()]))` — sem `maxLength` no schema (para o limite ser avaliado **após** o trim no handler).
  - `status`: `t.Optional(t.Union([t.Literal('published'), t.Literal('hidden')]))`.
  - `featured`: `t.Optional(t.Boolean())`.
- Como `t.Object` com todos os campos opcionais aceita `{}` e campos desconhecidos são ignorados (ou preservados) pelo Elysia, o handler verifica se ao menos uma chave conhecida (`response`, `status`, `featured`) está presente (`!== undefined`); caso contrário rejeita com `BadRequestError` (400). `{ response: null }` é considerado presente.
- `response` é trimado no handler:
  - string vazia/só espaços → 400 (`BAD_REQUEST`);
  - comprimento > 500 caracteres **após o trim** → 400 (`BAD_REQUEST`);
  - `null` remove a resposta (`response = null`, `respondedAt = null`);
  - string não vazia define `response` e `respondedAt = now()`.
- Atualização sempre escopada ao `restaurantId` do usuário gerenciado (evita IDOR entre lojas); não encontrada → 404.
- Regras de consistência (com precedência explícita):
  - `resultingStatus = body.status ?? evaluation.status`;
  - `resultingFeatured = body.featured ?? evaluation.featured`;
  - se `body.status === 'hidden'` e `body.featured !== true`, então `resultingFeatured = false` (ocultar limpa destaque);
  - se `resultingFeatured === true` e `resultingStatus === 'hidden'`, retornar 400 (`BadRequestError`) — cobre `{ status: 'hidden', featured: true }` e destaque de avaliação já oculta.
- `respondedAt` só muda em alteração de `response`; moderação/destaque não o alteram.
- `updatedAt` é atualizado em qualquer alteração.
- Mensagens de erro sem detalhes internos.

#### `POST /evaluations`
- `comment` opcional (`t.Optional(t.String())`, sem `maxLength` no schema); no handler: trim, vazio/só espaços → `null` (não rejeita), > 1000 caracteres após trim → 400 (`BadRequestError`).
- Preservar criação 201, validação de `rate` 1–5 e papel `customer` (403 para não-cliente).

#### Saída
- Renderização via React (sem `dangerouslySetInnerHTML`); conteúdo do cliente e da resposta nunca é interpretado como HTML.
- `customerName` vem de `leftJoin(users)` (apenas nome, sem e-mail).

### R2 — API
- `GET /evaluations?pageIndex&status`:
  - Resposta: `{ evaluations, meta: { pageIndex, perPage, totalCount, totalEvaluations, averageRating, respondedCount } }`.
  - `evaluations[]`: todos os campos da avaliação (`id`, `customerId`, `restaurantId`, `rate`, `comment`, `createdAt`, `response`, `respondedAt`, `status`, `featured`, `updatedAt`) + `customerName` (string | null).
  - `perPage`: 10.
  - `totalCount`: total de avaliações respeitando o filtro `status` (usado na paginação).
  - `totalEvaluations`: total de avaliações do restaurante, independente do filtro `status` (card "Total").
  - `averageRating`: número (converter `avg(rate)` de string numérica do Postgres com `Number(...)`) das notas **publicadas** de todo o restaurante (independente do filtro `status`); 0 quando não há publicadas; não arredondar no servidor (o front formata 1 casa).
  - `respondedCount`: total de avaliações do restaurante com `response is not null`, independente do filtro `status` (card "Respondidas").
  - Ordenação: `featured desc, createdAt desc`.
- `PATCH /evaluations/:id`:
  - Retorna a avaliação atualizada completa (mesmo shape de item de `evaluations[]`, incluindo `customerName`), com `updatedAt`/`respondedAt` atualizados conforme a regra.
- Manter `POST /evaluations` e comportamento de criação.

### R3 — Web
- Página `/evaluations`, protegida por `RoleGuard allowed={['admin', 'manager']}`, com `<Helmet title="Avaliações" />`.
- Nav link "Avaliações" (ícone `Star`) no bloco admin/manager do header, com o mesmo tratamento responsivo (`hidden md:inline`, `shrink-0`, `aria-label`) dos demais links.
- Parsing dos search params da página (padrão de `orders.tsx`):
  - `page` 1-based: `z.coerce.number().int().min(1).catch(1).transform(page => page - 1)`; valores inválidos (`abc`, `0`, negativo, fração) caem para página 1 (índice 0).
  - `status`: restrito a `all | published | hidden`, com `.catch('all')`; valores inválidos caem para `all`.
  - Query key `['evaluations', pageIndex, status]`; `getEvaluations` recebe `status` apenas quando diferente de `all`.
  - Trocar o filtro de status reseta `page` para 1.
- Resumo no topo (valores globais do restaurante, independentes do filtro): média formatada em pt-BR com 1 casa (`4,5 / 5`), total (`meta.totalEvaluations`), respondidas (`meta.respondedCount`).
- Filtro por status (Todas / Publicadas / Ocultas) com paginação via search params, integrado ao componente `Pagination` usando `meta.totalCount` e `perPage: 10`.
- Lista de avaliações em cards (responsiva):
  - Nome do cliente (fallback "Cliente" quando `null`), data em pt-BR (via date-fns/pt-BR ou `Intl`; quando `createdAt` for `null`, exibir "—"), estrelas da nota (1–5, `aria-label`), comentário com `whitespace-pre-line break-words`, badges "Em destaque" e "Oculta" quando aplicável.
  - Resposta do parceiro exibida abaixo, com data; botão "Responder" ou "Editar resposta".
  - Ações: destacar/remover destaque, ocultar/publicar.
- Dialog de resposta com `Textarea` (maxLength 500 + contador), validação de não-vazio (trim), salvar, e ação "Remover resposta" quando já existe resposta (envia `response: null`).
- Client `updateEvaluation` remove apenas propriedades `undefined`, preservando `null` explicitamente.
- Ação de ocultar/publicar direta com feedback via toast (sem confirmação bloqueante); atualização otimista não é necessária — invalidar `['evaluations']`.
- Estados: loading (skeleton), erro com "Tentar novamente", vazio (mensagem específica quando há filtro).
- Acessibilidade: `aria-label` em estrelas e botões de ícone, labels no dialog.

### R4 — Testes e validação
- API (`api/test/evaluations.test.ts`):
  - listagem com meta/média/filtro/ordem/`totalEvaluations`/`respondedCount`; `averageRating` numérico; oculta não entra na média; 0 sem publicadas;
  - PATCH resposta (criar, editar, remover com `null` zerando `respondedAt`, vazia/só espaços → 400, >500 após trim → 400);
  - body `{}` → 400; campos desconhecidos ignorados; `status`/`featured` inválidos → 422; `id` >64 → 422;
  - moderação/destaque não alteram `respondedAt`; `updatedAt` muda;
  - `status: hidden` limpa `featured` quando `featured` não é `true`; `{ status: 'hidden', featured: true }` → 400; `{ featured: true }` em avaliação oculta → 400;
  - retorno do PATCH tem shape completo com `customerName`;
  - `pageIndex` negativo, não numérico ou >10000 → 422; `pageIndex` fracionário → 400; `status` inválido → 422;
  - escopo entre restaurantes (404), papéis não autorizados (401), manager de outra loja não altera (404);
  - POST comentário >1000 → 400, trim, vazio → `null`, 201 preservado.
- Web (`web/src/pages/app/evaluations/evaluations.spec.tsx`):
  - renderização com mocks e `QueryClientProvider` + `MemoryRouter`: título, cards (média/total/respondidas usando meta global), lista com nome/nota/comentário/resposta/badges;
  - envio de resposta chama `updateEvaluation` com `{ id, response }`; remover resposta chama `{ id, response: null }`; ocultar chama `{ id, status: 'hidden' }`; destacar chama `{ id, featured: true }`;
  - estados loading, erro, vazio, filtro sem resultados; fallback de `page`/`status` inválidos na URL.
- Verificação: `bun run typecheck`, `bun test --preload ./test/setup.ts` na API; `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test -- --run` no web.
- Validação visual com Playwright em 5 resoluções × dark/light, sem overflow horizontal nem erros de console.

## 5. Abordagens

1. **Colunas na tabela `evaluations` + um único `PATCH /evaluations/:id` (recomendada)**: menor número de endpoints, estado sempre consistente em uma única atualização; UI chama o mesmo client para todas as ações. Trade-off: payload com campos opcionais e regra de consistência no servidor.
2. **Tabela separada de respostas/moderação**: mais histórico, porém complexidade desnecessária para um único parceiro responder e moderar; descartada.
3. **Endpoints separados por ação (`/response`, `/moderate`, `/feature`)**: mais explícitos, mas triplicam rotas/testes e clientes para o mesmo recurso; descartada nesta versão.

## 6. Riscos

- Mudança do formato de `GET /evaluations` (array → `{ evaluations, meta }`): nenhum consumidor web existe hoje; o único teste existente será atualizado. Consumidores externos hipotéticos devem ser avisados no changelog.
- Paginação por offset em grande volume: mitigada com teto de `pageIndex` (10.000) e `perPage` fixo; revisar se necessário.
- `evaluations.restaurantId`/`customerId` são nullable: linhas órfãs nunca aparecem no GET escopado e não são atualizáveis; `leftJoin` evita descartar avaliações sem usuário (nome cai para fallback).
- Sem pré-moderação: avaliações nascem publicadas; parceiro pode ocultar posteriormente.

## 7. Critérios de aceite

- [ ] Migration aplicada e schema atualizado.
- [ ] `GET /evaluations` retorna lista + meta com média numérica das publicadas, totais globais e contagem filtrada.
- [ ] `PATCH /evaluations/:id` responde, modera e destaca com validações, precedência e escopo por restaurante.
- [ ] `POST /evaluations` com trim e limite de comentário.
- [ ] Página `/evaluations` funcional, responsiva, com estados, fallback de URL e ações.
- [ ] Testes API e Web verdes; typecheck/lint/build OK.
- [ ] Screenshots sem overflow nem erros.
