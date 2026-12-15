# Funcionalidades: o que adicionar, o que não adicionar e o que cortar (revisão de 15/12/2026)

Escopo: ideias de produto para o luquitros/letterboxd terminar até 31/12/2026 e ser usado no dia a dia, dentro da arquitetura estática (GitHub Pages + pipeline Python + RSS a cada 6 h + cache TMDB). Datas: tudo o que não tiver data explícita de 2025–2026 está marcado como "antigo" ou "do relatório anterior".

Limitação da sessão: só `github.com` (busca via `gh api search`) e `developer.themoviedb.org` responderam. `letterboxd.com`, `newsroom.spotify.com`, `axios.com` e blogs pessoais deram erro de DNS (fora da rede permitida). A API de conteúdo de repositórios de terceiros (`gh api repos/...`) foi recusada, mas as páginas `github.com/...` abriram via WebFetch. Por isso, várias afirmações sobre o Letterboxd e o Spotify vêm de **snippets de busca** e estão marcadas assim.

## 0. Linha de base: o que o projeto já tem (para não repropor)

### Takeaway
O projeto já cobre praticamente todo o "básico" e boa parte do "diferencial" dos concorrentes de recap: streaks em dias e semanas, maior intervalo, idade cinéfila, arquétipo, rankings bayesianos, filtro por ano, veredictos, padrões e vieses, mapa. O que **não existe** é qualquer coisa voltada para o futuro (watchlist, meta, "onde assistir"), nada de PWA e nada de "neste dia". E as regras de privacidade do site público bloqueiam justamente esse tipo de recurso pessoal.

### Cited Findings
- O site é gerado em `docs/` (`index.html`, `dashboard.html`, `wrapped_generator.html`, `stats.json`, mapa) por `letterboxd`, `letterboxd-build-data` e `letterboxd-build-site`. `--stats-only` roda offline com o cache TMDB — [README.md](/home/user/letterboxd/README.md)
- Seções do dashboard (ids no template): `raio-x`, `insights`, `tempo`, `timeline`, `heatmap`, `years`, `weekdays`, `months`, `decades`, `tmdb`, `runtime`, `genres`, `directors`, `actors`, `languages`, `countries`, `notas`, `vs`, `favorites`, `padroes`, `bias`, `high`, `lag`, `terra`, `mapa`, `creditos`, `drill` — [src/letterboxd/templates/dashboard.html](/home/user/letterboxd/src/letterboxd/templates/dashboard.html)
- O Wrapped é um projetor de 8 a 12 slides em 9:16. Exporta PNG 1080x1920 e `.zip`, usa a Web Share API e aceita o `.zip` de qualquer pessoa, lido só no navegador com fflate. Traz arquétipo cinéfilo (Classicista, Caçador de Lançamentos, Explorador do Cinema Mundial, Autorista, Do Contra) — [README.md](/home/user/letterboxd/README.md)
- Já existem no Wrapped o slide "Idade cinéfila" (`idade()`), "Semanas seguidas" (`weekStreak`) e "Maior intervalo" (`gap`) — [src/letterboxd/static/js/wrapped/slides.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped/slides.js) (linhas 201–223, 373–376)
- Já feito em 12/12/2026: filtro por ano no público (`?ano=`), cobertura "Base: N de M", veredictos determinísticos (`verdicts.py`) e a seção "Padrões e vieses" (nota × popularidade com IC 95%, notas altas por ano com Wilson, atraso de registro, duração em faixas, "terra incógnita" de décadas) — [CHANGELOG.md](/home/user/letterboxd/CHANGELOG.md), [PROGRESS.md](/home/user/letterboxd/PROGRESS.md)
- RSS acumulado a cada 6 h no repositório privado (`cron: "41 */6 * * *"`), atualizando também o `tmdb_cache.csv` com a chave. O RSS traz `tmdb:movieId` e serve de fonte de ligação mais confiável que a busca por título — [deploy/letterboxd-data/rss.yml](/home/user/letterboxd/deploy/letterboxd-data/rss.yml), [CHANGELOG.md](/home/user/letterboxd/CHANGELOG.md)
- **Privacidade do público**: `watchlist.csv` e `reviews.csv` estão na lista de arquivos proibidos, e as pastas `deleted`, `likes`, `lists`, `orphaned` e `data` também — [src/letterboxd/privacy.py](/home/user/letterboxd/src/letterboxd/privacy.py) (linhas 34–44)
- **Regras de divulgação**: k mínimo = 3, supressão complementar, heatmap em faixas (1–2, 3–5, 6+), "destaques sem data" (título nunca ao lado de data) e opt-in `LETTERBOXD_PUBLIC_OPTIN` só para `nota_maxima`, `notas_vs_tmdb` e `mapa_titulos`. O `letterboxd-verify-public` recusa contagens exatas por dia/mês e "título ao lado de data" — [src/letterboxd/disclosure.py](/home/user/letterboxd/src/letterboxd/disclosure.py), [CHANGELOG.md](/home/user/letterboxd/CHANGELOG.md)
- Não há `manifest`/`.webmanifest` nem service worker em `static/` ou nos templates. A CSP já prevê `manifest-src 'self'` — [src/letterboxd/csp.py](/home/user/letterboxd/src/letterboxd/csp.py) (linha 52)
- O relatório anterior (commit e839e31) já propôs: ler watchlist, reviews, likes, tags, listas e favoritos; filtro cruzado e drill-down; beeswarm e dispersões; e, como "exploratório", comparar dois exports, obscuridade, % dirigidos por mulheres (Wikidata) e "onde assistir" na watchlist (JustWatch) — `git show e839e31:"reports/Melhorias para o dashboard Letterboxd.md"`
- Pendente, segundo o PROGRESS: "itens 6-9 e 14-17/19 do relatório" (relatório "Melhorias para o dashboard Letterboxd 2", de 10/12/2026, que **não está** no repositório nem no histórico git) — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md) (linha 216)

