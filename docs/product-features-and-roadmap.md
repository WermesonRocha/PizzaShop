# PizzaShop — Funcionalidades e Roadmap de Produto

Data: 2026-12-18
Escopo: painel do parceiro (web) + API.

## 1. Funcionalidades existentes

### Autenticação e conta
- Cadastro de restaurante (`/sign-up`) e cadastro de cliente (API).
- Login por magic link por e-mail (`/sign-in` → envio de link → autenticação), com sessão via cookie.
- Logout.
- Perfil do gerente: visualização e edição (dialog "Perfil da loja").
- Leitura dos dados do restaurante gerenciado.

### Painel do parceiro (web)
- **Dashboard** (`/`):
  - Cards de métricas: receita do mês, pedidos do mês, pedidos do dia, cancelamentos do mês (com variação percentual).
  - Gráfico de receita diária no período (date range picker, pt-BR).
  - Gráfico de produtos populares (pizza).
  - Estados de loading/erro/vazio e retry.
- **Pedidos** (`/orders`):
  - Listagem paginada com filtros por ID, cliente e status.
  - Ações de ciclo de vida: aprovar, cancelar, despachar, marcar como entregue.
  - Detalhes do pedido em dialog (cliente, telefone, e-mail, tempo, itens, subtotais, total).
  - Estados de loading/erro/vazio e "Limpar filtros".
- Cardápio: API `update-menu` (back-end pronto; sem tela dedicada no front atual).
- Avaliações: criação e leitura.
- Tema claro/escuro/sistema com persistência.
- Layouts responsivos (mobile/tablet/desktop) sem overflow horizontal.

### Back-end (API)
- CORS, rate limit e autenticação por cookie.
- CRUD de pedidos e transições de status.
- Métricas agregadas (receita, pedidos, cancelamentos, produtos populares, receita por período).
- Envio de e-mail de autenticação.

## 2. Novas funcionalidades propostas

### Prioridade alta (valor direto ao parceiro)
1. Gestão de cardápio (UI) — hoje só existe API `update-menu`; criar tela para cadastrar/editar/remover produtos, categorias, preços, fotos e disponibilidade.
2. Horários de funcionamento — abrir/fechar loja, horários por dia, pausa temporária, modo "fechado".
3. Notificações em tempo real — SSE/WebSocket para novos pedidos e mudanças de status, com som/alerta e badge no header.
4. Impressão de comanda/cozinha — botão para imprimir ticket ao aprovar pedido.
5. Multi-usuário e papéis — admin, cozinha, entregador; permissões por rota/ação.

### Prioridade média (crescimento e operação)
6. Gestão de estoque/ingredientes — baixa automática por item vendido, alertas de estoque baixo.
7. Cupons e promoções — desconto por percentual/valor, frete grátis, validade, limite de uso.
8. Relatórios exportáveis — CSV/PDF de pedidos, faturamento por período, top produtos; comparativo semana a semana.
9. Avaliações com resposta — parceiro responde avaliações; moderação e destaque.
10. Agendamento de pedidos — cliente escolhe horário de entrega/retirada; calendário no painel.
11. Tracking de entrega — mapa com posição do entregador e ETA para o cliente.
12. Notificações push/e-mail — novos pedidos, avaliação recebida, relatório semanal.

### Prioridade baixa / estratégicas
13. Multi-loja (franquia) — um gerente gerencia várias unidades com seletor de loja.
14. Programa de fidelidade — pontos por pedido, resgate de descontos.
15. Integração de pagamento — Pix, cartão, conciliação automática de pedidos pagos.
16. Onboarding assistido — wizard de configuração inicial (dados, cardápio, horários).
17. Auditoria/logs — histórico de ações (quem aprovou/cancelou pedido e quando).
18. Chat com cliente — mensagens vinculadas ao pedido.

### Quick wins de UX
- Busca global e atalhos de teclado no painel.
- Filtros salvos e paginação com "itens por página".
- Exportação rápida da lista de pedidos.
- Skeletons/estados vazios já padronizados (feito no audit de UI).

## 4. Ordem de execução (próximos passos)

Ordem canônica: itens 1–18 por prioridade; item 19 (Quick wins) executa após o item 1.

Antes de desenvolver cada item, criar spec (`docs/superpowers/specs/`) e plano (`docs/superpowers/plans/`).

### Prioridade alta
1. Gestão de cardápio (UI) — spec/plan: `2026-12-18-menu-management-*` (em andamento).
2. Horários de funcionamento.
3. Notificações em tempo real.
4. Impressão de comanda/cozinha.
5. Multi-usuário e papéis.

