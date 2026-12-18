# Auditoria de UI/Responsividade — Painel do parceiro

Data: 2026-12-18
Escopo: rotas `/` (Dashboard), `/orders` (Pedidos), `/sign-in`, `/sign-up` e 404.
Resoluções capturadas em `screenshots/` (pasta ignorada pelo Git): `1920x1080`, `1440x900`, `1024x768`, `768x1024` e `390x844`, temas escuro e claro.

> **Status (2026-12-18):** ✅ PLANO EXECUTADO — todos os itens do audit foram aplicados e validados. Ver seção 9 para o mapa de correções, evidências e comandos de validação.

## Resumo executivo

- Nenhuma rota quebrou funcionalmente durante a navegação.
- O bug de **loading infinito** nos gráficos do Dashboard foi identificado e corrigido nesta rodada (ver seção 1).
- O maior problema restante é **responsividade**: Dashboard, Pedidos e telas de autenticação não se adaptam abaixo de ~768px e geram overflow horizontal/sobreposição.
- Há também problemas de **estado vazio** (produtos populares/pedidos), **i18n de datas** (inglês) e pequenos ajustes de usabilidade.

## 1. Corrigido nesta rodada

### 1.1 Loading eterno nos gráficos do Dashboard

**Sintoma:** com a conta de teste (sem pedidos/receita), "Receita no período" e "Produtos populares" exibiam spinner permanentemente.

**Causa:** os componentes tratavam "sem dados" como "carregando":

- `revenue-chart.tsx`: `chartData.length > 0 ? gráfico : <Loader2 />`. Com `[]`, caía no spinner.
- `popular-products-chart.tsx`: `popularProducts ? gráfico : <Loader2 />`. Array vazio é truthy → renderizava gráfico vazio (sem estado vazio).

**Correção aplicada:**

- Uso explícito de `isLoading`/`isError` do React Query.
- Estado vazio dedicado ("Não há receita no período buscado!" / "Nenhum produto vendido no período!").
- Estado de erro dedicado.
- Cores do gráfico de pizza passam a ciclar (`COLORS[index % COLORS.length]`) para mais de 5 produtos.

Arquivos: `web/src/pages/app/dashboard/revenue-chart.tsx`, `web/src/pages/app/dashboard/popular-products-chart.tsx`.

## 2. Responsividade (prioridade alta)

### 2.1 Dashboard — cards de métricas espremidos no mobile

**Evidência:** `dashboard-mobile.png`, `dashboard-tablet-portrait.png`.

- Grid fixo `grid-cols-4` em `dashboard.tsx` mantém 4 colunas em 390px.
- Resultado: títulos quebram letra a letra, valor `R$ 0,00` é cortado (`R$ 0,0...`) e percentuais ficam ilegíveis.

**Sugestão:** `grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4`.

Arquivo: `web/src/pages/app/dashboard/dashboard.tsx`.

### 2.2 Dashboard — gráficos sobrepostos no mobile

**Evidência:** `dashboard-mobile.png` (painéis "Receita no período" e "Produtos populares" se sobrepõem e o date picker invade o card vizinho).

- Grid fixo `grid-cols-9` + `col-span-6`/`col-span-3` força 9 colunas em qualquer largura.

**Sugestão:** `grid grid-cols-1 gap-4 lg:grid-cols-9` e nos cards `lg:col-span-6` / `lg:col-span-3`.

Arquivos: `web/src/pages/app/dashboard/dashboard.tsx`, `revenue-chart.tsx`, `popular-products-chart.tsx`.

### 2.3 Dashboard — cabeçalho do gráfico de receita

**Evidência:** `dashboard-tablet-portrait.png`, `dashboard-mobile.png`.

- `CardHeader` usa `flex-row items-center justify-between`; título, descrição, label "Período" e date picker brigam por espaço.
- "Receita no período" quebra em várias linhas e o picker sobrepõe o conteúdo.

**Sugestão:** `flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`; permitir que o picker ocupe `w-full sm:w-auto`.

Arquivo: `web/src/pages/app/dashboard/revenue-chart.tsx`.

