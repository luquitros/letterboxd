# Síntese da pesquisa: revisão crítica para a 1.0

**Método:** pesquisa avaliativa e secundária (avaliação heurística, medição instrumentada, revisão de código e operação, análise competitiva). **Não houve entrevistas nem teste com usuários.**
**Fontes:** 4 frentes de pesquisa + 1 relatório consolidado | **Participantes:** 0 usuários (o dono não foi consultado sobre uso)
**Coleta:** 15/12/2026 | **Síntese:** 17/12/2026, com o estado do código conferido em `25126a1`

| Código | Fonte | O que contém |
|---|---|---|
| **DX** | [design_ux.md](<../research_notes/Revisão crítica para finalizar o projeto/design_ux.md>) | Playwright (desktop e iPhone 13), Lighthouse, axe-core, contraste calculado pelos tokens, comparação com o Year in Review e o valiice |
| **FN** | [funcionalidades.md](<../research_notes/Revisão crítica para finalizar o projeto/funcionalidades.md>) | Linha de base de recursos, busca no GitHub (estrelas, push recente), Spotify/Trakt/Letterboxd, viabilidade na arquitetura estática |
| **OP** | [operacao_escopo.md](<../research_notes/Revisão crítica para finalizar o projeto/operacao_escopo.md>) | Estado real do site e dos runs, modos de falha, handover, plano até 31/12 |
| **EN** | [engenharia_codigo.md](<../research_notes/Revisão crítica para finalizar o projeto/engenharia_codigo.md>) | Testes, lint, tipos, CI/CD, corretude dos cálculos, arquitetura |
| **RL** | [Revisão crítica para finalizar o projeto.md](<Revisão crítica para finalizar o projeto.md>) | Relatório que consolidou as quatro frentes |

"Prevalência", abaixo, conta em quantas das 4 frentes o tema aparece com evidência própria, não quantas pessoas o relataram.

---

## Resumo executivo

As quatro frentes convergem numa leitura: em 15/12 o projeto estava **completo como retrospectiva e quebrado como operação**. O site no ar servia dados de abril e contrariava a política de privacidade do próprio projeto. Essa parte foi resolvida em 15/12 (nome do pacote, backfill, deploy por artefato, etapa D). O que resta se divide em três grupos. **Confiança nos números:** dois cálculos errados ainda aparecem no Wrapped de 2026. **Excesso de ênfase e de volume:** a correção é cortar, não adicionar. **Uso diário:** depende de recursos que olham para frente (meta, PWA, watchlist), e esses recursos colidem com a política de privacidade pública. A maior fraqueza da evidência é que **nenhuma frente observou o dono usando o site**. Toda priorização de cortes e recursos é inferida, não validada.

---

## Temas principais

### Tema 1: A última milha operacional era o gargalo, não as funcionalidades
**Prevalência:** 4 de 4 frentes (OP, EN, DX, FN)
**Resumo:** O código da fase urgente estava na `main`, mas nenhum fluxo atualizava o site. O caminho crítico ainda tinha um bug que ninguém tinha visto, porque o passo nunca tinha sido executado.
**Evidência (observações):**
- "O site no ar é o **fluxo antigo, com dados de 10/04/2026 (249 dias)**, schema antigo, sem nenhum dado da TMDB, sem atribuição, com Google Fonts e com a lista de 5 estrelas pública" (OP §2)
- "Todos os fluxos que deveriam atualizar o site estão falhando" (OP §3)
- "Os três workflows-modelo do repositório privado instalam o pacote com o nome errado, e o pip recusa a instalação" (EN §2)
- "Um recurso diário num site com dados de abril não tem valor" (FN §3)
- O visitante via "Rode `letterboxd` com a `TMDB_API_KEY` configurada…" no lugar do conteúdo (DX §1)

**Pontos cegos que continuam (OP §4):** (a) uma mudança de formato do RSS gera "0 entrada(s) nova(s)" com exit 0; (b) o heartbeat mede a data do build, não a dos dados; (c) os PATs vencem em ~90 dias; (d) o cache da TMDB nunca expira, e os Termos limitam a 6 meses.
**Implicação:** O critério de "pronto" tem de ser operacional ("um filme logado no app aparece no site sem intervenção, e qualquer quebra gera um e-mail"), não uma lista de recursos.
**Situação em 17/12:** C1, backfill (cobertura de 100%), Pages por Actions e etapa D foram **feitos em 15/12** (PROGRESS). **Seguem abertos:** `dados_ate` com alarme de 30 dias, falha com RSS de 0 itens reconhecidos, `build_id` no `verify`, refresh do cache da TMDB em até 150 dias, PATs de 366 dias e as pendências manuais 2 (`LETTERBOXD_CODE_REF`) e 7 (`heartbeat.yml` no privado).

