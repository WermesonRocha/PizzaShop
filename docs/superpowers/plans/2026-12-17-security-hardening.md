# Hardening de Segurança — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir todas as vulnerabilidades e fragilidades identificadas na API e no front-end do PizzaShop, com testes de regressão que garantam ausência de novos bugs.

**Architecture:** Primeiro criar infraestrutura de testes de integração da API com banco PostgreSQL dedicado e separar `buildApp()` de `listen()`. Em seguida corrigir banco/schema, CORS, sessão, magic link, autorização/validação de rotas e tratamento de erros — cada correção nasce de um teste que falha antes e passa depois. Por último, atualizar dependências com auditoria e reexecutar toda a suíte. O front-end é validado por Vitest, build e lint após atualização de dependências.

**Tech Stack:** Bun test, ElysiaJS, Drizzle ORM, PostgreSQL (`postgres.js`), Zod, Resend/React Email, Vitest, Vite, ESLint, npm/bun audit.

**Spec:** `docs/superpowers/specs/2026-12-17-security-hardening-design.md`

## Global Constraints

- Node/Bun/TS existentes do projeto: TypeScript strict, ESM (`"type": "module"`), alias `@/*` → `src/*`.
- Todas as variáveis de ambiente da API são validadas por zod em `api/src/env.ts` no import.
- Valores monetários permanecem em centavos; respostas de erro HTTP usam JSON `{ code, message }`.
- Testes da API usam banco de teste `pizzashop_test` em `localhost:5433` (`TEST_DATABASE_URL`, default `postgresql://docker:docker@localhost:5433/pizzashop_test`) e nunca fazem chamadas de rede (Resend mockado).
- Nenhum segredo, link de autenticação ou token pode ser logado.
- `JWT_SECRET_KEY` deve ter no mínimo 32 caracteres.
- `CORS_ORIGINS` obrigatória: lista separada por vírgula de URLs válidas.
- Sessão: `httpOnly: true`, `sameSite: 'lax'`, `secure` quando `API_BASE_URL` iniciar com `https://`, `maxAge: 604800`, `path: '/'`.
- `bun run test` executa `bun test --preload ./test/setup.ts`; `bun run typecheck` executa `tsc --noEmit`. Nunca documentar `bun test` puro (não carrega o script/preload).
- Front-end deve continuar passando em `npm test`, `npm run build` e `npm run lint`.

## Review Focus

- Requisição com `Origin` não permitido (ou sem `Origin`) não pode receber `Access-Control-Allow-Origin` nem expor credenciais.
- `POST /authenticate` para e-mail inexistente deve responder `200` e não criar `auth_links` nem enviar e-mail (evitar enumeração).
- `POST /evaluations` por gerente deve ser bloqueado com `403`, e restaurante inexistente deve retornar `404` (não `500`).
- `POST /restaurants/:restaurantId/orders` com `quantity: 0`, `-1`, `100`, `items: []`, `items` com 51 entradas ou produto de outro restaurante não pode criar pedido nem retornar `500`.
- `GET /metrics/popular-products` não pode silenciar erro do banco retornando `200` sem corpo; deve propagar `500`, e retornar no máximo 5 produtos em ordem decrescente de `amount`.
- Migração `0002` em banco com dados legados (`evaluations` com FK inválida e pedidos `approved`) deve concluir sem falhar e sem perder pedidos; `approved` vira `processing`.

---

### Task 1: Infraestrutura de testes da API e app factory

**Files:**
- Create: `api/src/http/app.ts`
- Modify: `api/src/http/server.ts`
- Modify: `api/package.json`
- Modify: `api/tsconfig.json`
- Modify: `api/docker-compose.yml`
- Create: `api/test/setup.ts`
- Create: `api/test/helpers/db.ts`
- Create: `api/test/helpers/http.ts`
- Create: `api/test/helpers/auth.ts`
- Create: `api/test/smoke.test.ts`

**Interfaces:**
- Consumes: `authentication` e todos os módulos de rota existentes.
- Produces:
  - `buildApp(): Elysia` em `api/src/http/app.ts` (cria app com CORS, `authentication` e rotas, sem `listen`).
  - `prepareTestDatabase(): Promise<void>` e `resetDatabase(): Promise<void>` em `api/test/helpers/db.ts`.
  - Tipos `User = typeof users.$inferSelect` e `Restaurant = typeof restaurants.$inferSelect` exportados de `api/test/helpers/db.ts`.
  - `createUser(input: { name: string; email: string; role?: 'manager' | 'customer'; phone?: string }): Promise<User>` e `createRestaurant(managerId: string, name?: string): Promise<Restaurant>`.
  - `loginAs(app: Elysia, userId: string): Promise<string>` em `api/test/helpers/auth.ts` (retorna header `cookie: auth=...`).
  - `requestJson(app: Elysia, path: string, init?: RequestInit & { cookie?: string }): Promise<Response>` em `api/test/helpers/http.ts`.

- [ ] **Step 1: Adicionar serviço de banco de teste**

Em `api/docker-compose.yml`, adicionar o serviço `postgres_test` (imagem `bitnami/postgresql:latest`, porta host `5433:5432`, `POSTGRES_USER=docker`, `POSTGRES_PASSWORD=docker`, `POSTGRES_DB=pizzashop_test`, volume próprio).

- [ ] **Step 2: Criar helpers de banco e escrever o teste de fumaça**

`api/test/helpers/db.ts`:
- `prepareTestDatabase()`: conecta em `process.env.DB_URL!` com `postgres(url, { max: 1 })`, cria `drizzle(client)`, chama `migrate(db, { migrationsFolder: path.resolve(import.meta.dir, '../../drizzle') })` de `drizzle-orm/postgres-js/migrator` e encerra a conexão (`await client.end()` em `finally`).
- `resetDatabase()`: executa `await db.execute(sql.raw('TRUNCATE TABLE order_items, orders, evaluations, products, restaurants, auth_links, users RESTART IDENTITY CASCADE'))`.
- `createUser(...)`: insere em `users` usando `db` da aplicação (`role: input.role ?? 'customer'`, `phone: input.phone`) com `.returning()` e retorna a linha tipada como `User`.
- `createRestaurant(...)`: insere em `restaurants` com `{ name, managerId }` e `.returning()`, retorna a linha tipada como `Restaurant`.

`api/test/helpers/auth.ts`: `loginAs` insere um registro em `auth_links` com `code = createId()` para `userId`, chama `app.handle(new Request(\`http://localhost/auth-links/authenticate?code=${code}&redirect=http://localhost:5173\`))`, extrai o valor do cookie `auth` do header `set-cookie` e retorna `auth=<valor>`.

`api/test/helpers/http.ts`: helper que monta `Request` com `content-type: application/json` quando há `body`, injeta header `cookie` quando fornecido, e chama `app.handle`.

`api/test/smoke.test.ts`:
```ts
import { describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'

const app = buildApp()

describe('smoke', () => {
  it('protege GET /me sem cookie', async () => {
    const response = await app.handle(new Request('http://localhost/me'))
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })
})
```

