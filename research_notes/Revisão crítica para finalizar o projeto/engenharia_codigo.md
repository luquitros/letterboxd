# Engenharia e qualidade do código (revisão crítica, 15/12/2026)

Escopo: `src/letterboxd/` (5.899 linhas Python), front-end em `src/letterboxd/static/` (~5.190 linhas JS), `tests/` (~6.400 linhas), `.github/workflows/*`, `deploy/letterboxd-data/*`, README/PROGRESS/CHANGELOG. Base: `main` em `7180b0d` (14/12/2026). Nada no repositório foi alterado. Os testes rodaram num venv em `/tmp/claude-0/s/228507995112/scratchpad/venv` com as versões fixadas em `requirements*.txt`, mas em Python 3.13.18, não no 3.12 do CI. Os artefatos gerados (`.coverage`, caches, `__pycache__`, egg-info) foram apagados depois.

Severidade: **crítico** bloqueia o 1.0 ou viola a política do próprio projeto; **importante** é erro real ou risco concreto; **nice-to-have** é limpeza. O esforço é uma estimativa em horas.

---

## 1. Resultado de testes, lint e tipos (o que roda hoje)

### Takeaway
A suíte está verde e o lint está limpo. A cobertura é alta (91%), mas não pega dois problemas reais: o comando de instalação dos workflows do repositório privado e a pasta `docs/` versionada, que a própria revisão de privacidade reprova.

### Cited Findings
- `pytest` com cobertura: **406 passed em 51,93 s**, 0 falhas, 0 skips; cobertura total **91%** (3.368 statements, 228 sem cobertura) — [saída de `python -m pytest -q --cov=letterboxd --cov-report=term-missing`]
- Módulos menos cobertos: `main.py` 40% (linhas 84-105, 116-134, 166-180 sem teste), `build_site.py` 70%, `build_data.py` 74%, `budget.py` 76%, `config.py` 79%, `pipeline.py` 83%. `bulk.py`, `bayes.py`, `csp.py` e `models.py` estão em 100% — [mesma saída]
- Testes de JS: `node --test tests/js/*.test.mjs` dá **73 pass, 0 fail** (Node 22.23.5) — [saída do comando]
- `ruff check src tests scripts`: "All checks passed!". Com regras extras (`B,S,BLE,PL,RUF`), 68 avisos, quase todos estilísticos: 26 de magic numbers (PLR2004), 10 de import fora do topo (PLC0415, para contornar import circular), 1 de `except Exception` (main.py:102). Nenhum aviso do bugbear (B) — [saída de `ruff check --select B,S,BLE,PL,RUF --statistics`]
- `ruff format --check`: **45 arquivos seriam reformatados**. O CI não roda formatação, então o estilo não é uniforme — [saída do comando; `ci.yml:58-59` só roda `ruff check`]
- `mypy` (config do pyproject): "Success: no issues found in 24 source files". A lista `files` deixa de fora `metrics.py`, `disclosure.py`, `verdicts.py` e `heartbeat.py`; rodados à parte, também passam. `mypy --strict` dá 1 erro (re-export implícito de `split_list`). Aviso de config: "unused section(s): module = ['pandas.*']" — [`pyproject.toml:94-119`; saídas do mypy]
- As afirmações do PROGRESS sobre testes ("pytest 406 passaram", "ruff, mypy sem erros") **conferem** com a execução — [PROGRESS.md:181,188]
- Os testes de navegador (Playwright + axe) e o Lighthouse CI **não rodaram** nesta revisão. PROGRESS registra 42 testes e2e verdes e Lighthouse verde em 12/12 — [PROGRESS.md:182-185]

