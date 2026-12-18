# Multi-usuário e Papéis — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — papéis e permissões no painel do parceiro
- **Prioridade**: Alta (item 5 do roadmap)

## 1. Objetivo

Suportar múltiplos usuários por restaurante com papéis (admin, gerente, cozinha, entregador) e permissões por rota/ação, mantendo clientes separados.

## 2. Contexto

- Hoje `user_role` enum = `['manager', 'customer']`.
- JWT payload contém `sub` e `restaurantId` (apenas gerente).
- Rotas usam `getManagedRestaurantId()` (exige `restaurantId` no token).
- Front-end não diferencia papéis; rotas protegidas apenas por autenticação.

## 3. Escopo

### Em escopo
- Expandir enum de papéis: `admin`, `manager`, `kitchen`, `delivery`, `customer`.
- Associar usuários staff a um restaurante (`users.restaurantId`).
- Incluir `role` e `restaurantId` no JWT.
- Helpers de autorização: `requireRole(...)`, `getRestaurantId()` (qualquer staff).
- Ajustar rotas para permissões por papel.
- Front-end: guardar role, guards de rota, UI condicional por papel.
- Convite/cadastro de staff (admin/manager convida por e-mail).

### Fora de escopo
- Multi-loja (item 13).
- Auditoria de ações (item 17).
- SSO/OAuth.

## 4. Requisitos

### R1 — Papéis
- `admin`: tudo (inclusive gerenciar usuários).
- `manager`: tudo do restaurante (cardápio, horários, métricas, pedidos).
- `kitchen`: visualizar pedidos, aprovar, despachar.
- `delivery`: visualizar pedidos, marcar entregue.
- `customer`: criar pedidos, avaliar.

### R2 — Dados
- `users.role` enum expandido.
- `users.restaurantId` (FK restaurants, nullable) para staff.
- Migração segura (valores legados `manager`/`customer` preservados).

### R3 — Autenticação
- JWT inclui `role` e `restaurantId`.
- `getCurrentUser()` retorna `{ sub, role, restaurantId }`.
- `getManagedRestaurantId()` mantido (manager/admin).
- Novo `getRestaurantId()` para qualquer staff.

### R4 — Autorização por rota
- `/orders` GET: staff do restaurante.
- Aprovar/Despachar: manager/kitchen/admin.
- Cancelar: manager/admin (kitchen? opcional).
- Entregar: manager/delivery/admin.
- `/menu`, `/opening-hours`, métricas, perfil: manager/admin.
- `/customers` registro: público.
- `/evaluations` POST: customer.

### R5 — Convite de staff
- `POST /staff/invites` (manager/admin) envia e-mail com link.
- `POST /staff/accept` cria usuário staff vinculado ao restaurante.

### R6 — Front-end
- Guardar `role` no contexto/auth.
- Rotas protegidas por papel (ex.: `/menu` apenas manager/admin).
- UI condicional (botões de ação por papel).
- Tela de gestão de usuários (admin/manager).

## 5. Abordagem

1. Migração enum + `restaurantId`.
2. Atualizar JWT/auth helpers.
3. Ajustar rotas com `requireRole`.
4. Convite de staff + aceite.
5. Front-end: auth context com role, guards, UI condicional.
6. Gestão de usuários.
7. Testes + verificação.

## 6. Riscos

- Migração de enum no Postgres requer `ALTER TYPE ADD VALUE`.
- Convite por e-mail exige template e expiração.
- Complexidade de permissões; testes por papel necessários.

## 7. Critérios de aceite

- [ ] Papéis funcionando com permissões corretas.
- [ ] Convite e aceite de staff funcionando.
- [ ] Guards de rota no front.
- [ ] Testes por papel (API + Web) verdes.
- [ ] Build/lint/typecheck verdes.