### 2.4 Date range picker com largura fixa e calendário duplo no mobile

**Evidência:** `dashboard-mobile.png` (picker de 300px estoura o card de ~160px).

- Botão com `w-[300px]` fixo.
- Calendário com `numberOfMonths={2}` sempre.

**Sugestão:** `w-full sm:w-[300px]`; `numberOfMonths={1}` no mobile e `2` a partir de `sm` (ou usar `useMediaQuery`). Revisar `PopoverContent` para não estourar a viewport.

Arquivo: `web/src/components/ui/date-range-picker.tsx`.

### 2.5 Pedidos — barra de filtros causa overflow horizontal

**Evidência:** `orders-mobile.png` (captura com 992px de largura para viewport de 390px), `orders-tablet-portrait.png` (1024px para viewport de 768px).

- `form` com `flex items-center gap-2` sem `flex-wrap`.
- `customerName` com `w-[320px]`, status com `w-[180px]`, botões com texto completo.
- Resultado: página inteira rola horizontalmente; o Select aparece truncado ("Todo...") já em 1024px.

**Sugestão:** `flex flex-wrap items-center gap-2`; inputs `w-full sm:w-[...]`; botões podem esconder o texto no mobile (`hidden sm:inline`) mantendo ícone + `aria-label`.

Arquivo: `web/src/pages/app/orders/order-table-filters.tsx`.

### 2.6 Pedidos — tabela e paginação no mobile

**Evidência:** `orders-mobile.png`, `orders-tablet-portrait.png`.

- A tabela tem 8 colunas e só as 3 primeiras aparecem; o wrapper já tem `overflow-auto`, mas falta indicar rolagem horizontal.
- "Total do pedido" quebra no cabeçalho.
- Paginação (`Total de ...` + `Página ...` + 4 botões) fica apertada; no mobile precisa empilhar/quebrar.

**Sugestões:**

- Manter scroll horizontal da tabela, com `min-w-[...]` para preservar colunas e `whitespace-nowrap` nos cabeçalhos.
- `Pagination`: `flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between` e permitir `flex-wrap` nos controles.
- Considerar layout em cards para pedidos no mobile (médio prazo).

Arquivos: `web/src/pages/app/orders/orders.tsx`, `web/src/components/ui/table.tsx`, `web/src/components/pagination.tsx`.

### 2.7 Autenticação — layout fixo em 2 colunas no mobile

**Evidência:** `signin-mobile.png`, `signup-mobile.png`, `signin-tablet-portrait.png`.

- `AuthLayout` usa `grid-cols-2`; em 390px o painel de marca ocupa ~50% e o formulário fica com ~190px, causando quebra de labels e campos estreitos.
- O rodapé "Painel do parceiro..." também quebra em várias linhas.

**Sugestão:** esconder o painel esquerdo abaixo de `lg` (`hidden lg:flex`) ou transformá-lo em cabeçalho compacto; formulário com `w-full max-w-md px-4`. Em tablet retrato, avaliar reduzir a proporção do painel.

Arquivo: `web/src/pages/_layouts/auth.tsx`.

### 2.8 Header no mobile

**Evidência:** `dashboard-mobile.png`.

- Cabeçalho com logo + Início + Pedidos + tema + nome do restaurante ocupa toda a largura; nomes longos de restaurante podem estourar.

**Sugestão:** `AccountMenu` com `max-w-[40vw] truncate` no nome; opcionalmente esconder o texto dos links de navegação no mobile mantendo ícones e `aria-label`.

Arquivo: `web/src/components/header.tsx`, `web/src/components/account-menu.tsx`.

## 3. Estados vazios e feedback (prioridade média)

### 3.1 Produtos populares sem estado vazio

**Evidência:** `dashboard-desktop.png`, `dashboard-desktop-xl.png` (card grande e vazio).

- Corrigido junto com o bug de loading (agora mostra "Nenhum produto vendido no período!").

### 3.2 Pedidos sem mensagem de "nenhum resultado"

**Evidência:** `orders-desktop.png`, `orders-mobile.png` (apenas cabeçalho da tabela).

