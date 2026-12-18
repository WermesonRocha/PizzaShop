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

## 4. Requisitos

### R1 — Leitura
- `GET /opening-hours` retorna `{ isManuallyClosed, status: 'open' | 'closed', hours: [{ dayOfWeek, openTime, closeTime, closed }] }` (7 dias, criando defaults se ausentes), ordenados por `dayOfWeek` (0=domingo … 6=sábado).

### R2 — Escrita
- `PUT /opening-hours` aceita `{ isManuallyClosed?, hours: [{ dayOfWeek, openTime, closeTime, closed }] }`.
- Exatamente 7 entradas; `dayOfWeek` único e em 0–6; `openTime`/`closeTime` match `^([01]\\d|2[0-3]):[0-5]\\d$`; `openTime < closeTime` apenas quando `closed=false`.
- `isManuallyClosed` opcional; se omitido, preserva valor existente.
- Upsert escopado ao restaurante gerenciado, em transação.

### R3 — Status
- Status "open" se não manualmente fechado e dentro do horário do dia atual (horário local do servidor); caso contrário "closed".
- Dia fechado (`closed=true`) ignora validação de ordem de horários.

### R4 — UX
- Tabela com 7 dias, inputs de hora, toggle "Fechado" por dia (checkbox nativo com `role="switch"`), switch "Pausar loja" (checkbox nativo).
- Status exibido na própria página (não no Header, para evitar query no Header).
- Feedback via toast; estados loading/erro.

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