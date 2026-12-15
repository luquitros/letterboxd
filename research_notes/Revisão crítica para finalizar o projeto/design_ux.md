# Design, UX e acessibilidade do site (dashboard, Wrapped, mapa, landing)

Revisão feita em 15/12/2026. Usei o `main` local (`7180b0d`) e o site publicado.

**Como inspecionei**
- Gerei dois sites com a fixture em escala real, sem pôsteres: `python -m tests.e2e.fixture_site <out> --no-posters --films 1300`, com e sem `--public` (1.229 filmes, 3.930 registros, 9 anos).
- Servi os dois localmente e carreguei também https://luquitros.github.io/letterboxd/.
- Tirei capturas com Playwright 1.63 (Chromium 1243): desktop 1440×900 e "iPhone 13" (390×844), sempre com deviceScaleFactor 1.
- Rodei Lighthouse (npm, versão atual) e axe-core 4.14.1.

**Onde estão as capturas:** `/tmp/claude-0/s/228507995112/scratchpad/screens/`. Os nomes seguem o padrão `{local|public|live}_{desk|mob}_{pagina}_{top|full|partNN}.png`. Os slides do Wrapped estão em `wr_slide_01..12.png` e `wr_grid_0..2.png`, e o PNG exportado em `wr_export_slide1.png` e `wr_export_slide3.png`. Essa pasta é temporária: se as capturas forem necessárias depois, alguém precisa copiá-las.

**Limites da pesquisa web:** daqui não consegui abrir letterboxd.com, w3.org, ogp.me nem cmrosens.com (DNS bloqueado pela rede da sessão). A comparação com o Letterboxd oficial se apoia em resultados de busca, não nas páginas em si. Veja as lacunas na seção 6.

**Atenção à fixture:** os dados são sintéticos e quase uniformes (meses, gêneros e dias da semana com contagens parecidas). Por isso vários gráficos parecem "planos" aqui e vão parecer diferentes com os dados reais. As críticas abaixo tratam da forma e da apresentação, não dos números.

---

## 1. Hierarquia visual, tipografia, cor, espaçamento e consistência: parece acabado ou de template?

### Takeaway
A identidade é coerente e acima da média para um projeto pessoal: fundo grafite, verde Letterboxd, Space Grotesk/Inter/Plex Mono e a metáfora "rolo/programa de cinema". O que ainda dá cara de "painel genérico" é o excesso de ênfase, não a falta de estilo:
- verde em quase tudo, 12 tiles de KPI iguais, avisos técnicos no topo;
- a landing repete o hero do dashboard;
- o Wrapped tem slides com 40–50% de área vazia e nenhuma imagem.

Para parecer terminado, o caminho é **cortar e hierarquizar**, não redesenhar.

### Cited Findings
- **Tokens únicos e bem nomeados**, numa só fonte de verdade: `--accent #00e054`, `--warm #ff8a3d` e `--cool #5aa9ff`, este comentado como "azul para a TMDB". O site é só escuro (`color-scheme: dark`). — [src/letterboxd/static/css/tokens.css](/home/user/letterboxd/src/letterboxd/static/css/tokens.css)
- **Landing e dashboard abrem com o mesmo bloco:** eyebrow mono, "1.229 filmes." em display gigante e a mesma grade 2×2 de KPIs. A landing acrescenta só dois cartões de entrada, um deles verde sólido. No desktop ela tem 959 px de altura e nada sobre o momento atual (este ano, últimos filmes). — [local_desk_index_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_index_full.png), [local_desk_dashboard_part00.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part00.png), [templates/index.html](/home/user/letterboxd/src/letterboxd/templates/index.html)
- **Verde para quase tudo** no dashboard:
  - valores dos 12 tiles do "Raio-x" (`#insights`);
  - pill ativo, pico de cada gráfico de barras e borda das frases de "veredicto";
  - o painel inteiro "Tempo de tela" (`.panel--accent`, fundo verde sólido);
  - heatmap, mapa e o número "+0,11".

  Com tudo destacado, o destaque deixa de significar alguma coisa. — [local_desk_dashboard_part00.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part00.png), [part02](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part02.png)
- **Conflito de cor semântica:** pelo token, o azul (`--cool`) é a cor da TMDB, e "★3,4 média da TMDB" aparece em azul em "Você vs. o público". Só que as barras não-pico de Dia da semana, Meses, Décadas, Gêneros, Idiomas e Países, que são dados *seus*, também são azuis. — [part01](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part01.png), [part03](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part03.png)
- **"Filmes por ano" e "Distribuição das notas" seguem outra convenção:** barras cinza (`--bar-dim #3a4452`) com o pico em verde, que é a convenção mais limpa. Os gráficos de barras horizontais usam azul. São duas convenções de cor para o mesmo tipo de gráfico. — [part01](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part01.png)
- **Mono em excesso para microtexto:** 22 elementos visíveis no dashboard têm fonte < 12 px, todos 11 px, na maioria IBM Plex Mono: "Base: …", rótulos de eixo, legendas, "ver em tabela", rodapé. No Wrapped, o rótulo "W R A P P E D" usa letter-spacing extremo. — medição por script ([mobmeasure.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/mobmeasure.cjs)) e [wr_export_slide3.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_export_slide3.png)
- **Avisos de desenvolvedor no topo do dashboard, antes do conteúdo:** uma faixa verde "✓ Datas reais vindas do `diary.csv`: 3.930 visualizações registradas · 1.660 reassistidos" e uma faixa laranja de "importação em massa" com botão. Os dois também aparecem na versão pública. — [public_desk_dashboard_part00.png](/tmp/claude-0/s/228507995112/scratchpad/screens/public_desk_dashboard_part00.png)
- **No site publicado (versão de abril), o visitante vê instrução de linha de comando:** "Rode `letterboxd` com a `TMDB_API_KEY` configurada…" no lugar de "O que você assiste". — [live_desk_dashboard_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/live_desk_dashboard_full.png), [templates/dashboard.html](/home/user/letterboxd/src/letterboxd/templates/dashboard.html) (`#tmdbEmpty`)
- **Header no mobile:** quebra em 3 linhas (marca, nav, "atualizado em…") e ocupa ~148 px antes do conteúdo. — [local_mob_index_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_mob_index_full.png)
- **Wrapped:** os 12 slides usam o mesmo esqueleto: eyebrow "ROLO NN · X", título, filete, conteúdo centralizado, rodapé mono e moldura de película com perfurações. No slide 1 ("2025"), no 3 ("870 horas") e no 8 ("38 estreias"), cerca de metade da altura útil fica vazia. Nenhum slide tem pôster ou imagem. — [wr_grid_0.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_grid_0.png), [wr_grid_1.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_grid_1.png), [wr_grid_2.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_grid_2.png); `grep poster` em `static/js/wrapped/*.js` não acha nada
- **A página do mapa (`mapa_cinema.html`) aberta sozinha** não tem header, nav nem `<h1>` (o axe acusa `page-has-heading-one`). No celular, o mapa-múndi ocupa ~240 px de altura e quase metade da tela fica vazia. — [local_mob_mapa_cinema_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_mob_mapa_cinema_full.png), [templates/mapa.html](/home/user/letterboxd/src/letterboxd/templates/mapa.html)

