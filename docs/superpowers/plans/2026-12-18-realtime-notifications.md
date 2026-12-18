# Notificações em Tempo Real — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Notificar o parceiro em tempo real sobre pedidos via SSE, com badge, som e atualização de cache.

**Tech Stack:** ElysiaJS, React, React Query, Vitest, Playwright.

## Task 1: Registry de clientes SSE (API)

**Files:**
- Create: `api/src/http/events.ts`

- [ ] **Step 1:** Implementar `Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>` com:
  - `addClient(restaurantId, controller)`
  - `removeClient(restaurantId, controller)`
  - `broadcast(restaurantId, event, data)` com `TextEncoder`, try/catch, removendo controllers mortos.
- [ ] **Step 2:** Exportar `broadcast` e documentar limitação multi-instância (in-memory).
- [ ] **Step 3:** Commit (local).

## Task 2: Endpoint `GET /events`

**Files:**
- Create: `api/src/http/routes/events.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/events.test.ts`

- [ ] **Step 1:** Escrever teste (401 sem cookie; 401 para cliente; 200 com `content-type: text/event-stream` para gerente; não consumir stream infinito — usar AbortController).
- [ ] **Step 2:** Implementar SSE:
  - usar `authentication`, chamar `getManagedRestaurantId()` (401 via `NotAManagerError`);
  - headers `text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`;
  - registrar controller antes de retornar `ReadableStream`;
  - remover no `cancel`.
- [ ] **Step 3:** CORS com credenciais (já configurado).
- [ ] **Step 4:** Montar rota (`import { events } ...` + `.use(events)`) e commit.

## Task 3: Broadcast nas rotas de pedidos

**Files:**
- Modify: `api/src/http/routes/create-order.ts`
- Modify: `api/src/http/routes/approve-order.ts`
- Modify: `api/src/http/routes/cancel-order.ts`
- Modify: `api/src/http/routes/dispatch-order.ts`
- Modify: `api/src/http/routes/deliver-order.ts`

- [ ] **Step 1:** Em `create-order`, capturar `createdAt` no `.returning({ id, createdAt })`, usar `user.name` como `customerName`, e após commit broadcast `order.created` com `{ orderId, status: 'pending', customerName, totalInCents, createdAt }`.
- [ ] **Step 2:** Nas rotas de status, padronizar para `getManagedRestaurantId()` (inclusive `cancel`) e broadcast `order.updated` `{ orderId, status }` após update bem-sucedido.
- [ ] **Step 3:** Testes de integração verificando broadcast (mock do módulo events).
- [ ] **Step 4:** Commit.

## Task 4: Hook `useOrderEvents` no web

**Files:**
- Create: `web/src/hooks/use-order-events.ts`
- Modify: `web/src/pages/_layouts/app.tsx`

- [ ] **Step 1:** EventSource com URL absoluta `${import.meta.env.VITE_API_URL}/events` e `withCredentials: true`.
- [ ] **Step 2:** Guardar contra double-mount do StrictMode (criar uma vez, cleanup no unmount).
- [ ] **Step 3:** Listeners `order.created`/`order.updated`: invalidar `['orders']` e `['metrics']`; toast (sonner) com resumo; incrementar badge apenas em `order.created`.
- [ ] **Step 4:** Tratar erros de parse sem quebrar UI.

## Task 5: Badge + som no header

**Files:**
- Modify: `web/src/components/header.tsx`
- Create: `web/src/components/notification-badge.tsx` (ou estado no header)

- [ ] **Step 1:** Estado `unreadCount` no `AppLayout`, passado como props ao `Header`.
- [ ] **Step 2:** Resetar contagem quando `location.pathname === '/orders'` (via `useLocation` effect).
- [ ] **Step 3:** Som de alerta com asset em `public/` (ou `AudioContext` beep), gated por interação do usuário, fallback silencioso.
- [ ] **Step 4:** Acessibilidade (aria-label).

## Task 6: Testes Vitest

**Files:**
- Create: `web/src/hooks/use-order-events.spec.tsx`

- [ ] **Step 1:** Mock global `EventSource`, dispatch de eventos, verificar invalidação e badge.
- [ ] **Step 2:** Envolver em `QueryClientProvider`.
- [ ] **Step 3:** Executar testes/build/lint.

## Task 7: Verificação visual

- [ ] Screenshots dark/light em 5 resoluções para header com badge.

## Task 8: Commit final

```bash
git add api web
git commit -m "feat(realtime): add SSE order notifications"
```