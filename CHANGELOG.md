# Changelog

Todas as mudancas relevantes deste projeto serao documentadas aqui.

## [Unreleased]

### Changed (navegação e estatísticas)
- Início, Dashboard e Wrapped compartilham o menu de histórico no cabeçalho. A importação abre o seletor de arquivos na primeira tela.
- No Início, o gráfico anual abre os meses do ano escolhido. No Dashboard, o filtro de ano e os atalhos para cada seção aparecem acima do ritmo mensal.
- O mapa ampliado ganhou uma tabela ordenada por quantidade de filmes, seleção por país e controles de zoom de 48 px.

### Changed (Wrapped)
- O editor exibe a prévia ao lado dos ajustes no computador. No celular, **Personalizar** reúne a cor e o nome no rodapé. O período e os downloads ficam na tela principal.
- O contador abre um índice com os títulos dos slides. Os gráficos de colunas destacam o número principal na prévia e no PNG. **Meu histórico** reúne os controles de importação e pede confirmação para remover dados.

### Added (Wrapped)
- O Wrapped ganhou **Seu dia de cinema**, **Mês a mês**, **Sua régua** e **De volta**. As colunas mostram os valores na tela, na descrição acessível e no PNG. A idade cinéfila inclui a parcela de lançamentos recentes.
- A sequência tem até 14 slides. O aviso identifica os slides que dependem de dados da TMDB. A animação ao navegar respeita a preferência por movimento reduzido e mantém o PNG estático.

### Changed (movimento no hover)
- Hover mais fluido onde antes era instantâneo: rótulos das barras e colunas deslizam alguns pixels, o esmaecer da seleção desliza, os dias do heatmap crescem, os cartões "ver filmes" e os botões sobem 2–3 px, e navegação, chips e pílulas trocam de cor com transição. Só com ponteiro de verdade (`hover: hover`), sem pedido de movimento reduzido, e animando só deslocamento, escala, opacidade e cor. `tests/e2e/motion.test.mjs` confere as regras e que nada se mexe com "reduzir movimento".

### Fixed (importação no navegador, problemas menores)
- Capa: quando dias de importação em massa ficam fora das médias, uma linha sob os indicadores diz quantos registros e de que dia, com link para o Dashboard.
- Erros de importação dizem o que foi escolhido: o `watchlist.csv`, o `ratings.csv` sozinho, um arquivo que não é do export ou um ZIP sem `diary.csv` nem `watched.csv`.
- Com o histórico importado, o rodapé deixa de mostrar o crédito do dono do site (`letterboxd.com/luquitros`), e o da capa passa a dizer que o arquivo foi processado no navegador.

### Fixed (importação no navegador)
- Wrapped: sem histórico importado, o botão **Importar meu histórico** aparece no topo, antes do primeiro slide. Antes, no celular, o seletor ficava a quase duas telas de rolagem, num bloco recolhido chamado "Outro export". O bloco passa a se chamar "Arquivo do Letterboxd, nome no rodapé e importações em massa", e o status deixa de dizer "abaixo".
- Dashboard: com o histórico importado, um aviso explica que o mapa, os gêneros, os diretores, a duração e Padrões e vieses aparecem só na demonstração, porque vêm da TMDB. Antes, esses painéis sumiam sem explicação.
- Achados da avaliação heurística de 28/12 (`reports/Avaliação da importação no navegador.md`), com teste de navegador para os dois.

### Removed (fluxo antigo de publicacao)
- `pages.yml` (publicava `docs/` da `main`) e `update_dashboard.yml` (commitava `docs/` toda segunda): o site sai so do `publish.yml`, a partir do repositorio privado, desde o primeiro deploy por artefato em 15/12/2026. Com eles sai tambem o falso positivo semanal do gitleaks.
- `docs/` deixa de ser versionado (`.gitignore`): e so a saida da geracao local, com o historico individual. `tests/test_public_data.py` falha se algum arquivo de `docs/` voltar ao repositorio, e `tests/test_workflows.py` garante que nenhum outro workflow publica no Pages. O conteudo antigo continua no historico do git.

