# Fontes de dados e APIs para enriquecer/automatizar o dashboard Letterboxd

> Notas de pesquisa, 07/12/2026. Limitação de método: nesta sessão o WebFetch não conseguia acessar letterboxd.com, developer.themoviedb.org nem blogs de terceiros (bloqueio de DNS/rede). Por isso as notas vêm dos trechos de busca, que às vezes citam a página oficial literalmente, e não da leitura da página inteira. Antes de implementar, conferir nas páginas oficiais tudo o que está marcado como "não verificado".
>
> Contexto do repo, verificado localmente: `src/letterboxd/tmdb.py` faz `search` e depois `/movie/{id}?append_to_response=credits`. `models.py` já tem um campo `tmdb_id` (coluna `TmdbId` do cache). O código lê as colunas `Date`, `Name`, `Year`, `Rating`, `Rewatch` e `Watched Date`. Nenhum código lê ainda `reviews.csv`, `watchlist.csv`, `likes/` ou `lists/`.

## 1. Letterboxd: API oficial, RSS e termos de uso

### Takeaway
A API oficial não serve para este projeto: o acesso é só por pedido, e a Letterboxd diz explicitamente que não concede acesso para projetos pessoais nem de análise ou visualização de dados. O caminho legítimo para automatizar é o RSS público do usuário (`letterboxd.com/USER/rss/`). Ele traz `tmdb:movieId`, data de visualização, nota e rewatch, mas só os itens recentes. Os Termos (dezembro de 2025) proíbem scrapers, e isso não deixa claro se ler o RSS por automação é permitido.

