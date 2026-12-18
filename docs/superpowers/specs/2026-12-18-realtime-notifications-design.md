# Notificações em Tempo Real — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — notificações de pedidos no painel do parceiro
- **Prioridade**: Alta (item 3 do roadmap)

## 1. Objetivo

Notificar o parceiro em tempo real sobre novos pedidos e mudanças de status, com badge no header, alerta sonoro e atualização automática das listas, usando Server-Sent Events (SSE).

## 2. Contexto

- Pedidos são criados por clientes via `POST /restaurants/:restaurantId/orders` e mudam de status via rotas de aprovação/cancelamento/despacho/entrega.
- O front usa React Query; notificações devem invalidar/atualizar caches de `['orders']` e métricas.
- Autenticação por cookie (`auth`); SSE deve respeitar CORS e credenciais.

## 3. Escopo

### Em escopo
- Endpoint SSE `GET /events` autenticado (gerente), com `text/event-stream`.
- Registro de clientes por restaurante (in-memory, por instância).
- Broadcast de eventos `order.created` e `order.updated`.
- Integração no front: conexão automática, badge de não lidos, som de alerta, toast, invalidação de cache.
- Reconexão automática e limpeza ao desmontar.

### Fora de escopo
- Notificações push do navegador / e-mail (item 12).
- Multi-instância (Redis pub/sub) — futuro.
- Notificações para clientes.

## 4. Requisitos

### R1 — Conexão
- `GET /events` retorna 401 sem cookie ou se não for gerente.
- Content-Type `text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`.
- CORS reflete origem permitida com credenciais.

### R2 — Eventos
- `order.created`: `{ orderId, status, customerName, totalInCents, createdAt }`.
- `order.updated`: `{ orderId, status }`.
- Eventos enviados apenas para clientes do mesmo `restaurantId`.

### R3 — Disparo
- Broadcast após criação de pedido (em `create-order`).
- Broadcast após aprovar/cancelar/despachar/entregar (nas rotas correspondentes).

### R4 — Front-end
- Conectar no `AppLayout` (ou componente raiz autenticado).
- Badge no header com contagem de não lidos (incrementa em `order.created`).
- Resetar contagem ao visitar `/orders`.
- Som de alerta em novo pedido (após interação do usuário).
- Toast com resumo do evento.
- Invalidar queries `['orders']` e métricas ao receber evento.

### R5 — Resiliência
- Reconexão automática (EventSource nativo).
- Limpeza de listeners ao desmontar.
- Tratamento de erro sem quebrar a UI.

## 5. Abordagem

1. Criar módulo `api/src/http/events.ts` com registry de clientes e função `broadcast(restaurantId, event, data)`.
2. Endpoint `GET /events` em `app.ts`.
3. Chamar `broadcast` nas rotas de pedidos.
4. Criar `web/src/hooks/use-order-events.ts` (EventSource) e integrar no `AppLayout`/header.
5. Badge + som + toast + invalidação.
6. Testes API (conexão, 401, broadcast mock) e Web (hook).

## 6. Riscos

- **Memory leaks**: remover cliente no `close`/`abort`.
- **CORS/SSE**: EventSource cross-origin exige `withCredentials: true` e CORS com credenciais.
- **Autoplay de áudio**: navegadores bloqueiam; tocar apenas após gesto do usuário (fallback silencioso).
- **Multi-instância**: in-memory não escala; documentar.

## 7. Critérios de aceite

- [ ] SSE conecta e recebe eventos em tempo real.
- [ ] Badge incrementa em novo pedido e reseta em `/orders`.
- [ ] Som e toast funcionam após interação.
- [ ] Listas/métricas atualizam automaticamente.
- [ ] Testes + build + lint + typecheck verdes.
- [ ] Screenshots sem overflow.