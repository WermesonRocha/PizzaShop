# Impressão de Comanda/Cozinha — Especificação Técnica

- **Data**: 2026-12-18
- **Status**: Proposto (aguardando aprovação antes da implementação)
- **Escopo**: Web (`web/`) — impressão de ticket de pedido
- **Prioridade**: Alta (item 4 do roadmap)

## 1. Objetivo

Permitir ao parceiro imprimir a comanda/cozinha de um pedido (ticket) a partir do painel, com layout otimizado para impressão (papel 80mm ou A4), disparado manualmente ou automaticamente ao aprovar.

## 2. Contexto

- Pedidos possuem detalhes: cliente, telefone, itens, quantidades, preços, total, status, data.
- Já existe dialog de detalhes do pedido (`OrderDetails`).
- Não há infraestrutura de impressão no front.

## 3. Escopo

### Em escopo
- Componente `OrderReceipt` (layout de ticket) renderizado em dialog ou rota imprimível.
- Botão "Imprimir comanda" no dialog de detalhes e/ou na linha do pedido.
- Estilos `@media print` para ocultar UI e imprimir apenas o ticket.
- Opção "Imprimir automaticamente ao aprovar" (configuração local, default off).
- Suporte a papel 80mm (térmico) e A4 (via CSS).

### Fora de escopo
- Integração com impressora térmica ESC/POS (hardware).
- Geração de PDF no servidor.
- Multi-loja (item 13).

## 4. Requisitos

### R1 — Layout do ticket
- Cabeçalho: nome do restaurante, data/hora (formato `dd/MM/yyyy HH:mm`, pt-BR).
- Dados do cliente: nome, telefone.
- Itens: nome, quantidade, preço unitário, subtotal.
- Total.
- Status (texto simples, ex.: "Pendente", "Em preparo", etc.).
- Rodapé: "Obrigado!" / identificador do pedido.

### R2 — Disparo
- Botão "Imprimir" no dialog de detalhes.
- Opção "Imprimir ao aprovar" (checkbox em configurações locais).

### R3 — Impressão
- Usar `window.print()` com CSS `@media print` (ocultar nav, sidebar, etc.).
- Papel 80mm por padrão; A4 via classe opcional.

### R4 — UX
- Preview antes de imprimir (dialog).
- Feedback via toast.

### R5 — Acessibilidade
- Botão com aria-label, foco visível.

## 5. Abordagem

1. Criar componente `OrderReceipt` reutilizável.
2. Adicionar botão "Imprimir" no `OrderDetails`.
3. CSS de impressão em `global.css` ou componente.
4. Opção de auto-print em `localStorage`.
5. Testes Vitest (renderização do ticket) + screenshots.

## 6. Riscos

- Navegadores bloqueiam `window.print()` em alguns contextos; usar após clique do usuário.
- Layout 80mm pode variar por impressora; usar unidades relativas.

## 7. Critérios de aceite

- [ ] Botão imprimir funciona e abre diálogo de impressão.
- [ ] Ticket contém todos os dados do pedido.
- [ ] CSS de impressão oculta UI.
- [ ] Testes + build + lint + typecheck verdes.
- [ ] Screenshots do ticket (dark/light).