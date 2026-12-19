# Avaliações com Resposta — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — gestão de avaliações no painel do parceiro
- **Prioridade**: Média (item 9 do roadmap)

## 1. Objetivo

Permitir ao parceiro visualizar as avaliações recebidas, responder publicamente, moderar (ocultar/publicar) e destacar avaliações relevantes, em uma página dedicada do painel.

## 2. Contexto

- Existe a tabela `evaluations` (`id`, `customerId`, `restaurantId`, `rate`, `comment`, `createdAt`) e a migration `0008`.
- `POST /evaluations` (cliente autenticado) cria avaliação com nota 1–5 e comentário opcional.
- `GET /evaluations?pageIndex=` (admin/manager) retorna um array paginado (10 por página) das avaliações do restaurante gerenciado, ordenado por `createdAt desc`.
- Não existe UI no painel para avaliações, nem campos de resposta, moderação ou destaque.
- O app do cliente (leitura/exibição pública de avaliações) não faz parte deste repositório.

## 3. Escopo

### Em escopo
- Evoluir `evaluations`: resposta do parceiro, status de moderação e destaque.
- API:
  - `GET /evaluations` com `pageIndex`, filtro opcional `status`, nome do cliente e metadados (`meta` com total, página e média).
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
- Migration `0009` adiciona enum e colunas com defaults seguros para registros existentes (`status = published`, `featured = false`).

### R1.1 — Segurança de entrada e autorização
- `GET /evaluations`: `pageIndex` numérico ≥ 0 (default 0); `status` estrito (`published` | `hidden`, opcional); `perPage` fixo em 10. Queries Drizzle parametrizadas.
- `PATCH /evaluations/:id`:
  - `id` string com limite de tamanho (1–64) validado por schema.
  - Corpo com pelo menos um dos campos: `response` (string ≤ 500 ou `null`), `status` (`published` | `hidden`), `featured` (boolean). Campos desconhecidos rejeitados/ignorados pelo schema.
  - `response` é trimado; string vazia/só espaços → 400 (`BAD_REQUEST`); `null` remove a resposta.
  - Atualização sempre escopada ao `restaurantId` do usuário gerenciado (evita IDOR entre lojas); não encontrada → 404.
  - Apenas `admin`/`manager` via `getManagedRestaurantId()`; demais papéis → 401/403 conforme autenticação existente.
  - Mensagens de erro sem detalhes internos.
- `POST /evaluations`: comentário limitado a 1000 caracteres (trim, opcional) para consistência.
- Saída renderizada via React (sem `dangerouslySetInnerHTML`); conteúdo do cliente e da resposta nunca é interpretado como HTML.
- Regras de consistência:
  - Ocultar (`status = hidden`) remove o destaque (`featured = false`).
  - Destacar exige avaliação publicada (`featured = true` + `status = hidden` → 400).
  - `respondedAt` é preenchido ao definir resposta e zerado ao removê-la; alterações de moderação/destaque não o alteram.

### R2 — API
- `GET /evaluations?pageIndex&status`:
  - Resposta: `{ evaluations, meta: { pageIndex, perPage, totalCount, averageRating, respondedCount } }`.
  - `evaluations[]`: todos os campos da avaliação + `customerName` (join em `users`; nome apenas, sem e-mail).
  - `averageRating`: média das notas **publicadas** considerando todas as avaliações do restaurante (independente do filtro `status`; 0 quando não há publicadas).
  - `respondedCount`: total de avaliações do restaurante que possuem resposta (independente do filtro `status`, para os cards de resumo).
  - `totalCount`: total de avaliações respeitando o filtro `status` (usado na paginação).
  - Ordenação: `featured desc, createdAt desc`.
- `PATCH /evaluations/:id`:
  - Retorna a avaliação atualizada (com `customerName`).
- Manter `POST /evaluations` e comportamento de criação.

### R3 — Web
- Página `/evaluations`, protegida por `RoleGuard allowed={['admin', 'manager']}`.
- Nav link "Avaliações" (ícone `Star`) no bloco admin/manager do header, com o mesmo tratamento responsivo dos demais links.
- Resumo no topo: média das avaliações (ex.: `4,5 / 5`), total de avaliações, total de respondidas.
- Filtro por status (Todas / Publicadas / Ocultas) com paginação via search params (`page`, `status`), integrado ao componente `Pagination`.
- Lista de avaliações em cards (responsiva):
  - Nome do cliente (fallback "Cliente"), data em pt-BR, estrelas da nota (1–5), comentário (quebra de linha preservada), badge "Em destaque" e badge "Oculta" quando aplicável.
  - Resposta do parceiro exibida abaixo, com data; botão "Responder" ou "Editar resposta".
  - Ações: destacar/remover destaque, ocultar/publicar.
- Dialog de resposta com `Textarea` (máx. 500 caracteres, contador), validação de não-vazio, salvar, e ação "Remover resposta" quando já existe resposta.
- Ação de ocultar/publicar direta com feedback via toast (sem confirmação bloqueante); atualização otimista não é necessária — invalidar `['evaluations']`.
- Estados: loading (skeleton/spinner), erro com "Tentar novamente", vazio (mensagem específica quando há filtro).
- Acessibilidade: `aria-label` em estrelas e botões de ícone, labels no dialog.

### R4 — Testes e validação
- API (`api/test/evaluations.test.ts`): listagem com meta/média/filtro/ordem, PATCH resposta (criar, editar, remover, vazia → 400), moderação (ocultar limpa destaque), destaque em oculta → 400, escopo entre restaurantes (404), papéis não autorizados, validação de body/id.
- Web (`web/src/pages/app/evaluations/evaluations.spec.tsx`): renderização com mocks, estados loading/erro/vazio, envio de resposta, ações de moderação/destaque.
- Verificação: `bun run typecheck`, `bun test --preload ./test/setup.ts` na API; `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm test -- --run` no web.
- Validação visual com Playwright em 5 resoluções × dark/light, sem overflow horizontal nem erros de console.

## 5. Abordagens

1. **Colunas na tabela `evaluations` + um único `PATCH /evaluations/:id` (recomendada)**: menor número de endpoints, estado sempre consistente em uma transação/update só; UI chama o mesmo client para todas as ações. Trade-off: payload com campos opcionais e regra de consistência no servidor.
2. **Tabela separada de respostas/moderação**: mais histórico, porém complexidade desnecessária para um único parceiro responder e moderar; descartada.
3. **Endpoints separados por ação (`/response`, `/moderate`, `/feature`)**: mais explícitos, mas triplicam rotas/testes e clientes para o mesmo recurso; descartada nesta versão.

## 6. Riscos

- Mudança do formato de `GET /evaluations` (array → `{ evaluations, meta }`): nenhum consumidor web existe hoje; o único teste existente será atualizado. Consumidores externos hipotéticos devem ser avisados no changelog.
- Paginação por offset em grande volume: aceitável no estágio atual (10 itens/página); revisar se necessário.
- Sem pré-moderação: avaliações nascem publicadas; parceiro pode ocultar posteriormente.

## 7. Critérios de aceite

- [ ] Migration aplicada e schema atualizado.
- [ ] `GET /evaluations` retorna lista + meta com média das publicadas.
- [ ] `PATCH /evaluations/:id` responde, modera e destaca com validações e escopo por restaurante.
- [ ] Página `/evaluations` funcional, responsiva, com estados e ações.
- [ ] Testes API e Web verdes; typecheck/lint/build OK.
- [ ] Screenshots sem overflow nem erros.
