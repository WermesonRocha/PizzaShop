# Hardening de Segurança — Especificação Técnica

- **Data**: 2026-12-17
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: API (`api/`) e Web (`web/`) do monorepo PizzaShop

## 1. Objetivo

Eliminar as vulnerabilidades e fragilidades identificadas na revisão do código legado (dependências de ~2024, CORS permissivo, sessão/cookie frágeis, magic link inseguro, redirect aberto, problemas de autorização/isolamento por restaurante, divergências de schema e endpoints sem validação/tratamento de erro), **com testes automatizados que garantam que as correções não introduzam regressões**.

### Metas de sucesso (mensuráveis)

- Zero vulnerabilidades `high`/`critical` reportadas pelas auditorias de dependências da API e do Web no momento da entrega.
- Todos os requisitos R1–R11 implementados com testes automatizados verdes.
- `cd api && bun run test && bun run typecheck` e `cd web && npm test -- --run && npm run build && npm run lint && npm run audit` verdes.
- Nenhum segredo, código de magic link ou token exposto em resposta HTTP ou log.

## 2. Contexto e problemas encontrados

| ID | Problema | Local |
|---|---|---|
| V1 | Dependências desatualizadas (~2024) e lockfiles antigos, sem auditoria automatizada | `api/package.json`, `web/package.json` |
| V2 | CORS reflete qualquer `Origin` não nulo com `credentials: true` | `api/src/http/server.ts` |
| V3 | Cookie de sessão sem `secure` e `sameSite`; JWT sem expiração (`exp`) | `api/src/http/authentication.ts` |
| V4 | `JWT_SECRET_KEY` aceita qualquer string não vazia (exemplo `my-super-secret-key` com menos de 32 caracteres) | `api/src/env.ts`, `api/.env.local.example` |
| V5 | Magic link não é enviado por e-mail; o link/código é exposto em `console.log` | `api/src/http/routes/send-authentication-link.ts` |
| V6 | `POST /authenticate` sem rate limiting e com enumeração de e-mails (401 para desconhecido) | `api/src/http/routes/send-authentication-link.ts` |
| V7 | Enum `order_status` do SQL contém `approved` ausente no schema Drizzle | `api/drizzle/0000_broken_madelyne_pryor.sql`, `api/src/db/schema/orders.ts` |
| V8 | FK `evaluations.restaurant_id` referencia `users(id)` em vez de `restaurants(id)` | `api/src/db/schema/evaluations.ts`, `api/drizzle/0000_broken_madelyne_pryor.sql` |
| V9 | `GET /evaluations` não filtra por restaurante do gerente | `api/src/http/routes/get-evaluations.ts` |
| V10 | `POST /evaluations` aceita qualquer `restaurantId` e qualquer usuário autenticado | `api/src/http/routes/create-evaluation.ts` |
| V11 | `POST /customers` já está montado em `server.ts`, porém retorna `401` no sucesso, não retorna `400` para body inválido e não trata e-mail duplicado | `api/src/http/routes/register-customer.ts`, `api/src/http/server.ts` |
| V12 | `POST /restaurants` não é transacional e não trata e-mail duplicado | `api/src/http/routes/register-restaurant.ts` |
| V13 | `POST /restaurants/:id/orders` aceita `quantity` sem mínimo/máximo e itens vazios/ilimitados; erros genéricos viram 500 | `api/src/http/routes/create-order.ts` |
| V14 | `GET /metrics/popular-products` engole exceções e retorna `undefined` (HTTP 200), e a consulta não ordena o top 5 | `api/src/http/routes/get-popular-products.ts` |
| V15 | API sem infraestrutura de testes automatizados nem script de typecheck; `tsconfig.json` combina `composite` e `noEmit` | `api/package.json`, `api/tsconfig.json` |
| V16 | Open redirect em `GET /auth-links/authenticate`: o parâmetro `redirect` da query é usado diretamente em `set.redirect`; o magic link também tem validade de 7 dias | `api/src/http/routes/authenticate-from-link.ts` |

## 3. Escopo

### Em escopo

- Correções V1–V16 na API e auditoria/upgrade de dependências também no front-end.
- Infraestrutura mínima de testes de integração da API (Bun test + banco PostgreSQL de teste via Docker), typecheck e testes de regressão.
- Novas variáveis de ambiente, atualização de `.env.local.example` e da documentação de ambiente/verificação (`api/README.md`, `README.md`).
- Criação de snapshot Drizzle correspondente à migração `0002`.