### Inferences
- A suíte é sólida em unidades puras (bayes, bulk, csp, disclosure) e fraca nas bordas: CLIs (`main`, `build_*`) e a integração `ingest` → `stats` (ver bug na seção 3). (**nice-to-have**: 2-3 h para testar `main.run_pipeline` com TMDB falsa e `merge_rss` + `gerar_stats` juntos.)
- `test_workflows.py` (320 linhas, 25 testes) compara trechos literais do YAML, por exemplo `assert PUBLISH["jobs"]["deploy"]["if"] == "..."` (`tests/test_workflows.py:59`). Testes desse tipo quebram a cada edição sem ganho real. Ainda assim, **não conferem o comando `pip install` dos modelos**, onde está o bug crítico C1.
- Incluir os 4 módulos que faltam no mypy, ou trocar `files` por `packages = ["letterboxd"]`: **nice-to-have, 0,2 h**.

### Gaps
- Playwright/Lighthouse não foram executados aqui: seria preciso baixar o Chromium, o que não foi tentado. O resultado deles vem só do PROGRESS.
- O CI usa Python 3.12; esta execução foi em 3.13.18. Não vi diferença, mas não confirmei no 3.12.

---

## 2. CI/CD, segurança e falha de dependências externas

### Takeaway
O endurecimento das Actions é acima da média: SHA verificado na origem, `permissions: {}`, zizmor, gitleaks e PAT só de leitura com `sparse-checkout`. O caminho crítico do fluxo novo, porém, está quebrado: **os três workflows-modelo do repositório privado instalam o pacote com o nome errado, e o pip recusa a instalação**. Além disso, a pasta `docs/` versionada e publicada viola a política de divulgação que o próprio código impõe.