### Inferences
- O "acabado" virá de **três decisões de sistema** que hoje não estão explícitas:
  1. **Uma cor de dado neutra** (cinza claro) + **verde só para "o seu destaque"** + **azul só para TMDB/público**. Isso significa trocar o azul das barras horizontais pelo mesmo cinza de "Filmes por ano".
  2. **Um único nível de KPI grande por tela.**
  3. **Avisos técnicos recolhidos** num `<details>` "Sobre os dados" no fim da página.

  Cada uma custa poucas horas de CSS/JS.
- **Landing:** ou vira algo útil no dia a dia (ver seção 7), ou deveria levar direto ao dashboard. Hoje ela é um pedágio de um clique que repete o hero.
- O "Tempo de tela" em verde sólido é o único painel com fundo cheio e briga com o hero. Uma borda ou só o número em verde já resolve.

### Gaps
- Não consegui ver a página oficial de Year in Review do Letterboxd (host bloqueado), então a comparação de linguagem visual é indireta (seção 6).
- Não avaliei a aparência com pôsteres reais: a fixture usa `--no-posters` e o site publicado também não tem pôsteres. Os placeholders cinza dominam "Nota máxima" e "Você vs. o público".

---

## 2. Design da informação: os gráficos têm a forma certa, são legíveis e rotulados? O que é ruído e deve sair?

### Takeaway
A maioria dos gráficos tem a forma certa (barras ordenadas, heatmap de calendário, linha temporal) e há um cuidado raro com base/cobertura ("Base: N de M") e tabelas alternativas. Os problemas são:
- **volume:** o dashboard local tem 26 painéis/blocos e mais de 18 mil px no desktop;
- **redundância:** o mesmo fato aparece até 3 vezes;
- **alguns gráficos sem eixo ou com overplotting;**
- **uma galeria sem limite ("Nota máxima") que sozinha ocupa 62% da página no celular.**

### Cited Findings
- **Altura total do dashboard local:**
  - 18.171 px no desktop e **43.927 px no iPhone**;
  - versão pública: 7.659 px no desktop e 13.445 px no celular;
  - o site no ar hoje: 4.948 px.

  — medição Playwright ([shots.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/shots.cjs))
- **"Nota máxima" (`#favoritesPanel`) renderiza todos os filmes nota 5 de uma vez** (196 na fixture): **27.334 px de altura no celular**. O título também aparece duas vezes, dentro do placeholder e embaixo. — [local_desk_dashboard_part04..08.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part05.png) e medição de [mobmeasure.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/mobmeasure.cjs)
- **O mesmo fato repetido:**
  - "17 dias seguidos" aparece no Raio-x, nos fatos do heatmap (`#heatFacts`) e no slide 11 do Wrapped;
  - "maior pausa", "dias com 2+ filmes" e "reassistidos" também se repetem entre Raio-x e `#heatFacts`;
  - "Terror"/"gênero favorito", "1980s", "2.531h" e "Diretora C" aparecem no Raio-x e de novo nos painéis próprios logo abaixo.

  — [local_desk_dashboard_part00.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part00.png), [part01](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part01.png)
