# Relatórios Exportáveis — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — relatórios no painel do parceiro
- **Prioridade**: Média (item 8 do roadmap)

## 1. Objetivo

Permitir ao parceiro visualizar e exportar relatórios de faturamento, pedidos e produtos, com filtros por período e exportação CSV/PDF.

## 2. Contexto

- Métricas existentes: receita do mês, pedidos do mês/dia, cancelamentos, receita por período, produtos populares.
- Exportação CSV de pedidos já existe (quick win) na página de Pedidos (página atual).
- Não há página dedicada de relatórios nem PDF.

## 3. Escopo

### Em escopo
- Endpoint `GET /reports/summary?from&to` agregando receita/pedidos/cancelamentos/ticket médio no período.
- `GET /orders` com filtros `from`/`to` (data de criação) e suporte a busca de todos os pedidos do período (exportação).
- `GET /metrics/popular-products` com `from`/`to` opcionais.
- Página `/reports` com seleção de período (máx. 7 dias, alinhado ao endpoint diário) e resumo (receita total, pedidos, ticket médio, cancelamentos).
- Gráficos: receita diária no período, top produtos (com período).
- Exportação CSV (pedidos do período) e PDF/impressão (`window.print()` + CSS).
- Testes + verificação visual.

### Fora de escopo
- Comparativo semana a semana (v2).
- Relatórios por hora/dia da semana (v2).
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Dados (API)
- `GET /reports/summary?from&to`: `{ receipt, orders, canceledOrders, averageTicket }` (centavos).
- `GET /orders` aceita `from`/`to` (ISO) além de filtros existentes; paginação mantida para UI, exportação busca todas as páginas.
- `GET /metrics/popular-products` aceita `from`/`to` opcionais.

### R1.1 — Segurança de entrada (API)
- Todos os query params validados com Elysia `t` + Zod: `from`/`to` como ISO date-time; `pageIndex`/`perPage` numéricos; strings (`customerName`, `orderId`, `status`) com limites de tamanho e regex seguro.
- Usar apenas queries parametrizadas (Drizzle); nunca concatenar SQL.
- Rejeitar ranges inválidos (`from > to`) com 400; limitar período máximo (ex.: 31 dias) para evitar abuso.
- Mensagens de erro sem vazar detalhes internos.

### R2 — UI
- Date range picker (máx. 7 dias, alinhado ao endpoint diário).
- Cards de resumo: receita total, pedidos, ticket médio (fallback 0 se sem pedidos), cancelamentos.
- Gráficos (receita diária, top produtos) reutilizando componentes refatorados para aceitar `dateRange`.
- Botões "Exportar CSV" e "Imprimir/PDF".

### R2.1 — Segurança de entrada (Web)
- Validar/sanitizar inputs antes de enviar (Zod): datas ISO, strings com limite, enums de status.
- Escapar campos CSV (aspas, vírgulas, quebras) e prefixar `=` para evitar CSV injection.
- Renderização via React (sem `dangerouslySetInnerHTML`); sanitizar nomes de arquivo.

### R3 — Exportação
- CSV: pedidos do período, colunas definidas, BRL, escape, filename com período.
- PDF: `@media print` com classe `.print-report`.

### R4 — UX
- Estados loading/erro/vazio.
- Responsivo.
- Role guard (admin/manager).

## 5. Abordagem

1. API: summary endpoint + filtros from/to em orders e popular-products (com validação).
2. Web: clients atualizados + página `/reports` (com validação de inputs).
3. Refatorar charts para aceitar `dateRange` prop.
4. Print CSS `.print-report`.
5. Testes + screenshots.

## 6. Riscos

- Performance ao buscar todos os pedidos do período (exportação).
- PDF depende do navegador.

## 7. Critérios de aceite

- [ ] Página `/reports` funcional com período.
- [ ] Exportação CSV e PDF/impressão.
- [ ] Testes + build + lint + typecheck verdes.
- [ ] Screenshots sem overflow.