### Tema 2: Os números não podem se contradizer, porque a confiança é o produto
**Prevalência:** 2 de 4 frentes (DX, EN), com reforço do RL
**Resumo:** Unidades misturadas e dois erros de cálculo fazem o próprio dono duvidar dos números, justamente na peça que vai ser compartilhada.
**Evidência (observações):**
- "Unidades misturadas no hero: '1.229 filmes' (filmes únicos) ao lado de 'média por ano 433', que conta *visualizações*" (DX §2)
- No Wrapped, 438, 380 e 1.171: "três denominadores diferentes na mesma sequência, chamados todos de 'filmes'" (DX §2)
- "'Nota média por ano' usa a data em que a nota foi dada, não a data em que o filme foi visto" (`stats.py:187`), e esse número alimenta o veredicto "mais generoso/exigente" e o Wrapped (EN §3, RL)
- Linhas do RSS entram com URI vazio e `drop_duplicates()` funde duas sessões do mesmo dia: "o ingest conta 2, o heatmap mostra 1" (EN §3)
- O veredicto exige só n ≥ 10 e delta ≥ 0,3, "sem o intervalo de confiança que o CHANGELOG promete" (RL)

**Implicação:** Corrigir isso vem antes do polimento visual do Wrapped, que vai ser compartilhado em janeiro.
**Situação em 17/12:** Unidades (sessões × títulos) **feitas** em `89fa3b5` (D02). **Seguem abertos:** a nota por ano continua agrupada pela data da nota (`stats.py:186`), e a fusão das sessões do RSS não foi corrigida.

### Tema 3: Excesso de ênfase e de volume, e cortar vale mais do que adicionar
**Prevalência:** 2 de 4 frentes (DX, FN), com reforço do RL
**Resumo:** A identidade visual é coerente. O que dá cara de "ferramenta de desenvolvedor" é que tudo está destacado, tudo se repete e uma galeria sem limite domina a página.
**Evidência (observações):**
- Dashboard local: **18.171 px no desktop e 43.927 px no iPhone**. Só "Nota máxima" ocupa **27.334 px** no celular (196 cards) (DX §2)
- "17 dias seguidos" aparece no Raio-x, no `#heatFacts` e no slide 11 do Wrapped (DX §2)
- Verde nos 12 tiles, no pico de cada gráfico, nas bordas dos veredictos e num painel inteiro: "Com tudo destacado, o destaque deixa de significar alguma coisa" (DX §1)
- Azul é "a cor da TMDB", mas também pinta as barras de dados do próprio dono: duas convenções para o mesmo tipo de gráfico (DX §1)
- Avisos técnicos ("Datas reais vindas do `diary.csv`…") no topo, inclusive na versão pública (DX §1)
- "Congelar o Wrapped", "não expandir as opt-in além de uma", tirar beeswarm, small multiples e obscuridade do escopo (FN §3)

**Interpretação:** O caminho para parecer terminado é "**cortar e hierarquizar**, não redesenhar" (DX §1).
**Situação em 17/12:** O visual **Contracampo** (`7cec238`, 16/12) trocou capa, cabeçalho e seletor de período, e `25126a1` "restaura o visual clássico". **As medições de altura, cor e DOM acima são anteriores a essas mudanças e precisam ser refeitas.** No código atual, "Nota máxima" segue sem limite, `--bar-dim` segue em `#3a4452` e não há `<details>` "Sobre os dados".