### Fora de escopo

- Novas funcionalidades de produto (ex.: abrir/fechar restaurante, painel de clientes).
- Redesign visual do front-end.
- Troca de banco, ORM, framework HTTP ou arquitetura de monorepo.
- Alterações de regras de negócio não relacionadas à segurança.
- Revogação distribuída/stateful de JWT ou rate limiting compartilhado entre múltiplas instâncias (ver Riscos e Mitigações).

## 4. Decisões de arquitetura e abordagens

### 4.1 Estratégia de entrega

Abordagens consideradas:

1. **Big-bang** (todas as correções + upgrade de deps de uma vez): descartada por alto risco de regressão sem rede de testes.
2. **Incremental por camadas** (escolhida): primeiro criar a base de testes/integração e app factory, depois corrigir cada vulnerabilidade com testes de regressão, e só então atualizar dependências. Cada tarefa deixa o sistema funcionando e testado.
3. **Apenas correções manuais sem testes**: descartada por não atender ao requisito de evitar bugs.

Ordem de execução: R11 (infraestrutura de testes/typecheck) → R5 (schema/migração) → R2 (CORS) → R3 (sessão/JWT) → R4 (magic link/redirect) → R6 (avaliações) → R7 (clientes) → R8 (restaurantes) → R9 (pedidos) → R10 (produtos populares) → R1 (dependências API e Web) → atualização de documentação/regressão final. A numeração R1–R11 identifica requisitos, não a ordem de execução.

### 4.2 Testabilidade da API

- Separar a construção do app (`buildApp()` em `api/src/http/app.ts`) do `listen()` (`api/src/http/server.ts`).
- Testes de integração usam `app.handle(new Request(...))`, sem abrir porta.
- Testes usam um banco PostgreSQL dedicado (`pizzashop_test`, porta `5433`) definido em `docker-compose.yml` (serviço `postgres_test`) e configurado por `TEST_DATABASE_URL` (default `postgresql://docker:docker@localhost:5433/pizzashop_test`).
- O app e o migrador leem `DB_URL` (via `env.ts`). Portanto `api/test/setup.ts` (preload do Bun test) deve **forçar incondicionalmente** todas as variáveis de ambiente de teste antes de qualquer import da aplicação: `DB_URL = TEST_DATABASE_URL ?? default de teste`, `API_BASE_URL`, `AUTH_REDIRECT_URL`, `JWT_SECRET_KEY` (32+ caracteres), `RESEND_API_KEY` e `CORS_ORIGINS`. Deve ainda validar que `DB_URL` aponta para o banco de teste (porta `5433` ou nome `pizzashop_test`), abortando se não apontar, para nunca executar `TRUNCATE` no banco de desenvolvimento.
- Como imports ESM são hoisted, `setup.ts` define `process.env` no topo e só então importa dinamicamente (`await import(...)`) o helper que carrega `db`/migrador. Aplica as migrações e encerra a conexão de migração.
- Cada arquivo de teste limpa as tabelas com `beforeEach(resetDatabase)` (`TRUNCATE TABLE order_items, orders, evaluations, products, restaurants, auth_links, users RESTART IDENTITY CASCADE`).
- Toda a suíte (inclusive testes unitários) exige o `postgres_test` ativo, pois o preload executa migrações; isso deve estar documentado na seção de verificação.
- O envio de e-mail é mockado nos testes (`mock.module` + import dinâmico do app após o mock) para não fazer chamadas de rede ao Resend.

### 4.3 Novas variáveis de ambiente e mudanças de configuração

| Variável | Obrigatória | Regra |
|---|---|---|
| `CORS_ORIGINS` | Sim | Lista separada por vírgula de URLs válidas (origens permitidas, allowlist exata) |
| `JWT_SECRET_KEY` | Sim | Passa a exigir mínimo de 32 caracteres |

