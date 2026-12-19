# Rastreamento de Entrega — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir rastreamento de pedidos em entrega no painel do parceiro, com histórico de trajeto, ETA e configuração por restaurante, usando serviços gratuitos (Nominatim/OSRM/Leaflet).

**Architecture:** Adicionar endereço/coordenadas do cliente e histórico de localização; expor endpoints de atualização/consulta de tracking e configuração; geocodificar endereço best-effort; exibir mapa no painel com atualização via SSE. Rastreamento é ativado explicitamente por restaurante.

**Tech Stack:** ElysiaJS 0.7.29, Drizzle ORM 0.29, PostgreSQL, React 18, React Query 5, React Router 7, Vitest, Playwright MCP, Leaflet + react-leaflet.

**Spec:** `docs/superpowers/specs/2026-12-19-delivery-tracking-design.md`

## Global Constraints

- Stack gratuita: Nominatim (geocoding) + OSRM (rota/ETA) + Leaflet/OpenStreetMap (mapa). Sem Google Maps.
- `trackingEnabled` default `false`; configurável por restaurante via `PATCH /managed-restaurant/tracking`.
- Localização apenas durante `delivering`; pontos removidos ao finalizar/cancelar (ou após 24h).
- Frequência recomendada de envio: 15s; retenção de histórico limitada à entrega atual.
- Endereço do cliente capturado como texto; API geocodifica best-effort para lat/lng.
- ETA por rota quando possível; fallback Haversine com velocidade média 20 km/h.
- Erros: schema → 422 `{ code: 'VALIDATION' }`; negócio → 400 com código específico; auth → 401; papel → 403; recurso → 404.
- Rastreamento desativado → 403 `TRACKING_DISABLED`.
- Geocoding/OSRM são best-effort e não bloqueiam criação do pedido.

## Review Focus

- Privacidade de localização (apenas durante `delivering`, limpeza ao finalizar).
- Abuso do endpoint público/privado de localização (rate limit, autorização).
- Fuso horário e conversão de endereço/coordenadas.
- Mapa responsivo e sem overflow em telas pequenas.
- Consistência entre posição em tempo real (SSE) e histórico.

---

## Task 1: Migração e schema de rastreamento

**Files:**
- Modify: `api/src/db/schema/orders.ts`
- Modify: `api/src/db/schema/restaurants.ts`
- Create: `api/src/db/schema/delivery-locations.ts`
- Modify: `api/src/db/schema/index.ts`
- Create: `api/drizzle/0011_*.sql`
- Modify: `api/drizzle/meta/*`
- Test: `api/test/db-integrity.test.ts`

- [ ] **Step 1:** Adicionar em `orders`: `deliveryAddress`, `deliveryLatitude`, `deliveryLongitude`, `assignedDeliveryPersonId`.
- [ ] **Step 2:** Adicionar em `restaurants`: `trackingEnabled` boolean notNull default false.
- [ ] **Step 3:** Criar tabela `delivery_locations` com FK para `orders`, índice `(orderId, recordedAt)`.
- [ ] **Step 4:** Rodar generate/migrate; revisar SQL; aplicar em dev e teste.
- [ ] **Step 5:** Testes de integridade: colunas/defaults, FK, índice.
- [ ] **Step 6:** Typecheck.

## Task 2: API — atualização de localização

**Files:**
- Create: `api/src/http/routes/update-delivery-location.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/delivery-location.test.ts`

**Interfaces:**
- Produces: `POST /orders/:id/location` body `{ latitude, longitude, accuracy? }` → 204.

- [ ] **Step 1:** Escrever testes: sucesso delivery/admin/manager; 403 papel não autorizado; 404 pedido de outro tenant; 400 status inválido; 403 tracking desativado; 403 entregador não atribuído; rate limit.
- [ ] **Step 2:** Implementar rota com validação, autorização, lock/insert ponto, broadcast `order.location`.
- [ ] **Step 3:** Registrar rota; rodar testes/typecheck.

