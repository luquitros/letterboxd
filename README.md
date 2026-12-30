# letterboxd

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![HTML5](https://img.shields.io/badge/HTML5-templates-orange.svg)](src/letterboxd/templates/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-f7df1e.svg)](src/letterboxd/static/js/)
[![Tests](https://img.shields.io/badge/tests-pytest-0A9EDC.svg)](tests/)
[![Lint](https://img.shields.io/badge/lint-ruff-46a758.svg)](https://docs.astral.sh/ruff/)
[![Type Checked](https://img.shields.io/badge/type%20checked-mypy-2a6db2.svg)](https://mypy-lang.org/)

## Usar no navegador

Abra o site e explore o histórico de demonstração ou use o seu. Para importar seus dados, baixe o ZIP em [Letterboxd → Settings → Data](https://letterboxd.com/settings/data/) e selecione **Importar meu histórico** no topo do Início, do Dashboard ou do Wrapped. No celular, o botão se chama **Importar**. A seta ao lado abre o menu para arrastar um arquivo, trocar de histórico ou remover os dados desta aba.

- Use um ZIP ou selecione os CSVs juntos, até quatro arquivos e 32 MB no total. `diary.csv` fornece as sessões, `watched.csv` fornece o catálogo e `ratings.csv` é opcional. Só com a lista, as datas indicam quando você registrou cada título.
- O site lê o arquivo em um Web Worker e usa `sessionStorage` para que as três páginas compartilhem os dados na mesma aba. O navegador precisa permitir esse armazenamento e ter espaço para o resumo. Não há envio do ZIP ou dos filmes ao servidor. Os dados incluem títulos, datas, revisitas e notas. O ZIP e o perfil ficam fora do armazenamento.
- **Remover meus dados** apaga o histórico importado desta aba e restaura a demonstração. Em dispositivos compartilhados, remova os dados antes de sair. Duplicar uma aba pode copiar a sessão, e o navegador pode restaurá-la. A remoção não apaga arquivos baixados ou cópias de outras abas.
- O mapa, pôsteres, diretores, gêneros e durações dependem de dados da TMDB disponíveis na demonstração. Esses dados não acompanham o ZIP e não são misturados com o seu histórico.

### Explorar o histórico

- No Início, selecione uma coluna do gráfico anual para ver os meses daquele ano no Dashboard. O gráfico mostra até 12 anos do histórico. Os quatro indicadores também levam aos gráficos correspondentes.
- No Dashboard, use **Ir para seção** para pular para os gráficos disponíveis. **Sobre os dados** explica a origem das datas e as contagens protegidas da demonstração.
- Em **Mapa de produção**, escolha **Ampliar mapa** e selecione um país no desenho ou na tabela. Para desfazer a seleção, pressione Esc ou selecione o mesmo país outra vez.
- Em **Ritmo mensal**, percorra a linha com o mouse, toque ou setas. Com seu histórico importado, clique em um mês para fixá-lo e use **Ver filmes** ou Enter para consultar as sessões. No histórico público, a linha tracejada indica um valor protegido.
- No Wrapped, arraste o slide para os lados ou navegue pelas setas. Os controles continuam funcionando com a preferência de movimento reduzido do sistema ativada.

## Manutenção e geração do site

As próximas seções documentam a geração da demonstração e o desenvolvimento. Quem importa o próprio histórico no site já publicado pode usar as três páginas sem instalar Python nem configurar uma chave da TMDB.

### Configuracao

1. Copie `.env.example` para `.env` na raiz do projeto.
3. Preencha sua chave da TMDB:

```env
TMDB_API_KEY=sua_chave_aqui
```

Opcionalmente, voce tambem pode sobrescrever diretorios padrao e a validade do cache:

```env
LETTERBOXD_DATA_DIR=data
LETTERBOXD_DOCS_DIR=docs
LETTERBOXD_CACHE_TTL_DAYS=0
LETTERBOXD_SITE_URL=https://usuario.github.io/letterboxd
```

## Instalacao

Instale as dependencias e o pacote em modo editavel:

```powershell
python -m pip install -r requirements.txt -e .
```

Para desenvolver (lint, mypy e testes):

```powershell
python -m pip install -r requirements-dev.txt -e .
```

As dependencias de execucao tambem estao declaradas no `pyproject.toml`, entao `pip install .` sozinho ja funciona; o `requirements.txt` so fixa as versoes.

## Uso

Coloque seus arquivos exportados do Letterboxd em `data/`, especialmente `watched.csv`.

Estrutura esperada:

```text
data/
  watched.csv   # obrigatorio: catalogo de filmes vistos
  ratings.csv   # opcional: notas, media, destaques e "voce vs. tmdb"
  diary.csv     # opcional (recomendado): datas reais de visualizacao e reassistidos
```

### Por que usar o `diary.csv`

O `watched.csv` traz a data em que o filme foi **registrado** no Letterboxd, nao a data em que voce assistiu. Se voce importou o historico de uma vez, aparece um "recorde" falso de centenas de filmes num unico dia, e o heatmap, as sequencias e o dia da semana favorito ficam distorcidos. Com o `diary.csv` em `data/`, as estatisticas de tempo passam a usar a coluna `Watched Date` e contam reassistidos. Sem ele, o dashboard mostra um aviso quando detecta dias com 20 ou mais registros.

### Dados da TMDB

Na primeira execucao completa (`letterboxd`), cada filme e consultado na TMDB e o resultado fica em `data/tmdb_cache.csv`: paises, generos, diretores, elenco principal, duracao, idioma original, poster e nota media. Isso alimenta os paineis de generos, diretores, rostos mais frequentes, idiomas, tempo de tela, "voce vs. tmdb", os posters dos filmes nota 5 e a lista de filmes ao passar o mouse no mapa.

Caches gerados por versoes antigas (que so guardavam paises) sao atualizados automaticamente na proxima execucao completa. Isso consulta a TMDB uma vez para cada filme.

Depois disso, `letterboxd --stats-only` roda **offline**: nao precisa de `TMDB_API_KEY` e usa apenas os CSVs e o cache.

Execucao recomendada apos instalar com `-e .`:

```powershell
letterboxd
```

Alternativa equivalente como modulo:

```powershell
python -m letterboxd
```

Modos uteis:

```powershell
letterboxd --no-open
letterboxd --stats-only
letterboxd --map-only
letterboxd --refresh-cache
letterboxd --clear-cache
letterboxd-build-data
letterboxd-build-data --clear-cache
letterboxd-build-site --open
```

O script vai:

- gerar artefatos de dados em `docs/stats.json` e `docs/mapa_cinema.html` (o mapa so na execucao completa)
- renderizar `docs/index.html`, `docs/dashboard.html` e `docs/wrapped_generator.html` a partir desses artefatos
- copiar o CSS e o JavaScript de `src/letterboxd/static/` para `docs/static/`
- abrir o dashboard no navegador usando um servidor local simples

As paginas usam modulos JavaScript (`<script type="module">`), que o navegador bloqueia quando o HTML e aberto direto do disco (`file://`). Use `letterboxd-build-site --open` ou o site publicado.

### Atribuicao a TMDB

As paginas `index`, `dashboard` e `wrapped_generator` terminam com a secao **Creditos**
(`#creditos`): logo oficial da TMDB (`static/vendor/tmdb-logo.svg`, versao curta azul, sem
alteracao, servido do proprio site) e o aviso exigido pelos Termos de Uso: *"This website uses
TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB."* O logo
fica menor que a marca do site, como os termos pedem. Procedencia e regras em
`static/vendor/TMDB-ATTRIBUTION.txt`. O `mapa.html` nao repete a secao porque so aparece dentro do
dashboard. Testes de navegador (`tests/e2e/pages.test.mjs`) conferem o aviso exato, o logo local,
o tamanho e a ausencia de requisicao externa, no desktop e no celular.

### Wrapped

`docs/wrapped_generator.html` mostra até 14 slides sobre o ano escolhido (ou o
histórico todo), em 9:16, com setas, teclado, arraste por mouse ou toque e `#rolo-3` na URL.

- Abre com o histórico importado nesta aba ou, se não houver, com os dados de demonstração.
- Escolha o período e use o contador entre as setas para abrir o índice de slides por título.
  No computador, a cor e o nome no rodapé ficam ao lado da prévia. No celular, toque em **Personalizar**.
  As alterações aparecem na prévia e nas imagens exportadas.
- Em **Meu histórico**, você pode trocar o arquivo, incluir registros em massa quando houver
  e consultar os slides indisponíveis. A remoção do histórico pede confirmação.
- Aceita o export oficial do Letterboxd de qualquer pessoa: arraste o `.zip` (Settings > Data > Export your data) ou os CSVs soltos (`watched.csv`, `diary.csv`, `ratings.csv`).
- O arquivo e lido so no navegador (com a [fflate](https://github.com/101arrowz/fflate), MIT, em `static/vendor/`): nada e enviado para servidor nenhum.
- Exporta o slide atual em PNG 1080x1920, todos de uma vez num `.zip`, ou abre o
  compartilhamento do sistema (Web Share API) onde o navegador aceita.
- **Seu dia de cinema** destaca os dias da semana mais frequentes a partir de dez visualizações.
  **Mês a mês** compara os doze meses quando há registros em pelo menos três deles no ano escolhido.
  Sem diário, as datas de `watched.csv` indicam registros. Dias de importação em massa ficam de fora
  por padrão e você pode incluí-los nos controles.
- **Sua régua** mostra a distribuição e a média das notas a partir de dez títulos avaliados.
  A comparação usa o ano civil anterior quando há média disponível e nenhum dia excluído naquele ano.
- **De volta** reúne até quatro títulos do diário com mais sessões. É preciso ter pelo menos dois
  títulos repetidos ou marcados como revisita. **Idade cinéfila** mostra, a partir de cinco títulos
  com ano conhecido, a parcela lançada no ano do primeiro registro no período ou no anterior.
- Esses slides usam só os dados por filme disponíveis na aba. A demonstração pública mantém os
  agregados. Se a sequência ultrapassar 14 slides, saem primeiro **Comparado com antes** e depois
  **Descobertas**. O aviso indica quando faltam as horas de cinema ou o destaque de direção e gênero.
- Ao navegar, os blocos aparecem em sequência, os números contam e os gráficos crescem. Com a
  preferência por movimento reduzido, você vê o resultado direto. O PNG sempre mostra o resultado final.
- O **arquetipo cinefilo** (Classicista, Cacador de Lancamentos, Explorador do Cinema
  Mundial, Autorista, Do Contra) sai de regras contadas sobre os seus filmes, com a fracao
  exibida ao lado de cada regra. Uma regra precisa de pelo menos 5 filmes com o dado
  necessario e de 25% para vencer; abaixo disso o ano fica "Eclético". Nada e comparado com
  outras pessoas e nenhum percentil e inventado.

### Imagem de compartilhamento (Open Graph)

`letterboxd-build-site` tambem grava `docs/og.png` (1200x630, desenhado em Python puro com
`zlib`) e injeta `og:title`/`og:description`/`og:image` nas tres paginas. A imagem e
geometrica e nao tem dado pessoal nenhum; os numeros ficam no texto das tags.

Defina `LETTERBOXD_SITE_URL` (ex.: `https://usuario.github.io/letterboxd`) para que
`og:image` e `og:url` saiam como URLs absolutas, que e o que o Facebook, o X e o WhatsApp
esperam. Sem ela as tags usam caminho relativo. No GitHub Pages o workflow ja passa o
endereco publicado sozinho.

## Mapa e geometria

`docs/mapa_cinema.html` e um arquivo so, com HTML, CSS, JS e o SVG inline (cerca de 75 KB, 30 KB com gzip), e roda no GitHub Pages sem backend nem requisicao externa. Cada pais e um `<path id="BRA">` com o codigo ISO-3166 alpha-3; so os paises com filmes sao interativos (mouse, toque e teclado). Paises sem poligono em 110m (Hong Kong, Singapura, Malta...) aparecem como marcadores.

A geometria vem do [Natural Earth](https://www.naturalearthdata.com/) (dominio publico), projetada em Natural Earth e simplificada. Ela ja esta no repositorio; so e preciso regenerar se quiser outra escala:

```powershell
curl -O https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_countries.geojson
curl -O https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson
python -m letterboxd.worldgeo ne_110m_admin_0_countries.geojson ne_50m_admin_0_countries.geojson
```

As fontes (Inter, Space Grotesk e IBM Plex Mono, WOFF2) tambem ficam no repositorio, em `src/letterboxd/static/fonts/`, com as licencas OFL: as paginas nao chamam o Google Fonts.

## Estrutura Python

A logica principal agora vive no pacote `letterboxd` dentro de `src/letterboxd/`.

Arquitetura atual:

- `letterboxd.pipeline` cuida da camada de dados: CSVs, cache, TMDB, `stats.json` e mapa
- `letterboxd.tmdb` consulta a TMDB (busca + detalhes com creditos)
- `letterboxd.stats` gera o `stats.json` a partir de `watched.csv`, `ratings.csv` e `diary.csv`
- `letterboxd.insights` deriva generos, diretores, elenco, idiomas, duracao e comparacao com a TMDB a partir do cache
- `letterboxd.models` concentra domain dataclasses como filmes e entradas de cache
- `letterboxd.site_renderer` cuida apenas da renderizacao das paginas em `docs/` e das tags Open Graph
- `letterboxd.mapa` gera o mapa de producao: uma pagina HTML autonoma com o SVG montado em Python (sem biblioteca de graficos no navegador)
- `letterboxd.worldgeo` converte o Natural Earth (GeoJSON) na geometria pre-projetada de `geo/world_110m.json`; so e usado para regenerar esse arquivo
- `letterboxd.og` desenha a imagem de compartilhamento (PNG 1200x630) so com a biblioteca padrao
- `letterboxd.filmlog` monta o registro por visualizacao que alimenta filtros, graficos e slides
- `letterboxd.build_data` expoe um comando dedicado para atualizar so os artefatos de dados
- `letterboxd.build_site` expoe um comando dedicado para renderizar o site a partir dos artefatos existentes
- `letterboxd.main` faz a orquestracao completa da CLI, combinando dados + renderizacao + abertura do navegador

- `letterboxd` usa o entry point `letterboxd.main:main`
- `letterboxd-build-data` usa `letterboxd.build_data:main`
- `letterboxd-build-site` usa `letterboxd.build_site:main`
- `python -m letterboxd` continua funcionando via `src/letterboxd/__main__.py`
- `src/main.py` continua como wrapper fino para compatibilidade (`python src/main.py`)
- templates HTML vivem em `src/letterboxd/templates/`

## Estrutura do front-end

CSS e JavaScript puros, sem etapa de build e sem bibliotecas de graficos (barras, linhas e heatmap sao SVG/CSS; o card do Wrapped e desenhado num `<canvas>`):

```text
src/letterboxd/static/
  css/      tokens.css (cores e fontes), base.css, landing.css, components.css, wrapped.css
  js/
    lib/      html.js (template com escape), format.js, stats.js, charts.js, months.js, motion.js
              session.js (importação na aba), import-worker.js, import-stats.js
    wrapped/  csv.js, export.js (le o .zip), model.js (fonte + resumo do ano),
              slides.js (monta os slides), archetype.js (as regras do arquetipo),
              render.js (slides em HTML), card.js (os mesmos slides em canvas),
              reel.js (gestos e transições), share.js (PNG, zip e Web Share)
    landing.js, dashboard.js, wrapped.js
  vendor/   fflate.js (+ licenca)
```

Os arquivos usam `// @ts-check` e tipos em JSDoc, entao editores como o VS Code apontam erros de tipo sem compilar nada.

## Qualidade

Lint local:

```powershell
python -m ruff check src tests
```

Type checking dos modulos principais:

```powershell
python -m mypy
```

Cobertura de testes:

```powershell
python -m pytest -v
```

Para ver cobertura explicitamente:

```powershell
python -m pytest -v --cov=letterboxd --cov-report=term-missing
```

Testes do JavaScript (leitura do export e resumo do Wrapped), com Node 22+ e sem instalar nada:

```powershell
node --test "tests/js/*.test.mjs"
```

## Seguranca

- **CSP**: o GitHub Pages nao deixa definir cabecalhos, entao a politica vai num
  `<meta http-equiv="Content-Security-Policy">` gerado por `src/letterboxd/csp.py` no build. Os
  scripts e `<style>` inline entram por hash sha256 (sem `unsafe-inline` em `script-src`);
  `default-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`; imagens so
  do proprio site, de `image.tmdb.org` e `data:`/`blob:` (card do Wrapped). Limites do `<meta>`:
  `frame-ancestors`, `report-uri` e `sandbox` sao ignorados, e `style-src-attr 'unsafe-inline'`
  continua liberado porque varios graficos passam valores por `style="--var: ..."`.
- **JSON embutido**: `embed_json` troca `<`, `>`, `&`, U+2028 e U+2029 por escapes `\uXXXX`, entao
  nenhum titulo de filme fecha o `<script>` (ha um teste com `</script>` de proposito).
- **Workflows**: `permissions: {}` no topo e permissao por job, so o necessario
  (`contents: write` apenas no job que commita; `pages: write` + `id-token: write` apenas no deploy).
- **Actions fixadas por SHA, com origem conferida**: cada `uses: dono/acao@<sha de 40 caracteres> # vX.Y.Z`
  aponta para a ponta de uma **tag** do repositorio de origem. `python scripts/pin_actions.py` (com
  `git` e rede, sem token) resolve as tags por `git ls-remote` e troca `@vN` pelo SHA;
  `--check` (offline) falha se faltar SHA, se o dono nao estiver na lista confiavel
  (`actions`, `github`, `gitleaks`) ou se faltar o comentario com a versao; `--verify` (com rede)
  falha se o SHA nao for ponta de nenhuma tag da origem, o que barra o "impostor commit" (um SHA de
  fork resolve sob o repositorio original). Os dois passos rodam no CI e **bloqueiam**. Cobre
  `.github/workflows/` e os modelos de `deploy/letterboxd-data/`.
- **Auditoria dos workflows**: o CI roda `zizmor` (versao fixada em `requirements-dev.txt`) sobre
  `.github/workflows` e `deploy/letterboxd-data`. Os avisos suprimidos ficam comentados no
  proprio arquivo.
- **Cooldown do Dependabot**: `cooldown: default-days: 7` nos tres ecossistemas (Actions, pip,
  npm). Sem isso o padrao do GitHub e de 3 dias; atualizacoes de seguranca ignoram o cooldown.
- **`actions.lock` (opcional, feito por voce)**: o GitHub oferece um arquivo de lock oficial,
  `.github/workflows/actions.lock`, gerado pela extensao `gh` `github/gh-actions-lock`
  (`gh extension install github/gh-actions-lock`, depois `gh actions-lock`). Ele cobre tambem as
  dependencias transitivas das actions compostas, que o SHA sozinho nao cobre. Nao foi gerado aqui
  porque depende da sua conta; o fixar por SHA acima continua valendo sem ele.
- **Tokens (PATs)**: sao dois, ambos *fine-grained*, com expiracao (sugestao: 90 dias; o GitHub
  limita a 366 e revoga um token expirado ou sem uso por 1 ano) e o menor escopo possivel:
  `LETTERBOXD_DATA_TOKEN` (so **Contents: Read-only**, so no `letterboxd-data`, usado so no passo
  de checkout) e `PUBLISH_DISPATCH_PAT` (so **Actions: Read and write**, so neste repositorio
  publico, usado so no passo que pede a publicacao). Um GitHub App nao compensa aqui: trocaria
  dois tokens com expiracao por uma chave privada que nao expira e por mais configuracao, para um
  uso pessoal com um unico usuario. Tokens expirados nao avisam por e-mail de forma confirmada
  na documentacao, entao anote a data de vencimento. Um token vencido faz a publicacao falhar
  de forma visivel (e o `publish.yml` agendado nao publica sem o cache). Ao renovar, so atualize o
  secret.
- **Versao publica do site**: `letterboxd-build-site --public` gera as paginas e o `stats.json`
  sem o historico individual (`films` e `film_meta`, uma linha por visualizacao com data e nota).
  Ficam os agregados e os destaques (nota maxima, primeiro e ultimo filme do ano...). Filtros por
  filme, detalhe do dia e graficos por filme continuam so na versao local (`letterboxd`).
- **Revisao antes de publicar**: `letterboxd-verify-public docs` falha se a pasta tiver CSV ou zip
  do export, `profile.csv`, `deleted/`, `data/`, e-mail, token ou chave de API (inclusive o valor de
  `TMDB_API_KEY`, se estiver no ambiente) ou historico individual, tambem no JSON embutido nos
  HTMLs. As mensagens citam so o caminho, nunca o conteudo. O `publish.yml` roda essa revisao e
  para antes de publicar.
- **Logs**: chaves e tokens (`api_key=` nas URLs da TMDB, `Bearer`, tokens do GitHub e o valor de
  `TMDB_API_KEY`) sao mascarados em toda linha de log, inclusive tracebacks. Antes, um erro HTTP da
  TMDB imprimia a URL com a chave. No GitHub Actions os avisos tambem deixam de citar titulos de
  filmes (`LETTERBOXD_SAFE_LOGS=0` ou `1` forca o comportamento).
- **Dados pessoais**: `tests/test_public_data.py` falha se um CSV do export, `profile.csv` ou
  `deleted/` for versionado, se aparecer um e-mail em arquivo versionado, ou se algum arquivo de
  `docs/` (a saida local, com o historico individual) voltar a ser versionado.

O projeto agora usa cobertura via `pytest-cov` no CI e ela tambem fica disponivel localmente depois de atualizar as dependencias. O CI tambem roda os testes do JavaScript e um scan de segredos com `gitleaks` antes dos testes.

## Testes

A suite foi separada por dominio em `tests/`:

- `tests/test_cache.py`
- `tests/test_cli.py`
- `tests/test_config.py`
- `tests/test_mapa.py` (SVG, ids ISO, escape dos titulos, pagina sem requisicoes externas)
- `tests/test_worldgeo.py` (projecao, caminhos SVG e a geometria empacotada)
- `tests/test_pipeline.py`
- `tests/test_site_renderer.py`
- `tests/test_stats.py`
- `tests/test_tmdb.py`
- `tests/test_og.py` (PNG do Open Graph e tags de compartilhamento)
- `tests/js/wrapped.test.mjs` (Node: CSV, `.zip` do export e resumo do Wrapped)
- `tests/js/slides.test.mjs` (Node: regras do arquetipo e montagem dos slides)
- `tests/test_csp.py` (politica de seguranca de conteudo e hashes dos scripts inline)
- `tests/test_privacy.py` (versao publica do stats, revisao da pasta publicada, mascaramento de segredos nos logs)
- `tests/test_public_data.py` (nenhum export pessoal versionado, `stats.json` publico sem historico individual)
- `tests/test_budget.py` (orcamento de bytes por pagina e `modulepreload`)
- `tests/test_publish.py` (site publico a partir da pasta privada)
- `tests/test_rss.py` e `tests/test_ingest.py` (feed RSS, acumulo e mescla com o export)
- `tests/test_matching.py` (ordem overrides > cache > RSS > busca, `overrides.csv`, `letterboxd-match`)
- `tests/test_workflows.py` (permissoes, tokens e decisoes dos workflows, conferidos no YAML)
- `tests/test_pin_actions.py` (script que fixa as GitHub Actions por SHA)
- `tests/e2e/` (navegador: Playwright + axe-core, ver abaixo)

Para rodar tudo:

```powershell
python -m pytest -v
```

### Testes de navegador (Playwright + axe-core)

Rodam as paginas de verdade num Chromium headless, contra um site gerado com dados sinteticos e
deterministicos (`tests/e2e/fixture_site.py`: 140 filmes, reassistidos, um dia de importacao em
massa, filmes sem TMDB e dois titulos hostis como `</script><img onerror=...>`). Nenhum dado
pessoal entra nesses testes.

```powershell
npm ci                                  # playwright + axe-core (devDependencies)
npx playwright install chromium         # so na primeira vez, fora do CI
npm run test:e2e
```

O que e conferido, no desktop e em 390x844:

- `pages.test.mjs`: nenhum erro ou aviso no console, nenhuma requisicao para fora do site
  (a TMDB e interceptada e servida com um PNG local), zero violacoes do axe-core (WCAG 2.0/2.1
  A e AA), CSP presente e sem `unsafe-inline` em `script-src`, titulo hostil sem executar,
  posteres com `width`/`height`/`alt` e ordem de Tab com foco visivel.
- `dashboard.test.mjs`: graficos com `<title>`/`<desc>` e tabela de dados, filtros por ano, nota e
  dia da semana (URL, `aria-pressed`, chips, recarregar a pagina), heatmap navegavel por teclado,
  dialogo do dia, sem rolagem horizontal em 360px.
- `public.test.mjs`: a versao publica (sem historico individual) passa na revisao de
  privacidade e as tres paginas funcionam so com os agregados.
- `wrapped.test.mjs`: navegacao por setas, Home/End, botões e índice de slides; ano, cor e nome; download
  do PNG 1080x1920; upload do export (CSV) sem rede; export invalido; mapa dentro da CSP.

O axe-core e injetado com `page.evaluate`, entao a CSP da pagina continua ligada durante o teste.
Para reaproveitar um site ja gerado: `E2E_SITE_DIR=build/e2e-site npm run test:e2e`. Para gerar o
site de teste sem rodar nada: `python -m tests.e2e.fixture_site build/e2e-site`.

### Desempenho: Lighthouse CI e orcamento de bytes

`lighthouserc.json` roda o Lighthouse (perfil movel, 3 execucoes por pagina) nas quatro paginas
do site de teste e falha se: desempenho < 0,9, acessibilidade ou boas praticas < 0,95,
LCP > 2,5 s, CLS > 0,1, TBT > 300 ms, qualquer erro no console, qualquer requisicao de terceiros,
ou se o peso transferido passar dos tetos por tipo (documento, script, CSS, fonte e total).

O CI mede duas versoes com os mesmos limites:

1. **a publica em escala real** (o alvo principal, porque e o que vai ao ar): `--films 1300` gera
   um historico sintetico de ~1230 filmes assistidos, ~3900 registros no diario ao longo de 8 anos
   e 45 paises, perto do historico real (1329 filmes);
2. **a local completa** (com o historico individual), na fixture de 140 filmes. Ela nao vai ao ar:
   com 1300 filmes o HTML dela passa de 700 KB porque embute o historico inteiro.

```powershell
python -m tests.e2e.fixture_site build/lighthouse-site --no-posters --public --films 1300
npx --yes @lhci/cli@0.16.1 autorun      # precisa de um Chrome; use CHROME_PATH se preciso
python -m tests.e2e.fixture_site build/lighthouse-local --no-posters
npx --yes @lhci/cli@0.16.1 autorun --collect.staticDistDir=build/lighthouse-local --upload.outputDir=lighthouse-reports/local
```

Os relatorios ficam em `lighthouse-reports/` (ignorado pelo git). No CI eles sao guardados como
artefato do job `lighthouse`. `tests/test_fixture_scale.py` garante que a fixture continua nessa
escala e passa na revisao de privacidade.

O orcamento estatico (`src/letterboxd/budget.py`) soma HTML, CSS, fontes pre-carregadas e o
grafo inteiro de modulos JS de cada pagina, sem navegador:

```powershell
letterboxd-budget docs                  # ou: python -m letterboxd.budget docs
```

Os tetos ficam em `BUDGETS` (cerca de 30% acima do medido); `tests/test_budget.py` falha se uma
pagina do site de teste passar deles. O HTML do dashboard e do Wrapped cresce com o historico,
porque o `stats.json` vai embutido: confira o comando acima depois de gerar o site real.

## Atualizacao automatica

O site publicado sai so do `publish.yml`, a partir do repositorio privado de dados (veja abaixo).
Ele publica quando o `letterboxd-data` pede (RSS novo, export novo, backfill), todo dia pelo
agendamento e quando rodado manualmente. A pasta `docs/` e so a saida da geracao local
(`letterboxd`), com o historico individual, e fica fora do repositorio (`.gitignore`).

O fluxo antigo (`pages.yml` publicando `docs/` da `main` e o `update_dashboard.yml` commitando
`docs/` toda segunda) foi removido depois do primeiro deploy por artefato, em 15/12/2026.

## Publicacao a partir do repositorio privado

O fluxo novo separa os dados do site: os CSVs do export ficam num repositorio **privado**
(`letterboxd-data`) e este repositorio publico so guarda codigo. O workflow
`.github/workflows/publish.yml` le o privado com um token somente leitura, gera a versao publica
do site e publica no Pages. Nenhum CSV, `profile.csv` ou `deleted/` chega ao site, ao log ou a
este repositorio.

Como funciona cada execucao:

1. checkout deste repositorio e do `letterboxd-data`, este com `sparse-checkout`: so
   `watched.csv`, `ratings.csv`, `diary.csv`, `tmdb_cache.csv` e `rss_entries.csv` sao baixados (o resto do export nem
   chega ao runner), e o token nao fica gravado no `.git` (`persist-credentials: false`);
2. `letterboxd-publish` copia esses quatro arquivos para uma pasta temporaria, gera o
   `stats.json`, o mapa (so com o cache da TMDB, sem chamar a API) e as paginas publicas em
   `build/site`, e roda a revisao de privacidade. O log tem so contagens e nomes de arquivo;
3. a copia dos dados e apagada do runner e `letterboxd-verify-public build/site` confere de novo;
4. so entao, e so se a publicacao estiver ligada, o site vai para o Pages.

### O que o site publico mostra (controle de divulgacao)

O risco num site pessoal nao e identificar alguem, e sim **reconstruir o diario** (qual filme, em
que dia, com que nota). Por isso o `stats.json` publico e montado por lista de permissao
(`src/letterboxd/disclosure.py`), e nao copiando o completo. A versao local nao muda.

- **Sem linhas por visualizacao.** Nem escondidas: `films`, `film_meta`, `heatmap` (contagem por
  dia), `monthly` e `rewatch_days` nao existem no publico.
- **k minimo = 3.** Contagem de 1 ou 2 nao e publicada: em decadas, generos e idiomas vai para
  "Outros"; em series (meses, dias da semana, notas, duracao) aparece como "—". Diretores so com 3+
  filmes; medias de grupo e do ano so com 3+ notas; anos com poucas visualizacoes nao viram filtro.
- **Supressao complementar.** Os totais sao publicos, entao uma unica celula escondida sairia por
  subtracao. Se uma linha (um ano) ou uma coluna (uma categoria ao longo dos anos, contra o total)
  tem so uma celula escondida, a menor visivel e escondida junto. Vale tambem para os totais de
  notas, filmes e reassistidos por ano. Os testes em `tests/test_disclosure.py` atacam o JSON
  publicado por diferenca e falham se alguma celula sair exata.
- **Heatmap por faixas.** Cada dia mostra "1–2", "3–5" ou "6+", nunca a contagem. Sem "dias com
  2+ filmes" (somado as faixas, fixaria dias da faixa "1–2").
- **Destaques sem data.** Primeiro e ultimo filme de cada ano so com titulo; mais longo e mais curto
  com a duracao; dia mais cheio so com 3+ filmes. O mapa mostra paises com 1 ou 2 filmes como
  "1–2", com a mesma cor e em ordem alfabetica.
- **Opt-in** (variable `LETTERBOXD_PUBLIC_OPTIN`, lista separada por virgula, padrao vazio):
  `nota_maxima` (titulos com 5 estrelas), `notas_vs_tmdb` (sua nota por titulo contra a TMDB) e
  `mapa_titulos` (titulos por pais no mapa). O que foi ligado fica registrado em
  `privacy.optin` no `stats.json`, e a revisao (`letterboxd-verify-public`) recusa essas listas sem
  o registro.

**Risco residual aceito:** a presenca por dia (em que dias houve filme) continua publica, e num mes
com poucos dias ativos a faixa do dia somada ao total do mes pode fixar a contagem daquele dia.
Nenhum dos dois diz *qual* filme foi visto. Os anos com filtro publico, os totais por ano e as
importacoes em massa (dias e quantidade de registros) tambem sao publicos.

**Filtro por ano.** O dashboard publico filtra so por ano (`?ano=2024`), com tudo pre-agregado por
ano no proprio `stats.json`: graficos de tempo, heatmap, decadas, generos, diretores, idiomas,
distribuicao das notas e duracao. Atores, paises, tempo de tela e as comparacoes com a TMDB
continuam sendo do historico completo, com aviso na secao. O Wrapped publico usa os mesmos
agregados.

### Configuracao (feita por voce, uma vez)

1. **Repositorio de dados.** Crie um repositorio **privado** (ex.: `letterboxd-data`) com os CSVs
   do export na raiz: `watched.csv` (obrigatorio), `diary.csv`, `ratings.csv` e, se tiver,
   `tmdb_cache.csv` (gerado pelo `letterboxd` local). Pode subir o export inteiro: so esses e o
   `rss_entries.csv` (veja "RSS" abaixo) sao lidos.
2. **Token somente leitura.** Em GitHub > Settings > Developer settings > Personal access tokens >
   Fine-grained tokens > Generate new token:
   - Repository access: **Only select repositories** > so o `letterboxd-data`;
   - Permissions > Repository permissions > **Contents: Read-only** (o GitHub adiciona
     Metadata: Read-only sozinho); nenhuma outra permissao;
   - uma data de expiracao (recomendado pelo GitHub; o token e revogado sozinho nesse dia, entao
     anote a data para trocar o secret antes).
3. **Neste repositorio**, em Settings > Secrets and variables > Actions:
   - aba *Secrets*: `LETTERBOXD_DATA_TOKEN` = o token do passo 2;
   - aba *Variables*: `LETTERBOXD_DATA_REPO` = `seu-usuario/letterboxd-data`.
4. **Cache da TMDB.** Sem ele o mapa e as secoes da TMDB sairiam vazios, entao a publicacao
   **falha** sem `tmdb_cache.csv` ou com menos de 90% dos filmes no cache (veja "Backfill" abaixo).
   Se voce tem o cache gerado pelo `letterboxd` local, suba-o para o `letterboxd-data`; senao,
   rode o backfill uma vez.
5. **Teste.** Em Actions > "publicar a partir dos dados privados" > Run workflow (com "Modo
   teste" marcado). O resumo do run mostra a cobertura do cache e quantos arquivos foram gerados;
   nada e publicado.
6. **Ligar.** Com o teste verde: Settings > Pages > Source = **GitHub Actions** e a variable
   `LETTERBOXD_PUBLISH_ENABLED` = `true`. A partir dai o `publish.yml` publica quando o
   repositorio privado pede (veja "Disparo da publicacao" abaixo), todo dia pelo agendamento e
   quando rodado manualmente sem o modo teste.

Para pausar a publicacao, apague a variable `LETTERBOXD_PUBLISH_ENABLED`: os runs voltam ao modo
teste e o site no ar fica como esta.

### Backfill: reconstruir o cache da TMDB

O workflow do RSS busca no maximo 300 filmes por execucao. Para montar (ou remontar) o cache
inteiro de uma vez, ha um segundo modelo, manual:

1. copie `deploy/letterboxd-data/backfill.yml` para `.github/workflows/backfill.yml` no
   `letterboxd-data` (usa os mesmos secrets e variables do `rss.yml`; o `TMDB_API_KEY` e
   obrigatorio aqui);
2. Actions > "reconstruir o cache da tmdb" > Run workflow.

O comando por tras e `letterboxd-match --data . --backfill`:

- sem teto de consultas e com no maximo 20 requisicoes por segundo (`--rate`); a TMDB documenta
  um limite "somewhere in the 40 requests per second range" e pede respeito ao 429, que e
  tratado com o `Retry-After` do servidor;
- grava o cache a cada 50 filmes (`--checkpoint-every`), trocando o arquivo de forma atomica.
  Se o run cair ou for cancelado, o progresso ate o ultimo checkpoint e commitado mesmo assim, e
  o proximo run continua dali (o que ja esta no cache nao e consultado de novo);
- chave recusada (401) para na primeira consulta; se todas as consultas de um bloco falharem
  (TMDB fora do ar), o run para sem gastar o resto;
- termina com a cobertura no resumo do run e falha se ela ficar abaixo de 90%
  (`--min-coverage`). Filme que a TMDB nao tem conta como coberto ("nao encontrado");
- ao terminar bem, pede a publicacao ao repositorio publico (com o `PUBLISH_DISPATCH_PAT`).

Com ~1.300 filmes sao ~2.600 requisicoes: poucos minutos. Localmente:
`letterboxd-match --data ..\letterboxd-data --backfill`.

A cobertura minima da publicacao e 90%. Para mudar, crie neste repositorio a variable
`LETTERBOXD_MIN_COVERAGE` (de 0 a 1); a publicacao sempre exige o `tmdb_cache.csv` e ao menos um
pais no mapa.

### Heartbeat: aviso de site desatualizado

`letterboxd-heartbeat --url https://luquitros.github.io/letterboxd/stats.json --max-age-days 3`
le o `stats.json` publicado (so https, sem seguir redirecionamento, ate 5 MB, sem cache do CDN) e
falha se `gerado_em` tiver mais de 3 dias, se o arquivo nao abrir ou se trouxer o historico
individual. O log tem so a data e o motivo.

Roda em dois lugares:

- **depois de cada deploy** (job `verify` do `publish.yml`): exige exatamente o `gerado_em` do
  build que acabou de subir (`--expect-date`), com algumas tentativas enquanto o CDN troca o
  arquivo;
- **todo dia, no repositorio privado** (modelo `deploy/letterboxd-data/heartbeat.yml`): primeiro
  pede uma publicacao ao repositorio publico (com o `PUBLISH_DISPATCH_PAT`), depois confere o site
  no ar. Fica no privado porque o GitHub desliga agendamentos de repositorio publico depois de 60
  dias sem atividade, e o deploy por artefato nao gera commits. Run falho vira e-mail do GitHub
  para voce. Copie o arquivo para `.github/workflows/heartbeat.yml` no `letterboxd-data`; ele usa
  as mesmas variables do `rss.yml` e nao precisa de nenhuma permissao no repositorio.

### Disparo da publicacao (repositorio privado > publico)

O GitHub desliga o agendamento de um repositorio publico depois de 60 dias sem atividade, e com
os dados fora daqui este repositorio pode ficar parado. Por isso quem avisa que ha dados novos e
o workflow do `letterboxd-data` (o mesmo do RSS, abaixo): depois de commitar novidade do feed, ou
quando voce envia um export novo (`watched.csv`, `diary.csv`, `ratings.csv` ou `overrides.csv`),
ele roda o `publish.yml` daqui com `dry_run=false`. O agendamento diario fica de reserva.

Para isso, um segundo token, separado do de leitura:

1. GitHub > Settings > Developer settings > Personal access tokens > Fine-grained tokens >
   Generate new token:
   - Repository access: **Only select repositories** > so **este** repositorio (o publico);
   - Permissions > Repository permissions > **Actions: Read and write**; nenhuma outra
     (sem Contents: o token so consegue pedir runs de workflow, nao le nem altera codigo);
   - uma data de expiracao;
2. no `letterboxd-data`, em Settings > Secrets and variables > Actions > Secrets:
   `PUBLISH_DISPATCH_PAT` = esse token;
3. se este repositorio nao for `luquitros/letterboxd`, crie tambem a variable
   `LETTERBOXD_CODE_REPO` no `letterboxd-data` com `dono/repositorio`.

Sem o secret, nada falha: o passo avisa no log e a publicacao fica para o agendamento diario.
Com `LETTERBOXD_PUBLISH_ENABLED` desligada aqui, o disparo so roda o modo teste (a decisao de
publicar e sempre deste repositorio).

### RSS: o que acontece entre um export e outro

O feed RSS publico do Letterboxd so traz as ~50 atividades mais recentes. Para nada se perder
entre exports, o proprio repositorio privado acumula o feed em `rss_entries.csv`:

1. copie `deploy/letterboxd-data/rss.yml` deste repositorio para
   `.github/workflows/rss.yml` no `letterboxd-data`;
2. no `letterboxd-data`, em Settings > Secrets and variables > Actions > Variables, crie
   `LETTERBOXD_USER` (seu usuario) e `LETTERBOXD_CODE_REF` (o SHA completo de um commit deste
   repositorio, para o workflow privado so rodar codigo que voce revisou; sem ela usa `main`);
3. em Settings > Actions > General > Workflow permissions do `letterboxd-data`, deixe
   "Read and write permissions" (o workflow so commita `rss_entries.csv` e `tmdb_cache.csv`, com
   o token do proprio repositorio);
4. opcional: o secret `TMDB_API_KEY` no `letterboxd-data`, para o cache da TMDB ser atualizado
   la (veja "Ligacao com a TMDB" abaixo).
5. opcional, recomendado: o secret `PUBLISH_DISPATCH_PAT`, para publicar assim que houver
   novidade (veja "Disparo da publicacao" acima).

A cada 6 horas o workflow le o feed e soma as entradas novas, sem duplicar (cada entrada do
diario tem um `guid` unico). So campos estruturados sao guardados: titulo, ano, data assistida,
data do registro, nota, reassistido e `tmdb:movieId`. O texto das reviews e descartado. Se o
feed falhar, o arquivo fica como estava.

Na publicacao, `letterboxd-publish` soma o RSS ao export (nas copias de trabalho):

- **o export manda ate a data dele**: entradas registradas antes do ultimo registro do
  `diary.csv` sao ignoradas, entao edicoes e exclusoes feitas no Letterboxd valem quando voce sobe
  um export novo;
- **depois disso, sem duplicar**: uma entrada so vira visualizacao nova se o diario nao tiver o
  mesmo filme na mesma data assistida. "Mesmo filme" e o mesmo `tmdb:movieId` quando os dois
  lados tem id (o do export vem do cache da TMDB); senao, nome + ano. Dois registros do mesmo
  filme no mesmo dia continuam dois;
- filmes novos entram no `watched.csv` e a nota mais recente atualiza o `ratings.csv`;
- se o acumulo comecou com o feed ja cheio e depois do fim do export, o log avisa que pode haver
  atividades faltando no intervalo (suba um export novo).

Limite conhecido: uma entrada apagada no Letterboxd depois do ultimo export continua no
acumulado ate o proximo export cobrir aquela data.

Localmente: `letterboxd-rss-sync --user seu_usuario --store ..\letterboxd-data\rss_entries.csv`.

### Ligacao com a TMDB (matching)

Cada filme e ligado a um filme da TMDB nesta ordem, do mais confiavel ao menos:

1. **`overrides.csv`** (correcao manual, na pasta de dados): sempre vence.

   ```csv
   Name,Year,TmdbId
   Cidade de Deus,2002,598
   Um curta que a TMDB nao tem,2019,ignore
   ```

   `TmdbId` numerico forca aquele filme (o id esta na URL `themoviedb.org/movie/<id>`); `ignore`
   marca como "nao encontrado" e nunca mais busca. Nome e ano sao os do export; maiusculas e
   espacos nao importam. Colunas extras (uma nota sua, por exemplo) sao ignoradas.
2. **cache** (`tmdb_cache.csv`): usado como esta, a menos que o RSS aponte outro id.
3. **id do RSS** (`tmdb:movieId`): e a ligacao feita pelo proprio Letterboxd, entao corrige um
   cache que discorde dela e busca os detalhes direto pelo id, sem procurar por titulo.
4. **busca por titulo com o ano conferido**: so aceita resultado lancado no ano do export ou um
   ano antes/depois, preferindo o ano exato. Sem resultado compativel, o filme fica como
   "nao encontrado" (antes ficava com o primeiro resultado, mesmo de outro ano). Entradas antigas
   do cache nao sao refeitas sozinhas: se algum filme estiver errado no mapa, corrija no
   `overrides.csv`.

Isso vale para o `letterboxd` local (que le `overrides.csv` e `rss_entries.csv` da pasta de dados)
e para `letterboxd-match --data <pasta>`, que so atualiza o `tmdb_cache.csv` daquela pasta,
inclusive para filmes que por enquanto so existem no RSS. O workflow do repositorio privado roda
esse comando quando o secret `TMDB_API_KEY` existe (no maximo 300 consultas por vez; o resto fica
para a proxima execucao); para o cache inteiro de uma vez, veja "Backfill" acima. A publicacao
continua sem chamar a TMDB: usa o cache.

Localmente, o mesmo comando gera o site publico a partir de qualquer pasta de dados:

```powershell
letterboxd-publish --data ..\letterboxd-data --out build\site
```

## Problemas comuns

- `TMDB_API_KEY nao configurada`
  Crie um arquivo `.env` na raiz com `TMDB_API_KEY=sua_chave_aqui`.

- `Arquivo nao encontrado: ...watched.csv`
  Exporte o `watched.csv` do Letterboxd e coloque-o em `data/`.

- `ratings.csv nao encontrado` / `diary.csv nao encontrado`
  Nao e erro. O projeto continua, apenas sem notas ou sem as datas reais de visualizacao.

- Paineis de generos/diretores aparecem vazios
  Rode `letterboxd` (execucao completa, com `TMDB_API_KEY`) ao menos uma vez para preencher o cache da TMDB.

- `Arquivo nao encontrado: ...stats.json` ao rodar `letterboxd-build-site`
  Execute `letterboxd-build-data` primeiro para gerar os artefatos antes da renderizacao.

- Publicacao falha com `tmdb_cache.csv ausente na pasta de dados`
  O repositorio de dados nao tem o cache da TMDB. Rode o backfill (secao "Backfill") ou suba o
  cache gerado pelo `letterboxd` local. Sem isso o mapa sairia vazio, por isso nada e publicado.

- Publicacao falha com `cobertura do cache da TMDB em X%, abaixo do minimo de 90%`
  Ha filmes sem cache (export novo grande, ou o `TMDB_API_KEY` sumiu do repositorio privado e o
  `rss.yml` parou de completar o cache: ele avisa no resumo do run). Rode o backfill de novo; ele
  so busca o que falta.

- `a TMDB recusou a chave (401)`
  O secret `TMDB_API_KEY` esta errado ou foi revogado. Use a "Chave da API" (v3), nao o token
  de leitura longo.

- `Rate limit atingido (429)` no log
  Normal em IP compartilhado: o comando espera o tempo que a TMDB pede e segue. Se a TMDB pedir
  mais de 60 s, o filme fica para a proxima execucao.

## Changelog

As mudancas principais do projeto ficam registradas em [CHANGELOG.md](CHANGELOG.md).

## Licenca

Distribuido sob a licenca MIT. Veja [LICENSE](LICENSE).