- `api/.env.local.example` deve ser atualizado com `CORS_ORIGINS="http://localhost:5173"` e `JWT_SECRET_KEY` de exemplo com 32+ caracteres.
- `secure` do cookie é derivado de `API_BASE_URL.startsWith('https://')`; `sameSite` fixo em `'lax'`.
- `env.ts` é importado também por `migrate.ts`, `seed.ts` e `drizzle.config.ts`; portanto ambientes existentes precisam atualizar `.env.local` com `CORS_ORIGINS` e segredo de 32+ caracteres antes de rodar qualquer comando CLI.

### 4.4 Contrato de erros HTTP

Classes de erro em `api/src/http/routes/errors/`, mapeadas no `onError` do plugin `authentication` para rotas que usam esse plugin:

| Classe / origem | HTTP | `code` | `message` |
|---|---|---|---|
| `UnauthorizedError` | 401 | `UNAUTHORIZED` | `Unauthorized.` |
| `NotAManagerError` | 401 | `NOT_A_MANAGER` | `User is not a restaurant manager.` |
| `ForbiddenError` | 403 | `FORBIDDEN` | `Forbidden.` |
| `NotFoundError(message)` | 404 | `NOT_FOUND` | mensagem informada (default `Not found.`) |
| `BadRequestError(message, code = 'BAD_REQUEST')` | 400 | `code` informado (default `BAD_REQUEST`) | mensagem informada |

- `BadRequestError` aceita código customizado (`PRODUCT_NOT_AVAILABLE`) e expõe `readonly code: string`.
- O `onError` retorna `{ code: errorCode, message: error.message }`, onde `errorCode` é `error.code` quando a propriedade existir e for string, senão o `code` do switch (evitando erro de tipo em `strict`).
- Rotas públicas sem `authentication` retornam respostas JSON inline: `400 { code: 'VALIDATION_ERROR', issues }` (Zod em `POST /customers`), `409 { code: 'EMAIL_ALREADY_EXISTS' }` (`POST /customers` e `POST /restaurants`), `429 { code: 'TOO_MANY_REQUESTS', message }` (`POST /authenticate`).
- Validações de schema Elysia/TypeBox (`POST /restaurants`, `POST /authenticate`, `POST /restaurants/:restaurantId/orders`) continuam retornando HTTP 422 (padrão do Elysia 0.7).
- Precedência em `POST /restaurants/:restaurantId/orders`: validação de schema (422) → autenticação (401) → usuário inexistente ou papel diferente de `customer` (403) → restaurante inexistente (404) → produto inexistente/de outro restaurante (400 `PRODUCT_NOT_AVAILABLE`).

### 4.5 Alternativas avaliadas e descartadas

| Decisão | Escolhida | Alternativas descartadas e motivo |
|---|---|---|
| Rate limit do magic link | Limiter em memória por e-mail normalizado, com relógio injetável e limpeza de chaves expiradas | Redis/banco compartilhado: adiciona infraestrutura fora do escopo atual; limiter por IP: exige confiança em proxy/cabeçalhos e fica registrado como risco residual |
| Banco de testes | PostgreSQL real em Docker (`postgres_test` na porta 5433) | SQLite/mocks: não exercitam enums, FKs, transações e `TRUNCATE ... CASCADE` reais |
| Correção de enum/FK | Migração SQL `0002` com limpeza/migração de dados + snapshot Drizzle | Recriar tabelas do zero: perda de dados e locks maiores; deixar divergência: mantém corrupção/integridade quebrada |
| CORS | Allowlist exata via `CORS_ORIGINS` no plugin `@elysiajs/cors` | Refletir `Origin` recebido (atual): inseguro; proxy reverso: fora do escopo do monorepo |
| `secure` do cookie | Derivado de `API_BASE_URL.startsWith('https://')` | Sempre `true`: quebra desenvolvimento local em HTTP; `NODE_ENV`: não reflete o protocolo real da API |
| Erros HTTP | Classes de domínio para rotas autenticadas + respostas inline nas rotas públicas | `onError` global no app: exigiria mover validações/tratamento de todas as rotas e ampliaria o escopo |
| Redirect do magic link | Ignorar `query.redirect` e sempre redirecionar para `env.AUTH_REDIRECT_URL` | Allowlist de redirects: desnecessária, pois o único destino legítimo é o configurado; manter parâmetro livre: open redirect |

## 5. Requisitos detalhados e critérios de aceite

### R1 — Dependências e auditoria (V1)

