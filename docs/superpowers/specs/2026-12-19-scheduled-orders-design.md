# Agendamento de Pedidos — Especificação Técnica

- **Data**: 2026-12-19
- **Status**: Executado (2026-12-19; commits da67e89..a0eaa14; API 186 testes, Web 44 testes)
- **Escopo**: API (`api/`) + painel do parceiro (`web/`) — agendamento de pedidos pelo cliente, com capacidade por janela e configuração por restaurante
- **Prioridade**: Média (item 10 do roadmap)

## 1. Objetivo

Permitir que o cliente escolha um horário futuro para entrega/retirada no checkout, dentro do funcionamento do restaurante e com capacidade limitada por janela de 30 minutos, enquanto o pedido é criado imediatamente como `pending` para o parceiro aceitar ou cancelar. O parceiro pode ativar/desativar a funcionalidade e configurar a capacidade por janela; pedidos agendados aparecem integrados à lista de pedidos do painel.

O aplicativo do cliente (checkout, histórico e cancelamento) não faz parte deste repositório; esta spec define o **contrato da API** para esse cliente e a UI/configuração do painel do parceiro. O painel do parceiro não terá checkout.

## 2. Contexto

- `orders` hoje tem apenas `createdAt`; não há conceito de horário agendado.
- `createOrder` cria o pedido para “agora”, valida horário de funcionamento (manual + por dia) e decrementa estoque na transação.
- `restaurantOpeningHours` define `dayOfWeek`, `openTime`, `closeTime`, `closed`.
- `restaurants` já tem flags operacionais (`isManuallyClosed`, `autoPrintOnApprove`).
- `cancelOrder` é restrito a admin/manager e permite cancelar `pending`/`processing`.
- `getOrders` retorna `orderId`, `createdAt`, `status`, `customerName`, `total`; ordena `pending` primeiro e depois por `createdAt desc`.
- O painel não tem agenda/calendário; notificações em tempo real (item 3) já existem e podem ser reutilizadas.
- A funcionalidade deve ser **configurável por restaurante**; quando desativada, o checkout se comporta como hoje (apenas pedidos imediatos).

## 3. Escopo

### Em escopo

- Dados: `scheduledAt` em `orders`; flags/configurações de agendamento em `restaurants`.
- API:
  - criação de pedido com `scheduledAt` opcional e validações (mesmo dia, antecedência mínima, funcionamento, capacidade);
  - endpoint público de disponibilidade por data (janelas de 30 minutos com capacidade restante);
  - configuração de agendamento por restaurante (ativar/desativar + capacidade por janela);
  - cancelamento pelo cliente de pedido agendado ainda `pending`;
  - `scheduledAt` no contrato de `GET /orders`, detalhes, broadcast e (opcionalmente) CSV/receipt.
- Web (painel do parceiro):
  - lista de pedidos: exibir horário agendado, filtrar por agendados e agrupar por data/horário dentro da página atual;
  - configuração de agendamento no perfil/settings do restaurante.
- Testes API + Web e validação visual.

### Fora de escopo

- Agendamento para dias futuros (apenas mesmo dia).
- Reagendamento pelo cliente (pode cancelar e criar novo pedido).
- Limite global por restaurante além da capacidade por janela.
- Integração com calendário externo (Google/Outlook).
- App do cliente/checkout (fora deste repositório; apenas contrato da API).
- Notificações push/e-mail específicas de agendamento (item 12 pode cobrir depois; broadcast existente é reutilizado).

## 4. Requisitos

### R1 — Dados e timezone

- Timezone canônico: usar o fuso IANA configurado em `TZ` (padrão `America/Sao_Paulo`), com helper único de conversão para minutos locais. **Todas** as operações (disponibilidade, criação, bucketing de capacidade, “mesmo dia”) usam esse helper. Proibido usar `toISOString().slice(0,10)` ou getters UTC para data local.
- Armazenamento recomendado: `timestamptz` para `scheduledAt` (e, se necessário, migrar `createdAt`/`updatedAt` no futuro; nesta versão manter `timestamp` existente e documentar a dependência de sessão). Se mantiver `timestamp without time zone`, definir disciplina de sessão TZ nos testes e no servidor.
- `orders`:
  - `scheduledAt: timestamp('scheduled_at', { withTimezone: true })` (nullable). `null` = pedido imediato.
- `restaurants`:
  - `schedulingEnabled: boolean('scheduling_enabled').notNull().default(false)`.
  - `schedulingCapacityPerWindow: integer('scheduling_capacity_per_window').notNull().default(5)`.
- Constantes no código (não configuráveis nesta versão):
  - `SCHEDULING_WINDOW_MINUTES = 30`.
  - `SCHEDULING_MIN_LEAD_MINUTES = 30`.