- [ ] **Step 3: Executar o teste para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/smoke.test.ts`
Expected: FAIL (módulo `@/http/app` não existe / infra ausente).

- [ ] **Step 4: Implementar app factory, setup e scripts de teste/typecheck**

- `api/test/setup.ts` **não pode ter imports estáticos da aplicação**. No topo, antes de qualquer import dinâmico, definir **incondicionalmente** (sobrescrevendo inclusive valores carregados de `api/.env.local`):
```ts
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://docker:docker@localhost:5433/pizzashop_test'

process.env.DB_URL = testDatabaseUrl
process.env.API_BASE_URL = 'http://localhost:3333'
process.env.AUTH_REDIRECT_URL = 'http://localhost:5173'
process.env.JWT_SECRET_KEY = 'test-secret-key-with-at-least-32-chars!!'
process.env.RESEND_API_KEY = 're_test_key'
process.env.CORS_ORIGINS = 'http://localhost:5173'

if (!testDatabaseUrl.includes('pizzashop_test') && !testDatabaseUrl.includes(':5433')) {
  throw new Error('TEST_DATABASE_URL/DB_URL precisa apontar para o banco de teste (pizzashop_test na porta 5433)')
}

const { prepareTestDatabase } = await import('./helpers/db')
await prepareTestDatabase()
```
- `api/src/http/app.ts`: move a criação do `Elysia` e o registro de CORS/authentication/rotas de `server.ts` (incluindo `registerCustomer`, já montado) para `export function buildApp()`, retornando o app sem `listen`.
- `api/src/http/server.ts`: importa `buildApp`, chama `const app = buildApp(); app.listen(3333)` e mantém o log de execução.
- `api/package.json`: adicionar `"test": "bun test --preload ./test/setup.ts"` e `"typecheck": "tsc --noEmit"`.
- `api/tsconfig.json`: remover `"composite": true` (não há project references; com `noEmit: true` ele quebra `tsc --noEmit`).

- [ ] **Step 5: Executar o teste para ver passar**

Run: `cd api && docker compose up -d postgres_test && bun test --preload ./test/setup.ts test/smoke.test.ts`
Expected: PASS em `smoke.test.ts`.

- [ ] **Step 6: Commit**

```bash
git add api/src/http/app.ts api/src/http/server.ts api/package.json api/tsconfig.json api/docker-compose.yml api/test
git commit -m "test(api): add test harness, app factory and typecheck"
```

---

### Task 2: Corrigir schema e divergências de migração

**Files:**
- Modify: `api/src/db/schema/evaluations.ts`
- Create: `api/drizzle/0002_security_integrity_fixes.sql`
- Create: `api/drizzle/meta/0002_snapshot.json`
- Modify: `api/drizzle/meta/_journal.json`
- Test: `api/test/db-integrity.test.ts`

**Interfaces:**
- Consumes: `resetDatabase`, `createUser`, `createRestaurant` (Task 1).
- Produces: migração `0002_security_integrity_fixes` aplicada por `bun run migrate` e no setup de testes.

- [ ] **Step 1: Escrever o teste de integridade (falha antes da correção)**

`api/test/db-integrity.test.ts` (usar `sql` template de `drizzle-orm` em todos os `db.execute`):
```ts
import { beforeEach, describe, expect, it } from 'bun:test'
import { sql } from 'drizzle-orm'
import { db } from '@/db/connection'
import { evaluations } from '@/db/schema'
import { resetDatabase, createUser, createRestaurant } from './helpers/db'

describe('integridade do banco', () => {
  beforeEach(async () => { await resetDatabase() })

  it('enum order_status não contém approved', async () => {
    const result = await db.execute<{ enumlabel: string }>(sql`
      SELECT e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'order_status'
      ORDER BY e.enumsortorder
    `)
    expect(result.map((row) => row.enumlabel)).toEqual([
      'pending', 'canceled', 'processing', 'delivering', 'delivered',
    ])
  })

  it('FK evaluations.restaurant_id aponta para restaurants.id', async () => {
    const rows = await db.execute<{ target_table: string }>(sql`
      SELECT ccu.table_name AS target_table
      FROM information_schema.table_constraints tc
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.table_name = 'evaluations'
        AND tc.constraint_type = 'FOREIGN KEY'
        AND tc.constraint_name = 'evaluations_restaurant_id_restaurants_id_fk'
    `)
    expect(rows).toHaveLength(1)
    expect(rows[0].target_table).toBe('restaurants')
  })

  it('rejeita FK para usuário que não é restaurante e aceita restaurante válido', async () => {
    const customer = await createUser({ name: 'C', email: 'c@example.com', role: 'customer' })
    const manager = await createUser({ name: 'M', email: 'm@example.com', role: 'manager' })
    const restaurant = await createRestaurant(manager.id)

    await expect(
      db.insert(evaluations).values({
        customerId: customer.id,
        restaurantId: manager.id,
        rate: 5,
      }),
    ).rejects.toThrow()

    await expect(
      db.insert(evaluations).values({
        customerId: customer.id,
        restaurantId: restaurant.id,
        rate: 5,
      }),
    ).resolves.toBeDefined()
  })

  it('rejeita inserir pedido com status approved via SQL', async () => {
    const customer = await createUser({ name: 'C2', email: 'c2@example.com', role: 'customer' })
    const manager = await createUser({ name: 'M2', email: 'm2@example.com', role: 'manager' })
    const restaurant = await createRestaurant(manager.id)

    await expect(
      db.execute(sql`
        INSERT INTO orders (id, total_in_cents, customer_id, restaurant_id, status)
        VALUES ('test-approved-order', 100, ${customer.id}, ${restaurant.id}, 'approved')
      `),
    ).rejects.toThrow()
  })
})
```

- [ ] **Step 2: Executar o teste para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/db-integrity.test.ts`
Expected: FAIL (enum contém `approved`; constraint antiga aponta para `users`; inserção com id de usuário é aceita).

- [ ] **Step 3: Corrigir schema, criar migração 0002, snapshot e journal**

- Em `api/src/db/schema/evaluations.ts`, alterar a linha `restaurantId` para `.references(() => restaurants.id, { onDelete: 'cascade' })` (`restaurants` já é importado na linha 4; não há import novo).
- Criar `api/drizzle/0002_security_integrity_fixes.sql` com comentário de que a remoção de avaliações órfãs e a conversão de status são irreversíveis (exigir backup em produção) e os comandos, separados por `--> statement-breakpoint`:
```sql
-- Irreversível: remove avaliações com restaurant_id inválido e converte pedidos 'approved' em 'processing'.
-- Faça backup antes de aplicar em produção.
DELETE FROM "evaluations" AS "e"
WHERE NOT EXISTS (SELECT 1 FROM "restaurants" AS "r" WHERE "r"."id" = "e"."restaurant_id");
--> statement-breakpoint
ALTER TABLE "evaluations" DROP CONSTRAINT IF EXISTS "evaluations_restaurant_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "evaluations"
  ADD CONSTRAINT "evaluations_restaurant_id_restaurants_id_fk"
  FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE;
--> statement-breakpoint
UPDATE "orders" SET "status" = 'processing' WHERE "status" = 'approved';
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT;
--> statement-breakpoint
CREATE TYPE "order_status_new" AS ENUM ('pending', 'canceled', 'processing', 'delivering', 'delivered');
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "order_status_new" USING "status"::text::"order_status_new";
--> statement-breakpoint
DROP TYPE "order_status";
--> statement-breakpoint
ALTER TYPE "order_status_new" RENAME TO "order_status";
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending';
```
- Registrar a migração em `api/drizzle/meta/_journal.json` acrescentando ao array `entries`:
```json
{
  "idx": 2,
  "version": "5",
  "when": 1766000000000,
  "tag": "0002_security_integrity_fixes",
  "breakpoints": true
}
```
- Criar `api/drizzle/meta/0002_snapshot.json` copiando `0001_snapshot.json` e atualizando a FK de `evaluations` para a chave/nome `evaluations_restaurant_id_restaurants_id_fk` com `tableTo: "restaurants"` (e confirmar que `enums.order_status.values` contém apenas os 5 status). Não rodar `drizzle-kit generate` para criar esta migração.