### Inferences
- O projeto está "completo" como **retrospectiva**. A lacuna para o uso diário é de **orientação ao futuro** (o que ver agora, quanto falta para a meta) e de **acesso rápido** (abrir no celular como app).
- Há uma **tensão estrutural**: o site que o dono abre todo dia é o público, reconstruído a cada RSS, e ele proíbe watchlist e "título + data". Já o local é completo, mas só é atualizado rodando a CLI. Qualquer recurso "pessoal diário" precisa escolher entre três caminhos: (a) uma nova chave de opt-in, (b) um modo pessoal no navegador (export salvo no dispositivo, reusando o leitor de `.zip` do Wrapped) ou (c) ficar só no local. Essa decisão vem antes de qualquer recurso.
- Vários itens do relatório anterior já foram implementados (streak em semanas, maior intervalo, idade cinéfila, filtro de ano, drill). Não devem reaparecer como "novos".

### Gaps
- O conteúdo do relatório "Melhorias 2" (itens 6–9, 14–17, 19) não foi encontrado. Não dá para dizer se algum item abaixo já está nesse roteiro.
- Não verifiquei se o `stats.json` público expõe o total anual exato de filmes do ano corrente, o que importa para a "meta anual". O `disclosure.py` publica totais, mas suprime anos com menos de 3 visualizações e alguns escalares.

## 1. O que as ferramentas comparáveis oferecem (fim de 2025 a 2026) e o que é mais amado e compartilhado

### Takeaway
Os recaps oficiais (Letterboxd, Spotify, Trakt) continuam anuais, pagos ou fechados. O recurso mais comentado de 2025 foi uma métrica de "idade" (Listening Age do Spotify), que o projeto já tem como "Idade cinéfila". Entre os projetos open source **ativos em 2026**, os mais populares não são de estatística, e sim **utilitários de watchlist** (sortear um filme, onde assistir, sincronizar com Plex/Jellyfin/Stremio). É o sinal mais forte de que o "uso diário" passa pela watchlist.