### Added (dashboard publico com filtro de ano, cobertura e padroes)
- Site publico com filtro **por ano** (`?ano=`), a partir de agregados por ano no proprio `stats.json` (`years`): tempo, heatmap, decadas, generos, diretores, idiomas, notas e duracao respondem ao ano, sem nenhuma linha por visualizacao no navegador. O Wrapped publico usa os mesmos agregados.
- Cobertura explicita ("Base: N de M ...") e veredictos em texto em cada secao, gerados no Python (`verdicts.py`) a partir das estatisticas, com regras fixas (minimo de 10 filmes, intervalo de confianca que exclui zero etc.).
- Secao "Padroes e vieses" (local e publico): sua nota contra a TMDB por faixa de popularidade (< 500, 500–5.000, > 5.000 votos), notas altas por ano com intervalo de Wilson, atraso entre ver e registrar, duracao em faixas e decadas sem nenhum filme (`metrics.py`).

### Security (privacidade do site publico)
- `stats.json` publico por lista de permissao (`disclosure.py`): k minimo de 3, "Outros", supressao complementar por linha e entre anos (inclusive dos totais de notas, filmes e reassistidos), heatmap em faixas (1–2, 3–5, 6+), destaques sem data, mapa sem titulos e com "1–2".
- Opt-in `LETTERBOXD_PUBLIC_OPTIN` (padrao vazio) para a lista de 5 estrelas, as notas por titulo contra a TMDB e os titulos no mapa. **Muda o padrao anterior**, em que a lista de 5 estrelas era publica.
- `letterboxd-verify-public` passa a recusar contagens exatas por dia/mes, titulo ao lado de data, celulas de 1 a 2 nos agregados e no mapa, e listas de opt-in sem o registro em `privacy.optin`.
- Testes adversariais (`tests/test_disclosure.py`) atacam o JSON publicado por diferenca; o primeiro ataque achou um vazamento real (o total de notas de um ano com uma unica nota), corrigido antes do commit.

### Fixed
- Os modelos do repositorio privado (`deploy/letterboxd-data/rss.yml`, `backfill.yml`, `heartbeat.yml`) instalavam o pacote como `letterboxd`, mas o nome no `pyproject.toml` e `letterboxd-dashboard`: o pip recusava ("inconsistent name") e o backfill, o RSS e o heartbeat do privado falhavam no primeiro passo. Um teste confere o nome e a URL do git (sem ela, o pip buscaria no PyPI um projeto homonimo de terceiros). **Quem ja copiou esses modelos para o repositorio privado precisa copia-los de novo.**
- Veredicto de ritmo contava as importacoes em massa que o dashboard exclui por padrao.

### Added (monitoramento e desempenho)
- `letterboxd-heartbeat`: falha se o `stats.json` publicado tiver `gerado_em` velho demais, nao abrir ou trouxer o historico individual. Roda depois de cada deploy (job `verify` do `publish.yml`, exigindo a data do build) e todo dia pelo modelo `deploy/letterboxd-data/heartbeat.yml`, que antes pede uma publicacao (o site fica em dia mesmo se o GitHub desligar o agendamento do repositorio publico).
- Lighthouse CI na versao publica em escala real (`fixture_site --films 1300`: ~1230 filmes, ~3900 registros, 45 paises), alem da versao local de 140 filmes; limites inalterados.

### Fixed
- Wrapped publico mostrava o aviso "dados de uma versao antiga do painel" (a falta do historico por filme ali e proposital); o aviso era tambem o elemento de LCP (2,6 s com 1300 filmes, agora 1,1 s).
- Filmes da Turquia sumiam do mapa: a TMDB usa "Turkey" e o `pycountry` passou a chamar o pais de "Turkiye".

### Security
- Actions fixadas por SHA **de tags da origem**, nas versoes atuais (checkout 7, setup-python 7, setup-node 7, upload-artifact 7, configure-pages 6, deploy-pages 5, upload-pages-artifact 5, gitleaks-action 3). `scripts/pin_actions.py` resolve por `git ls-remote --tags`, e `--check` (offline) e `--verify` (origem) agora **bloqueiam** o CI; recusa dono fora da lista confiavel e "impostor commit". Cobre tambem os modelos de `deploy/letterboxd-data/`.
- CI audita os workflows com `zizmor` (fixado em `requirements-dev.txt`); cooldown de 7 dias no Dependabot (Actions, pip e npm).
- Politica dos PATs documentada: fine-grained, expiracao, escopo minimo; GitHub App avaliado e descartado.

### Added (atribuicao)
- Secao "Creditos" em `index`, `dashboard` e `wrapped_generator` com o logo oficial da TMDB (local) e o aviso exigido pelos Termos, mais testes de navegador.

