# Gestão de Cardápio (UI) — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — rota `/menu` (nova) no painel do parceiro
- **Prioridade**: Alta (item 1 do roadmap)

## 1. Objetivo

Criar uma tela no painel do parceiro para cadastrar, editar, remover e ativar/desativar produtos do cardápio, consumindo a API existente `PUT /menu`. Hoje a API já suporta a operação, mas não há interface no front-end.

### Metas de sucesso (mensuráveis)

- Nova rota `/menu` acessível no header/nav, protegida por autenticação.
- Listagem dos produtos do restaurante gerenciado com nome, descrição, preço (BRL) e status (ativo/inativo).
- CRUD completo funcionando: criar, editar, remover e alternar disponibilidade.
- Validações no cliente (nome obrigatório, preço ≥ 0, descrição opcional) e feedback de erro/sucesso.
- `npm test -- --run`, `npm run build` e `npm run lint` verdes; testes unitários para o formulário/lista.

## 2. Contexto

- API já possui `PUT /menu` (`api/src/http/routes/update-menu.ts`) com body:
  ```json
  { "products": { "newOrUpdatedProducts": [{ id?, name, description?, price }], "deletedProductIds": ["..."] } }
  ```
  - `price` é em reais (convertido para centavos no servidor).
  - Produtos sem `id` são criados; com `id` são atualizados; `deletedProductIds` remove.
- Não existe rota `GET /menu` nem `GET /products` no front; será necessário adicionar endpoint de leitura ou reutilizar dados. Opção: adicionar `GET /menu` na API retornando produtos do restaurante gerenciado.
- Schema `products`: `id`, `name`, `description`, `priceInCents`, `restaurantId`, `createdAt`, `updatedAt`. Falta campo `isActive`/`available` — adicionar `available boolean default true` (migração 0003) para suportar "disponibilidade".

## 3. Escopo

### Em escopo
- Nova rota `/menu` no web (página + nav link "Cardápio").
- Endpoint `GET /menu` na API (lista produtos do restaurante gerenciado).
- Campo `available` em `products` + migração.
- UI de listagem com ações (editar inline ou dialog), formulário de criação/edição, confirmação de exclusão, toggle de disponibilidade.
- Testes unitários (Vitest) para componentes principais e build/lint.

### Fora de escopo
- Upload de fotos de produtos (usar URL/texto por enquanto).
- Categorias/tags (futuro).
- Reordenação (drag-and-drop) — futuro.
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Leitura
- `GET /menu` retorna `{ products: [{ id, name, description, priceInCents, available, createdAt }] }` para o restaurante gerenciado; 401 se não autenticado ou não for gerente (alinhado a `getManagedRestaurantId`/`NotAManagerError`).

### R2 — Escrita
- Reutilizar `PUT /menu` existente; adicionar `available` ao schema de produto (opcional, default true) e persistir.

### R3 — Validação
- Nome obrigatório (min 1, max 80). Preço ≥ 0 e ≤ 100000 (R$ 1.000,00) como número. Descrição opcional (max 500). Disponibilidade boolean.

### R4 — UX
- Estados de loading (skeleton), erro (retry), vazio ("Nenhum produto cadastrado." + botão "Adicionar produto").
- Feedback de sucesso/erro via toast.
- Confirmação antes de excluir.
- Responsivo (mobile-first), sem overflow horizontal.

### R5 — Acessibilidade
- Formulários com labels, foco visível, botões com aria-label quando só ícone.

## 5. Abordagem de implementação

1. Migração `0003_add_product_available` adicionando coluna `available boolean not null default true`.
2. Endpoint `GET /menu` (Elysia) com `getManagedRestaurantId()` e query ordenada por `name`.
3. Página web `/menu` com React Query (`useQuery` para lista, `useMutation` para salvar/excluir).
4. Componentes: `MenuTable`, `ProductFormDialog`, `DeleteProductDialog`.
5. Nav link "Cardápio" no header.
6. Testes Vitest para `ProductFormDialog` (validação) e integração básica.

## 6. Riscos e mitigações

- **Concorrência na edição**: salvar envia lista completa; mitigar com invalidação de cache após sucesso.
- **Preço em reais vs centavos**: converter no cliente (R$ → centavos) e exibir formatado.
- **Migração em produção**: coluna com default true garante compatibilidade.

## 7. Critérios de aceite

- [ ] Rota `/menu` funcional e protegida.
- [ ] CRUD completo (criar, editar, excluir, toggle disponibilidade).
- [ ] Validações e feedbacks.
- [ ] Testes unitários + build + lint + typecheck verdes.
- [ ] Screenshots em dark/light e 5 resoluções sem overflow.