- [ ] **Step 4: Executar o teste para ver passar**

Run: `cd api && bun test --preload ./test/setup.ts test/db-integrity.test.ts`
Expected: PASS (o preload aplica a migração 0002 no banco de teste).

- [ ] **Step 5: Commit**

```bash
git add api/src/db/schema/evaluations.ts api/drizzle/0002_security_integrity_fixes.sql api/drizzle/meta/0002_snapshot.json api/drizzle/meta/_journal.json api/test/db-integrity.test.ts
git commit -m "fix(db): align order_status enum and evaluations FK"
```

---

### Task 3: Allowlist de CORS configurável

**Files:**
- Modify: `api/src/env.ts`
- Modify: `api/src/http/app.ts`
- Modify: `api/.env.local.example`
- Test: `api/test/cors.test.ts`

**Interfaces:**
- Consumes: `env`, `buildApp()`, `resetDatabase`, `createUser`, `loginAs`.
- Produces: `env.CORS_ORIGINS: string[]`.

- [ ] **Step 1: Escrever o teste de CORS (falha antes)**

`api/test/cors.test.ts` usa uma rota real respondendo `200` (`GET /me` com sessão válida):
```ts
import { beforeEach, describe, expect, it } from 'bun:test'
import { buildApp } from '@/http/app'
import { createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()
let cookie = ''

beforeEach(async () => {
  await resetDatabase()
  const user = await createUser({ name: 'Gerente', email: 'cors@example.com', role: 'manager' })
  cookie = await loginAs(app, user.id)
})

describe('CORS', () => {
  it('reflete origem permitida em resposta 200', async () => {
    const res = await app.handle(new Request('http://localhost/me', {
      headers: { origin: 'http://localhost:5173', cookie },
    }))
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
  })
  it('não expõe origem não permitida', async () => {
    const res = await app.handle(new Request('http://localhost/me', {
      headers: { origin: 'https://evil.example', cookie },
    }))
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
  it('não expõe quando não há Origin', async () => {
    const res = await app.handle(new Request('http://localhost/me', {
      headers: { cookie },
    }))
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
  it('preflight respeita allowlist', async () => {
    const allowed = await app.handle(new Request('http://localhost/me', {
      method: 'OPTIONS',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'GET',
      },
    }))
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')

    const denied = await app.handle(new Request('http://localhost/me', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://evil.example',
        'access-control-request-method': 'GET',
      },
    }))
    expect(denied.headers.get('access-control-allow-origin')).toBeNull()
  })
})
```

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/cors.test.ts`
Expected: FAIL em “não expõe origem não permitida” (a implementação atual reflete qualquer origem).

- [ ] **Step 3: Implementar allowlist**

- `api/src/env.ts`: exportar `envSchema` e adicionar:
```ts
CORS_ORIGINS: z
  .string()
  .min(1)
  .transform((value) => value.split(',').map((origin) => origin.trim()))
  .refine(
    (origins) =>
      origins.length > 0 &&
      origins.every((origin) => z.string().url().safeParse(origin).success),
    { message: 'CORS_ORIGINS deve ser uma lista de URLs separadas por vírgula' },
  ),
```
- Em `api/src/http/app.ts`, no plugin `cors(...)`, substituir `origin` por:
```ts
origin: (request): boolean => {
  const origin = request.headers.get('origin')
  return origin !== null && env.CORS_ORIGINS.includes(origin)
},
```
- `api/.env.local.example`: adicionar `CORS_ORIGINS="http://localhost:5173"` e ajustar `JWT_SECRET_KEY` para um valor de exemplo com 32+ caracteres (ex.: `JWT_SECRET_KEY="dev-super-secret-key-change-me-123456"`).

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/cors.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/env.ts api/src/http/app.ts api/.env.local.example api/test/cors.test.ts
git commit -m "fix(api): restrict CORS to configured origins"
```

---

### Task 4: Endurecer segredo JWT, expiração e atributos do cookie

**Files:**
- Modify: `api/src/env.ts`
- Modify: `api/src/http/authentication.ts`
- Modify: `api/.env.local.example`
- Test: `api/test/auth-cookie.test.ts`

**Interfaces:**
- Consumes: `env`, `envSchema`, `buildApp()`, `loginAs()`, `resetDatabase`, `createUser`.
- Produces:
  - `envSchema` exportado de `api/src/env.ts` com `JWT_SECRET_KEY: z.string().min(32)`.
  - `buildAuthCookieOptions(apiBaseUrl: string): { httpOnly: true; sameSite: 'lax'; secure: boolean; maxAge: number; path: string }` exportado de `api/src/http/authentication.ts`.
  - Plugin JWT com `exp: '7d'`.
  - `signOut` limpa o cookie `auth` com `Path=/` e expiração no passado/`maxAge: 0`.

- [ ] **Step 1: Escrever os testes (falham antes)**