### Added
- Backfill da TMDB retomavel: `letterboxd-match --backfill` (sem teto, no maximo 20 req/s, checkpoint atomico a cada 50 filmes, retoma de onde parou, SIGTERM preserva o progresso, para cedo com chave recusada ou TMDB fora do ar) e o modelo `deploy/letterboxd-data/backfill.yml`, que commita o progresso mesmo quando o run falha.
- Publicacao bloqueada por cobertura: `letterboxd-publish` falha sem `tmdb_cache.csv`, com menos de 90% dos filmes no cache (variable `LETTERBOXD_MIN_COVERAGE`) ou com o mapa sem paises; a cobertura vai para o resumo do run.

- Disparo da publicacao pelo repositorio privado: o modelo `deploy/letterboxd-data/rss.yml` roda o `publish.yml` publico (`dry_run=false`) quando commita novidade do RSS ou quando um export novo e enviado, com o secret `PUBLISH_DISPATCH_PAT` (fine-grained, so Actions: Read and write no repositorio publico). Sem o secret, fica o agendamento diario, que vira reserva contra a desativacao por 60 dias sem atividade.

- Ligacao com a TMDB em ordem de confianca: `overrides.csv` (correcao manual, `ignore` para nunca buscar) > cache > `tmdb:movieId` do RSS (busca direta pelo id, corrige cache divergente) > busca por titulo com ano conferido. Vale no `letterboxd` local e no novo `letterboxd-match --data`, que atualiza so o `tmdb_cache.csv` (inclusive filmes que so estao no RSS) e roda no workflow do repositorio privado com `TMDB_API_KEY`.

- RSS do Letterboxd: `letterboxd-rss-sync` acumula o feed em `rss_entries.csv` no repositorio privado (modelo de workflow em `deploy/letterboxd-data/rss.yml`), sem duplicar e sem o texto das reviews; XML com DOCTYPE/entidades e recusado, resposta limitada a 2 MB.
- `letterboxd-publish` soma o RSS acumulado ao export: o export manda ate a data dele; depois, sem duplicar (mesmo `tmdb:movieId` ou nome + ano, na mesma data assistida).

- `letterboxd-publish`: gera o site publico a partir de uma pasta de dados privada (copia so watched/ratings/diary/tmdb_cache, mapa so do cache, versao publica, revisao de privacidade) sem alterar a pasta.
- Workflow `publish.yml`: le o repositorio privado de dados com PAT somente leitura e `sparse-checkout`, gera e revisa o site e publica com `upload-pages-artifact`/`deploy-pages`. Comeca em modo teste; publica so com a variable `LETTERBOXD_PUBLISH_ENABLED=true`, e ai `pages.yml` e o workflow semanal deixam de rodar.
- `tests/test_workflows.py`: permissoes, uso do token, checkout parcial e decisao teste/publicar conferidos no YAML.

- Versao publica do site (`letterboxd-build-site --public`): paginas e `stats.json` sem o historico individual (`films`, `film_meta`); destaques e agregados continuam.
- `letterboxd-verify-public`: revisa a pasta antes de publicar (export, `profile.csv`, `deleted/`, e-mail, tokens, historico individual, inclusive no JSON embutido). Roda no `pages.yml` e no workflow semanal.
- Mascaramento de chaves e tokens em todos os logs; no GitHub Actions os avisos nao citam titulos de filmes.

- Testes de navegador com Playwright e axe-core (`npm run test:e2e`, job `e2e` no CI) sobre um site gerado com dados sinteticos: console sem erros, nenhuma requisicao externa, zero violacoes WCAG 2.1 AA, fluxos do Wrapped, filtros e graficos do dashboard, navegacao por teclado.
- Lighthouse CI (`lighthouserc.json`, job `lighthouse`) com limites de desempenho, acessibilidade, LCP, CLS, TBT, erros no console, terceiros e peso por tipo de recurso.
- Orcamento de bytes por pagina (`letterboxd-budget`, `src/letterboxd/budget.py`) com teste no pytest.
- Content Security Policy em `<meta>` gerada no build (`src/letterboxd/csp.py`), com hashes dos scripts inline.
- Tabelas de dados ("Ver em tabela") para todos os graficos do dashboard e para o mapa; `<title>`/`<desc>` ligados por `aria-labelledby`/`aria-describedby` em cada SVG.
- Heatmap navegavel por teclado (setas, Home/End, Enter); pontos do Wrapped seguem o padrao de abas com foco preservado; troca de slide anunciada.
- `modulepreload` para o grafo de modulos de cada pagina e favicon local.
- `.github/dependabot.yml` (Actions, pip e npm) e `scripts/pin_actions.py` para fixar as Actions por SHA.
- `tests/test_public_data.py`: falha se export pessoal, e-mail ou historico individual for versionado.