### Cited Findings
- A API está disponível "by request only". Para pedir, manda-se um e-mail para api@letterboxd.com com o título do projeto no assunto. A Letterboxd diz que "is not granting access for data-analysis, visualization or recommendation projects, for LLM or GPT-related use, for private or personal projects", que lê todos os pedidos mas "is unable to individually reply, or to guarantee access", e recomenda pedir acesso ao TMDB direto para dados de filmes. — [Letterboxd API](https://letterboxd.com/api-beta/) (texto obtido via snippet de busca)
- Um desenvolvedor relata que a resposta pode demorar meses, quando chega. — [DEV Community, 2026](https://dev.to/viktorhendelmann/how-to-scrape-letterboxd-with-python-rss-diaries-film-ratings-watchlists-and-a-member-vs-crowd-5d98)
- Um diretório de APIs afirma que existe um "free tier suitable for personal projects". Isso contradiz a página oficial e não é confiável. — [akousa.net](https://akousa.net/api-directory/letterboxd), contradito por [Letterboxd API](https://letterboxd.com/api-beta/)
- Existe um caminho não oficial: extrair tokens do app móvel com mitmproxy. Isso contorna a autenticação, o que os Termos proíbem (ver abaixo). — [Vox Silva blog](https://blog.alexbeals.com/posts/extracting-letterboxd-tokens-with-mitmproxy)
- Termos de uso (última atualização em dezembro de 2025), seção 6: "you must not employ any robot, spider, scraper, deep-link, or other automated data gathering or extraction tool ... to access, acquire, copy, or monitor any portion of the Service" e "You agree to access the Service through the interface we provide... must not ... circumvent any security or authentication measures". — [Letterboxd Terms](https://letterboxd.com/terms)
- Os scrapers comerciais (Apify) dizem que a Letterboxd usa proteção anti-bot da Cloudflare. — [Apify scrapers](https://apify.com/crawlerbros/letterboxd-scraper)
- **RSS**: todo usuário tem um feed em `letterboxd.com/[username]/rss/`. Os itens trazem `letterboxd:watchedDate`, `letterboxd:rewatch` (Yes/No), `letterboxd:filmTitle`, `letterboxd:filmYear`, `letterboxd:memberLike`, `tmdb:movieId` e `pubDate`. — [chocolat5 tips](https://chocolat5-com.pages.dev/tips/display-latest-movies-using-letterboxd-rss); [janw/letterboxd-rss](https://www.github.com/janw/letterboxd-rss); [Apify ninhothedev](https://apify.com/ninhothedev/letterboxd-scraper)
- No RSS, a nota fica em `letterboxd:memberRating`. O elemento não aparece quando o filme não tem nota. Itens sem `letterboxd:filmTitle` são listas, não entradas de diário. Deve-se ordenar por watchedDate, não por pubDate. — [letterboxd-diary skill (ui-skills)](https://www.ui-skills.com/skills/joe-bell/letterboxd-diary) (fonte de qualidade baixa a média)
- Quantos itens o RSS traz: cerca de 50 diários recentes segundo um scraper Apify, 20 segundo um pacote npm mais antigo. Nenhuma das duas fontes é oficial. — [Apify ninhothedev](https://apify.com/ninhothedev/letterboxd-scraper); [zactopus/letterboxd](https://github.com/zactopus/letterboxd)
- Não encontrei especificação oficial do RSS: os nomes dos campos vêm de fontes da comunidade.
- O FAQ da Letterboxd sugere renomear a coluna `Date` para `Watched Date` para reimportar o diário. Indica que o diary.csv do export usa `Date` = data do log. — [Letterboxd importing](https://letterboxd.com/about/importing-data/) (via snippet)
- Existem URLs `letterboxd.com/tmdb/{id}` ("Film not found" para IDs sem correspondência), o que sugere uma rota de lookup TMDB → Letterboxd. Não confirmei o redirecionamento para IDs válidos. — [letterboxd.com/tmdb/1611368](https://letterboxd.com/tmdb/1611368)
- As páginas de filme da Letterboxd têm o atributo `data-tmdb-id` e um link `data-track-action="TMDb"` (post de terceiro em fórum). — [TMDB forum](https://www.themoviedb.org/talk/5cfe56afc3a36801a71ebb7a)

### Inferences
- **RSS como atualização incremental**: um Action semanal pode ler o RSS e fazer append das entradas novas ao diário existente, deduplicando por (`tmdb:movieId`, `watchedDate`), ou pelo guid do item. Se o feed traz cerca de 50 itens, uma leitura semanal cobre quem registra menos de cerca de 50 filmes por semana. O export manual vira um passo ocasional de reconciliação, que cobre edições e exclusões que o RSS não reflete.
- Como o RSS já traz `tmdb:movieId`, as entradas que entram por ele **eliminam o erro de matching** por título+ano. Rodar uma vez o RSS ao lado do export dá IDs exatos para os filmes recentes.
- Risco legal: o RSS é um formato publicado para ser consumido por leitores automáticos, então ler o próprio feed uma vez por semana é de baixo risco na prática. Só que a cláusula dos Termos é ampla e não abre exceção explícita para RSS. Recomendo ler apenas o feed do próprio usuário, em baixa frequência, com User-Agent identificável. Não fazer scraping de páginas HTML de filmes (`data-tmdb-id`): isso cai claramente na proibição e esbarra na Cloudflare.
- A Letterboxd tem uma rota `/tmdb/{id}`, mas não há rota pública documentada do slug para o TMDB id que seja legal de automatizar. Para o export, o caminho legal é Wikidata P6127 → P4947 (seção 3).

### Gaps
- Não consegui ler `letterboxd.com/api-beta/` nem `/terms` na íntegra (rede bloqueada). As citações vêm dos snippets.
- Número exato de itens no RSS e se o feed inclui reviews, notas sem diário ou likes: não há fonte oficial.
- Não confirmei se a Letterboxd tem uma posição explícita sobre RSS nos Termos.
- Não confirmei se o export traz um TMDB id. Pelos snippets, os CSVs trazem só o `Letterboxd URI` (link curto `boxd.it`) e nenhum ID externo.

## 2. Campos de cada CSV do export e features possíveis

### Takeaway
O export contém `comments.csv`, `diary.csv`, `profile.csv`, `ratings.csv`, `reviews.csv`, `watched.csv`, `watchlist.csv` e as pastas `deleted/`, `likes/` e `lists/`. Não encontrei fonte oficial com os cabeçalhos exatos. O padrão observado é `Date, Name, Year, Letterboxd URI` mais colunas específicas de cada arquivo. Confirmar abrindo um export real.

### Cited Findings
- Lista dos arquivos: comments.csv, diary.csv, profile.csv, ratings.csv, reviews.csv, watched.csv, watchlist.csv, mais as pastas deleted, likes e lists. Segundo a mesma fonte, `reviews.csv` "includes text reviews" e `diary.csv` "includes rewatches". — [Getting Started Guide (letterboxd-stats)](https://letterboxd-stats-zeta.vercel.app/guide); [The Couch Critic](https://thecouchcritic.com/guides/letterboxd-import)
- watched.csv e ratings.csv contêm "the date I logged the film on the website, the film title, year and Letterboxd URI". O post critica as limitações do export. — [feadin.eu](https://www.feadin.eu/en/posts/letterboxd_i_love_you_but_we_need_to_talk_about_your_exports/) (só snippet)
- O export é gerado em Settings → Import & Export → Export your data, como um ZIP que pode levar alguns minutos para ficar pronto. — [listy.is](https://listy.is/import/letterboxd/); [watchtelli](https://watchtelli.com/guides/export-letterboxd-data)
- O formato de importação aceita colunas como Review e Tags. É o formato de import, não necessariamente igual ao do export. — [movary docs](https://docs.movary.org/features/letterboxd)

### Inferences (cabeçalhos esperados, NÃO verificados; confirmar com `head -1` em um export real)
- `diary.csv`: Date, Name, Year, Letterboxd URI, Rating, Rewatch, Tags, Watched Date. O repo já usa Rewatch e Watched Date. Features possíveis: nuvem e frequência de tags (por exemplo "cinema", "streaming"), taxa de rewatch, padrões por dia da semana e por mês.
- `reviews.csv`: provavelmente as colunas do diário mais `Review`. Features: número de reviews, tamanho médio, palavras mais frequentes, relação entre nota e tamanho da review. **Atenção à privacidade**: as reviews já são públicas no perfil, mas não devem ir para o repo em bruto.
- `watchlist.csv`: Date, Name, Year, Letterboxd URI. Features: tamanho e idade da watchlist, "quanto tempo um filme fica na watchlist até ser visto" (cruzando com watched), distribuição por país e década dos filmes pendentes, e onde assistir via TMDB watch/providers (seção 3).
- `likes/films.csv`: Date, Name, Year, Letterboxd URI. Features: taxa de like por nota, diretores mais curtidos.
- `lists/*.csv`: um arquivo por lista, com cabeçalho de metadados (nome, descrição, URL) seguido de linhas com Position, Name, Year, URL e Description. Features: listas rankeadas (top 10), progresso em listas de desafio.
- `profile.csv`: dados do perfil, incluindo os filmes favoritos. Útil para destacar os favoritos no dashboard. Pode conter e-mail, então **nunca publicar**.
- `deleted/`: entradas apagadas, úteis para reconciliar com o RSS.

### Gaps
- Cabeçalhos exatos de cada arquivo: nenhuma fonte acessível os listava, e o repo não tem dados de exemplo no checkout.

## 3. TMDB: matching melhor, endpoints ainda não usados, limites e atribuição

### Takeaway
O matching melhora mais usando IDs exatos (`tmdb:movieId` do RSS, ou Wikidata P6127 → P4947) e, quando não houver ID, busca com o parâmetro de ano mais validação. O próprio `append_to_response` do endpoint de detalhes pode trazer `release_dates`, `keywords`, `watch/providers` e `images` na mesma chamada. O limite de taxa fica em torno de 40 a 50 requisições por segundo por IP, sem cota diária. A atribuição é obrigatória (logo e aviso), e os dados de watch providers exigem crédito à JustWatch.

### Cited Findings
- **Find por ID externo**: `GET /3/find/{external_id}?external_source=imdb_id` devolve `movie_results`, `tv_results` e `person_results`. — [TMDB forum](https://www.themoviedb.org/talk/67e8963f5787fa1865417a89); [TMDB Find By ID](https://developer.themoviedb.org/reference/find-by-id)
- IDs do IMDb funcionam para filmes, pessoas, séries e episódios. — [TMDb R docs](https://search.r-project.org/CRAN/refmans/TMDb/html/find_tmdb.html)
- **Watch providers**: `GET /movie/{movie_id}/watch/providers`. A documentação oficial exige: "In order to use this data you must attribute the source of the data as JustWatch. If we find any usage not complying with these terms we will revoke access to the API." — [TMDB forum](https://www.themoviedb.org/talk/633e6e73fb8346007936fb52); [TMDB reference (watch providers)](https://developer.themoviedb.org/reference/tv-season-watch-providers)
- Os dados de providers do TMDB podem divergir do site da JustWatch. — [TMDB forum](https://www.themoviedb.org/talk/65f23c072fdec60157209658?page=1)
- **Certificações**: `append_to_response=release_dates` traz a certificação por país, quando cadastrada. — [TMDB forum](https://www.themoviedb.org/talk/5f6377e91684f700394a6117)
- **Keywords**: sub-recurso `/movie/{id}/keywords`. O `append_to_response` aceita vários sub-recursos separados por vírgula, por exemplo `alternative_titles,keywords,...`. — [tmdbsimple source](https://sources.debian.org/src/python-tmdbsimple/2.9.1-1/tmdbsimple/movies.py); [TMDB forum](https://www.themoviedb.org/talk/51349dd4760ee31a2d01d98b)
- **Limite de taxa**: o antigo limite de 40 requisições a cada 10 s foi aposentado em dezembro de 2019. Hoje há um teto "somewhere in the 40 requests per second range", segundo um artigo que cita a documentação, ou "50 requests per second range" com 20 conexões por IP, segundo o snippet do Postman e o admin no fórum. O limite é aplicado por IP. É preciso respeitar o HTTP 429. — [apidog](https://apidog.com/blog/tmdb-api-key/); [TMDB forum](https://www.themoviedb.org/talk/5317af69c3a3685c4a0003b1?page=2); [Postman TMDB](https://documenter.gw.postman.com/view/metadata/2s9Ykt3dgs)
- **Atribuição**: é obrigatório usar o logo do TMDB, menos proeminente que a marca do próprio app, e o aviso "This product uses the TMDB API but is not endorsed or certified by TMDB" numa seção About/Credits. — [TMDB FAQ](https://developer.themoviedb.org/docs/faq); [TMDB API Terms](https://themoviedb.org:443/api-terms-of-use)

### Inferences
- Pipeline de matching sugerido, em ordem de prioridade:
  1. ID já presente no cache (`TmdbId`).
  2. `tmdb:movieId` do RSS, casando por nome, ano e data.
  3. Wikidata: slug do `Letterboxd URI` → P6127 → P4947 (TMDB id) ou P345 (IMDb id) → `/find`. Ressalva: o export traz o link curto `boxd.it`, não o slug, e resolver `boxd.it` exigiria um request à Letterboxd. Quando houver slug, o matching é exato.
  4. Fallback: `/search/movie?query=...&primary_release_year=Y` (ou `year=`), validando o ano ±1 e uma similaridade de título, com a opção de uma tabela manual de overrides (`overrides.csv`).
- Hoje cada filme custa 2 chamadas (search e details). Uma só chamada de detalhes pode trazer `credits,release_dates,keywords,watch/providers`. O payload cresce, mas o número de requisições não.
- Usos do `credits.crew` que ainda não foram explorados: filtrar `job` = "Director of Photography", "Original Music Composer", "Screenplay", "Editor" e "Producer". Isso permite rankings de diretores de fotografia, compositores e roteiristas.
- `belongs_to_collection` já vem no `/movie/{id}` sem append e permite a feature "franquias/coleções completadas", com `GET /collection/{id}` para ver o total de partes. Esse campo vem do conhecimento prévio sobre a API e não foi confirmado nas buscas.
- `watch/providers` faz mais sentido para a **watchlist**, para mostrar onde assistir no país do usuário (por exemplo BR). Se for exibido, colocar "Dados de streaming: JustWatch" no site.
- Para um volume pessoal (centenas a poucos milhares de filmes), o limite de taxa não é problema. Com cache, a execução semanal só consulta os filmes novos.

### Gaps
- Não consegui ler developer.themoviedb.org diretamente para confirmar o nome do parâmetro do search (`primary_release_year` vs `year`), se há limite de sub-recursos no `append_to_response` e a página atual de rate limiting.

## 4. Outras fontes: OMDb, datasets do IMDb, Wikidata, JustWatch, MUBI

### Takeaway
A Wikidata (CC0, SPARQL público) é a melhor fonte complementar: mapeia o slug da Letterboxd para TMDB e IMDb e informa o gênero dos diretores. Os datasets do IMDb servem para uso pessoal, mas proíbem republicação. A OMDb (1.000 req/dia grátis) traz notas de RT e Metacritic. A JustWatch deve entrar apenas via TMDB. Não encontrei API pública da MUBI.

### Cited Findings
- **Wikidata**: P6127 = "Letterboxd film ID" (o slug da URL, por exemplo `the-lion-king`). P4947 = TMDb movie ID. A consulta é feita por SPARQL no query.wikidata.org. — [P6127 (mirror)](https://citygraph.abudhabi.nyu.edu/wiki/Property:P6127); [Wikipedia Template:Letterboxd film](https://wiki.riteme.site/wiki/Template:Letterboxd_film); [de.wikipedia Modul:FilmRef](https://de.wikipedia.org/wiki/Modul:FilmRef); [Wikidata:Identifiers](https://www.wikidata.org/wiki/Wikidata:Identifiers)
- Relato anedótico: "most films on Wikidata have a TMDB ID". — [OpenRefine forum](https://forum.openrefine.org/t/new-reconciliation-service-the-movie-database-tmdb/2731)
- **IMDb datasets**: "Subsets of IMDb data are available for access to customers for personal and non-commercial use. You can hold local copies of this data". O IMDb pode retirar a permissão a qualquer momento, e os dados não podem ser republicados ou reaproveitados como base de filmes, exceto para uso pessoal individual. Uso comercial exige licença. — [IMDb non-commercial datasets](https://developer.imdb.com/non-commercial-datasets); [IMDb Help](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX)
- **OMDb**: a chave grátis permite 1.000 requisições por dia ("Daily request limit reached!"). O array Ratings traz IMDb, Rotten Tomatoes e, segundo algumas fontes, Metacritic/Metascore. O plano via Patreon remove o limite e libera pôsteres. Um plugin afirma que os metadados são licenciados CC BY-NC 4.0, sem confirmação nos termos da OMDb. — [freeapihub](https://freeapihub.com/apis/omdb-api); [packagist phlix-plugin-omdb](https://packagist.org/packages/detain/phlix-plugin-omdb); [apispine](https://apispine.com/open-movie-database/getting-started)
- **JustWatch**: tem API própria de parceiros (apis.justwatch.com). Para projetos pessoais, o acesso documentado é via TMDB watch/providers, com a atribuição obrigatória. — [JustWatch API docs](https://apis.justwatch.com/docs/api); [TMDB reference](https://developer.themoviedb.org/reference/tv-season-watch-providers)

### Inferences
- Consulta SPARQL útil, construída por mim e **a testar** em query.wikidata.org: dado um conjunto de TMDB ids (via `VALUES`), buscar `?film wdt:P4947 ?tmdb; wdt:P57 ?director. ?director wdt:P21 ?gender.` e `?film wdt:P495 ?country`. P57 = diretor, P21 = sexo/gênero, P495 = país de origem, P345 = IMDb id. Os IDs de propriedade vêm de conhecimento prévio, não das buscas. Isso permite a métrica "% de filmes dirigidos por mulheres", que o TMDB dá de forma limitada: o campo `gender` das pessoas no TMDB existe, mas não foi verificado aqui.
- Os dados da Wikidata são CC0 (conhecimento prévio, não verificado nesta sessão), então dá para publicar agregados e até mapeamentos sem problema de licença.
- Datasets do IMDb (`title.ratings.tsv.gz`, `title.basics`): servem para calcular "minha nota vs. a média do IMDb" localmente, mas não se deve publicar os dados brutos no site. Publicar só a métrica agregada deveria ser aceitável para uso pessoal, mas há área cinzenta em "republished".
- OMDb: 1.000 req/dia bastam para um backfill de alguns dias e depois para o incremental. Precisa do IMDb id, que vem do TMDB `external_ids` ou do `/movie/{id}` (campo `imdb_id`).
- MUBI: não encontrei API pública. Scraping traria os mesmos problemas de termos. Não recomendo.

### Gaps
- Não acessei os termos atuais da OMDb nem a página oficial de limites.
- Não encontrei informação sobre API ou dados da MUBI.
- Não medi a cobertura da P6127 na Wikidata (quantos filmes têm slug da Letterboxd).

## 5. Privacidade: publicar automaticamente sem expor o histórico

### Takeaway
O padrão recomendado tem duas partes. Os dados brutos (CSVs do export e cache) ficam num **repo privado**, ou num secret/artefato. O repo público de código faz checkout desse repo privado no Action com um PAT fine-grained ou uma deploy key, gera apenas `stats.json` agregado e o site, e publica via `actions/upload-pages-artifact` + `actions/deploy-pages`, sem commitar dados. A chave do TMDB fica em GitHub Secrets.

### Cited Findings
- O token padrão do workflow (`GITHUB_TOKEN`) só tem acesso ao próprio repositório. Para fazer checkout de outro repo privado é preciso um PAT, guardado como secret e passado em `token:` junto com `repository:` e `path:` no `actions/checkout`. — [actions/checkout README](https://redirect.github.com/cdb/checkout)
- Um PAT fine-grained com Contents: read e Metadata: read funcionou para esse checkout (relato da comunidade). — [GitHub Community #160497](https://github.com/orgs/community/discussions/160497)
- Alternativas: uma deploy key SSH via `ssh-key`, ou um token OIDC de curta duração (octo-sts) com `persist-credentials: false`. — [finisky](https://finisky.github.io/deployhexofromprivaterepo.en); [UK MoJ guidance](https://user-guidance.analytical-platform.service.justice.gov.uk/github/accessing-private-repositories-from-github-actions.html)
- Deploy do Pages: um job de build com `actions/upload-pages-artifact` e um job de deploy com `actions/deploy-pages`, que exige as permissões `pages: write` e `id-token: write`. O artefato é um tar dentro de um gzip. — [actions/deploy-pages](https://github.com/actions/deploy-pages); [GitHub Docs custom workflows](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

### Inferences
- Arquitetura sugerida:
  - (a) Repo `letterboxd` público com o código e o workflow.
  - (b) Repo `letterboxd-data` privado com o export e `tmdb_cache.csv`.
  - (c) Um Action semanal que: faz checkout dos dois; opcionalmente lê o RSS e faz append ao diário do repo privado, com commit de volta usando o PAT com Contents: write; enriquece com o TMDB usando `secrets.TMDB_API_KEY`; gera o site e o `stats.json`; publica via o artefato de Pages, sem commit em `docs/`.
  - Resultado: o histórico de commits do repo público não contém nenhum dado pessoal.
- Mesmo assim, **o site publicado expõe o que ele mostrar**: listas filme a filme com datas revelam o histórico. Para máxima privacidade, publicar só agregados (contagens por país, gênero, década e mês, top diretores) e deixar o detalhe para a página "Wrapped" no browser, que já processa o zip localmente com o fflate sem enviar nada.
- Nota: o histórico de diário já é público no perfil da Letterboxd, se o perfil for público. O risco maior é o export trazer campos não públicos, como o e-mail no `profile.csv`, entradas apagadas em `deleted/` e talvez filmes de contas privadas. Por isso não se deve commitar o zip nem os CSVs brutos.
- Para limpar o que já foi commitado no repo público é preciso reescrever o histórico (git filter-repo, BFG) e forçar push. Forks e caches antigos podem manter cópias. Isso é conhecimento prévio, não verificado nesta sessão.
- Alternativa sem segundo repo: guardar o zip criptografado (por exemplo com age/gpg) no repo público e a chave em Secret, para o Action descriptografar. Funciona, mas é mais frágil e o arquivo criptografado continua público.
- Os secrets não são expostos a workflows disparados por PRs de forks (conhecimento prévio, não verificado aqui), o que é relevante porque o repo é público.

### Gaps
- Não acessei a página oficial do GitHub Docs sobre "Using secrets in GitHub Actions" (rede bloqueada). Os comportamentos de secrets com forks e PRs vêm de conhecimento prévio.