**Sugestão:** quando `!isLoading && result?.orders.length === 0`, renderizar uma linha com `colSpan` exibindo "Nenhum pedido encontrado." e, se houver filtros, um botão "Limpar filtros".

Arquivo: `web/src/pages/app/orders/orders.tsx`.

### 3.3 Erros de API silenciosos

- `Dashboard`/`Pedidos` não têm estado de erro visível; falhas viram tela vazia/spinner.
- **Sugestão:** tratar `isError` com mensagem + botão "Tentar novamente" (`refetch`).

## 4. Internacionalização e formatação (prioridade média)

### 4.1 Datas em inglês

**Evidência:** `dashboard-desktop.png`, `dashboard-tablet-landscape.png` ("Dec 11, 2026 - Dec 18, 2026"), `date-range-picker.tsx` ("Pick a date").

- `date-fns` é usado sem locale e com formato `LLL dd, y`.

**Sugestão:** usar `ptBR` de `date-fns/locale` e formato `dd/MM/yyyy`; traduzir placeholder para "Selecione um período". Passar `locale={ptBR}` para o `Calendar`.

Arquivo: `web/src/components/ui/date-range-picker.tsx` (+ possíveis usos do calendário).

### 4.2 Rótulos e textos

- "Total de 0 item(s)" pode ser pluralizado ("1 item" / "N itens").
- "Pedidos (dia)" usa "+0% em relação a ontem", ok, mas validar quando não há dia anterior.
- Título do documento na 404 está "PizzaShop" (ok), mas a página não tem layout de app; validar identidade visual.

## 5. Tema claro

- Todas as capturas foram feitas no tema escuro. O toggle existe, mas não há evidência visual do tema claro.
- **Ação:** repetir a captura das 4 rotas nos 5 tamanhos em tema claro e revisar contraste (textos `muted-foreground`, bordas, gráficos).

## 6. Acessibilidade / usabilidade (baixa prioridade)

- Botões somente-ícone (paginação, tema) já possuem `sr-only`/label; revisar `aria-label` do toggle de tema.
- Inputs de filtro sem `<Label>` visível (apenas placeholder); adicionar `aria-label` ou labels visualmente ocultos.
- Foco visível e navegação por teclado no date picker/calendário não foram testados.
- Tabela no mobile sem indicação visual de scroll horizontal.

## 7. Ordem sugerida de trabalho

1. Responsividade estrutural: grids do Dashboard (2.1, 2.2) e layout de autenticação (2.7).
2. Filtros + paginação + estados vazios de Pedidos (2.5, 2.6, 3.2).
3. Cabeçalho do gráfico + date picker responsivo (2.3, 2.4).
4. i18n de datas/calendário (4.1).
5. Estados de erro e retry (3.3).
6. Tema claro + acessibilidade (5, 6).

## 8. Validação após correções

- `cd web && npx tsc --noEmit && npx tsc --noEmit -p tsconfig.node.json && npm run lint && npm run build`
- Reexecutar Playwright nas 4 rotas × 5 resoluções (escuro e claro), conferindo ausência de overflow horizontal (`document.documentElement.scrollWidth <= window.innerWidth`).
- Repetir com conta sem dados (estados vazios) e com dados (gráficos/tabela preenchidos).

## 9. Correções aplicadas na rodada de implementação

### 9.1 Responsividade e layout