- Mapa de producao em SVG pre-renderizado em Python (`mapa.py` + `worldgeo.py`), com ids ISO por pais, tooltip por mouse, toque e teclado, zoom (botoes, Ctrl+rolagem, pinca) e arraste. `docs/mapa_cinema.html` caiu de 4,86 MB para cerca de 75 KB e nao faz mais nenhuma requisicao externa. A geometria (Natural Earth 1:110m, dominio publico) esta pre-projetada em `src/letterboxd/geo/world_110m.json`.
- Paises pequenos demais para o contorno em 110m (Hong Kong, Singapura, Malta, Monaco...) aparecem como marcadores no mapa; antes ficavam de fora.
- Fontes Inter, Space Grotesk e IBM Plex Mono (WOFF2, licenca OFL) hospedadas em `static/fonts/`, com `preload` das duas principais.
- Posteres com `srcset`/`sizes` (a TMDB serve w92, w154, w185 e w342), `width`/`height`, `decoding="async"` e `referrerpolicy="no-referrer"`.
- Wrapped le o export oficial do Letterboxd (`.zip` ou CSVs soltos) direto no navegador, para qualquer pessoa, sem enviar nada para servidor; com o `diary.csv` usa datas reais e conta reassistidos.
- Wrapped abre sozinho com os dados do site, tem seletor de ano (ou historico todo), quatro cores de destaque, nome editavel, download em PNG e botao de compartilhar onde o navegador suporta.
- Testes do JavaScript com `node --test` (`tests/js/`), tambem no CI.
- Workflow `pages.yml` que publica `docs/` no GitHub Pages via Actions, inclusive depois da atualizacao semanal.

### Changed
- TMDB: 429 respeita o `Retry-After` (teto de 60 s), 401 para na hora (`TMDBAuthError`) e todas as requisicoes passam por um limitador de taxa; sem barra de progresso fora de terminal.
- `rss.yml` (modelo do repositorio privado): sem `TMDB_API_KEY`, o aviso aparece no resumo do run.

- A busca na TMDB nao aceita mais um resultado de outro ano: sem lancamento no ano do export (+/-1), o filme fica "nao encontrado" em vez de virar o primeiro resultado da busca.
- O `pages.yml` publica a versao publica e o workflow semanal so commita `docs/` depois da revisao de privacidade.
- `embed_json` escapa tambem `>`, `&`, U+2028 e U+2029, alem de `<`.
- Workflows com `permissions: {}` no topo e permissao minima por job.
- Dashboard no celular (Lighthouse, perfil movel): CLS de 0,88 para 0,035 e LCP de 2,6 s para 1,4 s. O logo do cabecalho tem espaco reservado, o topo nao espera mais a animacao de entrada e as secoes montadas por JS so aparecem prontas.
- `favicon.svg` local: acabou o 404 de `/favicon.ico` que aparecia como erro no console.
- Cor do mapa em escala logaritmica (a linear deixava quase todos os paises com a mesma cor escura perto dos EUA); a legenda mostra a escala.
- O quadro do mapa no dashboard acompanha a proporcao do mapa e, no celular, reserva um cartao com os filmes do pais tocado.
- Grade de posteres usa `minmax(min(140px, 44%), 1fr)`: em telas de 320 a 360px passa a ter duas colunas em vez de uma.
- CSS e JavaScript sairam dos templates para `src/letterboxd/static/` (modulos ES com `// @ts-check`); o `site_renderer` copia a pasta para `docs/static/`.
- Visual novo nas tres paginas: verde do Letterboxd como destaque, tipografia Space Grotesk/Inter/IBM Plex Mono, posteres no destaque nota maxima.
- Graficos do dashboard em SVG/CSS no lugar da Chart.js; o card do Wrapped e desenhado em `<canvas>` no lugar do html2canvas. Nenhuma biblioteca de CDN e necessaria.
- Heatmap e Wrapped abrem no ano mais recente com pelo menos 10 filmes.
- Mapa com as cores do site, sem margem branca dentro do iframe.
- Workflow semanal commita tambem `docs/static/`.

