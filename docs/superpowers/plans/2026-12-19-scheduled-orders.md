# Agendamento de Pedidos — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir agendamento de pedidos pelo cliente para o mesmo dia, com capacidade por janela de 30 minutos configurável por restaurante, validação de funcionamento/antecedência e cancelamento pelo cliente enquanto o pedido estiver `pending`.

**Architecture:** Adicionar `scheduledAt` em `orders` e configurações em `restaurants`; validar agendamento no `createOrder` com lock de capacidade; expor disponibilidade pública por data; permitir cancelamento pelo cliente para pedidos agendados `pending`; integrar `scheduledAt` à lista de pedidos e ao perfil do restaurante. Capacidade por janela é garantida com lock do restaurante e recontagem na transação.

**Tech Stack:** ElysiaJS 0.7.29, Drizzle ORM 0.29, PostgreSQL, React 18, React Query 5, React Router 7, Vitest, Playwright MCP.

**Spec:** `docs/superpowers/specs/2026-12-19-scheduled-orders-design.md`

## Global Constraints

- Timezone canônico: helper único baseado em `TZ` (padrão `America/Sao_Paulo`); proibido usar `toISOString().slice(0,10)` ou getters UTC para data local.
- `SCHEDULING_WINDOW_MINUTES = 30`; `SCHEDULING_MIN_LEAD_MINUTES = 30`; janelas alinhadas a `openTime`; última janela pode ser parcial.
- Disponibilidade retorna apenas janelas com `end > now + 30 min`; `start`/`end` são ISO-8601 com offset do fuso canônico.
- Pedido agendado é criado como `pending`, com estoque decrementado na criação.
- Capacidade por janela: `booked` = pedidos não cancelados com `scheduledAt` na janela half-open `[start, end)`.
- `scheduledAt` nullable preserva pedidos existentes e fluxo imediato.
- Configuração por restaurante: `schedulingEnabled` default `false`, `schedulingCapacityPerWindow` default `5` (1–100).
- Erros: schema → 422 `{ code: 'VALIDATION' }`; negócio → 400 com código específico; capacidade → 409 `SCHEDULING_CAPACITY_REACHED`; auth → 401; papel → 403; recurso → 404.
- Cliente cancela apenas pedido agendado (`scheduledAt !== null`) e `pending` próprio; parceiro mantém permissão para `pending`/`processing`.
- Cancelamento não restaura estoque (consistente com comportamento atual).
- `dispatch`/`deliver` de pedido agendado antes de `scheduledAt` → 400 `SCHEDULED_NOT_DUE`; auto-print on approve suprimido para pedidos agendados.
- Desativar agendamento não cancela pedidos agendados já criados.

## Review Focus

- Timezone e data local (meia-noite, offset, comparação de “mesmo dia”).
- Corrida de capacidade (dois pedidos simultâneos na mesma janela).
- Janela parcial e limites exatos (`openTime`, `closeTime`, `now + 30min`).
- Cancelamento concorrente com aprovação (TOCTOU).
- Compatibilidade com pedidos existentes e fluxo imediato.
- Exposição pública do endpoint de disponibilidade (abuso/privacidade).

---

## Task 1: Migração e schema de agendamento

**Files:**
- Modify: `api/src/db/schema/orders.ts`
- Modify: `api/src/db/schema/restaurants.ts`
- Create: `api/drizzle/0010_*.sql`
- Modify: `api/drizzle/meta/*`
- Test: `api/test/db-integrity.test.ts`