- **2.1 Dashboard — cards de métricas:** grid alterado para `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4` em `web/src/pages/app/dashboard/dashboard.tsx`.
- **2.2 Dashboard — gráficos:** grid alterado para `grid-cols-1 lg:grid-cols-9`, cards com `min-w-0` e `lg:col-span-6`/`lg:col-span-3` em `dashboard.tsx`, `revenue-chart.tsx` e `popular-products-chart.tsx`.
- **2.3 Cabeçalho do gráfico de receita:** `CardHeader` empilha no mobile (`flex-col gap-4 sm:flex-row`) e o picker ocupa `w-full sm:w-[300px]` em `revenue-chart.tsx`.
- **2.4 Date range picker:** novo hook `web/src/hooks/use-media-query.ts`; `numberOfMonths` = 1 no mobile e 2 a partir de `sm`; popover limitado a `max-w-[calc(100vw-2rem)]` com scroll horizontal; botão responsivo em `web/src/components/ui/date-range-picker.tsx`.
- **2.5 Filtros de Pedidos:** `flex-wrap` no formulário, inputs/select responsivos (`w-full sm:w-[...]`), gaps ajustados, textos de botões ocultos no mobile (`hidden sm:inline`) mantendo ícones e `aria-label`, e sincronização do form com a URL via `useEffect` para o botão "Limpar filtros" em `order-table-filters.tsx`.
- **2.6 Tabela e paginação:** tabela com `min-w-[960px]`, cabeçalhos `whitespace-nowrap` e dica de scroll horizontal visível abaixo de `lg`; `Pagination` empilha no mobile (`flex-col sm:flex-row`), controles com `flex-wrap` e pluralização "1 item"/"N itens".
- **2.7 Autenticação:** painel esquerdo `hidden lg:flex`; marca e rodapé compactos (`lg:hidden`); formulários com `mx-auto w-full max-w-[350px]` em `web/src/pages/_layouts/auth.tsx`, `sign-in.tsx` e `sign-up.tsx`.
- **2.8 Header:** nome do restaurante com `max-w-[40vw] truncate`, `ChevronDown` sem encolher; links de navegação mostram apenas ícones abaixo de `sm`, com `aria-label` ("Início"/"Pedidos") em `header.tsx`, `account-menu.tsx` e `nav-link.tsx`.

### 9.2 Estados vazios, erro e retry

- **3.1 / 1.1:** estados vazios e de erro dedicados nos gráficos; botão "Tentar novamente" (`refetch`) nos erros de receita e produtos populares.
- **3.2 Pedidos sem resultados:** estado vazio "Nenhum pedido encontrado." com botão "Limpar filtros" quando há filtros ativos; estado de erro "Não foi possível carregar os pedidos." com "Tentar novamente" em `orders.tsx`.
- **3.3 Cards de métrica:** novo `MetricCardError` com `onRetry` em `metric-card-skeleton.tsx`; os 4 cards tratam `isError` e oferecem retry via `refetch`.
- **4.2 Paginação:** pluralização corrigida ("1 item"/"N itens") e testes adicionados em `web/src/components/pagination.spec.tsx`.

### 9.3 i18n, tema e acessibilidade

- **4.1 Datas:** `date-range-picker.tsx` usa `ptBR`, formato `dd/MM/yyyy` e placeholder "Selecione um período".
- **404 e documento:** título da 404 usa o template global; `<html lang="pt-BR">` em `web/index.html`; logs de debug removidos de `sign-in.tsx`/`sign-up.tsx` e mensagens de erro tratadas.
- **Tema:** `ThemeToggle` com `aria-label`/`title` "Alternar tema" e itens traduzidos ("Claro", "Escuro", "Sistema"); `color-scheme: light/dark` em `web/src/global.css` para controles nativos coerentes.
- **Acessibilidade:** inputs de filtro com `aria-label`, botões de ícone com rótulos.

### 9.4 Validação executada

- `npx tsc --noEmit`, `npx tsc --noEmit -p tsconfig.node.json`, `npm run lint`, `npm test -- --run` (7 testes, 2 suítes) e `npm run build` concluídos sem erros.
- Playwright: 50 capturas (5 rotas × 5 resoluções × temas escuro e claro) em `screenshots/`, todas com `scrollWidth <= innerWidth`, sem spinners presos e com a classe de tema esperada.
- Fluxos validados via Playwright: picker no mobile (1 mês, dentro da viewport, em português), filtro de pedidos + estado vazio + "Limpar filtros" (sincroniza URL e reset do input), erro/retry nos cards de métrica e em Pedidos, toggle de tema pela UI, tabela com dados mockados (dica de scroll visível abaixo de `lg`) e gráficos com dados mockados (linha, 6 setores e 6 labels renderizados em desktop e mobile).