- Executar auditoria e atualizar dependências vulneráveis em `api` e `web` para versões corrigidas, mantendo (quando possível) as mesmas major versions; adaptar código/testes quando houver breaking changes.
- Adicionar scripts de auditoria: `api`: `"audit": "bun audit"` (se o subcomando não existir na versão do Bun instalada, atualizar o Bun ou usar ferramenta equivalente documentada); `web`: `"audit": "npm audit --audit-level=high"`.
- Adicionar script `"typecheck": "tsc --noEmit"` na API e garantir que ele funciona (ver R11).
- Critério de aceite: `api` tests/typecheck e `web` test/build/lint passam após atualização; nenhuma vulnerabilidade `high`/`critical` reportada pela auditoria no momento da entrega.

### R2 — CORS restritivo (V2)

- `server.ts`/`app.ts` usa `CORS_ORIGINS` como allowlist exata de origens.
- Requisição com `Origin` permitido recebe `Access-Control-Allow-Origin` igual à origem.
- Requisição com `Origin` não permitido ou sem `Origin` não recebe `Access-Control-Allow-Origin`.
- Preflight `OPTIONS` segue a mesma allowlist.
- Testes: `api/test/cors.test.ts` usando uma rota que responda 200 com sessão válida (`GET /me` autenticado) para o caso permitido e verificando ausência do header nos casos negados e no preflight.

### R3 — Sessão, cookie e JWT (V3, V4)