### Tema 4: O Wrapped é o diferencial, e tem prazo
**Prevalência:** 3 de 4 frentes (DX, FN, RL)
**Resumo:** Funcionalmente, o dashboard empata com o projeto de fã mais próximo. O que só este projeto tem é o story exportável em português, e o ano fecha em 31/12.
**Evidência (observações):**
- "O diferencial deste projeto é o Wrapped exportável e o português. É onde vale gastar o polimento visual, não em mais painéis no dashboard" (DX §6)
- valiice/letterboxd-year-in-film tem lista de recursos "quase idêntica" e "o README não descreve export nem compartilhamento de imagens" (DX §6)
- PNG 1080×1920: título a ~180–280 px do topo e rodapé nos últimos 150 px, dentro da área que a interface dos Stories cobre (~250 px em cima, 250–340 px embaixo; fontes de terceiros, não a Meta) (DX §5)
- Jargão no PNG: "Somadas 414 das 438 sessões: só essas têm duração no cache da TMDB" (DX §5)
- O slide 12, "Fim de sessão", é "o mais postável", mas o deck sempre abre no slide 1 (DX §5)
- Prévia no celular com 317 px de largura e rótulos de ~6–7 px (DX §3)
- O recurso mais comentado do Spotify Wrapped 2025 foi a "Listening Age". O projeto já tem a "Idade cinéfila" (FN §1)

**Implicação:** Zonas seguras, PNG sem jargão e "Compartilhar resumo" valem mais do que slides novos, e slides novos pesam num orçamento já em 405 K de 566 K.
**Situação em 17/12:** `25126a1` adicionou arraste aos slides. Zonas seguras, a limpeza do PNG e o "Compartilhar resumo" **não aparecem no código**.

### Tema 5: A retrospectiva está completa, e o uso diário depende de olhar para frente
**Prevalência:** 2 de 4 frentes (FN, RL), com reforço do DX (landing)
**Resumo:** Streaks, idade cinéfila, arquétipo, rankings bayesianos, veredictos e mapa já existem. Falta tudo o que responde "o que vejo agora?" e "quanto falta?".
**Evidência (observações):**
- "O que **não existe** é qualquer coisa voltada para o futuro (watchlist, meta, 'onde assistir'), nada de PWA e nada de 'neste dia'" (FN §0)
- Os repositórios Letterboxd mais estrelados e ativos em dez./2026 são de watchlist: Watchlist-Picker com 83★, justwatch com 23★, contra 25★ do maior projeto de estatística (FN §1). Estrela é um proxy fraco de satisfação.
- A landing "é um pedágio de um clique que repete o hero" (DX §1)
- A Trakt já tem "Month in Review": até os recaps oficiais têm cadência menor que a anual (FN §1)

**Implicação:** Meta anual com ritmo e PWA mínima são as adições baratas de maior efeito no hábito. A watchlist é a de maior valor, mas custa de 2 a 3 dias e depende do Tema 6.
**Situação em 17/12:** Meta (`LETTERBOXD_META_ANUAL`) e PWA (manifest e service worker) **não existem**.

### Tema 6: Vitrine pública × ferramenta pessoal, uma tensão estrutural
**Prevalência:** 3 de 4 frentes (FN, DX, RL)
**Resumo:** O site que o dono abre todo dia é o público, que proíbe `watchlist.csv` e "título ao lado de data". O local é completo, mas só se atualiza pela CLI. Todo recurso pessoal novo reabre a política de divulgação.
**Evidência (observações):**
- "Qualquer recurso 'pessoal diário' precisa escolher entre três caminhos: (a) uma nova chave de opt-in, (b) um modo pessoal no navegador […] ou (c) ficar só no local. Essa decisão vem antes de qualquer recurso" (FN §0)
- "Cada chave de opt-in nova multiplica os testes adversariais de `test_disclosure.py`" (RL)
- "Neste dia" é "título + data" por definição (FN §2)
- Pôsteres no Wrapped exigem CORS, CSP e "a política de privacidade do público precisa permitir títulos" (DX §5)

**Interpretação:** O RL recomenda o modo pessoal no navegador, porque resolve a tensão sem afrouxar as regras públicas.
**Situação em 17/12:** Há um embrião desse modo. `305d2d2` lê o `.zip` com limites, sem abrir reviews, listas nem curtidas, e `25126a1` compartilha a importação entre capa, painel e Wrapped na mesma aba (`sessionStorage`). A importação **não persiste** entre visitas (não há IndexedDB) e **a decisão não está registrada** no README.

### Tema 7: Acessibilidade com boa base e falhas que as ferramentas não pegam
**Prevalência:** 1 de 4 frentes (DX), com reforço do RL
**Resumo:** Lighthouse a11y 100 e axe sem violação séria. As falhas reais são contraste não textual, tamanho de alvo e navegação por teclado numa página longa.
**Evidência (observações):**
- Barras cinza com **1,82:1** e nível 1 do heatmap com **2,16:1**, abaixo do 3:1 do WCAG 1.4.11 (DX §4)
- Células do heatmap de 13×13 px com passo de ~16 px, fora da exceção de espaçamento do WCAG 2.5.8 (DX §4)
- 108 paradas de Tab sem "pular para o conteúdo". A página do mapa não tem `<h1>` (DX §4)