- Migration `0010` adiciona colunas com defaults seguros (restaurantes existentes ficam com agendamento desativado e capacidade padrão; pedidos existentes `scheduledAt = null`).
- Índice recomendado: `(restaurant_id, scheduled_at)` para disponibilidade/capacidade.
- Constraint recomendada: `CHECK (scheduling_capacity_per_window BETWEEN 1 AND 100)`.
- `scheduledAt` não altera `createdAt` (momento da criação do pedido).

### R1.1 — Segurança de entrada e autorização

#### Códigos de erro

- Erros de schema Elysia/Typebox → **422** `{ code: 'VALIDATION' }` (garantir handler de validação nas rotas novas e existentes).
- Regras de negócio → **400** `{ code: 'BAD_REQUEST' | código específico, message }`.
- Capacidade esgotada → **409** `{ code: 'SCHEDULING_CAPACITY_REACHED', message }` (via `ConflictError` ou `set.status = 409` inline).
- Autenticação/escopo → **401** (`UNAUTHORIZED`/`NOT_A_MANAGER`).
- Recurso inexistente/de outro tenant → **404** (`NOT_FOUND`).
- Papel não autorizado em rota de parceiro → **403** `FORBIDDEN` quando o usuário está autenticado mas não é admin/manager (consistente com `requireRole`).

#### `GET /restaurants/:restaurantId/scheduling-availability`

- Query:
  - `date`: `t.String({ format: 'date' })` (YYYY-MM-DD). Data inválida → 422. Data válida mas diferente de hoje → `{ enabled: <schedulingEnabled real>, windows: [] }` (sem erro).
- Público (sem autenticação), pois o cliente precisa consultar antes de comprar.
- Resposta: `{ enabled: boolean, windows: Array<{ start: string; end: string; capacity: number; booked: number; available: number }> }`.
- Regras:
  - restaurante inexistente → 404;
  - `schedulingEnabled = false` → `enabled: false`, `windows: []`;
  - `isManuallyClosed = true` ou dia marcado como `closed` ou sem horário cadastrado → `enabled: true`, `windows: []`;
  - janelas alinhadas a `openTime`: primeira janela começa em `openTime`, depois +30 min, enquanto `start < closeTime`; `end = min(start + 30min, closeTime)` (última janela pode ser parcial);
- `booked` = pedidos não cancelados (`status != 'canceled'`) com `scheduledAt` na janela **half-open** `[start, end)` (um pedido em `end` pertence à próxima janela, se existir);
  - disponibilidade retorna apenas janelas com `end > now + 30 min` (janelas cujo fim ainda permite um horário válido); janelas totalmente no passado são omitidas;
  - `start` e `end` são ISO-8601 com offset do fuso canônico (ex.: `2026-...-03:00`), no mesmo formato de `scheduledAt`."
  - se `closeTime <= openTime` (horário inválido/sobreposto) → `windows: []`.
- Rate limiting por IP/restaurante/data (in-memory, conforme padrão do projeto) e cache curto (15–60s) recomendados; 429 retorna `{ code: 'TOO_MANY_REQUESTS' }`.
- CORS consistente com o restante da API.

#### `POST /restaurants/:restaurantId/orders`

- Body ganha campo opcional:
  - `scheduledAt: t.Optional(t.String({ format: 'date-time' }))` (ISO-8601 com offset explícito).
- Se `scheduledAt` ausente → fluxo atual (pedido imediato), sem alteração.
- Se presente, validar **nesta ordem**:
  1. schema inválido (formato) → 422 `VALIDATION`;
  2. usuário não autenticado → 401 `UNAUTHORIZED`;
  3. usuário não é customer → 403 `FORBIDDEN`;
  4. restaurante inexistente → 404 `NOT_FOUND`;
  5. data não é hoje (fuso canônico) → 400 `SCHEDULED_DATE_NOT_TODAY`;
  6. `scheduledAt < now + 30 min` → 400 `SCHEDULED_TOO_SOON`;
  7. `schedulingEnabled = false` → 400 `SCHEDULING_DISABLED`;
  8. funcionamento: `isManuallyClosed` ou dia `closed` ou sem horário → 400 `RESTAURANT_CLOSED`;
  9. `scheduledAt` fora de `[openTime, closeTime)` do dia → 400 `RESTAURANT_CLOSED`;
  10. `scheduledAt` não pertence a uma janela válida (sem janela com `start <= scheduledAt < end`) → 400 `RESTAURANT_CLOSED`;
  11. capacidade da janela esgotada → 409 `SCHEDULING_CAPACITY_REACHED`;
  12. produtos/estoque inválidos → 400 (mensagens existentes).
