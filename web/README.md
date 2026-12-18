# pizza.shop Web

Painel do parceiro (restaurante) do PizzaShop, construído como SPA com React 18, Vite, TypeScript, React Router, TanStack Query, Axios, Tailwind CSS e shadcn/ui (Radix UI). Usa Recharts para gráficos, react-hook-form + zod para formulários, React Helmet Async para títulos e Sonner para notificações.

## Execução

```sh
npm install
npm run dev        # servidor de desenvolvimento Vite
npm run build      # typecheck (tsc) + build de produção
npm test           # Vitest
npm run lint       # ESLint (sem warnings permitidos)
```

## Variáveis de ambiente

Validadas em `src/env.ts`:

| Variável | Descrição |
|---|---|
| `VITE_API_URL` | URL base da API (usada pelo Axios) |
| `VITE_ENABLE_API_DELAY` | `'true'` ativa atraso aleatório de até 3s por requisição (desenvolvimento) |

## Rotas

| Rota | Layout | Página |
|---|---|---|
| `/` | `AppLayout` | Dashboard de métricas |
| `/orders` | `AppLayout` | Lista, filtros e ações de pedidos |
| `/sign-in` | `AuthLayout` | Login por e-mail (magic link) |
| `/sign-up` | `AuthLayout` | Cadastro de restaurante |
| `*` | — | Página 404 |

O `AppLayout` exibe o cabeçalho (navegação, tema e menu de conta) e registra um interceptor Axios que redireciona para `/sign-in` ao receber `401` com `code: 'UNAUTHORIZED'`.

## Funcionamento

- **Autenticação e conta**: login via `POST /authenticate`, cadastro via `POST /restaurants`, logout via `POST /sign-out`; perfil (`GET /me`), restaurante (`GET /managed-restaurant`) e edição do perfil da loja (`PUT /profile`).
- **Dashboard**: cartões de receita mensal, pedidos do mês/dia e cancelamentos; gráfico de receita diária por período (máx. 7 dias) e gráfico de produtos populares. As queries usam TanStack Query e exibem loaders/skeletons enquanto carregam.
- **Pedidos**: listagem paginada (10 por página) com filtros por ID, cliente e status sincronizados na URL; detalhes em diálogo; ações de aprovar, despachar, entregar e cancelar com atualização otimista do cache.
- **Tema**: claro, escuro ou sistema, persistido em `localStorage` (chave `@pizzashop-theme`).
- **Camada HTTP**: instância Axios em `src/lib/axios.ts` com `baseURL` de `VITE_API_URL` e `withCredentials: true`; clientes por endpoint em `src/api/`.

## Verificação

- `npm test` — Vitest com `happy-dom`; suíte atual cobre o componente `OrderStatus` (`src/components/order-status.spec.tsx`).
- `npm run build` e `npm run lint`.