- `envSchema` exportado de `api/src/env.ts`; rejeita `JWT_SECRET_KEY` com menos de 32 caracteres.
- Plugin JWT configurado com `exp: '7d'` (o `@elysiajs/jwt` 0.7 descarta `exp` passado em `jwt.sign` e define a expiração via opção do plugin, que grava o claim `exp` no JWT assinado; `jose` rejeita tokens expirados).
- Cookie `auth`: `httpOnly: true`, `sameSite: 'lax'`, `secure: API_BASE_URL` usar HTTPS, `maxAge: 604800`, `path: '/'`.
- `buildAuthCookieOptions(apiBaseUrl)` exportado de `api/src/http/authentication.ts`.
- `signOut` limpa o cookie `auth` com o mesmo `path: '/'` (e atributos coerentes), usando `expires` no passado/`maxAge: 0` em vez do `removeCookie` padrão (que não envia `Path=/`).
- Testes: validação de env com segredo curto; unidade para opções de cookie com `http://` e `https://`; atributos do `Set-Cookie` em login (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`); `signOut` envia `Set-Cookie` expirando `auth` com `Path=/`; JWT assinado/verificado contém claim `exp` ≈ `iat + 7 dias`; token expirado (avançando o relógio do teste com `setSystemTime`) retorna 401 em `GET /me`.

### R4 — Magic link, redirect e anti-enumeração (V5, V6, V16)

- Criar `api/src/mail/send-authentication-link.ts` com `sendAuthenticationEmail({ to, authLink })` chamando `resend.emails.send` com o template existente `api/src/mail/templates/authentication-magic-link.tsx`.
- Remover `console.log` do link e não logar código/link em nenhum nível.
- `POST /authenticate` responde HTTP `200 { ok: true }` para qualquer e-mail válido, existente ou não (exceto `422` para body inválido e `429` quando o rate limit for excedido). Para e-mail inexistente não cria `auth_links` nem envia e-mail.
- Para e-mail existente: remove links anteriores do usuário, cria novo link e envia e-mail. Em falha do envio, capturar o erro, apagar o link criado, logar apenas mensagem genérica sem código/link e ainda responder `200 { ok: true }`.
- Rate limit em memória: máximo de 5 solicitações por e-mail normalizado (`trim().toLowerCase()`) a cada 15 minutos, verificado **antes** da busca do usuário (assim e-mails existentes e inexistentes têm o mesmo comportamento 200/429). Excedente retorna HTTP `429` com `{ code: 'TOO_MANY_REQUESTS', message }`. Limpar chaves expiradas para evitar crescimento ilimitado.
- Código do magic link válido por 15 minutos e uso único; código inexistente, expirado ou já utilizado retorna `401 UNAUTHORIZED`.
- `GET /auth-links/authenticate` sempre redireciona para `env.AUTH_REDIRECT_URL`, ignorando `query.redirect` (mantido opcional na query por compatibilidade com links antigos); nunca usar URL arbitrária da query em `set.redirect`.
- Testes: `api/test/authenticate.test.ts` (mock de e-mail com import dinâmico do app; e-mail desconhecido 200 sem criar link/enviar; e-mail conhecido cria 1 link, invalida anterior e envia uma vez; `sent` contém o link/código, mas resposta HTTP e log capturado não contêm código/link; falha de envio retorna 200 e remove o link; código expirado/reutilizado 401; `redirect=https://evil.example` não altera o destino do `Location` para domínio externo). Rate limit testado com e-mails distintos por cenário: 5 primeiras solicitações `200`, 6ª `429` com `code: 'TOO_MANY_REQUESTS'`, tanto para e-mail existente quanto inexistente.

### R5 — Integridade de schema (V7, V8)

- Corrigir `evaluations.restaurantId` no schema Drizzle para referenciar `restaurants.id` (`onDelete: 'cascade'`).
- Nova migração `api/drizzle/0002_security_integrity_fixes.sql` (entrada completa em `api/drizzle/meta/_journal.json` com `idx: 2`, `version: "5"`, `when`, `tag` e `breakpoints: true`, e snapshot `api/drizzle/meta/0002_snapshot.json` derivado do `0001` com a FK atualizada):
  - remove avaliações com `restaurant_id` inválido (não existente em `restaurants`), antes de criar a nova FK;
  - troca a FK `evaluations_restaurant_id_users_id_fk` por `evaluations_restaurant_id_restaurants_id_fk` referenciando `restaurants(id) ON DELETE CASCADE`;
  - converte pedidos com status `'approved'` para `'processing'` (semântica do fluxo atual: aprovação leva o pedido a processamento);
  - recria o enum `order_status` sem `'approved'`, na ordem `pending`, `canceled`, `processing`, `delivering`, `delivered`: `DROP DEFAULT` da coluna, criar novo tipo, converter com `ALTER COLUMN ... TYPE ... USING status::text::...`, remover tipo antigo, renomear e restaurar `DEFAULT 'pending'`.
  - usar `--> statement-breakpoint` entre comandos.
- A remoção de avaliações órfãs e a conversão de status são irreversíveis: documentar em comentário na migração e exigir backup antes da aplicação em produção (ver Riscos e Mitigações).
- Testes: `api/test/db-integrity.test.ts` inspeciona `information_schema`/`pg_enum`, tenta inserir avaliação com restaurante inexistente **e com um id de usuário existente que não seja restaurante** (deve falhar), insere avaliação com restaurante válido (deve passar), e tenta inserir pedido com status `'approved'` via SQL (deve ser rejeitado pelo banco).

### R6 — Autorização de avaliações (V9, V10)

- `GET /evaluations`: usa `getManagedRestaurantId()` e filtra por `evaluations.restaurantId = restaurantId`.
- `POST /evaluations`: exige usuário existente com `role === 'customer'` (senão `ForbiddenError` 403); exige restaurante existente (senão `NotFoundError` 404).
- Testes: `api/test/evaluations.test.ts` cobrindo listagem isolada entre dois restaurantes, criação por cliente, bloqueio de gerente, restaurante inexistente e `GET` por cliente sem `restaurantId` no JWT (401).

### R7 — Cadastro de cliente (V11)

- `registerCustomer` já está montado em `server.ts`; não é necessário registrá-lo novamente.
- Sucesso retorna HTTP `201` e cria usuário com `role: 'customer'`.
- Body inválido retorna `400` com `code: 'VALIDATION_ERROR'`; e-mail duplicado retorna `409` com `code: 'EMAIL_ALREADY_EXISTS'`.
- Testes: `api/test/register-customer.test.ts`; baseline atual falha porque o sucesso retorna `401` (não 404).

### R8 — Cadastro de restaurante (V12)

- Executar criação de usuário manager + restaurante dentro de `db.transaction`.
- E-mail duplicado retorna `409` `{ code: 'EMAIL_ALREADY_EXISTS' }` sem criar registros parciais (pré-checagem e tratamento de violação única `23505`).
- Manter HTTP `204` no sucesso.
- Testes: `api/test/register-restaurant.test.ts` (sucesso 204; duplicado 409 e contagens inalteradas; e-mail inválido 422; rollback forçado com constraint temporária `CHECK (name <> 'FORCE_ROLLBACK')` que faça o insert do restaurante falhar e comprove ausência de usuário órfão).

### R9 — Criação de pedido (V13)

- Body: `items` com mínimo de 1 e máximo de 50 itens; `productId` string não vazia; `quantity` inteiro entre 1 e 99 (validação Elysia → 422).
- Restaurante inexistente → `404` `{ code: 'NOT_FOUND' }`.
- Usuário ausente ou sem papel `customer` → `403` `{ code: 'FORBIDDEN' }`; não autenticado → `401`.
- Produto não pertencente ao restaurante/inexistente → `400` `{ code: 'PRODUCT_NOT_AVAILABLE' }`.
- Precedência conforme 4.4.
- Testes: `api/test/create-order.test.ts` (sucesso 201 com total calculado e item; `quantity: 0`, `quantity: 100`, `items: []`, `items` com 51 entradas → 422; restaurante inexistente 404; produto inválido 400; gerente 403).

### R10 — Tratamento de erro em produtos populares (V14)

- Remover `try/catch` que silencia erros em `get-popular-products.ts`; deixar o erro propagar (HTTP 500, sem retornar 200 vazio).
- Ordenar o resultado por `amount` decrescente antes de limitar a 5 (`top 5` determinístico).
- Testes: `api/test/popular-products.test.ts` (dados válidos retornam 200 com array limitado a 5 e em ordem decrescente de `amount`; quando a consulta falha — por exemplo, renomeando temporariamente `order_items` no banco de teste e restaurando em `finally` — a rota responde 500 e não 200 vazio).

### R11 — Infraestrutura de testes e typecheck da API (V15)

- `api/package.json` passa a ter `"test": "bun test --preload ./test/setup.ts"` e `"typecheck": "tsc --noEmit"`.
- Remover `"composite": true` de `api/tsconfig.json` (não há project references) para que `tsc --noEmit` funcione.
- Serviço `postgres_test` no `docker-compose.yml` (porta `5433`, banco `pizzashop_test`, volume próprio).
- `test/setup.ts` e `test/helpers/*` para configuração forçada de ambiente (antes de importar a aplicação), validação de que o banco é o de teste, reset de banco, criação de usuários/restaurantes, login via magic link e requisição JSON.
- Critério de aceite: `cd api && docker compose up -d postgres_test && bun run test && bun run typecheck` executa toda a suíte com banco de teste ativo.

## 6. Estratégia de testes

- **Integração HTTP**: `buildApp()` + `app.handle(Request)` contra PostgreSQL de teste; valida status, headers, JSON e estado do banco.
- **Unidade**: `envSchema` (segredos/URLs/CORS), options de cookie, rate limiter (com relógio injetável e limpeza de chaves).
- **Banco**: inspeção de `information_schema`/`pg_enum`, tentativas de insert para FKs/enum e teste de rollback transacional com constraint temporária.
- **Front-end**: testes existentes (`npm test -- --run`), `npm run build`, `npm run lint` e `npm run audit` após upgrades.
- Todos os testes devem ser determinísticos, limpar o banco entre casos (`beforeEach(resetDatabase)`), usar e-mails distintos por cenário de rate limit e não depender de rede externa.
- Toda a suíte da API exige o serviço `postgres_test` ativo (`docker compose up -d postgres_test`).

## 7. Critérios globais de aceite

1. Todos os requisitos R1–R11 e correções V1–V16 implementados com testes correspondentes passando.
2. `cd api && bun run test && bun run typecheck` e `cd web && npm test -- --run && npm run build && npm run lint` verdes; scripts de auditoria sem vulnerabilidades `high`/`critical`.
3. Nenhum segredo/token/código de link logado ou exposto em resposta; nenhum CORS aberto; cookie com `HttpOnly`, `SameSite=Lax` e `Secure` quando HTTPS; JWT com expiração; redirect do magic link restrito a `AUTH_REDIRECT_URL`; validações e autorizações cobertas por teste.
4. Migração `0002` aplicável em banco existente (com limpeza documentada de dados inválidos, backup exigido e snapshot/journal consistentes) e em banco novo.
5. Variáveis de ambiente documentadas em `.env.local.example`, `api/README.md` e `README.md`; seção de verificação da API atualizada com testes e typecheck.

## 8. Riscos e Mitigações

| Risco | Impacto | Mitigação | Risco residual |
|---|---|---|---|
| Falha no provedor de e-mail (Resend) | Usuário não recebe o link; exceção poderia revelar existência do e-mail | Capturar erro, apagar o link criado, logar mensagem genérica sem código/link e responder `200 { ok: true }` para existentes e inexistentes | Diferença de latência entre envio e retorno imediato pode ser observável; mitigável futuramente com envio assíncrono/fila |
| Rate limiter em memória | Não é compartilhado entre réplicas, zera em restart e não bloqueia rotação de e-mails/IPs | Normalizar e-mail, verificar antes do lookup, TTL/limpeza de chaves, relógio injetável nos testes | Sem limite por IP/global e sem persistência compartilhada nesta entrega; documentado como limitação de instância única |
| Deploy cross-site de front e API com `SameSite=Lax` | Cookie pode não ser enviado em requisições cross-site reais | Pressuposto: front e API são same-site (ex.: subdomínios do mesmo domínio registrável) e HTTPS em produção; `Secure` derivado de `API_BASE_URL` | Deploy cross-site exigiria `SameSite=None; Secure` e decisão explícita futura |
| Migração `0002` destrutiva (remove avaliações órfãs e converte `approved` → `processing`) | Perda de avaliações com FK inválida e mudança de status legado | Backup obrigatório antes de produção; migração documentada; mapeamento semântico para `processing`; teste em banco novo/legado | Dados removidos não são recuperáveis sem backup; lock de tabela durante recriação do enum |
| Novas variáveis obrigatórias (`CORS_ORIGINS`, segredo 32+ caracteres) | Boot da API, `migrate`, `seed` e `drizzle-kit` falham em ambientes existentes | Atualizar `.env.local.example`, `api/README.md`, `README.md` e orientar atualização do `.env.local` antes do deploy | Ambientes não atualizados falham rapidamente na inicialização (fail-fast desejado) |
| Expiração de JWT (`exp: '7d'`) e rotação de segredo | Sessões existentes são invalidadas; token copiado continua válido até expirar; logout só limpa cookie | Expiração validada pelo `jose`; cookie `httpOnly`/`SameSite`/`Secure`; logout remove cookie | Sem revogação server-side por token; aceito como risco residual |
| Open redirect e validade do magic link | Phishing/redirect para domínio arbitrário e uso tardio de link vazado | Ignorar `query.redirect` e redirecionar sempre para `AUTH_REDIRECT_URL`; validade de 15 minutos e uso único; sem log do código | Código ainda trafega na URL do e-mail e histórico do navegador; mitigado por validade curta e uso único |
| Upgrades de dependências com breaking changes | Regressões em API/Web | Ordem incremental, testes/typecheck/build/lint antes e depois, auditoria reexecutada | Vulnerabilidades sem correção disponível devem ser registradas e mitigadas antes da entrega |
| Suíte de testes depende de Docker/PostgreSQL de teste | CI/local sem `postgres_test` falha | Documentar `docker compose up -d postgres_test`; guard que impede apontar para banco de dev; helpers isolados | Necessidade de provisionar serviço no CI |

## 9. Melhorias futuras registradas (front-end)

- **Proteção de rotas mais robusta**: substituir o guard atual do `AppLayout` por um componente reutilizável de proteção de rota (ex.: `ProtectedRoute`) com verificação de sessão e de papel (`role === 'manager'`), além de cache global de autenticação para evitar chamadas repetidas a `/me`.
- **Distinção de perfis**: bloquear/redirecionar usuários autenticados que não sejam `manager` (ex.: exibir “Acesso não autorizado” em vez de apenas redirecionar para `/sign-in`).
- **Aplicação do cliente final**: o front-end atual cobre apenas o painel do parceiro (manager). A experiência de pedidos para clientes finais ainda não existe e deve ser um app/área separada, consumindo os endpoints públicos já disponíveis (`POST /customers`, `POST /restaurants/:restaurantId/orders`).
- **Permissões/roles**: hoje existem apenas `manager` e `customer` no banco. Papéis administrativos (admin/superadmin) e telas de gestão de permissões ainda não foram implementados.