**Situação em 17/12:** Skip link **feito** (`index`, `dashboard`, `wrapped_generator`). **Seguem abertos:** o `<h1>` do mapa (0 em `mapa.html`), o contraste de `--bar-dim`, o tamanho do alvo no heatmap e a rolagem até a semana atual.

---

## Insights → oportunidades

| Insight | Oportunidade | Impacto | Esforço | Situação |
|---|---|---|---|---|
| O heartbeat não detecta dados congelados (T1) | Publicar `dados_ate` (granularidade de mês) e falhar acima de ~30 dias | Alto | Baixo (h) | Aberto |
| O cache da TMDB vence pelos Termos por volta de jun./2027 (T1) | Refresh de ~50 entradas por run com `FetchedAt` > 150 dias | Alto (conformidade) | Baixo (2–3 h) | Aberto |
| A nota por ano usa a data errada e chega ao Wrapped (T2) | Agrupar pela data assistida, sem importação em massa, e pôr IC no veredicto | Alto | Baixo (1–2 h) | Aberto |
| Sessões do RSS são fundidas no heatmap (T2) | Gravar `rss:{guid}` no URI | Médio | Baixo (0,5 h) | Aberto |
| O PNG cai sob a interface dos Stories e carrega jargão (T4) | Zonas seguras, notas de cobertura fora do PNG, "Compartilhar resumo" | Alto (sazonal) | Baixo (3–5 h) | Aberto |
| Uma galeria ocupa 62% da página no celular (T3) | "Nota máxima" com ~14 pôsteres + "ver todos" no `<dialog>` | Alto | Baixo (2–3 h) | Aberto |
| Tudo é verde, e o azul tem dois sentidos (T3, T7) | Uma cor de dado neutra ≥ 3:1, verde só no destaque, azul só para a TMDB | Médio | Baixo (1–2 h) | Aberto |
| Nenhum número muda de sentido todo dia (T5) | Meta anual com ritmo, junto com uma landing útil ("2026 até agora vs. 2025") | Alto | Médio (0,5–1 d) | Aberto |
| Abrir no celular ainda não é um hábito (T5) | PWA mínima (manifest, SW, stale-while-revalidate, "dados de DD/MM") | Médio | Médio (0,5–1 d) | Aberto |
| A watchlist é o utilitário mais popular do nicho (T5, T6) | Página "Fila" no modo pessoal, com duração, sorteio e "cabe em X min" | Alto | Alto (2–3 d) | 1.1 |
| A importação no navegador não persiste (T6) | Guardar o export no IndexedDB e registrar a decisão da camada pessoal | Alto (desbloqueia T5) | Médio | Parcial |

---

## Segmentos identificados

Os segmentos abaixo vêm do desenho do produto e das frentes de pesquisa. Nenhum foi observado diretamente.

| Segmento | Características | Necessidades | Tamanho |
|---|---|---|---|
| **Dono, uso diário** | Loga filmes no app do Letterboxd. Abre o site público, provavelmente no celular (FN §3 assume isso) | Saber o que ver agora, quanto falta para a meta, abrir como app | 1 pessoa, o usuário principal |
| **Dono, operador** | Quer "manutenção quase zero" e opera pelo celular ("Add file > Upload files") | Um e-mail quando algo quebra, uma página "Operação" curta, poucas renovações por ano | 1 pessoa |
| **Visitante do link público** | Chega por um link no WhatsApp ou no X, sem contexto | Preview com números, conteúdo sem instrução de CLI, leitura rápida no celular | Desconhecido; provavelmente amigos |
| **Quem vê o Story** | Vê um slide de 1080×1920 por segundos no Instagram | Título e números fora da interface dos Stories, sem jargão | Desconhecido; sazonal (janeiro) |
| **Usuário do Wrapped com o próprio `.zip`** | Qualquer pessoa do Letterboxd; o export é lido só no navegador | Upload seguro, resultado imediato, story pronto para postar | Desconhecido; é o único segmento que escala além do dono |

---

## Recomendações

