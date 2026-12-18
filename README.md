# PizzaShop

Aplicação web de cadastro de restaurantes e gerenciamento de pedidos, organizada como monorepo:

- **`api/`** — API HTTP em ElysiaJS (Bun) com Drizzle ORM e PostgreSQL, autenticação passwordless por magic link com JWT em cookie.
- **`web/`** — Painel do restaurante em React + Vite, com dashboard de métricas e gerenciamento de pedidos.

## Stack

- **API**: Bun, TypeScript, ElysiaJS, Drizzle ORM, PostgreSQL (`postgres.js`), zod, Resend/React Email.
- **Web**: React 18, Vite, TypeScript, React Router, TanStack Query, Axios, Tailwind CSS, shadcn/ui (Radix UI), Recharts, Vitest.

## Como executar

### API (`api/`)

```sh
bun i
docker compose up -d
bun run migrate
bun run seed
bun run dev        # http://localhost:3333
```

### Web (`web/`)

```sh
npm install
npm run dev        # Vite (http://localhost:5173)
```

## Configuração

**API** (`api/.env.local.example`):

| Variável | Descrição |
|---|---|
| `API_BASE_URL` | URL pública da API |
| `AUTH_REDIRECT_URL` | URL do front-end para redirecionamento pós-login |
| `DB_URL` | Connection string do PostgreSQL |
| `JWT_SECRET_KEY` | Segredo de assinatura do JWT |
| `RESEND_API_KEY` | Chave do provedor de e-mail |

**Web**:

| Variável | Descrição |
|---|---|
| `VITE_API_URL` | URL base da API |
| `VITE_ENABLE_API_DELAY` | `true` ativa atraso artificial de requisições (desenvolvimento) |

## Funcionamento

- **Autenticação**: `POST /authenticate` gera um magic link; o acesso é concluído em `GET /auth-links/authenticate`, que grava o cookie JWT `auth` (7 dias), identificando o usuário e, para gerentes, o restaurante gerenciado (`restaurantId`).
- **Isolamento por restaurante**: pedidos, métricas, menu e perfil são filtrados pelo restaurante do gerente autenticado.
- **Pedidos**: ciclo `pending → processing → delivering → delivered`, com cancelamento permitido a partir de `pending` ou `processing`.
- **Métricas do dashboard**: receita mensal, pedidos do dia/mês, cancelamentos do mês, receita diária por período e produtos populares.
- **Front-end**: rotas públicas `/sign-in` e `/sign-up`; painel autenticado em `/` (Dashboard) e `/orders` (Pedidos). Requisições usam `withCredentials: true`; respostas `401` com `code: 'UNAUTHORIZED'` redirecionam para `/sign-in`.

Endpoints, modelo de dados e detalhes de cada módulo estão documentados em [`api/README.md`](./api/README.md) e [`web/README.md`](./web/README.md).

## Verificação

- **API**: sem suíte automatizada configurada; execução manual via `bun run migrate`, `bun run seed` e `bun run dev`.
- **Web**: `npm test` (Vitest), `npm run build` e `npm run lint`.
