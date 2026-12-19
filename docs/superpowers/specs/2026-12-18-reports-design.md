# Relatórios Exportáveis — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — relatórios no painel do parceiro
- **Prioridade**: Média (item 8 do roadmap)

## 1. Objetivo

Permitir ao parceiro visualizar e exportar relatórios de faturamento, pedidos e produtos, com filtros por período e exportação CSV/PDF.

## 2. Contexto

- Métricas existentes: receita do mês, pedidos do mês/dia, cancelamentos, receita por período, produtos populares.
- Exportação CSV de pedidos já existe (quick win) na página de Pedidos.
- Não há página dedicada de relatórios nem PDF.

## 3. Escopo

### Em escopo
- Página `/reports` com seleção de período (date range) e resumo (receita total, pedidos, ticket médio, cancelamentos).
- Gráficos: receita diária no período, top produtos.
- Exportação CSV (pedidos do período, métricas agregadas).
- Exportação PDF via impressão do navegador (`window.print()` com CSS) ou biblioteca client-side.
- Testes + verificação visual.

### Fora de escopo
- Comparativo semana a semana (v2).
- Relatórios por hora/dia da semana (v2).
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Dados
- Reutilizar endpoints existentes (`daily-receipt-in-period`, `popular-products`, `month-receipt`, etc.).
- Opcional: endpoint `GET /reports/summary?from&to` agregando receita/pedidos/cancelamentos no período.

### R2 — UI
- Date range picker.
- Cards de resumo.
- Gráficos (receita diária, top produtos).
- Botões "Exportar CSV" e "Exportar PDF/Imprimir".

### R3 — Exportação
- CSV: pedidos do período (reutilizar helper) ou métricas agregadas.
- PDF: página imprimível com `@media print`.

### R4 — UX
- Estados loading/erro/vazio.
- Responsivo.

## 5. Abordagem

1. Página `/reports` com React Query.
2. Reutilizar componentes de gráfico do dashboard.
3. Exportação CSV via helper existente.
4. Impressão/PDF via `window.print()` + CSS.
5. Testes + screenshots.

## 6. Riscos

- Performance ao buscar todos os pedidos do período (paginação).
- PDF depende do navegador.

## 7. Critérios de aceite

- [ ] Página `/reports` funcional.
- [ ] Filtros por período.
- [ ] Exportação CSV e PDF/impressão.
- [ ] Testes + build + lint + typecheck verdes.
- [ ] Screenshots sem overflow.