1. **Alta: fechar os pontos cegos de operação antes de qualquer recurso.** Alarme de dados congelados, RSS com 0 itens reconhecidos, refresh do cache da TMDB e pendências manuais 2 e 7. Base: Tema 1 (4 de 4 frentes). A operação virou há só dois dias e ainda não foi observada por uma semana.
2. **Alta, com prazo até 31/12: corrigir os números e polir o Wrapped de 2026.** Nota por ano pela data assistida, sessões do RSS, zonas seguras, PNG sem jargão e "Compartilhar resumo". Base: Temas 2 e 4. É a única peça com prazo externo e a mais exposta.
3. **Média: refazer as medições de design no visual atual e só então cortar.** O Contracampo e a restauração do visual clássico (16/12) podem ter invalidado alturas, cores e DOM. Medir de novo com a fixture de 1.300 filmes e aplicar os P0 que sobrarem ("Nota máxima", cor de dado, Raio-x). Base: Tema 3.
4. **Média: registrar a decisão da camada pessoal e persistir a importação.** O embrião já existe. Torná-lo persistente (IndexedDB) e escrever a decisão no README antes de começar a Fila. Base: Tema 6.
5. **Baixa para a 1.0, alta para a 1.1: meta anual, PWA e depois a Fila.** Base: Tema 5. A ordem de corte do RL continua válida: PWA, depois "Compartilhar resumo", depois meta.

---

## Perguntas para pesquisas futuras

- **Quais painéis o dono de fato abre, e em que aparelho?** As duas frentes de produto registram que isso não foi verificado ("Não validei com o dono quais painéis ele de fato consulta", DX §7; "Não há dados de uso do próprio dono", FN §3). É a lacuna que mais afeta os cortes.
- O dono usa os filtros cruzados no dia a dia? Isso define se a complexidade do `filters.js` se paga (DX §2).
- Como os gráficos ficam com o **export real**? A fixture é sintética e "quase uniforme", então vários gráficos parecem planos (DX, nota inicial).
- O story exportado fica legível **no Instagram de verdade** e num **iPhone real**? Web Share, download de ZIP e `<dialog>` no Safari não foram testados (DX §3, §5).
- O link público gera o preview esperado no WhatsApp, no X e no Slack? Isso não foi validado depois da virada (DX §5).
- O Letterboxd oferece RSS da watchlist? Se oferecer, a Fila se atualizaria sem export (FN §2).
- `image.tmdb.org` envia `Access-Control-Allow-Origin`? Isso é pré-requisito para pôsteres no canvas (DX §5).
- O que diz o relatório "Melhorias 2" (itens 6–9, 14–17, 19)? Ele não está no repositório, e algum item pode colidir com as recomendações acima (FN §0, §3).

**Estudo leve sugerido (cerca de 2 h no total):**
1. Diário de uso de 7 dias. O dono anota uma linha por visita (aparelho, por que abriu, o que procurou, se achou).
2. Um teste de 5 minutos com 3 a 5 amigos: postar o slide 12 nos Stories e pedir que digam o que leram.
3. Um passeio de 15 minutos num iPhone real: instalar, compartilhar e subir o `.zip`.

Isso transforma as inferências dos Temas 3 a 5 em evidência.

---

## Notas de metodologia

- **Tipo de evidência.** A pesquisa é avaliativa: inspeção de especialista, medição automatizada (Playwright, Lighthouse com 1 execução por página, axe-core 4.14.1), leitura de código e análise competitiva. Não há dados de comportamento nem de atitude de usuários reais.
- **Dados sintéticos.** As medições de design usam `fixture_site --films 1300 --no-posters` (1.229 filmes, 3.930 registros). Os números de layout são robustos. A forma dos gráficos não é.
- **Rede restrita.** `letterboxd.com`, `w3.org` e blogs não abriram nas sessões de pesquisa. A comparação com o Year in Review oficial e parte das fontes do Spotify vêm de snippets de busca, e as notas marcam isso.
- **Estrelas no GitHub** medem popularidade de nicho, não satisfação nem uso diário.
- **Defasagem.** As notas são de 15/12. Os 9 commits de 15 e 16/12 resolveram parte dos achados. A coluna "Situação" foi conferida por busca no código em `25126a1` (17/12), não por nova medição. Os itens visuais do Tema 3 em especial precisam ser medidos de novo.
- **Viés.** As quatro frentes e o relatório foram produzidos pela mesma linha de trabalho, com o mesmo enquadramento ("terminar até 31/12"). Isso tende a favorecer cortes e prazos curtos em vez de descoberta.