- **"Ritmo mensal" (`#timeline`) não tem eixo Y, linha de grade nem rótulo de valor.** Só há 3 rótulos no eixo X (jan 2018, jun 2022, out 2026). Sem passar o mouse, não dá para ler nenhum valor. Os rótulos ficam desalinhados com os anos ("jun 2022" no meio). — [part00](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part00.png)
- **"Ano de lançamento × quando você assistiu" (`#releasePlot`) desenha 3.898 pontos em duas cores** (primeira vez/reassistido). Vira textura sem padrão legível no desktop e uma "mancha" no celular. — [local_desk_dashboard_part02.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part02.png), [mob_dash_B.png](/tmp/claude-0/s/228507995112/scratchpad/screens/mob_dash_B.png)
- **"Distribuição das notas" virou dot plot** com 1 ponto por filme (1.195 pontos azuis). No site antigo eram barras cinza com o pico em verde, mais limpo. Os rótulos ½…5 com as contagens embaixo ficam apertados no celular. — [part03](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part03.png), [live_desk_dashboard_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/live_desk_dashboard_full.png)
- **"Sua nota × nota da TMDB":** scatter com jitter horizontal e cor por "quem deu mais". É bem rotulado (anotações "o público deu mais"/"você deu mais", diagonal tracejada), mas tem overplotting forte em cada coluna de estrela. — [part03](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part03.png)
- **"Padrões e vieses"** (pontos com IC 95%, Wilson etc.) usa linguagem estatística ("IC 95%", "faixa: intervalo de 95% (Wilson)"). O painel "Terra incógnita" mostra só a frase "Nenhuma década vazia…", ou seja, um estado vazio ocupando um card inteiro. "Duração dos filmes" repete a frase-veredicto de "O que você assiste" ("A faixa mais comum é 150 min ou mais"). — [local_desk_dashboard_part09.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part09.png), [part02](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part02.png)
- **"Países de produção" (barras, top 10) e o "Mapa de produção"** mostram a mesma variável. No mapa, a escala log com intervalo 20–47 (fixture) gera tons quase iguais. — [part03](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part03.png), [part09](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_dashboard_part09.png)
- **Unidades misturadas no hero:** "1.229 filmes" (filmes únicos) ao lado de "média por ano 433", que conta *visualizações*. O código usa `timelineView(s).avgPerYear` sobre registros do diário. 433 × 9 ≈ 3.900 registros, não 1.229 filmes. — [static/js/landing.js](/home/user/letterboxd/src/letterboxd/static/js/landing.js), [local_desk_index_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_desk_index_full.png)
- **O mesmo problema no Wrapped de 2025:**
  - slide 2: "438 filmes" (com revisitas; "180 filmes foram revisitas");
  - slide 4: "376 de 380 filmes do período têm nota sua";
  - slide 8: compara com "1.171 filmes registrados antes".

  São três denominadores diferentes na mesma sequência, chamados todos de "filmes". — saída de [wrapped.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/wrapped.cjs) e [wr_grid_0.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_grid_0.png)
- **Slide 4 "O mais bem avaliado":** escolhe 1 de 63 filmes empatados em ★5 ("Dividiu a sua nota mais alta com outros 62 filmes"). O ano de lançamento aparece em verde mono minúsculo *acima* do título dos demais, o que se lê como rótulo de seção. — [wr_grid_0.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_grid_0.png)
- **Pontos fortes que valem manter:**
  - "Ver em tabela" nos gráficos;
  - "Base: N de M" por seção;
  - legenda explícita no scatter;
  - filtros cruzados por clique que ficam na URL;
  - drill "Ver filmes" num `<dialog>`.

  — [templates/dashboard.html](/home/user/letterboxd/src/letterboxd/templates/dashboard.html)

### Inferences
- **Cortes recomendados** (ganham altura e foco sem perder informação real):
  1. "Nota máxima": mostrar 12–14 pôsteres + "ver todos (196)" no `<dialog>` de drill que já existe. No celular, carrossel horizontal.
  2. Raio-x: de 12 para 4–6 tiles, sem repetir o que tem painel próprio (manter streaks, pausa, dias com filme, % não-inglês).
  3. Remover `#heatFacts` ou o Raio-x de tempo: são os mesmos números.
  4. Trocar o scatter de 3.898 pontos por um histograma da "idade do filme quando visto" (anos entre lançamento e sessão) ou simplesmente removê-lo.
  5. Esconder "Terra incógnita" quando não há década vazia.
  6. Juntar "Duração dos filmes" ao painel "Tempo de tela".
  7. No público, recolher "Padrões e vieses" num `<details>`.
- **Legibilidade:** "Ritmo mensal" precisa de uma linha de referência (média) com rótulo e ticks anuais. "Distribuição das notas" volta a barras (1 por meia-estrela) com rótulo de valor. É o padrão do próprio site em "Filmes por ano".
- **Unidade:** padronizar "filmes" (únicos) e "sessões" (registros do diário) em todo o site e no Wrapped. Ex.: "438 sessões · 380 filmes". É barato (texto) e evita que o dono duvide dos próprios números.

### Gaps
- Com dados reais, a forma de alguns gráficos pode melhorar (meses e gêneros desiguais dão barras mais informativas). Não testei com o export real, que é privado.
- Não medi se o dono usa os filtros cruzados no dia a dia. Isso define se a complexidade do `filters.js` se paga.

---

## 3. Mobile, performance, estados vazios/erro e tema claro/escuro

### Takeaway
A versão **pública** é rápida (Lighthouse mobile: perf 94–100, LCP 1,8–2,9 s). O **mobile do dashboard** tem três quebras reais:
1. barras horizontais esmagadas para ~16 px;
2. heatmap com rolagem lateral começando em janeiro;
3. página de 44 mil px.

A versão **local/privada** embute 1,1 MB de JSON em *todas* as páginas, inclusive na landing: LCP mobile de 6,6–7,7 s e 20,6 mil nós de DOM no dashboard. O site é só escuro, por escolha.

### Cited Findings
**Lighthouse** (mobile simulado, 1 execução por página; os números exatos variam entre execuções):

| Versão | Página | Perf | A11y | LCP | TBT | Peso |
|---|---|---|---|---|---|---|
| Pública | index | 94 | 100 | 2.928 ms | — | 304 KB |
| Pública | dashboard | 96 | 100 | 1.811 ms | 171 ms | 483 KB |
| Pública | wrapped | 98 | 100 | 1.952 ms | — | 519 KB |
| Pública | mapa | 100 | 100 | 1.091 ms | — | — |
| Local | index | **59** | 100 | **7.728 ms** | — | 1.272 KB |
| Local | dashboard | **43** | 100 | 6.603 ms | **739 ms** | 1.457 KB |
| Local | wrapped | **58** | 100 | 6.753 ms | — | 1.487 KB |

- Na versão local, o DOM do dashboard tem 20.644 elementos e o trabalho na thread principal é de 3,7 s. No desktop, tudo fica entre 87 e 100.

  — JSON em `/tmp/claude-0/s/228507995112/scratchpad/lh/lh_*.json`