### Cited Findings
- **[CRÍTICO, C1] Nome de pacote errado nos modelos do repositório privado.** `rss.yml:64`, `backfill.yml:51` e `heartbeat.yml:64` (em `deploy/letterboxd-data/`) rodam `pip install "letterboxd @ git+https://github.com/${CODE_REPO}@${CODE_REF}"`, mas o pacote se chama `letterboxd-dashboard` (`pyproject.toml:6`). Reproduzido com um `git archive` do HEAD e pip 26.2.2: `Discarding file://...: Requested letterboxd-dashboard from file://... has inconsistent name: expected 'letterboxd', but metadata has 'letterboxd-dashboard'`, seguido de `ERROR: No matching distribution found for letterboxd (unavailable)` e exit 1. Com `letterboxd-dashboard @ file://...` a instalação funciona e os comandos `letterboxd-match`/`letterboxd-publish` aparecem — [saída dos dois `pip install` no scratchpad]
- No fallback, o pip procurou `letterboxd` no PyPI e encontrou um projeto alheio com esse nome (versões 0.1.0a5, 0.2.4, 0.2.6, 0.3.0). O erro só aparece porque o requisito com URL não casa. Qualquer correção que troque para `pip install letterboxd` sem URL instalaria código de terceiros com acesso aos dados privados — [mesma saída]
- O estado declarado é coerente com C1 ainda não ter aparecido: o cache não existe no privado ("1329 filmes, paises no mapa: 0, sem cache: 1329"), e copiar `backfill.yml` e rodar o backfill ainda são pendências manuais 1 e 2. Ou seja, o primeiro passo do caminho crítico falharia na instalação — [PROGRESS.md:16,192-195]
- **[CRÍTICO, C2] A `docs/` versionada (e, segundo o PROGRESS, no ar) reprova na revisão de privacidade.** `letterboxd-verify-public docs` acusa **13 problemas**: "contagem exata em 'heatmap'", "contagem exata em 'monthly'", "lista de 5 estrelas sem opt-in" (em `stats.json` e no JSON embutido das 4 páginas) e "pais com 1-2 filmes no mapa" em `mapa_cinema.html`. O `docs/stats.json` é de 2026-04-10, sem `schema_version`, com 383 dias exatos de heatmap e 20 títulos de nota 5 — [saída de `letterboxd-verify-public docs`; inspeção do JSON]
- O teste `tests/test_public_data.py` passa nessa mesma `docs/`, porque só procura export, e-mail e as chaves `films`/`film_meta`. Teste e verificador divergem — [`tests/test_public_data.py:13-30`; pytest verde]
- O conteúdo foi versionado em `aa15301` (24/06/2026) e continua no histórico. A etapa D planejada (`git rm -r --cached docs`) não remove nada do histórico — [`git log -- docs/stats.json`; PROGRESS.md:63-66]
- Site no ar: "Fluxo antigo (Pages 'deploy from branch', `docs/`). `stats.json` de **2026-04-10**"; heartbeat contra o site real: "site desatualizado ... ha 245 dias" — [PROGRESS.md:14,95-96]
- Pinagem das Actions: todas fixadas por SHA com a versão em comentário; `pin_actions.py --check` e `--verify` e o `zizmor` bloqueiam o CI — [`ci.yml:75-89`]
- Segredos: `LETTERBOXD_DATA_TOKEN` só aparece no checkout privado, com `persist-credentials: false`, `fetch-depth: 1` e `sparse-checkout` de 5 arquivos; `HAS_TOKEN` só expõe se o secret existe; a cópia é apagada com `if: always()` — [`publish.yml:55-59,86-101,132-134`]
- Ordem dos passos: os dados privados chegam ao disco (`publish.yml:86`) **antes** de `pip install -r requirements.txt -e .` (`publish.yml:110-112`). Scripts de build de dependências rodariam com os CSVs no runner. Não há `--require-hashes` — [publish.yml]
- Os modelos do privado instalam o código sem as versões fixadas (`pyproject.toml:15-20` usa `>=`), enquanto o CI público usa `requirements.txt` fixado. O backfill, que escreve o cache, roda com outro pandas. Sem a variável, `LETTERBOXD_CODE_REF` cai em `'main'` — [`backfill.yml:49-51`; `rss.yml:13-15,62-64`]
- TMDB fora do ar: `_get` tenta 3 vezes; 429 respeita `Retry-After` (teto de 60 s); 401 vira `TMDBAuthError`; o backfill aborta se um bloco inteiro de 5 ou mais consultas falhar. **Qualquer outro 4xx (400, 422) vira `TMDBTemporaryError`** e volta a ser consultado em toda execução — [`tmdb.py:84-113`; `matching.py:192-196`]
- TMDB ou repositório privado indisponível na hora de publicar: `letterboxd-publish` não chama a TMDB; sem cache ou com cobertura abaixo de 90%, falha e apaga a saída (`publish.py:61-76,167-173`). Sem a variável ou o token, o job sai como "configured=false" sem erro (`publish.yml:61-66`). Se o checkout privado falhar (token vencido), o job falha e nada é publicado. Em todos os casos o site antigo continua no ar e o heartbeat do privado avisa — [publish.yml; heartbeat.yml:8-12]
- `verify` compara só a **data** (`--expect-date`, `gerado_em` = `date.today()`). Com o RSS a cada 6 h, o cron diário e o disparo do heartbeat, vários deploys caem no mesmo dia, e o `verify` pode passar lendo o deploy anterior do mesmo dia — [`publish.yml:210-220`; `stats.py:432`; `heartbeat.py:95-96`]
- Disparo triplo da publicação: `rss.yml` (a cada 6 h, quando há novidade), `publish.yml` (cron diário 09:17) e `heartbeat.yml` (dispatch diário). O PROGRESS justifica pela desativação de agendamentos após 60 dias — [`publish.yml:19-22`; `heartbeat.yml:38-53`; PROGRESS.md:31]
- `update_dashboard.yml` continua com cron semanal e só o job `atualizar` é condicionado a `LETTERBOXD_PUBLISH_ENABLED`; `secret-scan` e `testes` rodam toda segunda mesmo com o fluxo novo ligado — [`update_dashboard.yml:9-10,58-63`]
- CSP via `<meta>`, com hash de cada script e `<style>` inline, `default-src 'none'`, `object-src 'none'` e `base-uri 'none'`. O que sobra liberado (`style-src-attr 'unsafe-inline'`, `img-src https://image.tmdb.org data: blob:`) está documentado. Sem pendências — [`csp.py:1-57`]
- Termos da TMDB, seção 1.C: proibido "Cache, for longer than 6 months, any information obtained through or from TMDB". O TTL padrão é 0, ou seja, nunca expira (`config.py:71`); entradas sem `FetchedAt` nunca expiram (`cache.py:38`); `publish.py:111` carrega o cache sem TTL; o refresh de 6 meses está pendente ("o refresh de 6 meses e o item 6") — [TMDB API Terms](https://www.themoviedb.org/api-terms-of-use); PROGRESS.md:53

### Inferences
- **C1, correção (0,5 h)**: trocar para `letterboxd-dashboard @ git+...` nos 3 modelos e adicionar em `test_workflows.py` uma asserção de que o nome no `pip install` é igual a `project.name` do pyproject. Sem isso, nenhuma pendência manual do PROGRESS (backfill, dry run, ligar a publicação) avança. Melhor ainda: instalar com `-c` apontando para o `requirements.txt` do mesmo `CODE_REF`, para fixar as versões (mais 0,5 h).
- **C2, correção (1-2 h de execução, depois do C1 e do backfill)**: concluir as etapas C e D (Pages Source = Actions, `LETTERBOXD_PUBLISH_ENABLED=true`, remover `docs/`, `pages.yml` e `update_dashboard.yml`). Reescrever o histórico (`git filter-repo` + force-push, 1-2 h) é decisão do dono: os dados já ficaram públicos por meses e forks ou caches podem ter cópias. Enquanto a etapa D não sai, deixar o `test_public_data` chamar `check_public_dir` em `docs/` faria o CI refletir a política real (0,5 h).
- **TTL da TMDB (importante, 2-3 h)**: em `letterboxd-match`, refazer a cada execução, dentro do `--limit`, as N entradas com `FetchedAt` mais antigo que ~150 dias, e tratar `FetchedAt` vazio como vencido. Hoje o projeto descumpre os Termos assim que o cache fizer 6 meses (o backfill ainda nem rodou, então o prazo começa a contar quando rodar).
- **nice-to-have**: inverter a ordem no `publish.yml` (instalar dependências antes do checkout privado; 0,1 h); colocar um `build_id` (`GITHUB_RUN_ID` ou hash do conteúdo) no `stats.json` e conferir no `verify` (1 h); tratar 4xx não recuperáveis como "não encontrado" (0,3 h); tirar o cron do `update_dashboard.yml`, que sai de qualquer jeito na etapa D.

### Gaps
- Não verifiquei qual versão do pip vem no `setup-python` 3.12 do runner. A recusa por "inconsistent name" foi reproduzida com pip 26.2.2. Não consegui abrir a documentação do pip (host `pip.pypa.io` bloqueado pela rede da sessão).
- Não acessei o repositório privado nem os logs de runs do GitHub, então não sei se `rss.yml` já foi copiado e falhou por C1.

---

## 3. Corretude: datas, reassistidos, importação em massa, bayes, matching, RSS

### Takeaway
A lógica está bem pensada e bem testada isoladamente. Achei um bug reproduzível na junção RSS → stats, uma métrica de "nota por ano" com a data errada que alimenta um veredicto e o Wrapped, e duas definições diferentes de "mesmo filme".

### Cited Findings
- **[IMPORTANTE, baixo impacto] RSS + stats perdem visualizações repetidas no mesmo dia.** `ingest.py:10-11` promete que "dois registros do mesmo filme no mesmo dia continuam dois". As linhas vindas do RSS entram no diário com `"Letterboxd URI": ""` (`ingest.py:147`), e `stats._load_diary` faz `diary.drop_duplicates()` (`stats.py:246`), o que junta as duas. Reprodução: duas entradas RSS (guids diferentes, mesmo filme, 2026-02-01) dão `ingest new_viewings: 2`, mas `stats viewings: 2 heatmap 2026-02-01: 1` (1 antiga + 1 nova) — [script `exp_dup.py` no scratchpad]
- **[IMPORTANTE] "Nota média por ano" usa a data da nota, não a data em que o filme foi visto.** `stats.py:187` faz `ratings_df["year"] = ratings_df["Date"].dt.year` com o `Date` do `ratings.csv`, que é quando a nota foi dada ou alterada. Esse valor alimenta `media_por_ano` (`stats.py:203`), o veredicto "Você ficou mais generoso/exigente" (`verdicts.py:80-95`), o gráfico do dashboard (`dashboard.js:818`) e o Wrapped (`wrapped/model.js:96`). Os dias de importação em massa não são excluídos dessas notas. Já `high_ratings_by_year` usa a data assistida (`metrics.py:135-150`), então o site tem duas definições de "por ano"
- O veredicto de tendência só exige n ≥ 10 e delta ≥ 0,3 (`verdicts.py:84-90`). O CHANGELOG fala em "intervalo de confianca que exclui zero", o que vale para outras regras, mas não para essa — [CHANGELOG.md, seção Added; verdicts.py]
- **Duas normalizações de chave de filme**: `insights.normalize_key` só faz `strip()` e diferencia maiúsculas (`insights.py:111-113`), usada em cache, ratings e stats; `ingest.norm` faz NFKC, casefold e colapso de espaços (`ingest.py:51-52`), usada em ingest, matching e overrides. Hoje funciona porque `merge_rss` reaproveita o nome original do `watched.csv` (`ingest.py:94-96,130-131`) e `films_to_match` mantém o primeiro nome visto (`matching.py:113-122`)
- RSS com `film_year` inválido vira `""` (`rss.py`, `_parse_item`), e a chave `(norm(title), "")` (`ingest.py:119`) não casa com o `watched.csv`. Sem `tmdb_id`, o filme é duplicado como "filme novo"
- Exclusões e edições feitas no Letterboxd depois da data do último export continuam no `rss_entries.csv` (o merge é por guid e só acrescenta, `rss.py:421-433`) até subir um export novo. O comportamento está documentado; o efeito é baixo
- Fuso: `pubDate` vira data em GMT (`rss.py` `_published`) e é comparado com `Date` do diário em hora local (`ingest.py:116`). Como a deduplicação usa `watched_date`, o efeito se limita a entradas sem `watchedDate`
- Importação em massa: limite **> 8 registros/dia** (`bulk.py:29`), fator 3 × p95 e duração como evidência. A mesma regra está duplicada em JS (`static/js/lib/bulk.js:7-9,45-47`), com o aviso "mantenha as duas em sincronia" (`bulk.py:14-16`), sem nenhum teste de paridade entre Python e JS. Os dois lados têm 100% de cobertura isolada
- Bayes: `bayesian_average` cobre count ≤ 0, NaN, C ausente e m ≤ 0 (`bayes.py:28-46`; 100% de cobertura). `bayesian_from_ratings` não é usado (vulture)
- Matching TMDB: ordem override > cache > id do RSS > busca com ano ±1. Sem ano compatível, devolve `None` em vez do primeiro resultado (`tmdb.py:195-215`; `matching.py:84-110`). Sem ano, fica com o 1º resultado, um risco aceito
- Limitação de taxa dupla no fluxo local: `pipeline.py:21,226` dorme 0,25 s depois de cada consulta, além do `RATE_LIMITER` de 20 req/s (`tmdb.py:37-55`). O `letterboxd` local fica preso em cerca de 4 filmes/s; o backfill neutraliza o sleep (`matching.py:175`)
- Reassistidos: `rewatches = sum(rewatch_days)` conta também os dias de importação suspeita (`stats.py:385-386`), enquanto as métricas por filme usam `clean_log` (`stats.py:428`)

### Inferences
- Correção do bug de duplicatas (0,5 h + teste): gravar `"Letterboxd URI": f"rss:{entry.guid}"` nas linhas do RSS (`ingest.py:134,147,155`), o que torna as linhas distintas e rastreáveis.
- Calcular `media_por_ano` a partir do `film_log` limpo, por data assistida, como já faz `high_ratings_by_year`, e exigir IC no veredicto de tendência: **importante, 1-2 h** (mexe em Python, JS e testes, porque o schema muda).
- Unificar a chave de filme numa função só, em `models.py`: **nice-to-have, 2 h**. É risco de manutenção, não bug confirmado.
- Teste de paridade bulk Python/JS com uma fixture JSON compartilhada: **nice-to-have, 1 h**.
- Tirar o `sleep_fn(TMDB_RATE_LIMIT_SECONDS)` do pipeline: **nice-to-have, 0,2 h**.

### Gaps
- Não testei com um export real; a pergunta antiga, se importações preenchem `Date` ou `Watched Date`, continua sem verificação aqui.
- Não medi o efeito prático do item da nota por ano nos dados do dono (dados privados inacessíveis).

---

## 4. Arquitetura e manutenção (o que cortar para chegar ao 1.0)

### Takeaway
A divisão em módulos é coerente e os módulos são pequenos (o maior tem 552 linhas). O problema é estrutural: há **três caminhos para gerar o site**, que divergem, e uma camada de privacidade, CI e verificação desproporcional para um projeto pessoal. Para o 1.0: corrigir C1, cortar o fluxo antigo e congelar funcionalidades.

### Cited Findings
- Três caminhos de geração: (a) `letterboxd` local: TMDB ao vivo → `data/` → `docs/` (`pipeline.generate_data_artifacts`, `pipeline.py:271-339`); (b) fluxo antigo: `update_dashboard.yml` + `pages.yml` sobre a `docs/` versionada; (c) `letterboxd-publish` a partir do privado, só com cache (`publish.py:133-189`)
- O caminho local **não junta o RSS** às estatísticas (`generate_stats_artifact`, `pipeline.py:253-268`, não chama `merge_rss`) e faz o mapa a partir das consultas da execução. O publicado faz o mapa só do cache e junta o RSS (`publish.py:151,166`). Local e publicado mostram números diferentes para os mesmos dados
- Grafo de imports: `pipeline → matching` e `matching → pipeline` (import tardio dentro da função, `matching.py:146-150`); `privacy → disclosure` também tardio (`privacy.py`, `public_stats`); `site_renderer` depende de `budget.module_graph`, uma ferramenta de orçamento (`site_renderer.py:8`) — [grep dos imports]
- `__init__.py` faz `from .main import main`, então qualquer CLI (`letterboxd-heartbeat`, `-rss-sync`, `-verify-public`) importa pandas e o pipeline e roda `load_config()`, que lê o `.env` no import (`config.py:89`). Medido: `import letterboxd.rss` leva ~0,45 s, quase tudo em `letterboxd.main`; `import letterboxd.heartbeat` carrega `pandas` e `letterboxd.config` — [saída de `python -X importtime`]
- Código morto (vulture, confirmado com grep): aliases `DATA_DIR`, `CSV_PATH`, `CACHE_PATH`, `OUTPUT_HTML`, `STATS_JSON`, `RATINGS_PATH`, `DIARY_PATH` (`config.py:90-98`, 0 usos); `tmdb.buscar_paises` (`tmdb.py:189`, só usado em `tests/test_tmdb.py:57`); `pipeline.normalize_year` (`pipeline.py:87`); `bayes.bayesian_from_ratings`; `disclosure.heat_label` (`disclosure.py:550`); `verdicts.MONTHS_LONG`; `mapa.MAP_COLORS`; `BulkReport.suspected_isos` — [saída do `vulture --min-confidence 60`]
- Inconsistência nos CLIs: `build_data.main` não trata `TMDBAuthError` (`build_data.py`, bloco `except` só com `KeyboardInterrupt`, `FileNotFoundError` e `ValueError`), enquanto `main.main` trata (`main.py:178-180`). Uma chave errada mostra traceback no `letterboxd-build-data`
- Lógica duplicada entre Python e JS: detecção de importação em massa (bulk.py/bulk.js), agregados públicos (`disclosure.py` 552 linhas / `static/js/lib/public.js` 167 linhas) e estatísticas (`lib/stats.js`). `dashboard.js` sozinho tem 1.242 linhas — [wc]
- Peso do aparato de verificação, para 1 usuário: `disclosure.py` (552 linhas, k = 3, supressão complementar, testes adversariais), `privacy.py` (279), `heartbeat.py` (137), `budget.py` (130), `scripts/pin_actions.py`, zizmor, gitleaks em 2 workflows, Lighthouse rodando 2 vezes por CI (público com 1.300 filmes e local com 140), e2e, `test_workflows.py` (320 linhas) — [wc; ci.yml:128-182]
- Cadência: 34 dos 35 commits são de 05-14/12/2026 — [`git log --format=%ad`]
- Divergências entre documentação e código:
  - README.md:62 e CHANGELOG.md:106 dizem "dias com 20 ou mais registros"; o código usa **> 8** (`bulk.py:29`).
  - README.md:449 fala em "copia esses quatro arquivos", mas `PRIVATE_ALLOWLIST` tem 5, com o `rss_entries.csv` (`publish.py:50`).
  - README.md:195 lista `lib/` sem `bulk.js`, `filters.js`, `public.js`, `plots.js` e `timeline.js`.
  - `pyproject.toml:7,23` continua em `version = "0.2.0"` e "4 - Beta", com um `[Unreleased]` enorme no CHANGELOG.
  - O README chama o mypy de "modulos principais", mas 4 módulos novos ficam de fora (`pyproject.toml:94-118`).
- Pendências declaradas e ainda abertas: etapas C e D, itens 6-9 e 14-17/19 do roteiro (PROGRESS.md:58-66,216). Do relatório antigo (`e839e31`), continuam abertos na parte de engenharia: `tsc --noEmit`/`checkJs` no CI, `manifest.webmanifest`, testes de screenshot no Playwright e migração para `uv.lock`. Busca no repositório: nenhum `webmanifest`, `typescript`/`tsc` ou `toHaveScreenshot` — [grep]

### Inferences
- **Mínimo para chamar de 1.0 (estimativa de 8-12 h do dono)**:
  1. C1 (0,5 h);
  2. backfill no privado e dry run verde (pendências 1-2; 1-2 h, a maior parte espera);
  3. ligar a publicação e conferir o heartbeat (pendência 3; 0,5 h);
  4. etapa D, removendo `docs/`, `pages.yml`, `update_dashboard.yml` e os 3 testes que os leem (1-2 h);
  5. refresh do cache dentro de 6 meses (2-3 h);
  6. bug das duplicatas do RSS (0,5 h);
  7. acertar README/CHANGELOG, subir para `1.0.0` e criar a tag (1 h).

  Itens 6-9 e 14-19 do roteiro, `tsc`, manifest e screenshots ficam para depois do 1.0.
- **Cortes recomendados para terminar no prazo**:
  - não adicionar funcionalidades;
  - não reescrever `disclosure.py` (funciona e tem teste; o risco está em mexer);
  - rodar o Lighthouse só na versão pública, tirando a 2ª execução de `ci.yml:165-174` (0,2 h);
  - na etapa D, simplificar `test_workflows.py` para o essencial (permissões, `persist-credentials`, nome do pacote), sem comparar literais;
  - escolher entre o cron do `publish.yml` e o dispatch do heartbeat (manter os dois é redundante, mas barato).
- **Limpezas baratas (nice-to-have, ~2 h no total)**:
  - `__init__.py` sem importar `main` (0,2 h; deixa os CLIs leves e sem ler `.env` no import);
  - apagar o código morto listado (0,5 h);
  - `TMDBAuthError` no `build_data` (0,1 h);
  - fazer o `letterboxd` local usar `merge_rss` para bater com o publicado (1 h). Alternativa: documentar que o local é só para depuração.
- O caminho local (a) com TMDB ao vivo é o terceiro fluxo a manter. Se o dono só usa o site publicado, reduzir o `letterboxd` local a "gerar a partir de uma pasta de dados", reaproveitando `build_public_site` sem `public=True`, elimina a maior parte de `pipeline.py` e `main.py` (2-4 h). Isso fica depois do 1.0.

### Gaps
- Não avaliei a qualidade interna do JS (`dashboard.js`, wrapped/*) além do tamanho e dos testes; não rodei `tsc --checkJs`.
- Não consultei a documentação do GitHub para a regra dos 60 dias de agendamento; uso a confirmação registrada no PROGRESS.md:31.
