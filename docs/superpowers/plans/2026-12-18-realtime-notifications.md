# Notificações em Tempo Real — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Notificar o parceiro em tempo real sobre pedidos via SSE, com badge, som e atualização de cache.

**Tech Stack:** ElysiaJS, React, React Query, Vitest, Playwright.

## Task 1: Registry de clientes SSE (API)

**Files:**
- Create: `api/src/http/events.ts`

- [ ] **Step 1:** Implementar `Map<restaurantId, Set<controller>>` com `addClient`, `removeClient`, `broadcast`.
- [ ] **Step 2:** Função `broadcast(restaurantId, event, data)` escreve `event: ...\ndata: ...\n\n` em cada controller.
- [ ] **Step 3:** Commit.

## Task 2: Endpoint `GET /events`

**Files:**
- Create: `api/src/http/routes/events.ts`
- Modify: `api/src/http/app.ts`
- Test: `api/test/events.test.ts`

- [ ] **Step 1:** Escrever teste (401 sem cookie; 401 para cliente; 200 text/event-stream para gerente).
- [ ] **Step 2:** Implementar SSE com `ReadableStream`, registrar cliente por `restaurantId`, remover no cancel/close.
- [ ] **Step 3:** CORS com credenciais (já configurado).
- [ ] **Step 4:** Montar rota e commit.

## Task 3: Broadcast nas rotas de pedidos

**Files:**
- Modify: `api/src/http/routes/create-order.ts`
- Modify: `api/src/http/routes/approve-order.ts`
- Modify: `api/src/http/routes/cancel-order.ts`
- Modify: `api/src/http/routes/dispatch-order.ts`
- Modify: `api/src/http/routes/deliver-order.ts`

- [ ] **Step 1:** Após criar pedido, `broadcast(restaurantId, 'order.created', payload)`.
- [ ] **Step 2:** Após mudança de status, `broadcast(restaurantId, 'order.updated', { orderId, status })`.
- [ ] **Step 3:** Testes de integração verificando broadcast (mock) + commit.

## Task 4: Hook `useOrderEvents` no web

**Files:**
- Create: `web/src/hooks/use-order-events.ts`
- Modify: `web/src/pages/_layouts/app.tsx`

- [ ] **Step 1:** EventSource com `withCredentials: true`, listeners para `order.created`/`order.updated`.
- [ ] **Step 2:** Invalidar queries `['orders']` e métricas.
- [ ] **Step 3:** Toast e incremento de badge (via context/state).
- [ ] **Step 4:** Limpeza no unmount + reconexão nativa.

## Task 5: Badge + som no header

**Files:**
- Modify: `web/src/components/header.tsx`
- Create: `web/src/components/notification-badge.tsx` (ou estado no header)

- [ ] **Step 1:** Badge com contagem de não lidos.
- [ ] **Step 2:** Resetar contagem ao visitar `/orders`.
- [ ] **Step 3:** Som de alerta (após interação do usuário) com fallback silencioso.
- [ ] **Step 4:** Acessibilidade (aria-label).

## Task 6: Testes Vitest

**Files:**
- Create: `web/src/hooks/use-order-events.spec.tsx`

- [ ] **Step 1:** Mock EventSource; testar invalidação e badge.
- [ ] **Step 2:** Executar testes/build/lint.

## Task 7: Verificação visual

- [ ] Screenshots dark/light em 5 resoluções para header com badge.

## Task 8: Commit final

```bash
git add api web
git commit -m "feat(realtime): add SSE order notifications"
```