- Capacidade e estoque são verificados dentro de transação com lock do restaurante (`SELECT ... FOR UPDATE`) ou advisory lock por `(restaurantId, windowStart)`; recontar pedidos não cancelados da janela antes de inserir. Se estoque falhar, rollback completo (sem pedido, itens, decremento ou consumo de capacidade).
- `POST /restaurants/:restaurantId/orders` retorna `201 { orderId: string, scheduledAt: string | null }`, para que o cliente possa cancelar/referenciar o pedido. Histórico/listagem de pedidos do cliente fica fora do escopo deste repositório (app do cliente).
- Broadcast `order.created` inclui `scheduledAt`.

#### `PATCH /orders/:id/cancel`

- Matriz de autorização:
  - não autenticado → 401 `UNAUTHORIZED`;
  - admin/manager do restaurante do pedido → pode cancelar `pending`/`processing`;
  - customer dono do pedido → pode cancelar apenas se `status = pending` e `scheduledAt !== null`;
  - kitchen/delivery → 403 `FORBIDDEN`;
  - pedido inexistente ou de outro tenant/cliente → 404 `NOT_FOUND` (não vazar existência).
- Precedência de erro: autenticação (401) → papel (403) → existência/posse (404) → elegibilidade (400 `STATUS_NOT_VALID`).
- Cancelamento do cliente por status não elegível (pedido imediato, já `processing`/`delivering`/`delivered`/`canceled`) → 400 `STATUS_NOT_VALID`, mesmo que o pedido seja do próprio cliente.
- Transição atômica: `UPDATE orders SET status='canceled' WHERE id=? AND (restaurantId=? OR customerId=?) AND status='pending' AND (scheduledAt IS NOT NULL OR role in staff)`; verificar linhas afetadas. Se 0 linhas → 400 `STATUS_NOT_VALID` (já não está `pending`) ou 404.
- Cancelamento libera capacidade da janela (pedido deixa de contar em `booked`).
- Broadcast `order.updated` com `{ orderId, status: 'canceled' }`.
- Regra de tempo: cliente pode cancelar enquanto `status = pending`, mesmo após `scheduledAt` ter passado (o parceiro pode ter não agido); se o parceiro já aprovou (`processing`), não cancela.

#### `PATCH /managed-restaurant/scheduling`

- Admin/manager autenticado.
- Body (PATCH parcial, ao menos um campo):
  - `enabled: t.Optional(t.Boolean())`;
  - `capacityPerWindow: t.Optional(t.Integer({ minimum: 1, maximum: 100 }))`.
- Corpo vazio → 400 `BAD_REQUEST`.
- Atualiza apenas campos enviados; `updatedAt = now()`.
- Retornar 204.
- Reduzir capacidade não afeta pedidos já agendados; apenas novas criações são bloqueadas se a janela estiver cheia.

#### `GET /orders` e detalhes

- Resposta de item ganha `scheduledAt: string | null` (ISO-8601 com offset).
- `GET /orders` ganha query opcional:
  - `scheduled: t.Optional(t.Union([t.Literal('scheduled'), t.Literal('immediate')]))` (filtro por agendados/imediatos).
  - `scheduledFrom`/`scheduledTo`: `t.Optional(t.String({ format: 'date-time' }))` para filtrar por `scheduledAt`.
- Ordenação:
  - `pending` primeiro;
  - dentro de `pending`: agendados por `scheduledAt asc`, depois imediatos por `createdAt desc`;
  - demais status mantêm a ordenação existente por status (`processing`, `delivering`, `delivered`, `canceled`) e depois `createdAt desc`;
  - usar `NULLS LAST`/`FIRST` explicitamente.
- `GET /orders/:id` (detalhes) também retorna `scheduledAt`.
- `OrderReceipt`, CSV export e toast `order.created` devem incluir `scheduledAt` quando presente. CSV sempre inclui a coluna `scheduledAt` (vazia para pedidos imediatos).

### R2 — Web (painel do parceiro)

- **Lista de pedidos (`/orders`)**:
  - exibir badge “Agendado” e horário quando `scheduledAt` presente;
  - filtro “Agendados/Imediatos/Todos” (URL + estado);
  - agrupamento visual por data/horário **dentro da página atual** (com rótulo claro de que é visual, não paginação por grupo);
  - `scheduledAt` no tipo `Order` e no detalhe.
  - Formatação no painel usa o fuso do navegador do parceiro; assume-se que o navegador está no mesmo fuso do restaurante (limitação documentada).
- **Configuração do restaurante**:
  - Seção “Agendamento” em perfil/settings (onde já existe `autoPrintOnApprove`): toggle + capacidade por janela.
  - Invalidar cache do restaurante gerenciado após update.
- **Acessibilidade e estados**: loading/erro/vazio, sem overflow horizontal.
- Nenhuma rota nova; reutiliza `/orders` e o dialog de perfil existente.

### R3 — Testes e validação