`api/test/auth-cookie.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { setSystemTime } from 'bun:test'
import { envSchema } from '@/env'
import { buildAuthCookieOptions } from '@/http/authentication'
import { buildApp } from '@/http/app'
import { createUser, resetDatabase } from './helpers/db'
import { loginAs } from './helpers/auth'

const app = buildApp()
const validEnv = {
  API_BASE_URL: 'http://localhost:3333',
  AUTH_REDIRECT_URL: 'http://localhost:5173',
  DB_URL: 'postgresql://docker:docker@localhost:5432/pizzashop',
  JWT_SECRET_KEY: 'a'.repeat(32),
  RESEND_API_KEY: 're_test',
  CORS_ORIGINS: 'http://localhost:5173',
}

afterEach(() => { setSystemTime() })

describe('sessão', () => {
  beforeEach(async () => { await resetDatabase() })

  it('rejeita JWT_SECRET_KEY com menos de 32 caracteres', () => {
    expect(envSchema.safeParse({ ...validEnv, JWT_SECRET_KEY: 'curto' }).success).toBe(false)
    expect(envSchema.safeParse(validEnv).success).toBe(true)
  })

  it('configura cookie com sameSite lax e secure apenas em https', () => {
    expect(buildAuthCookieOptions('http://localhost:3333')).toMatchObject({
      httpOnly: true, sameSite: 'lax', secure: false, maxAge: 604800, path: '/',
    })
    expect(buildAuthCookieOptions('https://api.example.com')).toMatchObject({ secure: true })
  })

  it('emite Set-Cookie endurecido e JWT com exp de 7 dias no login', async () => {
    const user = await createUser({ name: 'Gerente', email: 'gerente@example.com', role: 'manager' })
    const cookie = await loginAs(app, user.id)
    const token = cookie.replace(/^auth=/, '')
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
    expect(payload.exp - payload.iat).toBe(7 * 86400)

    // loginAs usa o endpoint real; repetir via endpoint para inspecionar o Set-Cookie
    const { db } = await import('@/db/connection')
    const { authLinks } = await import('@/db/schema')
    const code = 'codigo-teste-cookie'
    await db.insert(authLinks).values({ userId: user.id, code })
    const loginResponse = await app.handle(new Request(
      `http://localhost/auth-links/authenticate?code=${code}&redirect=http://localhost:5173`,
    ))
    const setCookie = loginResponse.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toContain('Max-Age=604800')
    const loginCookie = setCookie.split(';')[0]
    const response = await app.handle(new Request('http://localhost/me', { headers: { cookie: loginCookie } }))
    expect(response.status).toBe(200)
  })

  it('rejeita token expirado com 401', async () => {
    const user = await createUser({ name: 'Expirado', email: 'expira@example.com', role: 'manager' })
    const cookie = await loginAs(app, user.id)
    setSystemTime(new Date(Date.now() + 8 * 86400 * 1000))
    const response = await app.handle(new Request('http://localhost/me', { headers: { cookie } }))
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('signOut limpa o cookie auth com Path=/', async () => {
    const user = await createUser({ name: 'Logout', email: 'logout@example.com', role: 'manager' })
    const cookie = await loginAs(app, user.id)
    const response = await app.handle(new Request('http://localhost/sign-out', {
      method: 'POST',
      headers: { cookie },
    }))
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain('auth=;')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toMatch(/Max-Age=0|Expires=/)
  })
})
```

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/auth-cookie.test.ts`
Expected: FAIL (`envSchema` não exportado; `buildAuthCookieOptions` ausente; segredo curto aceito; sem `exp`; cookie sem atributos).

- [ ] **Step 3: Implementar**

- `api/src/env.ts`: exportar `envSchema`; alterar `JWT_SECRET_KEY: z.string().min(32)`.
- `api/src/http/authentication.ts`: extrair e exportar:
```ts
export function buildAuthCookieOptions(apiBaseUrl: string) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: apiBaseUrl.startsWith('https://'),
    maxAge: 7 * 86400,
    path: '/',
  }
}
```
- No plugin `jwt({...})`, adicionar `exp: '7d'` (o `@elysiajs/jwt` 0.7 ignora `exp` passado ao `sign`; a expiração precisa ser configurada no plugin).
- Em `signUser`, chamar `setCookie('auth', await jwt.sign(payload), buildAuthCookieOptions(env.API_BASE_URL))`.
- Em `signOut`, **não** usar `removeCookie('auth')` (ele serializa sem `Path=/`); usar:
```ts
setCookie('auth', '', {
  ...buildAuthCookieOptions(env.API_BASE_URL),
  maxAge: 0,
  expires: new Date(0),
})
```
- Garantir que `api/.env.local.example` tem `JWT_SECRET_KEY` com 32+ caracteres.

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/auth-cookie.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/env.ts api/src/http/authentication.ts api/.env.local.example api/test/auth-cookie.test.ts
git commit -m "fix(auth): harden JWT secret, expiry and session cookie attributes"
```

---

### Task 5: Magic link seguro, envio real, rate limit, redirect e anti-enumeração

**Files:**
- Create: `api/src/mail/send-authentication-link.ts`
- Create: `api/src/http/rate-limit.ts`
- Modify: `api/src/http/routes/send-authentication-link.ts`
- Modify: `api/src/http/routes/authenticate-from-link.ts`
- Test: `api/test/rate-limit.test.ts`
- Test: `api/test/authenticate.test.ts`

**Interfaces:**
- Consumes: `resend`, `AuthenticationMagicLinkTemplate`, `env`, `db`, `authLinks`, `users`, `buildApp()`.
- Produces:
  - `sendAuthenticationEmail(input: { to: string; authLink: string }): Promise<void>`.
  - `createRateLimiter(options: { limit: number; windowMs: number; now?: () => number }): { check(key: string): { allowed: boolean; retryAfterSeconds: number }; clear(): void; size(): number }`.

- [ ] **Step 1: Escrever testes de rate limiter (unitário) e de autenticação**

`api/test/rate-limit.test.ts`:
```ts
import { describe, expect, it } from 'bun:test'
import { createRateLimiter } from '@/http/rate-limit'

describe('rate limiter', () => {
  it('permite até o limite, bloqueia com retryAfter e libera após a janela', () => {
    let current = 0
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => current })
    expect(limiter.check('k').allowed).toBe(true)
    expect(limiter.check('k').allowed).toBe(true)
    const blocked = limiter.check('k')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
    current += 1001
    expect(limiter.check('k').allowed).toBe(true)
  })

  it('remove chaves expiradas na limpeza periódica', () => {
    let current = 0
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => current })
    limiter.check('antigo')
    expect(limiter.size()).toBe(1)
    current += 2000
    limiter.check('novo')
    expect(limiter.size()).toBe(1)
  })
})
```

`api/test/authenticate.test.ts` — o `mock.module` do módulo de e-mail deve ocorrer antes de qualquer import dinâmico do app (imports estáticos apenas de `bun:test`/`path`), e o app/helpers são carregados com `await import(...)` depois do mock:
```ts
import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import path from 'path'

const sent: Array<{ to: string; authLink: string }> = []
let failNext = false

const mailPath = path.resolve(import.meta.dir, '../src/mail/send-authentication-link.ts')
mock.module(mailPath, () => ({
  sendAuthenticationEmail: async (input: { to: string; authLink: string }) => {
    if (failNext) {
      failNext = false
      throw new Error('mail provider down')
    }
    sent.push(input)
  },
}))

const { buildApp } = await import('@/http/app')
const { db } = await import('@/db/connection')
const { authLinks } = await import('@/db/schema')
const { eq } = await import('drizzle-orm')
const { resetDatabase, createUser } = await import('./helpers/db')

const app = buildApp()
const postAuthenticate = (email: string) =>
  app.handle(new Request('http://localhost/authenticate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
  }))

beforeEach(async () => {
  await resetDatabase()
  sent.length = 0
  failNext = false
})
afterAll(() => { mock.restore() })

