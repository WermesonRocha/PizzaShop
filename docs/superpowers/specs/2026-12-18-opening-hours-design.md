# Horários de Funcionamento — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) + API (`api/`) — rota `/opening-hours` no painel do parceiro
- **Prioridade**: Alta (item 2 do roadmap)

## 1. Objetivo

Permitir ao parceiro configurar horários de funcionamento por dia da semana, abrir/fechar a loja manualmente (pausa temporária) e exibir o status atual (aberto/fechado).

## 2. Contexto

- Schema `restaurants` não possui campos de horário nem status manual.
- Existe `update-profile` para nome/descrição; pode ser estendido ou criar rota dedicada.
- Pedidos são criados por clientes a qualquer hora hoje; não há bloqueio por horário (fora de escopo inicial).

## 3. Escopo

### Em escopo
- Tabela `restaurant_opening_hours` (dayOfWeek 0–6, openTime, closeTime, closed).
- Campos em `restaurants`: `isManuallyClosed boolean default false`.
- Endpoints `GET /opening-hours` e `PUT /opening-hours`.
- Página `/opening-hours` com UI de configuração e toggle manual.
- Exibição do status (Aberto/Fechado) no header ou dashboard.
- Testes (API + Web) e verificação visual.

### Fora de escopo
- Bloqueio de pedidos fora do horário (futuro).
- Feriados/exceções (futuro).
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Leitura
- `GET /opening-hours` retorna `{ isManuallyClosed, hours: [{ dayOfWeek, openTime, closeTime, closed }] }` (7 dias, criando defaults se ausentes).

### R2 — Escrita
- `PUT /opening-hours` aceita `{ isManuallyClosed?, hours: [{ dayOfWeek, openTime, closeTime, closed }] }`.
- Upsert dos 7 dias; validação de formato `HH:mm` e `openTime < closeTime` quando não fechado.

### R3 — Status
- Status "Aberto" se não manualmente fechado e dentro do horário do dia atual; caso contrário "Fechado".

### R4 — UX
- Tabela com 7 dias, inputs de hora, toggle "Fechado" por dia, switch "Pausar loja".
- Feedback via toast; estados loading/erro/vazio.

### R5 — Acessibilidade
- Labels, foco visível, aria-labels.

## 5. Abordagem

1. Migração: tabela `restaurant_opening_hours` + coluna `isManuallyClosed`.
2. Endpoints `GET`/`PUT /opening-hours`.
3. Página web `/opening-hours` com React Query + form.
4. Nav link "Horários" no header.
5. Exibição de status no dashboard/header.
6. Testes + screenshots.

## 6. Riscos

- Timezone: usar horário local do servidor; documentar.
- Defaults: ao criar restaurante, gerar 7 dias com horário padrão (ex.: 08:00–22:00).

## 7. Critérios de aceite

- [ ] Configuração salva e recarregada.
- [ ] Toggle manual funciona.
- [ ] Status exibido corretamente.
- [ ] Testes + build + lint + typecheck verdes.
- [ ] Screenshots sem overflow.