### Removed
- Dependencia do `plotly` (e do `narwhals`, que so ele exigia) e requisicoes a `fonts.googleapis.com`, `fonts.gstatic.com` e `cdn.plot.ly`.

### Fixed
- Secret scan do CI falhava em todo pull request: o `gitleaks-action` passou a exigir o `GITHUB_TOKEN` nesse evento.
- O JSON embutido nas paginas escapa `</script>` e separadores de linha Unicode.

## [0.2.0] - 2026-12-05

### Added
- Suporte a `diary.csv`: heatmap, ritmo mensal, anos, recorde e sequencias passam a usar a data real de visualizacao (`Watched Date`) e contam reassistidos.
- Deteccao de importacoes em massa (dias com 20+ registros) e aviso no dashboard quando as datas vem do `watched.csv`.
- Consulta a TMDB enriquecida (`append_to_response=credits`, sem requisicoes extras): generos, diretores, elenco principal, duracao, idioma original, poster e nota media, guardados no cache.
- Novo modulo `letterboxd.insights` e secao `tmdb` no `stats.json` (schema v3).
- Paineis novos no dashboard: tempo de tela, generos (com nota media), diretores, rostos mais frequentes, idiomas originais, paises de producao e "voce vs. tmdb".
- Posters nos destaques nota maxima e novos cards no raio-x (horas de tela, genero favorito, diretor mais visto, % fora do ingles, reassistidos).
- Mapa mostra alguns filmes de cada pais ao passar o mouse e soma paises historicos (ex.: West Germany + Germany).
- `.env.example` e `requirements-dev.txt`.
- Painel "raio-x do seu cinema" no dashboard com insights automaticos: dias ativos, maior sequencia de dias seguidos, dia da semana mais cinefilo, mes recorde, decada dominante e nota media.
- Painel "dia da semana favorito" e painel "concentracao por mes", derivados das datas do heatmap.
- Busca/filtro na lista de destaques nota maxima.
- Contadores animados (count-up) nos numeros principais da landing e do dashboard.
- Animacao de entrada escalonada nos cartoes e paineis, respeitando `prefers-reduced-motion`.

### Changed
- `--stats-only` agora roda offline: nao exige `TMDB_API_KEY` nem consulta a TMDB.
- Caches antigos (so paises) sao atualizados automaticamente com os detalhes completos.
- Workflow semanal regera e commita tambem as paginas de `docs/`, alem do `stats.json`.
- `pyproject.toml` declara as dependencias de execucao; ferramentas de desenvolvimento foram para `requirements-dev.txt` (removido `openpyxl`, que nao era usado).
- `mapa.py` usa `logging` e entrou, junto com `tmdb.py`, na checagem do mypy.
- Mensagens do site apontam para o comando `letterboxd` em vez de `python src/main.py`.

### Fixed
- `stats.py` nao quebra com CSV sem datas validas, e anos vazios/invalidos nao viram a decada `"0s"`.
- O dashboard nao para de renderizar se a Chart.js nao carregar (ex.: offline).
- Titulos de filmes sao escapados antes de entrar no HTML.
- O servidor local do dashboard usa o mesmo interpretador Python (`sys.executable`).

### Removed
- Copia duplicada do projeto em `letterboxd-main/`, metadados de build (`*.egg-info`) e wrappers redundantes (`src/stats_only.py`, `src/build_data.py`, `src/build_site.py`, `letterboxd.stats_only`).

## [0.1.0] - 2026-04-20

### Added
- Estrutura de pacote Python em `src/letterboxd/`.
- CLI principal com comandos `letterboxd`, `letterboxd-build-data` e `letterboxd-build-site`.
- Camada de configuracao tipada com suporte a `.env` e variaveis de ambiente.
- Templates HTML para landing, dashboard e wrapped generator.
- Suite de testes separada por dominio em `tests/`.
- Lint com Ruff, type checking com mypy e cobertura com pytest-cov no CI.
- Licenca MIT.

### Changed
- Separacao entre pipeline de dados e renderizacao do site.
- Melhor tratamento de cache, TTL e limpeza explicita de cache.
- Melhoria de UX das paginas geradas em `docs/`.

### Fixed
- Ajustes de encoding e entidades HTML em textos do dashboard.
- Correcoes de tipagem para CI com mypy.
