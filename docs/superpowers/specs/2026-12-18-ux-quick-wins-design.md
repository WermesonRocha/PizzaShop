# Quick Wins de UX — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação)
- **Escopo**: Web (`web/`) + API (`api/`) — melhorias de UX no painel do parceiro
- **Dependência**: Item 1 (Gestão de cardápio) concluído (rota `/menu` disponível para a command palette).

## 1. Objetivo

Resolver os quick wins do roadmap: busca global/atalhos, filtros salvos, paginação com itens por página, exportação CSV e padronização de skeletons/estados vazios.

## 2. Requisitos

### R1 — Busca global (Command Palette)
- Atalho `Cmd/Ctrl+K` abre dialog de busca.
- Navegação entre rotas (`/`, `/orders`, `/menu`) e ações rápidas (ex.: "Novo produto").
- Implementar com `Dialog` + listener de teclado (sem nova dependência) OU `cmdk` se adicionado.

### R2 — Filtros salvos (Pedidos)
- Persistir filtros (`customerName`, `orderId`, `status`, `perPage`) em `localStorage` com chave versionada (`pizzashop:orders:filters:v1`).
- Precedência: URL search params sobrescrevem no carregamento; `localStorage` é fallback inicial.
- Restaurar apenas no mount inicial.

### R3 — Paginação com "itens por página"
- Seletor 10/20/50 na tabela de pedidos.
- API: adicionar `perPage` validado (10/20/50) em `GET /orders` (atualmente fixo 10); resetar `page=1` ao mudar.
- Atualizar `GetOrdersQuery`, query key e cache.

### R4 — Exportação CSV
- Botão "Exportar CSV" na lista de pedidos.
- Escopo: exportar os pedidos da página atual filtrada (v1). Exportar todos os filtrados fica como melhoria futura (endpoint dedicado).
- Formatar valores em BRL (R$) e escapar campos CSV.

### R5 — Padronização de skeletons/estados vazios
- Checklist de páginas: `/`, `/orders`, `/menu`.
- Componentes: `MetricCardSkeleton`, `OrderTableSkeleton`, `OrderDetailsSkeleton`, skeleton do menu.
- Garantir textos de vazio consistentes e ações de retry.

## 3. Riscos

- Command palette depende da rota `/menu` (item 1).
- `perPage` exige mudança na API e migração de cache (query key).
- CSV precisa cuidado com vírgulas/aspas.

## 4. Critérios de aceite

- [ ] Command palette funcional com atalho.
- [ ] Filtros salvos/restaurados conforme precedência.
- [ ] Seletor de itens por página funcionando (API + web).
- [ ] Exportação CSV da página atual.
- [ ] Skeletons/estados vazios padronizados nas 3 páginas.
- [ ] Testes unitários + build + lint + screenshots.