### Prioridade média
6. Gestão de estoque/ingredientes.
7. Cupons e promoções.
8. Relatórios exportáveis.
9. Avaliações com resposta. ✅ Executado (spec/plano + implementação: migration 0009, GET/PATCH/POST, página /evaluations, testes API/Web, validação visual).
10. Agendamento de pedidos. ✅ Executado (spec/plano + implementação: migration 0010, disponibilidade, criação agendada com capacidade, cancelamento cliente, settings, lista/filtros, testes API/Web, validação visual).
11. Tracking de entrega. ✅ Executado (spec/plano + implementação: migration 0011, endpoints location/tracking/settings, geocoding best-effort, mapa Leaflet, testes API/Web, validação visual).
12. Notificações push/e-mail.

### Prioridade baixa / estratégicas
13. Multi-loja (franquia).
14. Programa de fidelidade.
15. Integração de pagamento.
16. Onboarding assistido.
17. Auditoria/logs.
18. Chat com cliente.

### Tarefa 19 — Quick wins de UX (spec/plan dedicados)
19. Resolução de todos os Quick wins — ver `docs/superpowers/specs/2026-12-18-ux-quick-wins-design.md` e `docs/superpowers/plans/2026-12-18-ux-quick-wins.md` (executar após item 1).
## 5. Acompanhamento (item 2 — Horários)

- Exceções/feriados nos horários de funcionamento (a implementar em spec/plan próprio).
- Auditoria/logs de alterações de horários (a implementar em spec/plan próprio).

## 6. Acompanhamento (item 3 — Notificações em tempo real)

- Multi-instância (Redis pub/sub) para SSE.
- Som bloqueado por autoplay até interação do usuário (fallback silencioso).
- Notificações push/e-mail (item 12).
- Produção cross-site pode exigir SameSite=None no cookie.
- Teste dedicado de broadcast na API (atualmente indireto).

## 7. Acompanhamento (item 4 — Impressão)

- Auto-print depende de gesto do usuário; manter botão manual sempre disponível como fallback.
- Integração com impressora térmica ESC/POS (hardware) — spec/plan próprio.

## 8. Acompanhamento (item 9 — Avaliações com resposta)

- Executado: migration 0009 (enum `evaluation_status`, colunas `response`, `responded_at`, `status`, `featured`, `updated_at`, CHECK `status='published' OR featured=false`); endpoints `GET /evaluations` (meta global + filtro), `PATCH /evaluations/:id` (resposta/moderação/destaque transacional) e `POST /evaluations` (trim + limite 1000); página `/evaluations` com resumo, filtro, paginação, dialog de resposta e ações; testes API (117) e Web (36); validação visual Playwright em 5 resoluções × dark/light sem overflow nem erros de console.
- Pendências menores registradas no ledger SDD: clamp de página muito alta no front, corrida de fechamento do dialog durante mutation, testes de erro de ações, centralização de parsing de JSON malformado, `data-testid` para reduzir fragilidade dos testes, squash dos commits de Task 3.

## 9. Acompanhamento (item 10 — Agendamento de pedidos)

- Executado: migration 0010 (`scheduledAt`, `schedulingEnabled`, `schedulingCapacityPerWindow`, índice e CHECK); endpoint público de disponibilidade; criação agendada com validação, lock de capacidade e rollback; cancelamento pelo cliente para pedidos agendados `pending`; settings `PATCH /managed-restaurant/scheduling`; `GET /orders` com `scheduledAt`, filtros e ordenação; painel com badge, filtro e agrupamento visual; testes API (186) e Web (44); validação visual Playwright em 5 resoluções × dark/light sem overflow nem erros.
- Pendências menores: alinhamento do fluxo imediato ao helper de timezone (desvio documentado); auto-print suprimido para pedidos agendados; `dispatch`/`deliver` bloqueados antes de `scheduledAt` com `SCHEDULED_NOT_DUE`; CSV/receipt/toast com `scheduledAt`; agrupamento visual apenas na página atual.

## 10. Acompanhamento (item 11 — Tracking de entrega)

- Executado: migration 0011 (`deliveryAddress`, `deliveryLatitude`, `deliveryLongitude`, `assignedDeliveryPersonId` em orders; `trackingEnabled` em restaurants; tabela `delivery_locations` com índice; limpeza de pontos ao finalizar/cancelar); endpoints `POST /orders/:id/location` (papel delivery/admin/manager, rate limit, broadcast SSE `order.location`), `GET /orders/:id/tracking` (coordenadas, trajetória, ETA por rota/Haversine, retry de geocoding), `PATCH /managed-restaurant/tracking`; geocoding best-effort (Nominatim) com cache no create order; painel com botão “Rastrear”, dialog Leaflet (marcadores, polyline, ETA, SSE), estados vazio/erro/desativado; toggle no perfil; testes API (221) e Web (48); validação visual Playwright em 5 resoluções × dark/light sem overflow nem erros de console. Correção de idle timeout SSE (heartbeat 5s) para evitar quedas de conexão.