### Cited Findings
**Letterboxd (oficial)**
- O Year in Review 2025 saiu em 2 jan. 2026 (snippet de cobertura). Exige no mínimo 10 entradas no diário, a página é só para Pro, e quem não é Pro recebe apenas o resumo por e-mail — [AcademicJobs (agregador, baixa confiabilidade)](https://www.academicjobs.com/global-news/letterboxd-wrapped-2025-takes-over-social-media-as-users-share-movie-watching-stats-and-viral-year-end-wraps-33); cobertura em PT: [CNN Brasil](https://www.cnnbrasil.com.br/entretenimento/como-ver-seu-letterboxd-wrapped-de-2025/). Não encontrei lista oficial do que mudou em 2025.
- O Pro dá estatísticas por ano do diário, de todo o histórico ou de qualquer lista. Segundo um banner (data não confirmada), permite escolher seus serviços de streaming e filtrar por eles. A página de presente do Pro cita média de nota dos amigos, marcar filmes que você possui, filtrar o feed por tipo e fixar conteúdo no perfil — snippets de [Letterboxd Pro](https://letterboxd.com/about/pro/), [diário de usuário com banner](https://letterboxd.com/maxbeard/diary/), [Pro gift](https://letterboxd.com/pro/gift/th36/) (páginas não abertas: DNS bloqueado na sessão)
- Do relatório anterior (informação **antiga**, 2023 ou antes): stats Pro com atores, diretores e décadas "mais bem avaliados", **progresso em listas-marco**, maior sequência em semanas e dias com 2+ filmes — [Letterboxd Pro](https://letterboxd.com/about/pro/), [Letterboxd no X (2023)](https://twitter.com/letterboxd/status/1640524715956768768)
- A API oficial do Letterboxd não atende projetos pessoais e de análise, e os Termos (dez./2025) proíbem scraping (do relatório anterior) — [Letterboxd API](https://letterboxd.com/api-beta/), [Letterboxd Terms](https://letterboxd.com/terms)

**Spotify Wrapped 2025 (referência de recap)**
- Lançado em 3 dez. 2025. O recurso mais comentado foi a **Listening Age** (idade musical inferida do ano de lançamento das faixas), com muitos prints compartilhados e debate sobre precisão. Também chegaram Clubs, **Wrapped Party** (competição ao vivo com amigos), Listening Archive (até 5 relatórios de dias específicos) e Top Albums — snippets de [Fast Company](https://www.fastcompany.com/91454685/spotify-wrapped-2025-eagerly-checking-your-listening-age-everyone-else-is-too), [TechCrunch: "Wrapped becomes a multiplayer experience"](https://techcrunch.com/2025/12/03/spotifys-2025-wrapped-becomes-a-multiplayer-experience/), [TechRadar](https://www.techradar.com/audio/spotify/surprised-by-spotify-wrapped-2025s-new-listening-age-feature-youre-not-alone-heres-how-yours-compares), [Axios](https://www.axios.com/2025/12/03/spotify-wrapped-2025-new-features)
- Não achei números do Spotify sobre qual card foi mais compartilhado. A "Listening Age como mais compartilhada" vem da cobertura de imprensa, não de métrica oficial (mesmas fontes).

**Trakt / outros**
- O Year in Review da Trakt (2024) estava na web, no iOS e no Android, com estatísticas que um usuário descreve como "as mesmas há alguns anos". Stats são recurso VIP, e havia uma imagem compartilhável (`widgets.trakt.tv/users/<user>/yir.jpg?year=`). O changelog de 2026 cita correções em "Month in Review" e "Year in Review" — [fórum Trakt 2024](https://forums.trakt.tv/t/2024-year-in-review/37507), [Trakt roadmap jan./2026](https://roadmap.trakt.tv/changelog/rocket-trakt-product-roundup-january-2026)
- O **Month in Review** da Trakt (citado no changelog) mostra que até os recaps oficiais têm uma cadência mais curta que a anual — [Trakt roadmap](https://roadmap.trakt.tv/en/changelog)
- O Plex publica um "Rewind" anual (2025) — [Plex blog](https://www.plex.tv/blog/2025-plex-rewind/) (não aberto)
- Serializd: não encontrei fonte sobre recursos de recap 2025–2026 (ver Gaps).

**Projetos open source (busca `gh api search/repositories`, 15/12/2026, por estrelas e com push depois de jun./2025)**
- Estatística/recap: mBaratta96/letterboxd_stats (25★, CLI), ExodusG/letterboxd-profil-analyser (9★), jasperdevs/obsidian-letterboxd-library (6★, push em 11/12/2026: "watched films, ratings and stats ... in Obsidian"), gitkeniwo/letterboxd-stats (4★, "Your Letterboxd year wrapped"), saifwarraich/wrappedboxd (2★, extensão que injeta stats no perfil), nichtlegacy/glance-letterboxd-widgets (1★, gráfico estilo GitHub e widgets para o dashboard Glance), matteotagliatti/letterboxd-year-in-film (1★, push em 02/12/2026), tirthharshi-debug/CineStats (1★, dez./2026), boranaslan15/curly-giggle ("letterboxd stats for groups mvp") — [busca GitHub](https://github.com/search?q=letterboxd+stats&type=repositories)
- Watchlist e uso diário: **GoodbyteCo/Letterboxd-Watchlist-Picker (83★, push em 15/12/2026)**, esp4ce/stremio-letterboxd-addon (48★), MathisVerstrepen/letterboxd-jellyfin (42★), fastfingertips/lizard (36★, exporta listas e watchlists em CSV), victorverma3/Letterboxd-Movie-Recommendations (33★: recomendações por IA, stats, "pick movies from your watchlist"), **DiegoFleitas/letterboxd-movie-justwatch (23★, push em 15/12/2026)**, juliobsz/twinboxd (10★, "Compare 2 Letterboxd watchlists to find the perfect movie to watch") — [busca GitHub](https://github.com/search?q=letterboxd+watchlist&type=repositories)
- O Watchlist-Picker sorteia um filme da watchlist, de uma lista, da filmografia de um ator ou diretor, ou de várias listas (união ou interseção). Tem filtros de curta (< 60 min), longa e não lançados, e guarda os critérios na URL. Faz **scraping** do Letterboxd num backend Astro/Vercel com limitador de taxa — [GoodbyteCo/Letterboxd-Watchlist-Picker](https://github.com/GoodbyteCo/Letterboxd-Watchlist-Picker)
- O letterboxd-movie-justwatch mostra onde cada filme de uma watchlist pública passa num país escolhido. Usa "**unofficial JustWatch endpoints** for non-commercial personal use only" (sujeitos a mudar sem aviso), com backend Bun/Fastify no Fly.io e OMDb para pôsteres — [DiegoFleitas/letterboxd-movie-justwatch](https://github.com/DiegoFleitas/letterboxd-movie-justwatch)
- Do relatório anterior (informação de 2025): o valiice/letterboxd-year-in-film tem "envelhecimento" da watchlist, highs and lows, tags e reviews. O michaellambgelo/letterboxd-viewer tem painel de watchlist, os 4 favoritos, nuvem de tags e página de rewatches. O Obscuriboxd calcula um índice de obscuridade. O letterboxd-compare faz a dispersão das notas de dois usuários — [valiice](https://github.com/valiice/letterboxd-year-in-film), [letterboxd-viewer](https://github.com/michaellambgelo/letterboxd-viewer), [Obscuriboxd](https://github.com/bassiarmaan/obscuriboxd), [letterboxd-compare](https://github.com/TrickyO99/letterboxd-compare)

### Inferences
- **O que é amado ou compartilhado**: (1) uma métrica-identidade de um número só (idade, arquétipo), que o projeto já tem; (2) o recap como **evento social** (Wrapped Party, Clubs, comparação de watchlists), que o projeto não tem, mas é sazonal; (3) **utilitários de decisão** ("o que vejo hoje?"), que concentram as estrelas no GitHub em 2026. As estrelas medem popularidade de nicho, não satisfação, e são um proxy fraco.
- Os concorrentes de "uso diário" dependem de **scraping** ou de **endpoints não oficiais** com backend. Uma versão estática que usa o export, a TMDB oficial e o JustWatch atribuído seria **mais robusta e mais conforme** que eles. É um diferencial real, não um clone.
- A cadência "Month in Review" da Trakt sugere que um **resumo mensal** automático é o meio-termo natural entre o recap anual e o uso diário.

### Gaps
- Não consegui abrir nenhuma página do Letterboxd. A lista oficial de recursos do Year in Review 2025 e do Pro em 2026 ficou só em snippets, e não há confirmação de recurso de "metas" no Letterboxd.
- Serializd: nenhuma fonte encontrada sobre recursos de recap em 2025–2026.
- Não há dados de quais cards do Letterboxd Year in Review são mais compartilhados.

## 2. Ideias de uso diário: viabilidade na arquitetura estática e nos termos da TMDB

### Takeaway
Quase todas as ideias de uso diário cabem no modelo estático. A watchlist, com duração e "onde assistir no Brasil" via TMDB, é a de maior valor e viabilidade. Duas restrições mandam no desenho: (1) a watchlist só se atualiza com um **novo export**, porque não há fonte automática conforme os Termos; (2) a política de privacidade do site público **proíbe** watchlist e "título + data". Notificações push e "comparar com amigos" automático não são viáveis sem backend ou scraping.

### Cited Findings
**TMDB: provedores de streaming**
- Endpoint `GET /3/movie/{movie_id}/watch/providers`: provedores por país (streaming, aluguel, compra) vindos da parceria com a JustWatch. **Não** retorna deep links; a recomendação é linkar para a URL da TMDB da resposta, que tem os links. Uso exige **atribuir a fonte como JustWatch**, sob pena de revogação: "we will revoke access to the API" — [TMDB: Movie Watch Providers](https://developer.themoviedb.org/reference/movie-watch-providers)
- O relatório anterior registrou que `append_to_response` aceita `watch/providers` junto de `credits`, `release_dates` e `keywords`, sem requisição extra — [tmdbsimple](https://sources.debian.org/src/python-tmdbsimple/2.9.1-1/tmdbsimple/movies.py), [fórum TMDB](https://www.themoviedb.org/talk/5f6377e91684f700394a6117) (do relatório anterior)
- Termos da TMDB, conferidos no PROGRESS em 10/12/2026: proíbem cache "for longer than 6 months". A atribuição precisa de logo menor que a marca do site mais o aviso padrão. Limite de taxa "somewhere in the 40 requests per second range" — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md), citando [TMDB API Terms](https://www.themoviedb.org/api-terms-of-use) e [TMDB FAQ](https://developer.themoviedb.org/docs/faq)
- O pipeline já tem limitador de 20 req/s, backoff com `Retry-After` e backfill retomável — [CHANGELOG.md](/home/user/letterboxd/CHANGELOG.md)

**Watchlist e fonte de dados**
- `watchlist.csv` vem no export oficial (já citado no relatório anterior) e é **proibido** no site público por `privacy.py` — [src/letterboxd/privacy.py](/home/user/letterboxd/src/letterboxd/privacy.py)
- Os concorrentes que leem a watchlist "ao vivo" fazem scraping (Watchlist-Picker) ou usam listas públicas por endpoints não oficiais (justwatch) — [GoodbyteCo](https://github.com/GoodbyteCo/Letterboxd-Watchlist-Picker), [DiegoFleitas](https://github.com/DiegoFleitas/letterboxd-movie-justwatch). Os Termos do Letterboxd proíbem scraping — [Letterboxd Terms](https://letterboxd.com/terms) (do relatório anterior)

**PWA e notificações**
- iOS/Safari **não** suporta Background Sync, Periodic Background Sync nem Background Fetch. Web Push existe desde o iOS 16.4, mas só para web apps adicionados à tela inicial — [firt.dev: iOS PWA Compatibility](https://firt.dev/notes/pwa-ios/), [MDN: Offline and background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_Web_Apps/Guides/Offline_and_background_operation), [Mobiloud](https://www.mobiloud.com/blog/pwa-push-notifications). Uma fonte isolada diz o contrário e foi descartada por falta de confirmação — [noman-web-developer](https://noman-web-developer.vercel.app/news/apple-expands-pwa-support-ios-2026)
- Web Push exige um servidor que guarde a assinatura e envie a mensagem (VAPID), o que não existe no GitHub Pages. Consequência das fontes acima: o push precisa de um emissor. Um GitHub Action agendado poderia, em tese, ser esse emissor, mas a chave privada e a assinatura viveriam em secrets (não verificado)
- A CSP do projeto já tem `manifest-src 'self'`. Falta só o manifest e o service worker — [src/letterboxd/csp.py](/home/user/letterboxd/src/letterboxd/csp.py)
- O projeto já usa GitHub Actions agendadas e o fato de que "run falho vira e-mail do GitHub" como canal de alerta (heartbeat) — [README.md](/home/user/letterboxd/README.md), [PROGRESS.md](/home/user/letterboxd/PROGRESS.md)

**Comparação, listas e filmografias**
- O Spotify fez do Wrapped 2025 uma experiência "multiplayer" — [TechCrunch](https://techcrunch.com/2025/12/03/spotifys-2025-wrapped-becomes-a-multiplayer-experience/). Comparação de dois exports ou watchlists existe em letterboxd-compare e twinboxd — [letterboxd-compare](https://github.com/TrickyO99/letterboxd-compare), [twinboxd](https://github.com/juliobsz/twinboxd)
- O Wrapped já lê o `.zip` de qualquer pessoa no navegador, sem servidor — [README.md](/home/user/letterboxd/README.md). Isso dá a base técnica para "comparar dois exports" sem backend.
- Progresso em listas-marco é recurso Pro do Letterboxd (informação antiga, do relatório anterior). A pasta `lists/` do export só traz as listas **do próprio usuário** e é proibida no público por `privacy.py` — [src/letterboxd/privacy.py](/home/user/letterboxd/src/letterboxd/privacy.py)

### Inferences (viabilidade, ideia por ideia)

| Ideia | Viável estático? | Fonte de dados | Conflito com a privacidade pública | Observação crítica |
|---|---|---|---|---|
| **"O que ver hoje"** (watchlist com duração, nota TMDB, idade na watchlist, filtros "tenho 100 min", "país novo para o mapa", sortear) | Sim | `watchlist.csv` + busca TMDB (o matching e o cache já existem) | Sim: `watchlist.csv` é proibido. Exige uma chave de opt-in nova (`watchlist`) ou modo pessoal/local | Fica desatualizada entre exports. Mostrar "watchlist de DD/MM" e "N filmes da watchlist já vistos" (cruzando com o RSS) atenua isso |
| **Onde assistir no Brasil** (`watch/providers`, região BR) | Sim, com refresh no `rss.yml` | TMDB/JustWatch | Mesmo da watchlist | Atribuição JustWatch obrigatória. Sem deep link: linkar a página da TMDB. Recalcular semanalmente (dados voláteis; cache ≤ 6 meses). **Não** usar endpoints não oficiais da JustWatch |
| **Meta 2027 + ritmo** (n de meta, filmes por semana necessários, projeção) | Sim | total do ano (já existe) + meta em config/variável | Baixo, se usar só o total anual já público. Conferir `disclosure.py` | Alto valor diário com custo mínimo. Atualiza a cada RSS |
| **"Neste dia"** (há 1, 3 e 5 anos você viu X) | Sim | diário + RSS | **Alto**: é "título + data", proibido no público | Só local, modo pessoal no navegador ou opt-in explícito. Com poucos anos de diário real (importações em massa), haverá muitos dias vazios |
| **Aniversários** (lançamento do filme favorito faz N anos; aniversário de diretor favorito) | Sim | TMDB `release_date` (no cache?) e `/person` | Baixo (não revela data de visualização) | Valor mais "curioso" que útil |
| **Progresso de diretor/ator** ("7 de 11 longas do diretor X"; o próximo vem da watchlist) | Sim | TMDB `/person/{id}/movie_credits` para o top N | Baixo para agregados. Títulos não vistos não revelam o diário | A filmografia da TMDB mistura curtas, TV, documentários e créditos não lançados: precisa de filtro (duração > 40 min, `job=Director`, lançado) |
| **Listas-marco** (1001 Filmes, Sight & Sound) | Parcial | só CSV curado à mão no repositório | Baixo | Não há fonte oficial sem scraping. Manter as listas dá trabalho. Pós-1.0 |
| **Comparar com amigos** | Sim, só no modo "suba o `.zip` do amigo" | export de terceiros no navegador | Nenhum (nada sai do navegador) | Uso esporádico, não diário |
| **Resumo semanal/mensal** | Sim | stats + Action agendada | Depende do canal | Canal sem backend: issue no repositório privado (gera notificação/e-mail do GitHub) ou um "Mês em revista" no próprio site |
| **PWA instalável + offline** | Sim | manifest + service worker (cache do `stats.json` e dos estáticos) | Nenhum | Útil no celular. Atenção à invalidação de cache (stale-while-revalidate no `stats.json`) e à CSP |
| **Notificações push** | Não sem emissor | — | — | iOS sem background sync. Push precisa de servidor e assinatura: não fazer |

- O "modo pessoal no navegador" (export salvo em IndexedDB e lido pelo leitor de `.zip` do Wrapped) resolve a tensão privacidade × uso diário **sem** mudar as regras do público. O custo é a desatualização: só muda quando o dono reimportar o `.zip`.
- A opção mais barata para o dono é uma chave de opt-in `watchlist`. Muitos perfis do Letterboxd já deixam a watchlist visível, mas isso não foi verificado nesta sessão (ver Gaps). Ela muda a postura de privacidade e precisa de decisão consciente, documentada como as outras chaves.

### Gaps
- Não confirmei se o Letterboxd oferece RSS da watchlist. Se oferecer, a watchlist poderia ser atualizada sem export, mas a sessão não abriu `letterboxd.com`.
- Não confirmei a cobertura da JustWatch/TMDB para o Brasil (quais provedores e com que defasagem) nem o formato exato da resposta (`flatrate`, `rent`, `buy`, `free`, `ads`, `link`), porque a página de referência não mostra o schema.
- Não verifiquei se o `tmdb_cache.csv` já guarda `release_date` e IDs de pessoas, necessários para aniversários e filmografias.
- Não verifiquei se a watchlist do dono é pública no Letterboxd, o que afeta o peso do opt-in.

## 3. Priorização: 2 semanas (até 31/12/2026) × backlog pós-1.0, e o que não adicionar ou cortar

### Takeaway
Para as duas semanas, priorizar 4 itens pequenos que tornam o site útil no dia a dia sem mexer no núcleo: (1) a decisão da camada pessoal; (2) a página "Fila" da watchlist com duração e sorteio; (3) a meta 2027 com ritmo; (4) a PWA mínima. "Onde assistir" entra se sobrar 1 a 2 dias. Congelar o Wrapped e as estatísticas retrospectivas. Não fazer push, recomendações por IA, scraping nem comparação social automática.

### Cited Findings
- Hoje há pendências manuais **bloqueantes** do dono para o site no ar estar correto: backfill do cache TMDB no privado, Pages Source = Actions, `LETTERBOXD_PUBLISH_ENABLED`. O site publicado tinha `stats.json` de 10/04/2026 ("há 245 dias") — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md)
- O orçamento de peso atual é de 295 K de 420 K no dashboard e 405 K de 566 K no Wrapped. O Lighthouse tem perf ≥ 0,9 e a11y ≥ 0,95 como assertivas de CI — [PROGRESS.md](/home/user/letterboxd/PROGRESS.md), [README.md](/home/user/letterboxd/README.md)
- Os utilitários de watchlist estão entre os repositórios Letterboxd mais populares e ativos em dez./2026 (Picker 83★, justwatch 23★, twinboxd 10★) — [busca GitHub](https://github.com/search?q=letterboxd+watchlist&type=repositories)
- A métrica-identidade (Listening Age) foi o destaque do Spotify 2025 — [Fast Company](https://www.fastcompany.com/91454685/spotify-wrapped-2025-eagerly-checking-your-listening-age-everyone-else-is-too). O projeto já tem "Idade cinéfila" — [slides.js](/home/user/letterboxd/src/letterboxd/static/js/wrapped/slides.js)

### Inferences (lista priorizada; esforço em dias de trabalho de uma pessoa, contando testes, e2e e privacidade)

**P0: antes de qualquer recurso (fora do escopo de "features", mas condiciona tudo)**
- Concluir as pendências de publicação (backfill, Pages, flag). Um recurso diário num site com dados de abril não tem valor. Esforço: horas do dono.

**P1: fazer até 31/12 (alto impacto, baixo esforço)**
1. **Decisão da "camada pessoal"** (opt-in `watchlist` no público, modo pessoal no navegador ou só local). Escrever no README como as outras chaves. Esforço: 0,5 d (decisão + `disclosure.py`/`privacy.py` + teste no `verify-public`). Justificativa: desbloqueia os itens 2 e 4 sem violar as regras atuais.
2. **Página "Fila" (watchlist)**: ordenar por duração, nota TMDB, ano e tempo na watchlist; filtro "cabe em X min"; "sortear" com critérios na URL (como o Picker); marcar "países novos no seu mapa" e "décadas da terra incógnita" (reusa `terra_incognita`); mostrar "watchlist de DD/MM/AAAA". Esforço: 2–3 d. Evidência: categoria mais popular no GitHub; o valiice e o lambgelo já têm um painel de watchlist. Diferencial: une a watchlist às métricas que já existem (mapa, décadas).
3. **Meta anual 2027 + ritmo**: variável `LETTERBOXD_META_ANUAL` (ou por ano), card com n/meta, "faltam X; Y por semana", projeção linear e semáforo. Também pode entrar como slide final do Wrapped ("meta para 2027"). Esforço: 0,5–1 d. Justificativa: o único número que muda de sentido todo dia, e reaproveita o RSS a cada 6 h. Conferir o k ≥ 3 e o total anual no `disclosure.py`.
4. **PWA mínima**: `manifest.webmanifest`, ícones, service worker com cache dos estáticos e stale-while-revalidate do `stats.json`, aviso "dados de DD/MM HH:MM". Esforço: 0,5–1 d (mais testes e2e e Lighthouse). Justificativa: abrir como app no celular é o que transforma o painel em hábito. Sem push.

**P2: se sobrar tempo antes de 31/12**
5. **Onde assistir no Brasil** na Fila: `append_to_response=watch/providers`, região BR, refresh semanal no `rss.yml`, filtro "nos meus serviços" (lista de provedores em config), link para a página TMDB do filme e crédito "Dados de streaming: JustWatch" na seção Créditos mais um teste e2e do aviso. Esforço: 1,5–2 d. Risco: a regra de atribuição tem pena de revogação da chave, então o teste do aviso é obrigatório.
6. **"Neste dia" só no local ou no modo pessoal**: até 3 lembranças ("há 1/2/5 anos"). Esforço: 0,5 d. Baixa prioridade por causa da privacidade e da base de diário curta.

**Backlog pós-1.0**
- Progresso por diretor/ator com o "próximo da watchlist" (1,5–2 d; exige filtro de filmografia).
- "Mês em revista" automático (página ou issue no privado): 1–1,5 d.
- Comparar com amigo via `.zip` no navegador (dispersão de notas, interseção de watchlists como no twinboxd): 2–3 d.
- Listas-marco curadas (CSV versionado): 1–2 d mais manutenção.
- Tags, reviews e likes (proposto antes, ainda ausente): reviews e likes são proibidos no público. Valor diário baixo.

**Não adicionar (com motivo)**
- **Notificações push**: precisam de emissor e servidor de assinatura. No iOS, só com app instalado e sem background sync ([firt.dev](https://firt.dev/notes/pwa-ios/)). Custo e risco altos para um site pessoal.
- **Scraping do Letterboxd** (watchlist ao vivo, amigos, listas oficiais) e **endpoints não oficiais da JustWatch**: violam os Termos do Letterboxd e a regra de atribuição da TMDB/JustWatch. São exatamente as fragilidades dos concorrentes ([DiegoFleitas](https://github.com/DiegoFleitas/letterboxd-movie-justwatch), [GoodbyteCo](https://github.com/GoodbyteCo/Letterboxd-Watchlist-Picker)).
- **Recomendações por IA ou filtragem colaborativa** (como victorverma3 e jjoej15): exigem backend, scraping ou dados de terceiros. A "Fila" com filtros já cobre 80% da decisão.
- **Mais slides, arquétipos ou gráficos retrospectivos**: o Wrapped já tem 8–12 slides com idade cinéfila e arquétipo. Cada slide novo pesa no orçamento (405 K de 566 K) e só é visto uma vez por ano.
- **Wrapped Party, clubs ou ranking social**: exigem estado compartilhado. Fora do modelo estático.
- **Novas fontes de dados** (OMDb/RT, Wikidata "% dirigidos por mulheres") antes da 1.0: mais chaves, termos e matching para um ganho marginal no uso diário.

**O que cortar ou congelar**
- **Congelar o Wrapped** depois de conferir o 2026 (o ano fecha em 31/12): só correções.
- **Tirar do escopo da 1.0** os itens do relatório anterior ainda abertos e de baixo uso diário: beeswarm, dispersão lançamento × visualização, small multiples, obscuridade e tags/reviews. Viram backlog.
- **Não expandir as opt-in além de uma** (`watchlist`). Cada chave nova multiplica testes adversariais de privacidade (`test_disclosure.py`).
- Avaliar a simplificação da duplicação local × público para recursos novos: implementar a Fila e a meta **uma vez** (no caminho público com opt-in ou no modo pessoal), não nas duas versões.

### Gaps
- Sem o relatório "Melhorias 2", não sei se algum item de P1/P2 colide com os itens 6–9 e 14–17/19 pendentes. O redator deve cruzar.
- Os esforços são estimativas por analogia com o tamanho das mudanças registradas no PROGRESS e no CHANGELOG, não medidas.
- Não há dados de uso do próprio dono (quais seções ele abre). A priorização assume que o uso diário será no celular.
