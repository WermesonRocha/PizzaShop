# 🍕 pizza.shop API

Back-end de aplicativo de delivery de comida (tipo iFood/Uber Eats) construído com TypeScript, Drizzle e ElysiaJS.

> 🔥 Este projeto tem como objetivo manter o runtime agnóstico, ou seja, deve funcionar em Bun, Node, Cloudflare Workers ou qualquer runtime compatível com Web Standard APIs.

## Execução

Este projeto depende do Docker para configurar o banco de dados. Com o Docker instalado, clone o projeto, instale as dependências, configure os containers Docker e execute a aplicação.

> Você também deve executar as migrações para criar as tabelas do banco de dados e executar o seed para popular o banco com dados fictícios.

```sh
bun i
docker compose up -d
bun migrate
bun seed
bun dev
```

O servidor HTTP escuta em `http://localhost:3333`. O `docker-compose.yml` sobe o PostgreSQL (porta `5432`, banco `pizzashop`, usuário/senha `docker`).

## Funcionalidades

- cadastrar um novo restaurante
- fazer login como gerente de restaurante
- cadastrar um novo cliente
- criar um pedido para o restaurante
- gerenciar o menu do restaurante
- gerenciar as avaliações do restaurante
- deixar uma avaliação
- gerenciar os pedidos do restaurante
- atualizar o perfil público do restaurante
- listar as métricas do restaurante

## Scripts

| Script | Comando | Descrição |
|---|---|---|
| `generate` | `drizzle-kit generate:pg` | Gera migrações a partir do schema Drizzle |
| `dev` | `bun --watch src/http/server.ts` | Inicia o servidor com reload |
| `migrate` | `bun src/db/migrate.ts` | Aplica as migrações da pasta `drizzle` |
| `seed` | `bun src/db/seed.ts` | Reseta o banco e insere dados fictícios |
| `test` | `bun test --preload ./test/setup.ts` | Executa a suíte de testes automatizados |
| `typecheck` | `tsc --noEmit` | Verifica tipos TypeScript |
| `audit` | `bun audit` | Audita dependências |

## Variáveis de ambiente

Validadas com zod em `src/env.ts` (a API não inicia se faltarem ou forem inválidas):

| Variável | Regra |
|---|---|
| `API_BASE_URL` | URL válida |
| `AUTH_REDIRECT_URL` | URL válida |
| `DB_URL` | URL válida não vazia |
| `JWT_SECRET_KEY` | segredo com mínimo de 32 caracteres |
| `RESEND_API_KEY` | string não vazia |
| `CORS_ORIGINS` | lista de URLs separadas por vírgula (obrigatória) |

## Banco de dados

- **ORM/schema**: Drizzle ORM em `src/db/schema` (tabelas `users`, `restaurants`, `products`, `orders`, `order_items`, `evaluations`, `auth_links`; enums `user_role` e `order_status`).
- **Migrações**: SQL em `drizzle/` (`0000_broken_madelyne_pryor.sql`, `0001_soft_frog_thor.sql` e `0002_security_integrity_fixes.sql`), aplicadas por `src/db/migrate.ts`.
- **Seed**: limpa as tabelas e cria dados fictícios (clientes, gerente, restaurante, produtos, pedidos e itens).
- Valores monetários são persistidos em centavos (`price_in_cents`, `total_in_cents`).

## Autenticação

- Login passwordless: `POST /authenticate` cria um código único em `auth_links`; o magic link é enviado pelo Resend, tem validade de 15 minutos e uso único; `POST /authenticate` responde `200 { ok: true }` sem enumerar e-mails; `GET /auth-links/authenticate?code=` valida o código, grava o cookie `auth` com JWT (`{ sub, restaurantId? }`) e redireciona para o front-end usando sempre `AUTH_REDIRECT_URL`.
- Cookie `auth`: `HttpOnly`, `SameSite=Lax`, `Secure` em HTTPS, `Path=/` e `Max-Age=604800` (7 dias); `signOut` limpa o cookie com `Path=/`.
- `src/http/authentication.ts` expõe `getCurrentUser`, `signUser`, `signOut` e `getManagedRestaurantId`; erros `UnauthorizedError` e `NotAManagerError` retornam HTTP `401` com `code: 'UNAUTHORIZED'` ou `'NOT_A_MANAGER'`.

## Rotas

### Conta e autenticação

| Método e rota | Descrição |
|---|---|
| `POST /restaurants` | Cria gerente e restaurante |
| `POST /customers` | Cadastra cliente (retorna `201`) |
| `POST /authenticate` | Solicita magic link por e-mail |
| `GET /auth-links/authenticate` | Valida o código, autentica e redireciona |
| `POST /sign-out` | Remove o cookie de sessão |
| `GET /me` | Retorna o usuário autenticado |
| `GET /managed-restaurant` | Retorna o restaurante do gerente |
| `PUT /profile` | Atualiza nome/descrição do restaurante |

### Pedidos, menu e avaliações

| Método e rota | Descrição |
|---|---|
| `POST /restaurants/:restaurantId/orders` | Cria pedido com itens em transação (preços do banco) |
| `GET /orders` | Lista paginada e filtrável de pedidos do restaurante |
| `GET /orders/:id` | Detalhes do pedido (cliente e itens) |
| `PATCH /orders/:id/approve` | `pending → processing` |
| `PATCH /orders/:id/cancel` | `pending|processing → canceled` |
| `PATCH /orders/:id/dispatch` | `processing → delivering` |
| `PATCH /orders/:id/deliver` | `delivering → delivered` |
| `PUT /menu` | Cria, atualiza e remove produtos do restaurante |
| `POST /evaluations` | Cria avaliação (`rate` de 1 a 5) |
| `GET /evaluations` | Lista avaliações paginadas (10 por página) |

### Métricas

| Método e rota | Descrição |
|---|---|
| `GET /metrics/month-receipt` | Receita do mês e variação vs. mês anterior |
| `GET /metrics/month-orders-amount` | Pedidos do mês e variação |
| `GET /metrics/day-orders-amount` | Pedidos do dia e variação vs. ontem |
| `GET /metrics/month-canceled-orders-amount` | Cancelamentos do mês e variação |
| `GET /metrics/daily-receipt-in-period` | Receita diária por período (máx. 7 dias) |
| `GET /metrics/popular-products` | Top 5 produtos mais vendidos |

## Verificação

- Toda a suíte exige o `postgres_test` ativo: o preload (`./test/setup.ts`) aplica migrações e valida que `DB_URL` aponta para o banco de teste.
- Comandos:
  - `docker compose up -d postgres_test`
  - `bun run test`
  - `bun run typecheck`
  - `bun run audit`
- Observação: `bun run audit` pode reportar vulnerabilidades high/critical, em grande parte em dependências transitivas/ferramentas de desenvolvimento (ex.: drizzle-kit, eslint) que exigem upgrades de major não aplicados; não bloqueia a suíte de testes.
- Verificação manual: `bun run migrate`, `bun run seed` e `bun run dev`.