- API:
  - disponibilidade: janelas alinhadas a `openTime`, última janela parcial, `booked`/`available`, restaurante fechado/manualmente fechado/sem horário/horário inválido, desativado, inexistente, data não hoje, rate limit;
  - criação imediata inalterada (regressão);
  - criação agendada válida (201, `scheduledAt` salvo, estoque decrementado, broadcast com `scheduledAt`);
  - validações na ordem definida (formato, data, antecedência, enabled, funcionamento, janela, capacidade, produtos/estoque);
  - limites de antecedência inclusivos/exclusivos e horário de fechamento;
  - capacidade esgotada → 409 e rollback completo (sem pedido, itens, decremento);
  - corrida concorrente de capacidade (um 201, um 409);
  - cancelamento pelo cliente: permitido apenas para pedido agendado `pending` próprio; 404 para estrangeiro/inexistente; 403 para outros papéis/status; parceiro mantém permissão; broadcast enviado; capacidade liberada;
  - cancelamento não restaura estoque (consistente com comportamento atual; teste explícito);
  - configuração: atualiza flags/capacidade; validação 1–100; corpo vazio 400; papel não autorizado;
  - `GET /orders`: `scheduledAt` presente, filtros `scheduled`/`scheduledFrom`/`scheduledTo`, ordenação.
- Web:
  - lista: badge/horário, filtro agendados, agrupamento visual;
  - settings: toggle/capacidade;
  - estados de erro.
- Verificação: typecheck, lint, build, testes API/Web.
- Validação visual Playwright: lista com pedidos agendados, settings, 5 resoluções × dark/light, sem overflow nem erros de console.

## 5. Abordagens consideradas

1. **Agendamento integrado ao pedido** — mais simples, mas UX de capacidade pior (erros após submit).
2. **Slots de capacidade com disponibilidade (escolhida)** — endpoint de disponibilidade + validação; melhor UX e aderência ao limite.
3. **Agenda operacional separada** — complexidade desnecessária para o escopo atual.

## 6. Riscos e decisões operacionais

- **Fuso horário**: usar helper canônico; testes com relógio fixo em torno da meia-noite local.
- **Corrida de capacidade**: lock do restaurante/advisory lock + recontagem na transação.
- **Estoque**: pedido agendado reserva estoque imediatamente; cancelamento (cliente ou parceiro) **não** restaura estoque, mantendo o comportamento atual. Capacidade é liberada no cancelamento.
- **Horários noturnos/inválidos**: se `closeTime <= openTime`, disponibilidade retorna `[]` e criação retorna `RESTAURANT_CLOSED`.
- **Fechamento manual após agendamento**: pedidos agendados já criados permanecem `pending`; disponibilidade fica vazia; parceiro pode cancelá-los. Não há cancelamento automático.
- **Desativar agendamento**: pedidos agendados já criados permanecem `pending`, visíveis e canceláveis pelo parceiro; apenas novas criações/agendamentos são bloqueados.
- **Aprovação antes do horário**: o parceiro pode aprovar a qualquer momento; `dispatch`/`deliver` de pedido agendado antes de `scheduledAt` é bloqueado com `SCHEDULED_NOT_DUE` (400). Auto-print on approve é suprimido para pedidos agendados (impressão manual).
- **Compatibilidade de fuso no fluxo imediato**: o caminho de pedido imediato mantém a validação de horário com `Date` local do servidor (`now.getDay/getHours`) por compatibilidade/regressão; apenas o fluxo agendado e a disponibilidade usam o helper canônico de `TZ`. Desvio documentado; pode ser alinhado em versão futura.
- **Métricas**: relatórios continuam usando `createdAt` (momento da criação), incluindo pedidos agendados; estado cancelado pode alterar totais conforme consultas existentes.

## 7. Critérios de aceite

- [ ] Migration 0010 aplicada e schema atualizado.
- [ ] Pedido imediato continua funcionando (regressão).
- [ ] Pedido agendado válido é criado como `pending` com `scheduledAt`, estoque decrementado e broadcast enviado.
- [ ] Validações de data, antecedência, funcionamento, janela e capacidade retornam erros corretos.
- [ ] Endpoint de disponibilidade retorna janelas, capacidade restante e `enabled`.
- [ ] Cliente cancela apenas pedido agendado próprio e `pending`.
- [ ] Parceiro ativa/desativa e configura capacidade.
- [ ] `GET /orders` inclui `scheduledAt`, filtros e ordenação adequados.
- [ ] Painel exibe horário agendado, filtro e agrupamento visual.
- [ ] Testes API e Web verdes; typecheck/lint/build OK.
- [ ] Validação visual sem overflow nem erros.
- [ ] Spec atualizada para “Executado” e roadmap atualizado após implementação.
","path":"/home/wermeson/Documentos/projects/PizzaShop/docs/superpowers/specs/2026-12-19-scheduled-orders-design.md")