describe('magic link', () => {
  it('responde 200 para e-mail inexistente sem criar link nem enviar', async () => {
    const res = await postAuthenticate('nao@example.com')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(sent).toHaveLength(0)
    const links = await db.select().from(authLinks)
    expect(links).toHaveLength(0)
  })

  it('envia para e-mail existente, invalida anterior e não expõe código em resposta/log', async () => {
    const user = await createUser({ name: 'Ana', email: 'ana@example.com', role: 'customer' })
    const logSpy = spyOn(console, 'log')
    const errorSpy = spyOn(console, 'error')
    try {
      const first = await postAuthenticate('ana@example.com')
      const second = await postAuthenticate('ana@example.com')
      expect(first.status).toBe(200)
      expect(second.status).toBe(200)
      const secondBody = await second.text()
      expect(secondBody).not.toContain('code=')
      expect(secondBody).not.toContain('/auth-links/authenticate')
      expect(sent).toHaveLength(2)
      expect(sent[0].authLink).toContain('/auth-links/authenticate?')
      expect(sent[0].authLink).toContain('code=')
      const userLinks = await db.select().from(authLinks).where(eq(authLinks.userId, user.id))
      expect(userLinks).toHaveLength(1)
      const sentCode = new URL(sent[1].authLink).searchParams.get('code')
      expect(userLinks[0].code).toBe(sentCode)
      const logged = [...logSpy.mock.calls, ...errorSpy.mock.calls].flat().join(' ')
      expect(logged).not.toContain('/auth-links/authenticate')
      expect(logged).not.toContain(sentCode ?? '')
    } finally {
      logSpy.mockRestore()
      errorSpy.mockRestore()
    }
  })

  it('falha no envio retorna 200, remove o link criado e não loga código/link', async () => {
    const user = await createUser({ name: 'Bia', email: 'bia@example.com', role: 'customer' })
    failNext = true
    const errorSpy = spyOn(console, 'error')
    try {
      const res = await postAuthenticate('bia@example.com')
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true })
      const links = await db.select().from(authLinks).where(eq(authLinks.userId, user.id))
      expect(links).toHaveLength(0)
      const logged = errorSpy.mock.calls.flat().join(' ')
      expect(logged).not.toContain('/auth-links/authenticate')
      expect(logged).not.toContain('code=')
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('aplica limite de 5 requisições por e-mail existente e inexistente', async () => {
    await createUser({ name: 'Limitado', email: 'rate-existing@example.com', role: 'customer' })
    for (let i = 0; i < 5; i++) {
      expect((await postAuthenticate('rate-existing@example.com')).status).toBe(200)
    }
    const blockedExisting = await postAuthenticate('rate-existing@example.com')
    expect(blockedExisting.status).toBe(429)
    expect(await blockedExisting.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' })

    for (let i = 0; i < 5; i++) {
      expect((await postAuthenticate('rate-unknown@example.com')).status).toBe(200)
    }
    const blockedUnknown = await postAuthenticate('rate-unknown@example.com')
    expect(blockedUnknown.status).toBe(429)
    expect(await blockedUnknown.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' })
  })

  it('rejeita código expirado/reutilizado e ignora redirect arbitrário', async () => {
    const user = await createUser({ name: 'Link', email: 'link@example.com', role: 'customer' })
    await db.insert(authLinks).values({
      userId: user.id,
      code: 'codigo-expirado',
      createdAt: new Date(Date.now() - 16 * 60 * 1000),
    })
    const expired = await app.handle(new Request(
      'http://localhost/auth-links/authenticate?code=codigo-expirado&redirect=http://localhost:5173',
    ))
    expect(expired.status).toBe(401)

    const code = 'codigo-valido'
    await db.insert(authLinks).values({ userId: user.id, code })
    const evil = await app.handle(new Request(
      `http://localhost/auth-links/authenticate?code=${code}&redirect=https://evil.example`,
    ))
    expect(evil.headers.get('location')).toBe('http://localhost:5173')
    const reused = await app.handle(new Request(
      `http://localhost/auth-links/authenticate?code=${code}&redirect=http://localhost:5173`,
    ))
    expect(reused.status).toBe(401)
  })
})
```

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/rate-limit.test.ts test/authenticate.test.ts`
Expected: FAIL (módulos não existem; rota retorna 401 para e-mail desconhecido; link é logado; sem rate limit/expiração curta; redirect arbitrário).

- [ ] **Step 3: Implementar**

- `api/src/mail/send-authentication-link.ts`:
```ts
import { env } from '@/env'
import { resend } from './client'
import { AuthenticationMagicLinkTemplate } from './templates/authentication-magic-link'

export interface SendAuthenticationEmailInput {
  to: string
  authLink: string
}

export async function sendAuthenticationEmail({
  to,
  authLink,
}: SendAuthenticationEmailInput): Promise<void> {
  await resend.emails.send({
    from: 'Pizza Shop <naoresponda@fala.dev>',
    to,
    subject: '[Pizza Shop] Link para login',
    react: AuthenticationMagicLinkTemplate({ userEmail: to, authLink }),
  })
}
```
- `api/src/http/rate-limit.ts`: janela deslizante em `Map<string, number[]>` com `now = options.now ?? Date.now`. `check(key)`:
  - remove timestamps `<= now() - windowMs` da chave;
  - a cada `windowMs` (usando `lastSweep`), percorre o `Map` e apaga chaves sem timestamps válidos;
  - se `timestamps.length >= limit`, retorna `{ allowed: false, retryAfterSeconds: Math.ceil((timestamps[0] + windowMs - now) / 1000) }`;
  - senão adiciona `now` e retorna `{ allowed: true, retryAfterSeconds: 0 }`.
  - expõe `clear()` (`store.clear()`) e `size()` (`store.size`).
- `api/src/http/routes/send-authentication-link.ts`:
  - maintain o body `email: t.String({ format: 'email' })`;
  - criar singleton `const limiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 })`;
  - normalizar `const normalizedEmail = email.trim().toLowerCase()`;
  - verificar `limiter.check(normalizedEmail)` **antes** do lookup; se bloqueado, `set.status = 429` e retornar `{ code: 'TOO_MANY_REQUESTS', message: 'Muitas solicitações. Tente novamente em instantes.' }`;
  - buscar usuário por `normalizedEmail`; se ausente, retornar `{ ok: true }` sem criar link/enviar;
  - deletar `authLinks` existentes do usuário (`eq(authLinks.userId, user.id)`) e inserir novo link com `createId()`;
  - montar `authLink` com `new URL('/auth-links/authenticate', env.API_BASE_URL)` e `searchParams` `code` e `redirect` = `env.AUTH_REDIRECT_URL`;
  - envolver `await sendAuthenticationEmail({ to: normalizedEmail, authLink: authLink.toString() })` em `try/catch`; no `catch`, apagar o link criado (`eq(authLinks.code, code)`), logar apenas `console.error('Falha ao enviar e-mail de autenticação.')` (sem erro/código/link) e ainda retornar `{ ok: true }`;
  - remover `console.log(authLink.toString())`, imports de `resend`/template comentados e `UnauthorizedError` não utilizados.
- `api/src/http/routes/authenticate-from-link.ts`:
  - query schema `{ code: t.String(), redirect: t.Optional(t.String()) }` (compatível com links antigos; ignorar `redirect`);
  - rejeitar código ausente e `dayjs().diff(authLinkFromCode.createdAt, 'minutes') > 15` com `UnauthorizedError`;
  - após `signUser` e `delete` do link (uso único), definir `set.redirect = env.AUTH_REDIRECT_URL` (importar `env` de `@/env`), nunca `query.redirect`.

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/rate-limit.test.ts test/authenticate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/mail/send-authentication-link.ts api/src/http/rate-limit.ts api/src/http/routes/send-authentication-link.ts api/src/http/routes/authenticate-from-link.ts api/test/rate-limit.test.ts api/test/authenticate.test.ts
git commit -m "fix(auth): send magic link securely with rate limiting and safe redirect"
```

---

### Task 6: Erros HTTP adicionais e autorização de avaliações

**Files:**
- Create: `api/src/http/routes/errors/forbidden-error.ts`
- Create: `api/src/http/routes/errors/not-found-error.ts`
- Create: `api/src/http/routes/errors/bad-request-error.ts`
- Modify: `api/src/http/authentication.ts`
- Modify: `api/src/http/routes/get-evaluations.ts`
- Modify: `api/src/http/routes/create-evaluation.ts`
- Test: `api/test/evaluations.test.ts`

**Interfaces:**
- Consumes: `buildApp()`, `createUser`, `createRestaurant`, `resetDatabase`, `loginAs`, `db`, `evaluations`.
- Produces:
  - `ForbiddenError(message = 'Forbidden.')` com `readonly code = 'FORBIDDEN'`.
  - `NotFoundError(message = 'Not found.')` com `readonly code = 'NOT_FOUND'`.
  - `BadRequestError(message = 'Bad request.', code = 'BAD_REQUEST')` com `readonly code: string`.
  - Mapeamento no `.error({...})`/`onError` de `authentication.ts`: `FORBIDDEN` → 403, `NOT_FOUND` → 404, `BAD_REQUEST` → 400; resposta `{ code: errorCode, message: error.message }`, com `errorCode` extraído de `(error as { code?: unknown }).code` quando string, senão o `code` do switch.

- [ ] **Step 1: Escrever testes de avaliações (falham antes)**

`api/test/evaluations.test.ts`:
1. `beforeEach(resetDatabase)`: dois restaurantes (A e B) com gerentes e dois clientes; insere via DB 1 avaliação para A e 1 para B.
2. `GET /evaluations?pageIndex=0` autenticado como gerente A → `200`, retorna apenas a avaliação de A.
3. `POST /evaluations` como cliente para restaurante A (`{ restaurantId, rate: 5, comment: 'ok' }`) → `201` e linha criada com `customerId` do cliente.
4. `POST /evaluations` como gerente → `403` `{ code: 'FORBIDDEN' }`.
5. `POST /evaluations` como cliente com `restaurantId: 'nao-existe'` → `404` `{ code: 'NOT_FOUND' }`.
6. `GET /evaluations?pageIndex=0` como cliente (sem `restaurantId` no JWT) → `401`.

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/evaluations.test.ts`
Expected: FAIL (GET retorna avaliações de ambos; POST por gerente é aceito; restaurante inexistente gera 500; classes de erro inexistentes).

- [ ] **Step 3: Implementar erros e rotas**

- Criar `forbidden-error.ts`, `not-found-error.ts` e `bad-request-error.ts` com as propriedades `code` descritas nas Interfaces e construtores que chamam `super(message)` (e `this.name`).
- Em `api/src/http/authentication.ts`, registrar no `.error({...})` as chaves `FORBIDDEN: ForbiddenError`, `NOT_FOUND: NotFoundError`, `BAD_REQUEST: BadRequestError`, e no `onError` adicionar os casos:
```ts
const errorCode =
  typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : code
switch (code) {
  // casos existentes UNAUTHORIZED e NOT_A_MANAGER usando errorCode
  case 'FORBIDDEN':
    set.status = 403
    return { code: errorCode, message: error.message }
  case 'NOT_FOUND':
    set.status = 404
    return { code: errorCode, message: error.message }
  case 'BAD_REQUEST':
    set.status = 400
    return { code: errorCode, message: error.message }
}
```
- `get-evaluations.ts`: usar `const restaurantId = await getManagedRestaurantId()` no handler (remover checagem manual/throw genérico) e filtrar na query:
```ts
db.query.evaluations.findMany({
  where: (fields, { eq }) => eq(fields.restaurantId, restaurantId),
  offset: pageIndex * 10,
  limit: 10,
  orderBy: (fields, { desc }) => desc(fields.createdAt),
})
```
- `create-evaluation.ts`: após `getCurrentUser()` obter `sub`; buscar usuário em `users`; se ausente ou `role !== 'customer'`, lançar `new ForbiddenError()`; buscar restaurante por `restaurantId`; se ausente lançar `new NotFoundError('Restaurant not found.')`; só então inserir a avaliação.

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/evaluations.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/http/routes/errors/forbidden-error.ts api/src/http/routes/errors/not-found-error.ts api/src/http/routes/errors/bad-request-error.ts api/src/http/authentication.ts api/src/http/routes/get-evaluations.ts api/src/http/routes/create-evaluation.ts api/test/evaluations.test.ts
git commit -m "fix(evaluations): enforce tenant isolation and role checks"
```

---

### Task 7: Corrigir cadastro de cliente

**Files:**
- Modify: `api/src/http/routes/register-customer.ts`
- Test: `api/test/register-customer.test.ts`

**Interfaces:**
- Consumes: `buildApp()`, `resetDatabase`, `requestJson`/`app.handle`.
- Produces: `POST /customers` já montado retornando `201` no sucesso, `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_EXISTS`.

- [ ] **Step 1: Escrever testes (falham antes)**

`api/test/register-customer.test.ts`:
1. `POST /customers` com `{ name: 'Ana', phone: '11999999999', email: 'ana@example.com' }` → `201`; consulta DB confirma exatamente 1 usuário com `role: 'customer'`.
2. Mesmo e-mail novamente → `409` `{ code: 'EMAIL_ALREADY_EXISTS' }` e apenas 1 usuário.
3. E-mail inválido ou `name` vazio → `400` `{ code: 'VALIDATION_ERROR' }` com `issues` e nenhum usuário criado.

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/register-customer.test.ts`
Expected: FAIL (a rota já está montada em `server.ts`/`app.ts`, mas o sucesso retorna `401`; body inválido gera erro não tratado; duplicado não retorna 409).

- [ ] **Step 3: Implementar**

Em `api/src/http/routes/register-customer.ts` (não registrar de novo em `app.ts`, pois `registerCustomer` já está montado):
- trocar `registerCustomerBodySchema.parse(body)` por `safeParse`; em `!parsed.success`, `set.status = 400; return { code: 'VALIDATION_ERROR', issues: parsed.error.issues }`;
- verificar e-mail existente (`db.query.users.findFirst` por `email`) e retornar `set.status = 409; return { code: 'EMAIL_ALREADY_EXISTS' }`;
- inserir com `role: 'customer'` dentro de `try/catch`; capturar violação única (`(error as { code?: string }).code === '23505'`) e retornar `409 EMAIL_ALREADY_EXISTS`;
- no sucesso, `set.status = 201` e retornar `{ id: user.id, name: user.name, email: user.email, role: user.role }`.

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/register-customer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/http/routes/register-customer.ts api/test/register-customer.test.ts
git commit -m "fix(customers): validate registration and handle duplicates"
```

---

### Task 8: Tornar cadastro de restaurante transacional e tratar duplicidade

**Files:**
- Modify: `api/src/http/routes/register-restaurant.ts`
- Test: `api/test/register-restaurant.test.ts`

**Interfaces:**
- Consumes: `buildApp()`, `resetDatabase`, `db`, `users`, `restaurants`, `sql`.
- Produces: rota `POST /restaurants` transacional com `409` para e-mail duplicado e rollback completo em falha no restaurante.

- [ ] **Step 1: Escrever testes (falham antes)**

`api/test/register-restaurant.test.ts`:
1. `POST /restaurants` com `{ restaurantName: 'Pizza A', managerName: 'Gerente', phone: '11999999999', email: 'rest@example.com' }` → `204`; existe 1 usuário `manager` e 1 restaurante apontando para ele.
2. Repetir com mesmo e-mail → `409` `{ code: 'EMAIL_ALREADY_EXISTS' }`; contagem de `users` e `restaurants` não aumenta.
3. E-mail inválido → `422` (validação Elysia) e nenhum registro criado.
4. Rollback determinístico: adicionar constraint temporária `CHECK (name <> 'FORCE_ROLLBACK')` em `restaurants` via `db.execute(sql.raw(...))`; chamar `POST /restaurants` com `restaurantName: 'FORCE_ROLLBACK'` e e-mail novo; esperar status `>= 500` e confirmar que nenhum usuário foi criado para o e-mail e nenhum restaurante órfão; remover a constraint em `finally` (`ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS test_force_rollback`).

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/register-restaurant.test.ts`
Expected: FAIL (duplicado retorna 500; inserts fora de transação deixam usuário órfão no rollback forçado).

- [ ] **Step 3: Implementar**

Em `register-restaurant.ts`:
- verificar usuário existente por `email` e retornar `set.status = 409; return { code: 'EMAIL_ALREADY_EXISTS' }` antes da transação (caminho comum);
- executar `await db.transaction(async (tx) => { const [manager] = await tx.insert(users).values({ name: managerName, email, phone, role: 'manager' }).returning(); await tx.insert(restaurants).values({ name: restaurantName, managerId: manager.id }) })`;
- envolver a transação em `try/catch`; se `(error as { code?: string }).code === '23505'` (corrida na constraint `users_email_unique`), retornar `409 EMAIL_ALREADY_EXISTS`; outros erros propagar;
- manter `set.status = 204` no sucesso e a validação Elysia de `email` (format e-mail).

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/register-restaurant.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/http/routes/register-restaurant.ts api/test/register-restaurant.test.ts
git commit -m "fix(restaurants): make registration transactional and handle duplicates"
```

---

### Task 9: Validar criação de pedidos

**Files:**
- Modify: `api/src/http/routes/create-order.ts`
- Test: `api/test/create-order.test.ts`

**Interfaces:**
- Consumes: `buildApp()`, `ForbiddenError`, `NotFoundError`, `BadRequestError` (Task 6), helpers de banco/auth.
- Produces: validação de body, restaurante, papel do usuário e produtos com erros `400/403/404/422`.

- [ ] **Step 1: Escrever testes (falham antes)**

`api/test/create-order.test.ts` com helper que cria gerente/restaurante A e B, produto A (ex.: `priceInCents: 1000`) e cliente:
1. Cliente cria pedido com `items: [{ productId: produtoA.id, quantity: 2 }]` → `201`; pedido criado com `totalInCents = 2000` e 1 item correspondente.
2. `quantity: 0` → `422`.
3. `quantity: -1` → `422`.
4. `quantity: 100` → `422`.
5. `items: []` → `422`.
6. `items` com 51 entradas → `422`.
7. Restaurante inexistente → `404` `{ code: 'NOT_FOUND' }`.
8. Gerente tentando criar pedido → `403` `{ code: 'FORBIDDEN' }`.
9. Produto de outro restaurante ou inexistente → `400` `{ code: 'PRODUCT_NOT_AVAILABLE' }` e nenhum pedido criado.

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/create-order.test.ts`
Expected: FAIL (quantity 0/100 aceitos; erros genéricos 500; gerente permitido; sem limites de array).

- [ ] **Step 3: Implementar**

- Atualizar schema do body em `create-order.ts`:
```ts
body: t.Object({
  items: t.Array(
    t.Object({
      productId: t.String({ minLength: 1 }),
      quantity: t.Integer({ minimum: 1, maximum: 99 }),
    }),
    { minItems: 1, maxItems: 50 },
  ),
}),
```
- No handler, respeitando a precedência (validação Elysia antes do handler → autenticação → papel → restaurante → produtos):
  1. `const { sub: customerId } = await getCurrentUser()` (401 se não autenticado).
  2. Buscar `users` por `customerId`; se ausente ou `role !== 'customer'` lançar `new ForbiddenError()`.
  3. Buscar restaurante por `restaurantId`; se ausente lançar `new NotFoundError('Restaurant not found.')`.
  4. Buscar produtos do restaurante; se algum produto não existir/pertencer a outro restaurante lançar `new BadRequestError('Not all products are available in this restaurant.', 'PRODUCT_NOT_AVAILABLE')`.
- Manter cálculo de preços vindo do banco e a transação de criação do pedido + itens.

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/create-order.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/http/routes/create-order.ts api/test/create-order.test.ts
git commit -m "fix(orders): validate order creation input and errors"
```

---

### Task 10: Propagar erros e ordenar produtos populares

**Files:**
- Modify: `api/src/http/routes/get-popular-products.ts`
- Test: `api/test/popular-products.test.ts`

**Interfaces:**
- Consumes: `buildApp()`, `resetDatabase`, `createUser`, `createRestaurant`, `loginAs`, `db`, `sql`.
- Produces: rota `GET /metrics/popular-products` sem engolir exceções e com top 5 determinístico (ordem decrescente de `amount`).

- [ ] **Step 1: Escrever testes (falham antes)**

`api/test/popular-products.test.ts`:
1. Criar gerente/restaurante, cliente, produtos e pedidos/itens no banco de forma que as contagens de `order_items` por produto sejam distintas (ex.: 6 produtos com contagens 3, 2, 1, 4, 2, 1). Autenticado como gerente, `GET /metrics/popular-products` retorna `200` com array de no máximo 5 elementos, ordenado por `amount` decrescente (primeiro `amount === 4`) e sem o 6º produto de menor contagem.
2. Falha determinística sem mock de módulo: dentro de `try { await db.execute(sql.raw('ALTER TABLE "order_items" RENAME TO "order_items_tmp"')) ... } finally { await db.execute(sql.raw('ALTER TABLE "order_items_tmp" RENAME TO "order_items"')) }`, chamar `GET /metrics/popular-products` como gerente e esperar `500` (não `200` com corpo vazio). Restaurar a tabela no `finally` antes de qualquer reset.

- [ ] **Step 2: Executar para ver falhar**

Run: `cd api && bun test --preload ./test/setup.ts test/popular-products.test.ts`
Expected: FAIL (consulta pode retornar ordem não determinística e o erro de banco é engolido retornando 200 sem corpo).

- [ ] **Step 3: Implementar**

Em `api/src/http/routes/get-popular-products.ts`:
- remover `try { ... } catch (err) { console.log(err) }`; deixar a query propagar o erro;
- importar `desc` de `drizzle-orm` e adicionar `.orderBy(desc(count(orderItems.id)))` antes de `.limit(5)` (mantendo o join/filtro por restaurante e o `groupBy(products.name)`);
- retornar `popularProducts` diretamente.

- [ ] **Step 4: Executar testes**

Run: `cd api && bun test --preload ./test/setup.ts test/popular-products.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/src/http/routes/get-popular-products.ts api/test/popular-products.test.ts
git commit -m "fix(metrics): propagate popular products errors and order top 5"
```

---

### Task 11: Auditoria e atualização de dependências da API

**Files:**
- Modify: `api/package.json`
- Modify: `api/bun.lockb`
- Modify (se necessário por breaking changes): arquivos em `api/src/**`
- Tests: `api/test/**`

**Interfaces:**
- Consumes: suíte de testes das Tasks 1–10 e scripts `test`/`typecheck`.
- Produces: dependências atualizadas e script `"audit"` funcional.

- [ ] **Step 1: Registrar baseline de vulnerabilidades e adicionar script**

- Verificar a versão do Bun (`bun --version`) e se `bun audit` existe. Se existir, adicionar `"audit": "bun audit"` em `api/package.json`; se não existir, atualizar o Bun para versão com suporte ou configurar no script um equivalente funcional documentado (ex.: scanner compatível com `bun.lockb`), registrando a decisão no commit/README.
- Executar `cd api && bun run audit` (ou o comando equivalente configurado) e guardar o baseline de vulnerabilidades.

- [ ] **Step 2: Atualizar dependências vulneráveis**

Atualizar `dependencies`/`devDependencies` e lockfile (`bun install`/`bun update`) para versões sem vulnerabilidades conhecidas, priorizando correções dentro da mesma major; quando for necessário subir major (ex.: Elysia/plugins), adaptar imports e APIs afetadas em `src/http/authentication.ts`, `src/http/app.ts` e rotas, preservando os contratos da spec.

- [ ] **Step 3: Executar suíte + typecheck**

Run: `cd api && bun run test && bun run typecheck`
Expected: todos os testes PASS e nenhum erro de tipo. Se houver falhas por breaking changes, corrigir mantendo o comportamento especificado na spec.

- [ ] **Step 4: Rodar auditoria novamente**

Run: `cd api && bun run audit`
Expected: nenhuma vulnerabilidade `high`/`critical`. Se restar alguma sem correção disponível, documentar no commit/README e isolar mitigação antes de concluir.

- [ ] **Step 5: Commit**

```bash
git add api/package.json api/bun.lockb api/src api/test
git commit -m "chore(api): upgrade vulnerable dependencies"
```

---

### Task 12: Auditoria e atualização de dependências do front-end

**Files:**
- Modify: `web/package.json`
- Modify: `web/package-lock.json`
- Modify (se necessário): arquivos em `web/src/**`

**Interfaces:**
- Consumes: suíte Vitest e build/lint existentes.
- Produces: script `"audit": "npm audit --audit-level=high"` e dependências atualizadas.

- [ ] **Step 1: Baseline e script**

Adicionar `"audit": "npm audit --audit-level=high"` em `web/package.json`. Executar `cd web && npm run audit` e guardar o baseline de vulnerabilidades.

- [ ] **Step 2: Atualizar dependências vulneráveis**

Atualizar pacotes diretos/transitivos vulneráveis em `web/package.json` (`npm install`/`npm audit fix`), priorizando correções não-breaking; adaptar código se houver breaking change (ex.: APIs de libs de UI/rotas).

- [ ] **Step 3: Verificar com testes, build e lint**

Run: `cd web && npm test -- --run && npm run build && npm run lint`
Expected: todos os testes PASS (incluindo `order-status.spec.tsx`), build sem erros e lint sem warnings.

- [ ] **Step 4: Rodar auditoria novamente**

Run: `cd web && npm run audit`
Expected: nenhuma vulnerabilidade high/critical.

- [ ] **Step 5: Commit**

```bash
git add web/package.json web/package-lock.json web/src
git commit -m "chore(web): upgrade vulnerable dependencies"
```

---

### Task 13: Documentação de ambiente, testes e regressão final

**Files:**
- Modify: `api/README.md` (Scripts, Variáveis de ambiente, Banco de dados, Autenticação, Rotas, Verificação)
- Modify: `README.md` (Configuração e Verificação)
- Verify/Modify: `api/.env.local.example`
- Tests: toda a suíte `api` e comandos `web`

**Interfaces:**
- Consumes: todos os scripts/testes das Tasks 1–12.
- Produces: documentação fiel ao código pós-hardening e confirmação final de regressão.

- [ ] **Step 1: Atualizar `api/README.md`**

- Tabela de scripts: adicionar `test` (`bun test --preload ./test/setup.ts`), `typecheck` (`tsc --noEmit`) e `audit`.
- Variáveis de ambiente: adicionar `CORS_ORIGINS` (lista de URLs separadas por vírgula, obrigatória) e corrigir `JWT_SECRET_KEY` para mínimo de 32 caracteres.
- Banco de dados: incluir `0002_security_integrity_fixes.sql` na lista de migrações.
- Autenticação: atualizar para refletir que o magic link é enviado pelo Resend, tem validade de 15 minutos e uso único, que `POST /authenticate` responde `200 { ok: true }` sem enumerar e-mails, que o redirect sempre usa `AUTH_REDIRECT_URL` e que o cookie `auth` tem `HttpOnly`, `SameSite=Lax`, `Secure` em HTTPS, `Path=/` e `Max-Age=604800`; `signOut` limpa o cookie com `Path=/`.
- Rotas: remover a afirmação de que `POST /customers` não está registrado (ele está montado e retorna `201`).
- Seção Verificação: substituir “Sem testes automatizados...” por instruções com `docker compose up -d postgres_test`, `bun run test`, `bun run typecheck`, `bun run audit`, e explicar que toda a suíte exige o `postgres_test` ativo (o preload aplica migrações e valida que `DB_URL` aponta para o banco de teste).

- [ ] **Step 2: Atualizar `README.md` e conferir `.env.local.example`**

- Na tabela de configuração da API no `README.md`, incluir `CORS_ORIGINS` e descrever `JWT_SECRET_KEY` como segredo com mínimo de 32 caracteres.
- Na seção Verificação do `README.md`, substituir “sem suíte automatizada configurada” pelos comandos reais da API (`docker compose up -d postgres_test`, `bun run test`, `bun run typecheck`) e do Web (`npm test -- --run`, `npm run build`, `npm run lint`, `npm run audit`).
- Conferir `api/.env.local.example`: `CORS_ORIGINS="http://localhost:5173"` presente e `JWT_SECRET_KEY` com 32+ caracteres.

- [ ] **Step 3: Executar regressão completa da API**

Run: `cd api && docker compose up -d postgres_test && bun run test && bun run typecheck`
Expected: toda a suíte PASS; sem erros de tipo.

- [ ] **Step 4: Executar regressão completa do Web**

Run: `cd web && npm test -- --run && npm run build && npm run lint && npm run audit`
Expected: testes PASS, build/lint OK, audit sem high/critical.

- [ ] **Step 5: Commit**

```bash
git add api/README.md README.md api/.env.local.example
git commit -m "docs: document security hardening, env vars and verification"
```
