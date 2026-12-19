# Rastreamento de Entrega — Especificação Técnica

- **Data**: 2026-12-19
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: API (`api/`) + painel do parceiro (`web/`) — rastreamento de pedidos em entrega
- **Prioridade**: Média (item 11 do roadmap)

## 1. Objetivo

Permitir que o parceiro acompanhe, no painel, a posição do entregador e o ETA de pedidos em entrega, com histórico de trajeto, usando serviços gratuitos de mapa/rota. O restaurante pode ativar/desativar o rastreamento a qualquer momento no perfil. O envio da localização do entregador ocorre por contrato da API (app do entregador fora deste repositório).

## 2. Contexto

- Existe papel `delivery` e fluxo de status `processing` → `delivering` → `delivered`.
- `orders` não tem endereço/coordenadas do cliente nem posição do entregador.
- `events.ts` fornece SSE in-memory por restaurante (`broadcast`), já usado para `order.created`/`order.updated`.
- `restaurants` já tem flags operacionais (`isManuallyClosed`, `autoPrintOnApprove`, `schedulingEnabled`, `schedulingCapacityPerWindow`).
- O painel do parceiro é a UI de rastreamento; o app do cliente/entregador está fora deste repositório.
- Geocoding/rota usarão serviços gratuitos (Nominatim + OSRM) para evitar custo; Google Maps não será usado.

## 3. Escopo

### Em escopo

- Dados: endereço/coordenadas do cliente em `orders`; flag `trackingEnabled` em `restaurants`; histórico de localização do entregador.
- API:
  - atualização de localização pelo entregador;
  - consulta de rastreamento por pedido;
  - configuração de rastreamento por restaurante;
  - geocoding best-effort de endereço do cliente;
  - ETA por rota/distância.
- Web (painel do parceiro):
  - mapa com posição atual, trajeto e ETA para pedidos `delivering`;
  - toggle de rastreamento no perfil do restaurante.
- Testes API + Web e validação visual.

### Fora de escopo

- App do entregador e app do cliente (fora deste repositório; apenas contrato da API).
- Mapa interativo avançado (camadas de trânsito, reroteamento).
- Histórico de trajeto além da entrega atual.
- Notificações push/e-mail específicas de rastreamento (item 12).

## 4. Requisitos

### R1 — Dados

- `orders`:
  - `deliveryAddress: text('delivery_address')` (nullable).
  - `deliveryLatitude: doublePrecision('delivery_latitude')` (nullable).
  - `deliveryLongitude: doublePrecision('delivery_longitude')` (nullable).
  - `assignedDeliveryPersonId: text('assigned_delivery_person_id')` (nullable, FK users).
- `restaurants`:
  - `trackingEnabled: boolean('tracking_enabled').notNull().default(false)`.
- Nova tabela `delivery_locations`:
  - `id`, `orderId` (FK orders, cascade), `latitude`, `longitude`, `accuracy`, `recordedAt` (default now).
  - índice `(orderId, recordedAt)`.
- Migration `0011` adiciona colunas/tabela com defaults seguros.
- Retenção: pontos são removidos quando o pedido vira `delivered`/`canceled` (ou após 24h), para não acumular histórico.
- `trackingEnabled` default `false`: parceiro habilita explicitamente.

### R1.1 — Segurança de entrada e autorização

#### Códigos de erro

- Erros de schema → **422** `{ code: 'VALIDATION' }`.
- Regras de negócio → **400** `{ code: 'BAD_REQUEST' | código específico, message }`.
- Autenticação/escopo → **401** (`UNAUTHORIZED`/`NOT_A_MANAGER`).
- Papel não autorizado → **403** `FORBIDDEN`.
- Recurso inexistente/de outro tenant → **404** `NOT_FOUND`.
- Rastreamento desativado → **403** `TRACKING_DISABLED`.

#### `POST /orders/:id/location`

- Papel `delivery`, `admin` ou `manager` (mesmo restaurante do pedido).
- Body:
  - `latitude: t.Number({ minimum: -90, maximum: 90 })`;
  - `longitude: t.Number({ minimum: -180, maximum: 180 })`;
  - `accuracy: t.Optional(t.Number({ minimum: 0 }))`.
- Regras:
  1. pedido inexistente ou de outro restaurante → 404;
  2. papel não autorizado → 403;
  3. `trackingEnabled = false` → 403 `TRACKING_DISABLED`;
  4. status diferente de `delivering` → 400 `ORDER_NOT_DELIVERING`;
  5. se `assignedDeliveryPersonId` estiver definido e não for o usuário → 403 `FORBIDDEN`;
  6. inserir ponto e atualizar “última posição” (último ponto por `recordedAt`).