- **A landing local embute o `stats.json` inteiro** (`index.html` com 1,13 MB) para mostrar 4 KPIs. Na pública são 139 KB. — `ls -la` de `site_local/` e `site_public/`; `{{EMBEDDED_STATS}}` em [templates/index.html](/home/user/letterboxd/src/letterboxd/templates/index.html)
- **Barras horizontais no celular:** em "Gêneros mais vistos", a lista usa `--label-w:140px; --value-w:128px` numa largura útil de 308 px. A trilha da barra fica com ~16 px e vira um "pontinho" ao lado do valor "251 · ★3,6 (243)". — [mob_dash_B.png](/tmp/claude-0/s/228507995112/scratchpad/screens/mob_dash_B.png) e saída de [probe.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/probe.cjs)
- **Heatmap no celular:** `.heatmap` tem `overflow-x:auto` com `scrollWidth` 845 px num container de 308 px. A rolagem começa à esquerda (janeiro), então a semana atual fica escondida. Os 9 pills de ano ocupam 3 linhas acima dele. — [probe.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/probe.cjs), [mob_dash_A.png](/tmp/claude-0/s/228507995112/scratchpad/screens/mob_dash_A.png)
- **Raio-x no celular:** 12 tiles em uma coluna, 1.352 px. — [mobmeasure.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/mobmeasure.cjs)
- **Wrapped no celular:**
  - a prévia do slide tem 317 px de largura e os rótulos internos ("ROLO 01", rodapé, "01 / 12") ficam com caixa de 10 px de altura, ou seja, fonte de ~6–7 px;
  - os controles de período e cor ficam *abaixo* do slide;
  - no desktop a prévia tem só 364 px de largura numa tela de 1440.

  — [deckfont.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/deckfont.cjs), [local_mob_wrapped_generator_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/local_mob_wrapped_generator_full.png)
- **O Wrapped já responde a setas do teclado e a swipe** (`touchstart`/`touchend`), e o botão "Compartilhar" usa Web Share com arquivo quando `navigator.canShare({files})` existe (escondido no Chromium headless). — [static/js/wrapped.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped.js) (l. 293–330, 384), [wrapped/share.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped/share.js)
- **Mapa no dashboard:** é um `<iframe>` com `aspect-ratio: 2/1` e `max-height: 640px`; no celular, `height: calc(44vw + 262px)`. — [static/css/components.css](/home/user/letterboxd/src/letterboxd/static/css/components.css) (l. 650–667)
- **Estados vazios:**
  - existem para TMDB ausente (`#tmdbEmpty`) e notas ausentes (`#ratingsEmpty`), mas o texto é instrução de CLI para o dono e aparece para visitantes no site no ar;
  - existe aviso `#fileWarning` para `file://`;
  - o Wrapped mostra "Carregando dados…" em `role=status`.

  — [templates/dashboard.html](/home/user/letterboxd/src/letterboxd/templates/dashboard.html), [live_desk_dashboard_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/live_desk_dashboard_full.png)
- **Tema claro:** não há `prefers-color-scheme` no CSS. Com o sistema em modo claro, o fundo continua `rgb(14,17,22)`. — [a11y.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/a11y.cjs); `grep prefers-color-scheme` vazio
- **Movimento reduzido:** com `reducedMotion: 'reduce'`, os `.reveal` ficam com opacidade 1 e transição 0 s. As regras estão em `base.css:353`, `components.css:756`, `wrapped.css:699` e `mapa.css:333`. — [a11y.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/a11y.cjs)

### Inferences
- **Correções de mobile pequenas e de alto impacto:**
  1. Abaixo de ~480 px, as barras horizontais passam a ter rótulo e valor numa linha e a barra em largura total embaixo. Ou o valor fica só com a contagem, sem "★3,6 (243)". CSS, ~1–2 h.
  2. `heatmap.scrollLeft = scrollWidth` depois de renderizar, ou um layout vertical (semanas em linhas) no celular. ~1 h para o scroll, ~0,5 dia para o vertical.
  3. Limitar "Nota máxima" (seção 2).
  4. Um índice de seções fixo ou "pular para" no topo (Quando · O que · Notas · Mapa), que também serve à acessibilidade.
- **Wrapped no celular:** o formato certo é o "story viewer" em tela cheia, com toque à esquerda/direita e a barra de progresso dos próprios stories. O swipe já existe, então falta só o modo de exibição (~0,5–1 dia). Os controles vão para um botão "Ajustar" que abre uma folha (sheet).
- **Versão local:** não embutir o `stats.json` completo na landing (ela usa 4 números). No dashboard, aceitável para uso local, mas o custo de 20 mil nós vem quase todo dos 196 cards e do heatmap. Limitar "Nota máxima" já ajuda.
- **Tema claro:** não vale a pena nas 2 semanas. O Letterboxd também é escuro, e manter só escuro é uma decisão defensável. Basta registrá-la.

### Gaps
- Não testei em Safari/iOS real: a emulação no Chromium não reproduz o Web Share, o download de ZIP no iOS nem o comportamento de `<dialog>` no Safari.
- O Lighthouse foi com 1 execução por página (o CI usa 3), então os números absolutos variam. A tendência (local embutido = lento) é robusta.

---

## 4. Acessibilidade: contraste, teclado, foco, alt text, movimento reduzido

### Takeaway
A base é boa: Lighthouse a11y 100 em todas as páginas, axe sem violação séria, foco visível de 2 px, `aria-pressed` nos filtros, tabela escondida no mapa, `lang="en"` no aviso da TMDB e movimento reduzido respeitado. As falhas reais são as que ferramentas automáticas não pegam bem:
1. **contraste não textual** das barras cinza e do primeiro nível do heatmap (1,8:1 a 2,2:1, abaixo do 3:1 do WCAG 1.4.11);
2. **alvos de 13×13 px** no heatmap;
3. **falta de "pular para o conteúdo"** numa página com ~108 paradas de Tab;
4. **página do mapa sem `<h1>`**.