- [ ] **Step 1:** Adicionar em `orders`: `scheduledAt: timestamp('scheduled_at', { withTimezone: true })` (nullable).
- [ ] **Step 2:** Adicionar em `restaurants`: `schedulingEnabled: boolean('scheduling_enabled').notNull().default(false)` e `schedulingCapacityPerWindow: integer('scheduling_capacity_per_window').notNull().default(5)`.
- [ ] **Step 3:** Adicionar índice em `orders` para `(restaurantId, scheduledAt)` e CHECK `scheduling_capacity_per_window BETWEEN 1 AND 100` (manual no SQL se drizzle-kit não suportar).
- [ ] **Step 4:** Rodar `cd api && bun --env-file=.env.local run generate`; revisar SQL (defaults, nullable, índice, CHECK); aplicar em dev (`bun run migrate`) e verificar teste DB.
- [ ] **Step 5:** Adicionar testes de integridade: colunas/defaults, índice, CHECK rejeita 0/101, pedidos existentes recebem `scheduledAt = null`, restaurantes existentes recebem defaults.
- [ ] **Step 6:** Typecheck (`bun run typecheck`).

## Task 2: API — disponibilidade de agendamento

**Files:**
- Create: `api/src/http/routes/get-scheduling-availability.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/scheduling-availability.test.ts`

**Interfaces:**
- Produces: `GET /restaurants/:restaurantId/scheduling-availability?date=YYYY-MM-DD` → `{ enabled, windows: [{ start, end, capacity, booked, available }] }` (`start`/`end` ISO-8601 com offset canônico).

- [ ] **Step 1:** Escrever testes: restaurante inexistente 404; desativado → `enabled:false, windows:[]`; manualmente fechado/dia fechado/sem horário → `enabled:true, windows:[]`; horário inválido (`close <= open`) → `[]`; data não hoje → `{ enabled: <real>, windows: [] }`; janelas alinhadas a `openTime`, última parcial; `booked` half-open; apenas janelas com `end > now + 30 min`; rate limit 429.
- [ ] **Step 2:** Implementar rota pública com query `date` (`t.String({ format: 'date' })`), validação de data, helper de timezone, geração de janelas, contagem de pedidos não cancelados por janela, rate limit, cache curto opcional.
- [ ] **Step 3:** Registrar rota em `app.ts`; rodar testes/typecheck.

## Task 3: API — criação de pedido com agendamento

**Files:**
- Modify: `api/src/http/routes/create-order.ts`
- Test: `api/test/create-order.test.ts`

**Interfaces:**
- Consumes: `schedulingEnabled`, `schedulingCapacityPerWindow`, `restaurantOpeningHours`, helper de timezone.
- Produces: body `scheduledAt?: string`; response `201 { orderId, scheduledAt }`; erros ...

- [ ] **Step 1:** Escrever testes para: pedido imediato inalterado (regressão); agendado válido (201, `scheduledAt`, estoque); data não hoje → 400; < 30 min → 400; desativado → 400; fechado/manualmente fechado → 400; fora do funcionamento → 400; janela inválida → 400; capacidade esgotada → 409 e rollback; corrida concorrente (um 201, um 409); ordem de validação.
- [ ] **Step 2:** Adicionar `scheduledAt` opcional ao body; implementar validações na ordem definida; lock do restaurante + recontagem de capacidade na transação; inserir `scheduledAt`; broadcast com `scheduledAt`.
- [ ] **Step 3:** Rodar testes/typecheck.

## Task 4: API — cancelamento pelo cliente e settings

**Files:**
- Modify: `api/src/http/routes/cancel-order.ts`
- Create: `api/src/http/routes/update-scheduling-settings.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/cancel-order.test.ts` (criar) e `api/test/scheduling-settings.test.ts` (criar)

**Interfaces:**
- Produces: `PATCH /managed-restaurant/scheduling` body `{ enabled?, capacityPerWindow? }` → 204; cancelamento com matriz de autorização.

- [ ] **Step 1:** Escrever testes: cliente cancela próprio pedido agendado `pending` → 204; não agendado → 400 `STATUS_NOT_VALID`; não próprio → 404; status não pending → 400; parceiro mantém permissão; broadcast; capacidade liberada; settings atualiza e valida; corpo vazio 400.
- [ ] **Step 2:** Implementar cancelamento com transição atômica e matriz de autorização; broadcast.
- [ ] **Step 3:** Implementar settings endpoint com validação parcial e papel admin/manager.
- [ ] **Step 4:** Registrar rota; rodar testes/typecheck.

