# Gestão de Estoque/Ingredientes — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — estoque de produtos no painel do parceiro
- **Prioridade**: Média (item 6 do roadmap)

## 1. Objetivo

Controlar o estoque de produtos do cardápio, decrementando automaticamente ao vender e alertando quando o estoque estiver baixo.

## 2. Contexto

- `products` não possui campo de estoque.
- `create-order` cria itens sem validar/alterar estoque.
- Menu UI não exibe/edita estoque.

## 3. Escopo

### Em escopo
- Campo `stock` (integer, default 0) em `products` + migração.
- Decremento transacional de estoque ao criar pedido.
- Rejeição de pedido se estoque insuficiente (`PRODUCT_OUT_OF_STOCK`).
- Exibição/edição de estoque no cardápio.
- Alerta de estoque baixo (badge/indicador) no menu e dashboard.
- Testes API + Web.

### Fora de escopo
- Ingredientes/composição (receita) — futuro.
- Reposição/entrada de estoque manual avançada (apenas edição de quantidade).
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Dados
- `products.stock integer not null default 0`.
- Constraint `CHECK (stock >= 0)` no banco.
- Migração segura (default 0).

### R2 — Venda
- Ao criar pedido, validar estoque disponível para cada item.
- Se insuficiente: 400 `PRODUCT_OUT_OF_STOCK`, sem criar pedido.
- Decrementar estoque dentro da transação de criação do pedido.

### R3 — Menu
- `GET /menu` e `PUT /menu` incluem `stock`.
- UI exibe estoque e permite editar.
- Indicador de estoque baixo (≤ 5).

### R4 — Dashboard
- Card ou indicador de produtos com estoque baixo (opcional v1).

### R5 — Validação
- Estoque não negativo (min 0).

## 5. Abordagem

1. Migração `stock`.
2. Atualizar `PUT /menu` e `GET /menu` para `stock`.
3. Atualizar `create-order` com validação/decremento.
4. UI de menu com estoque e indicador.
5. Testes + verificação visual.

## 6. Riscos

- Concorrência: usar transação com `SELECT ... FOR UPDATE` ou decremento atômico.
- Produtos sem estoque (0) bloqueiam vendas; default 0 pode surpreender — considerar default alto? Usar 0 e exigir configuração.

## 7. Critérios de aceite

- [ ] Estoque decrementado ao vender.
- [ ] Pedido rejeitado se estoque insuficiente.
- [ ] UI exibe/edita estoque e alerta baixo.
- [ ] Testes + build + lint + typecheck verdes.