- Broadcast SSE `order.location` com `{ orderId, latitude, longitude, accuracy, recordedAt }`.
- Rate limit por usuário/pedido (ex.: 1 ponto a cada 5s) para evitar spam.

#### `GET /orders/:id/tracking`

- Parceiro autenticado (admin/manager/kitchen/delivery) do mesmo restaurante.
- Retorna:
  - `orderId`, `status`;
  - `trackingEnabled`;
  - `deliveryLocation: { latitude, longitude, accuracy, recordedAt } | null`;
  - `customerLocation: { latitude, longitude } | null`;
  - `trajectory: Array<{ latitude, longitude, recordedAt }>` (ordenado por `recordedAt asc`);
  - `etaMinutes: number | null` (estimativa por rota/distância; `null` se coordenadas ausentes).
- Se rastreamento desativado → `trackingEnabled: false`, `deliveryLocation: null`, `trajectory: []`, `etaMinutes: null`.

#### Geocoding

- No `createOrder`, se `deliveryAddress` for enviado, tentar geocoding best-effort (Nominatim) com timeout curto.
- Se sucesso, salvar `deliveryLatitude`/`deliveryLongitude`.
- Se falhar, salvar endereço e deixar coordenadas `null`; tentar novamente na primeira consulta de tracking.
- Cache de geocoding por endereço para reduzir chamadas.

#### ETA

- Usar distância em linha reta (Haversine) como fallback, com velocidade média configurável (ex.: 20 km/h).
- Se um serviço gratuito de rota (OSRM) estiver disponível/configurado, usar duração da rota.
- Se coordenadas ausentes → `etaMinutes = null`.

#### `PATCH /managed-restaurant/tracking`

- Admin/manager autenticado.
- Body: `{ enabled: boolean }`.
- Atualiza `trackingEnabled`; retorna 204.

### R2 — Web (painel do parceiro)

- **Lista de pedidos (`/orders`)**:
  - para pedidos `delivering`, exibir botão “Rastrear”.
- **Dialog de rastreamento**:
  - mapa (Leaflet + OpenStreetMap) com marcador do entregador, marcador do cliente (se coordenadas) e polyline da trajetória;
  - ETA e última atualização;
  - atualização em tempo real via SSE (`order.location`);
  - estado vazio/erro (sem coordenadas, rastreamento desativado, falha de mapa).
- **Perfil do restaurante**:
  - seção “Rastreamento de entrega” com toggle `trackingEnabled`.
- **Dependências web**: adicionar `leaflet` e `react-leaflet` (ou equivalente gratuito).
- Acessibilidade e responsividade: mapa com altura fixa, controles acessíveis, sem overflow horizontal.

### R3 — Testes e validação

- API:
  - location update: sucesso, papel não autorizado, pedido de outro tenant, status inválido, rastreamento desativado, entregador não atribuído;
  - tracking: resposta completa, desativado, sem coordenadas, ETA null;
  - geocoding best-effort e cache;
  - settings: toggle.
- Web:
  - dialog renderiza marcadores/trajeto/ETA com mocks;
  - toggle de settings.
- Validação visual Playwright: mapa em 5 resoluções × dark/light, sem overflow nem erros de console.

## 5. Abordagens consideradas

1. **Apenas última posição + polling** — mais simples, mas menos “Uber-like”.
2. **Tempo real + histórico de trajeto (escolhida)** — SSE + tabela de pontos + ETA.
3. **Serviço completo de mapas** — custo/complexidade excessivos para o escopo atual.

## 6. Riscos

- **Privacidade**: localização apenas durante `delivering`; limpar pontos ao finalizar/cancelar.
- **Bateria/dados do entregador**: frequência de 15s; app do entregador fora deste repo.
- **Serviços gratuitos**: Nominatim/OSRM têm limites e SLA; fallback para Haversine.
- **Endereço ausente**: se geocoding falhar, rastreamento mostra apenas posição do entregador, sem ETA/rota.
- **Multi-instância**: SSE in-memory não escala; limitação já documentada no projeto.

## 7. Critérios de aceite

- [ ] Migration 0011 aplicada e schema atualizado.
- [ ] Entregador envia localização e painel atualiza em tempo real.
- [ ] Trajetória e ETA exibidos quando coordenadas existem.
- [ ] Rastreamento ativável/desativável por restaurante.
- [ ] Testes API e Web verdes; typecheck/lint/build OK.
- [ ] Validação visual sem overflow nem erros.
- [ ] Spec atualizada para “Executado” e roadmap atualizado após implementação.
","path":"/home/wermeson/Documentos/projects/PizzaShop/docs/superpowers/specs/2026-12-19-delivery-tracking-design.md")