## Task 5: API — `GET /orders` com `scheduledAt`, filtros e ordenação

**Files:**
- Modify: `api/src/http/routes/get-orders.ts`
- Modify: `api/src/http/routes/get-order-details.ts`
- Test: `api/test/get-orders.test.ts` (criar ou estender existente)

- [ ] **Step 1:** Adicionar `scheduledAt` ao select e tipo; adicionar filtros `scheduled`, `scheduledFrom`, `scheduledTo`; ordenação definida.
- [ ] **Step 2:** Atualizar detalhes para incluir `scheduledAt`.
- [ ] **Step 3:** Escrever testes de contrato/ordenação/filtros.
- [ ] **Step 4:** Rodar testes/typecheck.

## Task 6: Web — tipos/clientes e configuração do restaurante

**Files:**
- Modify: `web/src/api/get-orders.ts`
- Modify: `web/src/api/get-orders-details.ts`
- Create: `web/src/api/get-scheduling-availability.ts`
- Modify: `web/src/api/get-managed-restaurant.ts`
- Create: `web/src/api/update-scheduling-settings.ts`
- Modify: `web/src/components/store-profile-dialog.tsx`

- [ ] **Step 1:** Adicionar `scheduledAt` ao tipo `Order` e ao detalhe.
- [ ] **Step 2:** Adicionar cliente de disponibilidade e settings.
- [ ] **Step 3:** Adicionar campos de agendamento ao tipo do restaurante gerenciado.
- [ ] **Step 4:** Adicionar seção “Agendamento” no dialog de perfil (toggle + capacidade).
- [ ] **Step 5:** Typecheck + lint.

## Task 7: Web — lista de pedidos com agendados

**Files:**
- Modify: `web/src/pages/app/orders/orders.tsx`
- Modify: `web/src/pages/app/orders/order-table-filters.tsx`
- Modify: `web/src/pages/app/orders/order-table-row.tsx`
- Modify: `web/src/pages/app/orders/order-details.tsx`
- Modify: `web/src/components/order-receipt.tsx`

- [ ] **Step 1:** Exibir badge/horário agendado.
- [ ] **Step 2:** Adicionar filtro “Agendados/Imediatos/Todos” e agrupamento visual por data/horário na página atual.
- [ ] **Step 3:** Atualizar detalhe/recibo/toast para mostrar `scheduledAt`.
- [ ] **Step 4:** Typecheck + lint + build.

## Task 8: Testes Web

**Files:**
- Create: `web/src/pages/app/orders/orders-scheduling.spec.tsx`

- [ ] **Step 1:** Testes de badge, filtro, agrupamento, settings toggle/capacidade.
- [ ] **Step 2:** Rodar `npm test -- --run`.

## Task 9: Seed e validação visual

**Files:**
- Modify: `api/src/db/seed.ts`

- [ ] **Step 1:** Adicionar restaurante com agendamento ativado, horários de funcionamento e pedidos agendados.
- [ ] **Step 2:** Rodar seed em dev.
- [ ] **Step 3:** Playwright: lista com agendados, settings, 5 resoluções × dark/light, sem overflow/erros.

## Task 10: Commit final

```bash
git add api web docs
git commit -m "feat(scheduling): add customer order scheduling with capacity"
git push
```

---

## Review Focus tests to add

- Timezone: testes com relógio fixo em 23:30 e 00:30 local.
- Capacidade: dois pedidos simultâneos, um 201 e um 409; rollback de estoque.
- Janela parcial: último bloco menor que 30 min.
- Cancelamento concorrente: parceiro aprova enquanto cliente cancela.
- Compatibilidade: pedidos existentes `scheduledAt = null`.
- Disponibilidade pública: rate limit, `enabled`, formato ISO, data não hoje.