## Task 3: API — consulta de rastreamento

**Files:**
- Create: `api/src/http/routes/get-order-tracking.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/order-tracking.test.ts`

**Interfaces:**
- Produces: `GET /orders/:id/tracking` → `{ orderId, status, trackingEnabled, deliveryLocation, customerLocation, trajectory, etaMinutes }`.

- [ ] **Step 1:** Escrever testes: resposta completa; desativado; sem coordenadas; ETA null; 404/403.
- [ ] **Step 2:** Implementar consulta com geocoding best-effort/cache, ETA por rota/Haversine, trajetória ordenada.
- [ ] **Step 3:** Registrar rota; rodar testes/typecheck.

## Task 4: API — settings e geocoding best-effort no create order

**Files:**
- Create: `api/src/http/routes/update-tracking-settings.ts`
- Modify: `api/src/http/app.ts`
- Modify: `api/src/http/routes/create-order.ts`
- Test: `api/test/tracking-settings.test.ts`, `api/test/create-order.test.ts`

**Interfaces:**
- Produces: `PATCH /managed-restaurant/tracking` body `{ enabled }` → 204.
- Modifies create order to accept/store `deliveryAddress` and geocode best-effort.

- [ ] **Step 1:** Escrever testes: settings toggle; create order com endereço geocodificado; falha de geocoding não bloqueia criação.
- [ ] **Step 2:** Implementar settings endpoint e geocoding best-effort/cache.
- [ ] **Step 3:** Registrar rota; rodar testes/typecheck.

## Task 5: Web — tipos/clientes e settings

**Files:**
- Create: `web/src/api/get-order-tracking.ts`
- Create: `web/src/api/update-tracking-settings.ts`
- Modify: `web/src/api/get-managed-restaurant.ts`
- Modify: `web/src/components/store-profile-dialog.tsx`
- Add deps: `leaflet`, `react-leaflet`

- [ ] **Step 1:** Adicionar tipos/clientes de tracking e settings.
- [ ] **Step 2:** Adicionar campos de rastreamento ao tipo do restaurante gerenciado.
- [ ] **Step 3:** Adicionar seção “Rastreamento de entrega” no dialog de perfil.
- [ ] **Step 4:** Typecheck + lint + build.

## Task 6: Web — mapa de rastreamento no painel

**Files:**
- Create: `web/src/components/delivery-tracking-dialog.tsx`
- Modify: `web/src/pages/app/orders/orders.tsx`
- Modify: `web/src/pages/app/orders/order-table-row.tsx`

- [ ] **Step 1:** Componente de mapa com Leaflet, marcadores, polyline, ETA, atualização via SSE.
- [ ] **Step 2:** Botão “Rastrear” em pedidos `delivering`.
- [ ] **Step 3:** Estados vazio/erro/desativado.
- [ ] **Step 4:** Typecheck + lint + build.

## Task 7: Testes Web

**Files:**
- Create: `web/src/pages/app/orders/orders-tracking.spec.tsx`

- [ ] **Step 1:** Testes de renderização do mapa/ETA com mocks e toggle de settings.
- [ ] **Step 2:** Rodar `npm test -- --run`.

## Task 8: Seed e validação visual

**Files:**
- Modify: `api/src/db/seed.ts`

- [ ] **Step 1:** Adicionar restaurante com rastreamento ativado, endereço/coordenadas e pedido em entrega.
- [ ] **Step 2:** Rodar seed em dev.
- [ ] **Step 3:** Playwright: mapa em 5 resoluções × dark/light, sem overflow/erros.

## Task 9: Commit final

```bash
git add api web docs
git commit -m "feat(tracking): add delivery tracking with free map stack"
git push
```

---

## Review Focus tests to add

- Autorização de localização (papel, tenant, status).
- Geocoding best-effort e cache.
- ETA com/sem coordenadas.
- Limpeza de pontos ao finalizar/cancelar.
- Mapa responsivo e sem overflow.
- SSE `order.location` atualizando o mapa.