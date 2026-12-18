# Multi-usuário e Papéis — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Suportar papéis (admin, manager, kitchen, delivery, customer) com permissões.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, Vitest.

## Task 1: Migração de roles e restaurantId

**Files:**
- Modify: `api/src/db/schema/users.ts`
- Generate migration via drizzle-kit (ALTER TYPE ADD VALUE + ADD COLUMN).

- [ ] **Step 1:** Expandir enum `user_role` com `admin`, `manager`, `kitchen`, `delivery`, `customer` (manter legados).
- [ ] **Step 2:** Adicionar `restaurantId text references restaurants(id)` a `users`.
- [ ] **Step 3:** `bun run generate` e commit.

## Task 2: Autenticação e helpers de autorização

**Files:**
- Modify: `api/src/http/authentication.ts`
- Create: `api/src/http/authorization.ts`

- [ ] **Step 1:** Incluir `role` e `restaurantId` no JWT payload e `getCurrentUser`.
- [ ] **Step 2:** Criar `getRestaurantId()` (qualquer staff) e `requireRole(...roles)`.
- [ ] **Step 3:** Manter `getManagedRestaurantId()` para manager/admin.
- [ ] **Step 4:** Commit.

## Task 3: Ajustar rotas por papel

**Files:**
- Modify: `api/src/http/routes/get-orders.ts`, `approve-order.ts`, `cancel-order.ts`, `dispatch-order.ts`, `deliver-order.ts`
- Modify: `api/src/http/routes/get-menu.ts`, `update-menu.ts`, `opening-hours.ts`, `get-managed-restaurant.ts`, `update-profile.ts`
- Modify: `api/src/http/routes/get-evaluations.ts`, `create-evaluation.ts`

- [ ] **Step 1:** Aplicar `requireRole` em cada rota conforme R4.
- [ ] **Step 2:** Usar `getRestaurantId()` para leitura de pedidos por staff.
- [ ] **Step 3:** Testes por papel.
- [ ] **Step 4:** Commit.

## Task 4: Convite e aceite de staff

**Files:**
- Create: `api/src/http/routes/invite-staff.ts`
- Create: `api/src/http/routes/accept-staff-invite.ts`
- Create: `api/src/mail/send-staff-invite.ts`
- Modify: `api/src/http/app.ts`

- [ ] **Step 1:** `POST /staff/invites` (manager/admin) cria convite com token e envia e-mail.
- [ ] **Step 2:** `POST /staff/accept` valida token, cria usuário staff vinculado ao restaurante.
- [ ] **Step 3:** Testes.
- [ ] **Step 4:** Commit.

## Task 5: Front-end auth context e guards

**Files:**
- Modify: `web/src/pages/_layouts/app.tsx`
- Create: `web/src/hooks/use-auth.ts` (role, restaurantId)
- Modify: `web/src/components/header.tsx`

- [ ] **Step 1:** Armazenar role no contexto (via `/me` ou JWT decode).
- [ ] **Step 2:** Guards de rota (ex.: `/menu` apenas manager/admin).
- [ ] **Step 3:** UI condicional por papel (botões de ação).
- [ ] **Step 4:** Commit.

## Task 6: Gestão de usuários

**Files:**
- Create: `web/src/pages/app/users/users.tsx`
- Modify: `web/src/routes.tsx`, `web/src/components/header.tsx`

- [ ] **Step 1:** Tela de convite/listagem de staff.
- [ ] **Step 2:** Integração com API.
- [ ] **Step 3:** Commit.

## Task 7: Testes + Verificação

- [ ] **Step 1:** Testes por papel (API + Web).
- [ ] **Step 2:** `bun run test && typecheck`; `npm test -- --run && build && lint`.
- [ ] **Step 3:** Commit final `feat(auth): multi-role and permissions`.