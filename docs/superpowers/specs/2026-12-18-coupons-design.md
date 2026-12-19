# Cupons e Promoções — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — gestão de cupons no painel do parceiro
- **Prioridade**: Média (item 7 do roadmap)

## 1. Objetivo

Permitir ao parceiro criar, listar e remover cupons de desconto (percentual ou valor fixo) com validade, limite de uso e valor mínimo de pedido.

## 2. Contexto

- Não existe entidade de cupom.
- Pedidos não referenciam cupom.
- Cliente aplica cupom no app do cliente (fora deste escopo); aqui é gestão.

## 3. Escopo

### Em escopo
- Tabela `coupons` (id, code, restaurantId, discountType, discountValue, minOrderValue, maxDiscount, usageLimit, usedCount, expiresAt, isActive).
- Endpoints CRUD: `GET /coupons`, `POST /coupons`, `DELETE /coupons/:id`.
- UI de gestão de cupons no painel (`/coupons`).
- Validação de código único por restaurante.
- Testes API + Web.

### Fora de escopo
- Aplicação de cupom no pedido (customer app).
- Cupons de frete grátis (pode ser adicionado depois).
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Dados
- `coupons` com campos acima; `code` uppercase, unique por restaurante.
- `usedCount` default 0.

### R2 — API
- `GET /coupons`: lista cupons do restaurante gerenciado.
- `POST /coupons`: cria cupom (validação de código, tipo, valor, validade).
- `DELETE /coupons/:id`: remove cupom (apenas do restaurante gerenciado).

### R3 — Validação
- Código: 3–20 chars, alfanumérico + `-`/`_`, uppercase.
- Tipo: `percentage` (0–100) ou `fixed` (≥0).
- `minOrderValue` ≥ 0 (centavos).
- `maxDiscount` ≥ 0 (centavos), opcional.
- `usageLimit` ≥ 1 opcional.
- `expiresAt` opcional (ISO date).

### R4 — UX
- Tabela de cupons com status (ativo/expirado/esgotado).
- Formulário de criação.
- Confirmação de exclusão.
- Estados loading/erro/vazio.

### R5 — Acessibilidade
- Labels, aria-labels.

## 5. Abordagem

1. Migração `coupons`.
2. Endpoints CRUD.
3. Página `/coupons` no web.
4. Nav link.
5. Testes + verificação.

## 6. Riscos

- Concorrência no incremento de `usedCount` (futuro, quando aplicar).
- Códigos duplicados (unique constraint).

## 7. Critérios de aceite

- [ ] CRUD de cupons funcional.
- [ ] Validações.
- [ ] Testes + build + lint + typecheck verdes.
- [ ] Screenshots sem overflow.