### Cited Findings
**axe-core 4.14.1** (tags wcag2a/2aa/21aa/22aa + best-practice):
- Violações:
  - `aria-allowed-role` (minor, 1 nó) no Wrapped;
  - `page-has-heading-one` (moderate) no mapa.
- Itens "incomplete" no dashboard local:
  - `color-contrast` (27);
  - `target-size` (209, as células do heatmap).

— [a11y.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/a11y.cjs)

- **Paradas de Tab:** 108 no dashboard local e 45 no público, sem link "pular para o conteúdo" (`<main id="main">` existe, mas nada aponta para ele). O foco percorre marca, nav e os 10 pills de ano antes do primeiro dado. Todos os elementos têm `outline: 2px solid`. — [a11y.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/a11y.cjs)
- **Contraste de texto, calculado pelos tokens:**
  - `--muted #9aa3ae` sobre `--bg`: 7,41:1;
  - `--muted` sobre `--surface`: 7,04:1;
  - verde `#00e054` sobre `--bg`: 10,62:1;
  - tinta `#08170d` sobre verde: 10,35:1;
  - `--cool` sobre `--surface`: 7,32:1.

  Todos passam AA. — cálculo WCAG relativo (script Python nesta sessão) sobre [tokens.css](/home/user/letterboxd/src/letterboxd/static/css/tokens.css)
- **Contraste não textual:**
  - `--bar-dim #3a4452` (barras não-pico de "Filmes por ano") sobre `--surface #13171d`: **1,82:1**;
  - nível 1 do heatmap (`color-mix` 28% do verde sobre `--track`, ≈ `#165939`): **2,16:1** sobre o painel e 1,85:1 contra o dia vazio;
  - níveis adjacentes do heatmap entre si: 1,6–1,85:1;
  - trilha `--track` sobre `--surface`: 1,17:1.

  — mesmo cálculo; [components.css](/home/user/letterboxd/src/letterboxd/static/css/components.css) (l. 483–486)
- **WCAG 2.2, critério 2.5.8 (AA):** alvos de ponteiro com pelo menos 24×24 px CSS. Há exceções:
  - espaçamento, quando um círculo de 24 px centrado em cada alvo não cruza os vizinhos;
  - controle equivalente na mesma página;
  - alvos inline em texto.

  As células do heatmap (`.heat[role=button]`) têm 13×13 px com passo de ~16 px, então não se encaixam na exceção de espaçamento. — [W3C Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) (via resultado de busca; a página não abriu daqui), [DAISY KB](https://kb.daisy.org/publishing/docs/wcag/target-size-minimum.html), [Smashing Magazine](https://smashingmagazine.com/2024/07/getting-bottom-minimum-wcag-conformant-interactive-element-size/)
- **Mapa:** países focáveis (`.has:focus-visible`), `keydown` no SVG, `<title>`/`<desc>` e uma `<table class="visually-hidden">` com país e contagem. O `<iframe>` tem `title` descritivo. — [templates/mapa.html](/home/user/letterboxd/src/letterboxd/templates/mapa.html), [templates/dashboard.html](/home/user/letterboxd/src/letterboxd/templates/dashboard.html)
- **Wrapped:**
  - carrossel com `aria-roledescription="carrossel"` e `#deck` com `aria-live="polite"`;
  - setas com `aria-label`;
  - dots com `role=tablist`;
  - `describeSlide()` em `card.js` gera uma descrição em texto do slide;
  - o PNG baixado não carrega texto alternativo (limite natural do formato).

  — [templates/wrapped_generator.html](/home/user/letterboxd/src/letterboxd/templates/wrapped_generator.html), [wrapped/card.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped/card.js)
- **O projeto já roda axe nos testes E2E** (42 testes Playwright+axe) e tem Lighthouse CI com a11y ≥ 0,95. — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md), [lighthouserc.json](/home/user/letterboxd/lighthouserc.json)

### Inferences
- **Correções baratas, menos de meio dia no total:**
  1. Subir `--bar-dim` para algo como `#5b6676`, que fica perto de 3:1 sobre `--surface`. Confirmar com o validador, porque isso também mexe na hierarquia, e manter o pico verde.
  2. Recalibrar o nível 1 do heatmap para ≥ 3:1 contra o fundo, por exemplo com uma rampa começando em 45%. Ou adicionar borda nas células com valor.
  3. Adicionar `<a class="skip-link" href="#main">` nas 3 páginas.
  4. Colocar `<h1 class="visually-hidden">` no `mapa.html`.
  5. Heatmap no toque: aumentar a célula para ≥ 24 px no `pointer: coarse`, ou garantir que "Ver em tabela" ofereça o mesmo filtro. Aí vale a exceção de controle equivalente.
- **Para quem chega pelo link do Wrapped,** o maior risco de acessibilidade é o microtexto de 6–7 px na prévia mobile (seção 3), não uma violação formal.

### Gaps
- O axe marcou 27 contrastes como "incomplete" (fundo com `color-mix`/gradiente). Não verifiquei um por um.
- Não testei leitor de tela (VoiceOver/NVDA) nem a ordem de leitura do `aria-live` no carrossel durante a navegação rápida.

---

## 5. Compartilhamento: imagem OG, exportação e compartilhamento do Wrapped, preview do link

### Takeaway
A infraestrutura está certa:
- tags OG por página, com `og:url` e imagem absoluta quando `--site-url` é passado;
- export 1080×1920 em PNG fiel à prévia;
- ZIP com os 12 slides;
- Web Share com arquivo.

O que falta é **conteúdo**:
- a imagem OG é só geométrica, sem nome nem números (e por escolha: "sem dados pessoais");
- os slides exportados não respeitam as zonas seguras dos Stories e carregam jargão técnico;
- o melhor slide para compartilhar (o 12, resumo) não é o padrão;
- o site no ar hoje não tem nenhuma tag OG.

