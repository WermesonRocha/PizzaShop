# Multi-usuário e Papéis — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans.

**Goal:** Suportar papéis (admin, manager, kitchen, delivery, customer) com permissões.

**Tech Stack:** ElysiaJS, Drizzle ORM, PostgreSQL, React, React Query, Vitest.

## Task 1: Migração de roles e restaurantId

**Files:**
- Modify: `api/src/db/schema/users.ts`
- Create: `api/src/db/schema/staff-invites.ts`
- Modify: `api/src/db/schema/index.ts`
- Modify: `api/test/helpers/db.ts` (`createUser`, `resetDatabase`)
- Generate migration via drizzle-kit.

- [ ] **Step 1:** Expandir enum `user_role` com `admin, manager, kitchen, delivery, customer` (manter legados).
- [ ] **Step 2:** Adicionar `restaurantId text references restaurants(id) on delete set null` a `users`.
- [ ] **Step 3:** Criar tabela `staff_invites` (id, email, role, restaurantId FK, token unique, expiresAt, acceptedAt, invitedBy FK, createdAt) + migration.
- [ ] **Step 4:** Backfill: `UPDATE users SET restaurant_id = (SELECT id FROM restaurants WHERE manager_id = users.id) WHERE role = 'manager'`.
- [ ] **Step 5:** Atualizar `usersRelations` e `createUser` helper (role union + restaurantId).
- [ ] **Step 6:** Adicionar `staff_invites` ao TRUNCATE em `resetDatabase`.
- [ ] **Step 7:** `bun run generate` (verificar SQL usa `ALTER TYPE ... ADD VALUE`; editar manualmente se necessário) e commit.

## Task 2: Autenticação e helpers de autorização

**Files:**
- Modify: `api/src/http/authentication.ts`
- Create: `api/src/http/authorization.ts`

- [ ] **Step 1:** Incluir `role` e `restaurantId` em `jwtPayloadSchema`, `signUser` e `getCurrentUser()` (retorna `{ sub, role, restaurantId }`).
- [ ] **Step 2:** Definir tipo `UserRole`.
- [ ] **Step 3:** `getManagedRestaurantId()` exige role `manager`/`admin` (não apenas restaurantId).
- [ ] **Step 4:** `getRestaurantId()` aceita `admin/manager/kitchen/delivery` e rejeita customer.
- [ ] **Step 5:** `requireRole(...roles)` lança `ForbiddenError` (403).
- [ ] **Step 6:** Tratar JWTs legados (sem role) via fallback DB lookup ou forçar re-login.
- [ ] **Step 7:** Commit.

## Task 3: Ajustar rotas por papel

**Files:**
- Modify: `api/src/http/routes/get-orders.ts`, `get-order-details.ts`, todas as métricas, `approve-order.ts`, `cancel-order.ts`, `dispatch-order.ts`, `deliver-order.ts`
- Modify: `api/src/http/routes/get-menu.ts`, `update-menu.ts`, `opening-hours.ts`, `get-managed-restaurant.ts`, `update-profile.ts`
- Modify: `api/src/http/routes/get-evaluations.ts`, `create-evaluation.ts`

- [ ] **Step 1:** Aplicar `requireRole` conforme R4.
- [ ] **Step 2:** Usar `getRestaurantId()` para leitura de pedidos por staff.
- [ ] **Step 3:** Proteger `get-order-details` e métricas.
- [ ] **Step 4:** Garantir `create-order`/`create-evaluation` apenas customer.
- [ ] **Step 5:** Testes por papel.
- [ ] **Step 6:** Commit.

## Task 4: Convite e aceite de staff

**Files:**
- Create: `api/src/http/routes/invite-staff.ts`
- Create: `api/src/http/routes/accept-staff-invite.ts`
- Create: `api/src/mail/send-staff-invite.ts`
- Modify: `api/src/http/app.ts`

- [ ] **Step 1:** `POST /staff/invites` (manager/admin) cria convite (token, expiração 7 dias, single-use) e envia e-mail; manager não convida admin.
- [ ] **Step 2:** Rate limiting (reutilizar createRateLimiter).
- [ ] **Step 3:** `POST /staff/accept` valida token, cria usuário staff vinculado ao restaurante.
- [ ] **Step 4:** Bootstrap de admin inicial (seed ou env).
- [ ] **Step 5:** Testes.
- [ ] **Step 6:** Commit.

## Task 5: Front-end auth context e guards

**Files:**
- Modify: `web/src/pages/_layouts/app.tsx`
- Create: `web/src/hooks/use-auth.ts`
- Modify: `web/src/components/header.tsx`
- Modify: `web/src/api/get-profile.ts` (role union)

- [ ] **Step 1:** Expor role/restaurantId via `/me` (ou JWT decode) em contexto.
- [ ] **Step 2:** Guards de rota (`/menu`, `/opening-hours`, `/users`).
- [ ] **Step 3:** UI condicional por papel.
- [ ] **Step 4:** Tratamento de 403.
- [ ] **Step 5:** Commit.

## Task 6: Gestão de usuários

**Files:**
- Create: `web/src/pages/app/users/users.tsx`
- Create: `web/src/api/staff.ts`
- Modify: `web/src/routes.tsx`, `web/src/components/header.tsx`

- [ ] **Step 1:** Tela de convite/listagem de staff.
- [ ] **Step 2:** Integração com API.
- [ ] **Step 3:** Commit.

## Task 7: Testes + Verificação

- [ ] **Step 1:** Atualizar helpers e resetDatabase para novas tabelas.
- [ ] **Step 2:** Testes por papel (API + Web).
- [ ] **Step 3:** `bun run test && typecheck`; `npm test -- --run && build && lint`.
- [ ] **Step 4:** Commit final `feat(auth): multi-role and permissions`.