### Cited Findings
- **`og.png` gerado:** 1200×630, barras de letterbox, tira de filme com 5 quadros (o do meio verde) e as bobinas. Nenhum texto. O `og:image:alt` diz "Tira de filme com as bobinas do painel". — [site_public/og.png](/tmp/claude-0/s/228507995112/scratchpad/site_public/og.png), [src/letterboxd/og.py](/home/user/letterboxd/src/letterboxd/og.py) (docstring: "A imagem e geometrica e nao tem dados pessoais… os numeros do ano ficam nas tags og:title e og:description")
- **Textos OG:**
  - `og:title` "luquitros · cinema";
  - `og:description` "1229 filmes em 9 anos. Estatísticas, mapa de produção e wrapped…", sem separador de milhar, enquanto a página usa "1.229";
  - `twitter:card=summary_large_image`.

  O `og:url` e a imagem absoluta só entram com `site_url`, que o `publish.yml` passa (`--site-url "$SITE_URL"`). — [site_renderer.py](/home/user/letterboxd/src/letterboxd/site_renderer.py) (l. 127–147), [.github/workflows/publish.yml](/home/user/letterboxd/.github/workflows/publish.yml) (l. 126–130)
- **O site no ar (`/letterboxd/`) não tem nenhuma `<meta property="og:…">`.** Colar o link hoje gera um preview sem imagem. — `curl` do site publicado nesta sessão
- **Projeto de referência:** o `og-preview.png` do valiice/letterboxd-year-in-film usa título serifado "Year in Film", subtítulo, 4 números grandes (1,828 films · 7 years · 2,043 hours · 712 reviews), uma faixa de barras verde/azul e os 3 pontos coloridos. — [github.com/valiice/letterboxd-year-in-film](https://github.com/valiice/letterboxd-year-in-film) e [og-preview.png](https://raw.githubusercontent.com/valiice/letterboxd-year-in-film/main/og-preview.png)
- **O PNG exportado do slide 3 (1080×1920):**
  - título "Horas dedicadas" e eyebrow "ROLO 03 · DURAÇÃO" a ~180–280 px do topo;
  - rodapé "letterboxd.com/luquitros" e "3 / 12" a ~1.770 px, nos últimos 150 px;
  - nota técnica no corpo: "Somadas 414 das 438 sessões: só essas têm duração no cache da TMDB."

  — [wr_export_slide3.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_export_slide3.png)
- **Zonas seguras dos Stories** (1080×1920): as fontes concordam em ~250 px no topo (nome, foto, barra de progresso). Para a base, variam entre 250 e 340 px (caixa de resposta e botões). Algumas citam o guia de anúncios da Meta com 14% em cima e 20% embaixo. Essas fontes são de terceiros, não uma página oficial da Meta. — [Shopify](https://www.shopify.com/blog/instagram-story-size), [Outfy](https://www.outfy.com/blog/instagram-safe-zone/), [Lilach Bullock](https://www.lilachbullock.com/best-instagram-story-size-and-safe-zone/), [MakeTechEasier](https://maketecheasier.com/instagram-story-reel-safe-zone)
- **Fluxo de export:**
  - "Baixar este slide" gera `wrapped-2025-01-abertura.png` e `wrapped-2025-03-horas.png`;
  - "Baixar todos (ZIP)" usa fflate;
  - "Compartilhar" só aparece se o navegador aceitar arquivo no Web Share.

  A prévia é HTML (`<article class="slide">`), mas o export é desenhado em `<canvas>` por outro código (`card.js: drawSlide`): são dois renderizadores para manter iguais. — [wrapped.cjs](/tmp/claude-0/s/228507995112/scratchpad/scripts/wrapped.cjs), [wrapped/share.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped/share.js), [wrapped/card.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped/card.js)
- **O slide 12, "Fim de sessão",** reúne arquétipo, filmes, horas, nota, gênero, diretor e mês numa grade 2×3. É o mais "postável". O deck sempre abre no slide 1 ("2025" + uma frase). — [wr_grid_2.png](/tmp/claude-0/s/228507995112/scratchpad/screens/wr_grid_2.png)

### Inferences
- **OG com dados agregados não vaza mais do que o `og:description`,** que já publica "1229 filmes em 9 anos". Uma OG com nome do site, total, ano atual e horas (estilo valiice) multiplica o apelo do link no WhatsApp e no X.

  Implementação sem dependência nova:
  - (a) desenhar dígitos com uma fonte bitmap mínima no `og.py`; ou
  - (b) gerar no build com o Chromium do Playwright já usado no CI, a partir de um HTML. Exige o Chromium no `publish.yml`, um custo de CI.

  Estimativa: 0,5–1 dia.
- **Slides:**
  1. Mover eyebrow e rodapé para dentro da área segura (≥ 250 px em cima, ≥ 340 px embaixo) no `drawFrame`/`layout` do `card.js` e no CSS da prévia. 1–2 h.
  2. Tirar do PNG as notas de cobertura ("cache da TMDB", "376 de 380"). Elas podem ficar na prévia.
  3. Destacar o slide 12 com um botão "Compartilhar resumo" e/ou abrir nele.
  4. No mobile, priorizar "Compartilhar" (Web Share) sobre "Baixar todos (ZIP)", que no iOS é pouco útil.
- **Pôsteres nos slides 4, 10 e 12** são o maior ganho visual possível, mas têm custo e risco:
  - o canvas precisa de imagens CORS-limpas (as da TMDB ou cópias locais);
  - a CSP precisa permitir;
  - a política de privacidade do público precisa permitir títulos.

  Avaliar só para a versão local, se o tempo permitir (1–2 dias).

### Gaps
- Não consegui validar o preview real em WhatsApp, X ou Slack: a versão nova não está publicada e não há como hospedar daqui.
- Não verifiquei se `image.tmdb.org` envia `Access-Control-Allow-Origin` (necessário para desenhar pôster em canvas sem "tainted canvas").

---

## 6. Comparação com o Year in Review do Letterboxd e projetos de fãs

### Takeaway
O Year in Review oficial (Pro, mínimo de 10 registros no diário) e o projeto de fãs mais próximo (valiice/letterboxd-year-in-film) giram em torno de **pôsteres e listas de filmes** (mais bem avaliados, mais vistos por pessoa ou dia), com números grandes como apoio. Este projeto inverte a ênfase: muitos números e gráficos, pôster só numa galeria.

Em rigor estatístico (cobertura, IC, veredictos) e privacidade (export processado no navegador, divulgação controlada), ele já está à frente. Em "calor visual", está atrás.

### Cited Findings
- **Pelo FAQ do Letterboxd, a página Year in Review exige Pro e no mínimo dez registros no diário no ano;** a versão por e-mail sai em janeiro. — [Letterboxd FAQ](https://letterboxd.com/about/faq/) (via resultado de busca; o host não abriu daqui)
- **Pelo resumo 2025 de um usuário,** o oficial destaca:
  - contagens (filmes registrados, resenhas, horas);
  - ator, diretor e dia da semana mais vistos;
  - lista de notas 5.

  As páginas públicas `letterboxd.com/<user>/year/2025/` mostram "Highest Rated Films" como lista ranqueada com estrelas. Isso é um exemplo individual, não uma especificação do layout. — [cmrosens.com, "letterboxd wrapped 2025"](https://cmrosens.com/2025/12/12/letterboxd-wrapped-2025/), [letterboxd.com/rubyarch/year/2025](https://letterboxd.com/rubyarch/year/2025/) (ambos via resultado de busca)
- **valiice/letterboxd-year-in-film:** "A free, self-hosted version of Letterboxd's 'Year in Film' stats page". Tudo roda no navegador, em HTML/CSS/JS sem build. Recursos:
  - diário, horas, mais bem avaliados, filmes por semana, hábitos por dia da semana, primeiro e último filme;
  - heatmap de calendário com sequências, maior dia e maior intervalo;
  - gêneros, países e idiomas "sortable by most watched or highest rated";
  - histograma de notas, elenco e equipe;
  - "Highs and lows" (mais e menos popular, mais antigo e mais novo, mais longo e mais curto);
  - "Taste vs the crowd" e mapa mundial.

  Usa Cinemeta por padrão e TMDB opcional. O README não descreve export nem compartilhamento de imagens. — [github.com/valiice/letterboxd-year-in-film](https://github.com/valiice/letterboxd-year-in-film)
- **A lista de recursos do valiice é quase idêntica à deste projeto:** heatmap com sequências, "vs. o público", mais vistos/melhor avaliados, mapa, mais longo/curto. A diferença visível no OG dele é a tipografia serifada editorial e os números em destaque. — [og-preview.png](https://raw.githubusercontent.com/valiice/letterboxd-year-in-film/main/og-preview.png)
- **O que este projeto tem e o valiice não menciona:**
  - story 1080×1920 exportável;
  - 12 slides com arquétipo;
  - detecção de importação em massa;
  - versão pública com supressão (k = 3);
  - "Base: N de M" e intervalos de confiança;
  - atribuição TMDB.

  — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md), [templates/wrapped_generator.html](/home/user/letterboxd/src/letterboxd/templates/wrapped_generator.html)

### Inferences
- **O diferencial deste projeto é o Wrapped exportável e o português.** É onde vale gastar o polimento visual, não em mais painéis no dashboard. Funcionalmente, o dashboard já empata com o valiice.
- **Para "parecer Letterboxd" sem copiar a marca,** o caminho é pôster + lista ranqueada em vez de tile com número.

  Exemplos:
  - "Nota máxima" como fileira de 5–7 pôsteres grandes;
  - "Você vs. o público" com pôster grande nos extremos.

  A marca "●○" verde/laranja lembra os três pontos do Letterboxd. Isso é aceitável num projeto de fã sem fins comerciais, mas vale não chegar mais perto do logotipo oficial.

### Gaps
- Não acessei a página oficial do Year in Review (letterboxd.com bloqueado na sessão) nem capturas oficiais. A descrição do layout oficial vem de relatos de usuários e de resultados de busca, não de inspeção direta.
- Não achei dados de uso ou popularidade do valiice (a API do GitHub não respondeu nesta sessão).

---

## 7. O que fazer até 31/12 (prioridade por impacto × esforço)

### Takeaway
Com ~2 semanas, a regra é: **publicar, cortar, corrigir o mobile e polir o Wrapped**. Novas visualizações ficam de fora. Os itens P0 somam ~1,5–2 dias de trabalho e tiram 70–80% da sensação de "inacabado". Os P1 somam ~3–4 dias. Os P2 são opcionais.

### Cited Findings
- **O site no ar está desatualizado:**
  - dados de 10/04/2026, schema antigo;
  - sem TMDB, sem OG, sem créditos;
  - mostra instrução de CLI ao visitante.

  A publicação nova depende de pendências manuais do dono (backfill, Pages Source, `LETTERBOXD_PUBLISH_ENABLED`). — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md) ("Pendências manuais"), [live_desk_dashboard_full.png](/tmp/claude-0/s/228507995112/scratchpad/screens/live_desk_dashboard_full.png)
- As evidências de cada item estão nas seções 1 a 5 acima.

### Inferences

**P0: bloqueia "terminado" (fazer primeiro)**

| # | O quê | Onde | Por quê | Esforço |
|---|---|---|---|---|
| 0 | Publicar a versão nova (concluir as pendências 1–3 do PROGRESS) | workflows, configuração | Tudo abaixo só aparece para alguém depois disso. Hoje o link compartilhado não tem preview e o dashboard mostra instrução de CLI | 0 código; depende do dono |
| 1 | Limitar "Nota máxima" a ~14 pôsteres + "ver todos" no `<dialog id="drill">` | `dashboard.js`, `#favoritesPanel` | 27 mil px no celular (62% da página); 20 mil nós de DOM | 2–3 h |
| 2 | Barras horizontais legíveis abaixo de 480 px (rótulo e valor em cima, barra embaixo; sem "(243)" no celular) | `components.css` (`.bars`, `--label-w`/`--value-w`) | Gêneros, Diretores, Meses etc. viram "pontinhos" no celular | 1–2 h |
| 3 | Recolher avisos técnicos ("Datas reais vindas do diary.csv", "Base: …", "cache da TMDB") num `<details>` "Sobre os dados"; no público, trocar `#tmdbEmpty`/`#ratingsEmpty` por texto para visitante | `dashboard.html`/`.js`, `slides.js`/`card.js` | É a principal marca de "ferramenta de dev" na primeira dobra e nos PNGs | 2–3 h |
| 4 | Padronizar "filmes" vs. "sessões" (hero "média por ano"; slides 2, 4 e 8) | `landing.js`, `dashboard.js`, `wrapped/slides.js` | Números parecem contraditórios (1.229 filmes vs. 433/ano; 438 vs. 380) | 1–2 h |
| 5 | Raio-x de 12 para 4–6 tiles; remover a duplicação com `#heatFacts` | `dashboard.js` (`#insights`, `#heatFacts`) | Hierarquia; 1.352 px no celular; o mesmo número 3 vezes | 1–2 h |
| 6 | Uma cor de dado neutra: barras não-pico em cinza com ≥ 3:1 (no lugar do azul `--cool`), pico em verde, azul só para TMDB | `tokens.css`, `components.css` | Coerência semântica e WCAG 1.4.11 (hoje 1,82:1) | 1–2 h |

**P1: polimento que faz parecer intencional**

| # | O quê | Onde | Por quê | Esforço |
|---|---|---|---|---|
| 7 | Wrapped: zonas seguras (≥ 250 px em cima, ≥ 340 px embaixo) e conteúdo ancorado no terço superior, sem o vazio central | `wrapped/card.js` (`drawFrame`, `layout`), `wrapped.css` | O PNG vai para Stories, e o rodapé e o título caem sob a interface do Instagram | 2–4 h |
| 8 | Wrapped mobile em tela cheia (story viewer, toque à esquerda/direita, barra de progresso); controles numa folha "Ajustar" | `wrapped.js`, `wrapped.css` | Prévia de 317 px com rótulos de 6–7 px; controles abaixo do slide | 0,5–1 dia |
| 9 | Botão "Compartilhar resumo" (slide 12) e Web Share como ação principal no celular | `wrapped.js`, `share.js` | O slide 12 é o mais postável; ZIP no iOS é ruim | 1–2 h |
| 10 | Imagem OG com texto: nome, total, ano corrente, horas | `og.py` (dígitos bitmap) ou render no build | O preview do link hoje é só geométrico; o valiice mostra números | 0,5–1 dia |
| 11 | Heatmap no celular: rolar para a semana atual; célula ≥ 24 px em `pointer: coarse` ou filtro equivalente na tabela; nível 1 com ≥ 3:1 | `charts.js` (heatmap), `components.css` | WCAG 2.5.8; o mais recente fica escondido | 2–3 h |
| 12 | "Ritmo mensal" com linha de média rotulada e ticks anuais; "Distribuição das notas" de volta a barras | `charts.js`/`plots.js` | Gráfico principal sem nenhum valor legível | 2–3 h |
| 13 | Skip link nas 3 páginas; `<h1>` escondido no mapa; índice de seções no dashboard | templates | ~108 paradas de Tab; página longa | 1–2 h |
| 14 | Landing útil no dia a dia: "2026 até agora: N filmes · vs. mesmo ponto de 2025", últimos registros (só local; no público só agregados) e entrada direta no Wrapped do ano. Não embutir o `stats.json` inteiro | `index.html`, `landing.js`, `site_renderer.py` | Hoje repete o hero do dashboard; na versão local pesa 1,1 MB (LCP mobile 7,7 s) | 0,5 dia |

**P2: cortar ou adiar (fazer só se sobrar tempo)**
- Remover ou substituir o scatter "Ano de lançamento × quando você assistiu" (3.898 pontos) por um histograma da "idade do filme ao ver". 2–3 h ou 10 min para remover.
- Esconder "Terra incógnita" quando vazio. Fundir "Duração dos filmes" com "Tempo de tela". No público, recolher "Padrões e vieses". 1–2 h.
- "Tempo de tela" sem fundo verde sólido. 15 min.
- Pôsteres nos slides 4, 10 e 12 do Wrapped (só na versão local; exige CORS, CSP e privacidade). 1–2 dias e o maior risco técnico. Melhor deixar para depois de 31/12.
- Tema claro: não fazer. Registrar a decisão de manter só escuro.
- Página standalone do mapa: header mínimo com link de volta e um ranking ao lado no desktop. 1–2 h.

**Ordem sugerida para as 2 semanas:**
1. Dias 1–2: P0 (itens 1–6) + pendências de publicação.
2. Dias 3–5: Wrapped (itens 7–9) + OG (10).
3. Dias 6–7: mobile e acessibilidade (11–13) + landing (14).
4. Reserva: P2 e conferência com o export real e pôsteres reais no celular de verdade (iOS).

### Gaps
- Os esforços são estimativas feitas a partir da leitura do código (templates, CSS e JS citados), não medidas. A integração com os testes E2E/axe existentes (42 testes) pode acrescentar ~20–30% em cada item que mexe no DOM testado.
- Não validei com o dono quais painéis ele de fato consulta. Os cortes do P2 devem ser confirmados com ele.
