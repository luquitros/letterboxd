# PROGRESS

Acompanhamento da reta final ate a versao 1.0. Roadmap: relatorio "Melhorias para o dashboard
Letterboxd 2" (10/12/2026). Este arquivo e atualizado a cada etapa e serve de ponto de partida
para a proxima sessao.

## Estado verificado em 10/12/2026

| Area | Estado real | Evidencia |
|---|---|---|
| `main` | `a984ead`, merge do PR #9 (partes 1-5 da arquitetura privada) | `git log origin/main` |
| PRs abertos | #6 playwright 1.65, #7 actions (8 bumps), #8 python (17 bumps), todos do Dependabot, CI verde | API do GitHub |
| Branches extras | `atualizacao` (ja contida na `main`), `backup/arquitetura-tentativa-1` (so local) | `git branch -a` |
| Site no ar | Fluxo antigo (Pages "deploy from branch", `docs/`). `stats.json` de **2026-04-10**, 1301 filmes, schema antigo, sem dados da TMDB, fontes do Google | Playwright no site publicado |
| `publish.yml` | Configurado (le o repositorio privado), mas em **modo teste**: `LETTERBOXD_PUBLISH_ENABLED` nao existe | run agendado de 10/12 00:10 |
| Cache TMDB no privado | **Ausente**: "1329 filmes, paises no mapa: 0, sem cache: 1329" | log do mesmo run |
| Actions | Tags moveis (`@v4`...), `pin_actions.py` nunca aplicado; runner avisa "Node.js 20 is deprecated ... forced to run on Node.js 24" para `checkout@v4` e `setup-python@v5` | log do run; `ci.yml:75-79` |
| Atribuicao TMDB | Nenhuma no site | Playwright + codigo |
| Heartbeat | `stats.json` ja tem `gerado_em`; nada confere idade do site | `stats.py:100` |
| Lighthouse | Fixture de 140 filmes, sem posteres; `@lhci/cli@0.16.1` ja usa Lighthouse 13.6 e nenhuma assercao usa auditoria removida no LH 13 | `ci.yml:147`, `lighthouserc.json` |

## Fontes oficiais confirmadas (antes marcadas "so snippet")

- TMDB API Terms: proibe "Cache, for longer than 6 months"; atribuicao com logo menos proeminente
  que a marca do site e o aviso "This [website] uses TMDB and the TMDB APIs but is not endorsed,
  certified, or otherwise approved by TMDB." (www.themoviedb.org/api-terms-of-use)
- TMDB FAQ: atribuicao numa secao "About"/"Credits", com um dos logos aprovados
  (developer.themoviedb.org/docs/faq; logos em www.themoviedb.org/about/logos-attribution)
- TMDB Rate Limiting: limite "somewhere in the 40 requests per second range", respeitar o 429
- TMDB `/movie/changes`: ate 14 dias por consulta, 100 itens por pagina
- GitHub Docs: em repositorio publico, workflows agendados sao desativados apos 60 dias sem
  atividade; Dependabot aplica cooldown padrao de 3 dias quando `default-days` nao e definido
- Lighthouse 13: exige Node 22.19+; removeu `first-meaningful-paint`, `font-size`, `uses-rel-preload` etc.
- Versoes atuais (tags oficiais via `git ls-remote`): checkout v7, setup-python v7, setup-node v7,
  upload-artifact v7, configure-pages v6, deploy-pages v5, upload-pages-artifact v5, gitleaks-action v3,
  todas em node24
- Nao confirmado (github.blog redireciona para host bloqueado): data da politica "exigir SHA"

## Plano executivo (fase urgente, itens 1-5)

Dependencias: A, B, E e F nao dependem de nada. C depende de A e de configuracao sua. D so depois
de C estar publicando.

- [x] **A. Dados da TMDB (item 1)** - 11/12
  - [x] causa do "1329 filmes, 0 paises": o `letterboxd-data` nao tem `tmdb_cache.csv` e o
        `publish` monta o mapa so do cache, avisando sem falhar. Descartado um 4o fator: as
        chaves do cache e da publicacao batem (watched lido como texto; teste com ano vazio e
        espacos)
  - [x] `tmdb.py`: limitador de taxa global (20 req/s), `Retry-After` no 429 (teto 60 s), 401 =
        `TMDBAuthError` (para na hora), 5xx repetido
  - [x] `letterboxd-match --backfill`: sem teto, checkpoint atomico a cada 50, retomada, SIGTERM
        preserva o ultimo checkpoint, aborta se um bloco inteiro falhar, cobertura no resumo
  - [x] `FetchedAt` ja existia no cache (nada a fazer; o refresh de 6 meses e o item 6)
  - [x] `letterboxd-publish` falha sem cache, com cobertura < 90% (`LETTERBOXD_MIN_COVERAGE`) ou
        com mapa vazio; apaga a saida e escreve o motivo no resumo do run
  - [x] modelo `deploy/letterboxd-data/backfill.yml`; aviso visivel no `rss.yml` sem chave
  - [x] README ("Backfill", "Problemas comuns") e CHANGELOG
- [x] **C. Publicacao so por artefato (item 2)** - 15/12
  - [x] fluxo novo validado ate onde depende so do codigo (ver Evidencias)
  - [x] backfill no `letterboxd-data` (run 49609383150): 1329 filmes, cobertura 100%, 29 sem
        ligacao na TMDB (a maioria series; ver `overrides.csv`)
  - [x] dry run real verde (run 49612031269): 51 paises no mapa, revisao de privacidade ok
  - [x] Pages Source = GitHub Actions e `LETTERBOXD_PUBLISH_ENABLED=true`
  - [x] primeiro deploy real (run 49613316116) conferido no Chromium, desktop e celular:
        `gerado_em` 15/12, sem `nota_maxima`, atribuicao da TMDB, fontes locais, tags OG,
        `letterboxd-verify-public` sem achados, nenhum erro no console
- [x] **D. Remover o fluxo antigo (item 2)** - 15/12: `pages.yml` e `update_dashboard.yml`
      apagados, `docs/` fora do repositorio (`git rm -r --cached` e `.gitignore`), testes trocados
      (so o `publish.yml` publica no Pages; `docs/` nao pode voltar a ser versionado). A geracao
      local continua em `docs/`. O conteudo antigo de `docs/` continua no historico do git
- [x] **B. Atribuicao a TMDB (item 4)** - 11/12
  - [x] logo oficial `blue_short` baixado de themoviedb.org sem alteracao, servido local
        (`static/vendor/tmdb-logo.svg` + `TMDB-ATTRIBUTION.txt`); aviso exato dos Termos na secao
        "Creditos" de `index`, `dashboard` e `wrapped_generator` (nao no `mapa.html`, que fica no
        iframe); logo 120x16, menor que a marca do site
  - [x] 6 testes de navegador (3 paginas x desktop/celular); capturas conferidas nos dois tamanhos
- [x] **E. Actions (item 3)** - 11/12
  - [x] todas as Actions nas versoes atuais, fixadas por SHA de **tag da origem**
        (`pin_actions.py`: resolve por `git ls-remote --tags`, `--check` offline, `--verify` contra
        "impostor commit", dono confiavel, comentario com a versao); inputs usados conferidos nas
        `action.yml` novas (nenhum removido); cobre workflows e modelos do `letterboxd-data`
  - [x] CI sem `continue-on-error`: `--check`, `--verify` e `zizmor` bloqueiam
  - [x] zizmor 1.33.1 fixado em `requirements-dev.txt`; offline: "No findings" (2 ignorados e 10
        suprimidos, todos comentados nos arquivos que saem na etapa D)
  - [x] `dependabot.yml`: `cooldown: default-days: 7` em Actions, pip e npm
  - [x] `actions.lock` (oficial, `gh actions-lock`): documentado como passo opcional seu; nao
        gerado aqui porque depende da conta
  - [x] PRs do Dependabot, conferidos: **#7** (8 Actions) fica substituido pelas versoes ja
        fixadas por SHA aqui, **recomendo fechar**; **#8** (17 pacotes Python): em venv limpo com
        as versoes do PR, `pytest` 353 passam, `ruff` e `mypy` limpos, **pode dar merge** (vai
        conflitar em `requirements-dev.txt` por causa do `zizmor`; o Dependabot refaz sozinho);
        **#6** (playwright 1.63.0 para 1.65.2): CI do PR verde (o CI instala o Chromium certo), mas
        a 1.65.2 pede o Chromium rev 1255 e este container tem o 1243, entao nao da para rodar
        local aqui; **pode dar merge**
- [x] **F. Heartbeat e Lighthouse (item 5)** - 11/12
  - [x] `letterboxd-heartbeat` (`src/letterboxd/heartbeat.py`): le o `stats.json` publicado (so
        https, sem redirecionamento, ate 5 MB, sem cache do CDN) e falha com `gerado_em` velho,
        arquivo invalido ou historico individual no ar; log so com data e motivo
  - [x] contra o site real: "site desatualizado: gerado em 2026-04-10, ha 245 dias" (exit 1),
        o que confirma o estado levantado em 10/12
  - [x] `publish.yml`: job `verify` depois do deploy, exige o `gerado_em` do build
        (`--expect-date`), 6 tentativas de 30 s por causa do CDN; sem secrets, so `contents: read`
  - [x] modelo `deploy/letterboxd-data/heartbeat.yml` (privado, diario, `permissions: {}`, sem
        checkout): pede uma publicacao e depois confere o site. Fica no privado porque o
        agendamento do repositorio publico e desligado apos 60 dias sem atividade
  - [x] fixture em escala real: `fixture_site --films 1300` (1229 filmes assistidos, 3930
        registros, 8 anos, 45 paises); a fixture de 140 filmes dos testes de navegador nao mudou
  - [x] Lighthouse CI mede a versao publica em escala real (alvo principal) e a local de 140
        filmes, com os mesmos limites; `lighthouserc.json` sem nenhum limite afrouxado
  - [x] bug achado pela fixture: "Turkey" (nome da TMDB) nao virava ISO; corrigido em `mapa.py`
  - [x] bug achado pelo Lighthouse em escala: o Wrapped publico mostrava "Estes dados vieram de
        uma versao antiga do painel... rode letterboxd-build-data" (a falta do historico ali e
        proposital). Era tambem o elemento de LCP: 2576 ms, acima do teto de 2500. Corrigido
        (`public: true` do stats.json desliga o aviso); LCP do Wrapped publico: **1058 ms**.
        Resolve a "margem apertada no Wrapped" (2,42 s) listada antes. Teste de navegador novo
        falha sem a correcao e passa com ela
- [x] **Item 18 (PATs)** - 11/12: mantidos os 2 PATs fine-grained (leitura de 1 repo; Actions
      r/w so no publico) com expiracao de ~90 dias e uso so no passo que precisa. GitHub App
      descartado (troca tokens com expiracao por chave privada que nao expira, para 1 usuario).
      Docs oficiais confirmam expiracao e revogacao; nao confirmam aviso por e-mail (removido)

## Evidencias

- Dry run real no GitHub (run 48644603384, branch `claude/project-update-new-features-iw3un6`,
  `dry_run=true`): falhou em "gerar o site publico" com "tmdb_cache.csv ausente na pasta de
  dados"; "apagar a copia dos dados privados" rodou; job `publicar` pulado. Antes, o mesmo
  cenario passava verde com 0 paises
- Ponta a ponta local, HTTP real contra uma TMDB falsa (429 com Retry-After a cada 97
  requisicoes, 503 a cada 151), 1329 filmes sinteticos + RSS:
  1. publicacao sem cache: exit 1, nenhuma pasta gerada
  2. chave errada: 1 requisicao, "recusou a chave (401)", exit 1
  3. backfill interrompido com SIGTERM aos 20 s: exit 130, 250 filmes salvos (5 checkpoints)
  4. retomada: so os 1081 restantes, 23 respostas 429 tratadas, 0 falhas, cobertura 100%, 81 s
     a 40 req/s
  5. publicacao: exit 0, 5 paises, `letterboxd-verify-public` ok
  6. cache cortado para 80%: exit 1, "cobertura ... 79.9% (1064 de 1331 filmes), abaixo do
     minimo de 90%", nenhuma pasta gerada; o resumo do run tem so contagens

## Testes executados (11/12, depois do item 5)

| Verificacao | Resultado |
|---|---|
| `pytest` | 378 passaram (21 do heartbeat, 1 da fixture em escala, 3 de workflows, 1 do mapa) |
| Playwright + axe (`npm run test:e2e`) | 40 passaram (6 da atribuicao; Wrapped publico sem o aviso) |
| `node --test tests/js` | 67 passaram |
| Lighthouse, versao publica com 1300 filmes (12 runs) | todas as assercoes passam; pior caso: perf 98, a11y 100, LCP 2112 ms (index), TBT 172 ms, CLS 0,059 |
| Lighthouse, versao local com 140 filmes (12 runs) | todas as assercoes passam |
| `ruff`, `mypy`, `actionlint` | sem erros |
| `zizmor --offline` | sem achados |
| `pin_actions.py --check` e `--verify` | OK (7 arquivos; SHA falso `ffff...` e recusado) |

## Itens 10-13: dashboard publico sem o diario (12/12)

Plano aprovado ("implementa como voce propos"): opt-in desligado por padrao para a lista de 5
estrelas, as notas por titulo contra a TMDB e os titulos no mapa; pontas do ano e mais longo/curto
publicos, sem data; no publico, so o filtro de ano.

| Item | O que foi feito | Arquivos |
|---|---|---|
| 10. Divulgacao | `stats.json` publico por lista de permissao: k = 3, "Outros", supressao complementar por linha e entre anos (com o "resto" dos anos sem filtro contando como escondido), totais escalares por ano tambem suprimidos, heatmap em faixas 1–2/3–5/6+ so nos anos publicos, sem `multi_days`, `by_year` limpo, destaques sem data, opt-in `LETTERBOXD_PUBLIC_OPTIN`. Mapa publico sem titulos e com "1–2". Revisao ampliada recusa contagem exata, titulo com data, celula 1-2 e opt-in nao registrado | `disclosure.py` (novo), `privacy.py`, `mapa.py`, `publish.py`, `publish.yml` |
| 11. Cobertura e veredictos | "Base: N de M" em Tempo, O que voce assiste, Notas e cada painel de padroes; veredictos deterministicos (limiares fixos, IC que exclui zero) | `verdicts.py`, `metrics.py` (`build_coverage`), `stats.py`, `dashboard.js`, `dashboard.html` |
| 12. Metricas (apresentacao) | Secao "Padroes e vieses" no local e no publico: nota x popularidade (3 faixas, IC 95%), notas altas por ano (Wilson), atraso de registro, duracao em faixas, terra incognita | `metrics.py`, `dashboard.js`, `components.css` |
| 13. Filtro publico | Agregados por ano (`years`); filtro de ano no dashboard (`?ano=`) e Wrapped publico pelos agregados; versao local intacta | `lib/public.js` (novo), `charts.js` (`heatmapClasses`), `dashboard.js`, `wrapped/model.js`, `wrapped/slides.js`, `wrapped.js` |

Correcoes achadas no caminho:
- **Vazamento real achado pelo teste adversarial**: num ano com uma unica nota, a celula era
  omitida mas o total de notas do ano (1) continuava publico; a supressao complementar nao achava
  parceira porque a tabela nao tinha os zeros. Corrigido (series com todas as chaves; totais
  escalares suprimidos), e o ataque virou teste permanente.
- `multi_days` + faixas do heatmap fixariam dias "1–2"; `by_year` com importacoes (publicas)
  revelaria anos pequenos por diferenca; heatmap de anos sem filtro dava o total aproximado. Os
  tres sairam do publico.
- Veredicto de ritmo contava as importacoes em massa que o dashboard exclui por padrao.

Decisao que mudou o padrao anterior: a lista de 5 estrelas, antes publica, agora e opt-in. Para
religar: variable `LETTERBOXD_PUBLIC_OPTIN=nota_maxima` no repositorio publico.

Risco residual aceito (documentado no README): presenca por dia continua publica; num mes com
poucos dias, faixa + total do mes pode fixar a contagem de um dia (nunca o filme).

## Testes executados (12/12, depois dos itens 10-13)

| Verificacao | Resultado |
|---|---|
| `pytest` | 406 passaram (20 novos em `test_disclosure.py`, 8 em `test_metrics.py`) |
| Playwright + axe (`npm run test:e2e`) | 42 passaram (2 novos: filtro de ano publico ano a ano com axe e varredura de titulos/datas no DOM; `?ano=` na URL) |
| `node --test tests/js` | 73 passaram (6 novos em `public.test.mjs`) |
| Lighthouse publico, 1300 filmes (12 runs) | todas as assercoes passam; pior caso: perf 97 (dashboard), a11y 100, LCP 2115 ms (index) |
| Lighthouse local, 140 filmes (12 runs) | todas as assercoes passam; pior caso: perf 98 (dashboard), a11y 100, LCP 2110 ms (index) |
| `letterboxd-budget` (site publico do E2E) | dashboard 295 K de 420 K; wrapped 405 K de 566 K |
| Revisao `check_public_dir` | site publico: nenhum problema; site local: barrado por todas as regras novas |
| `ruff`, `mypy`, `actionlint`, `zizmor --offline`, `pin_actions --check` | sem erros |

## Pendencias manuais (suas)

1. ~~Backfill, `rss.yml` e `backfill.yml` no `letterboxd-data`~~ (15/12)
2. Atualizar `LETTERBOXD_CODE_REF` no `letterboxd-data` para o commit do merge da etapa D
3. ~~Pages Source = GitHub Actions e `LETTERBOXD_PUBLISH_ENABLED=true`~~ (15/12)
4. ~~Remocao do fluxo antigo (etapa D)~~ (15/12)
5. ~~PRs do Dependabot #6, #7 e #8~~ (14/12)
6. Opcional: `gh extension install github/gh-actions-lock` e `gh actions-lock` neste repositorio
7. No `letterboxd-data`: copiar `deploy/letterboxd-data/heartbeat.yml` para
   `.github/workflows/heartbeat.yml` (usa as mesmas variables do `rss.yml`)
8. Opcional: variable `LETTERBOXD_PUBLIC_OPTIN` no repositorio publico, so se quiser publicar a
   lista de 5 estrelas (`nota_maxima`), as notas por titulo contra a TMDB (`notas_vs_tmdb`) ou os
   titulos no mapa (`mapa_titulos`). Sem ela, nada disso e publicado


## Registro

- 10/12: levantamento do estado real e confirmacao das fontes oficiais. Nenhum codigo alterado.
- 11/12: itens 1 (completo) e 2 (validacao do fluxo novo; remocao aguardando o primeiro deploy).
- 11/12: itens 3, 4 e 18 concluidos (ver etapas B e E).
- 11/12: item 5 concluido (etapa F). Fase urgente fechada no codigo; falta so o que depende de voce.
- 12/12: itens 10, 11, 13 e apresentacao do 12. Proximo: itens 6-9 e 14-17/19 do relatorio.
- 15/12: nome do pacote corrigido nos modelos do privado (PR #11); workflows do `letterboxd-data`
  movidos para `.github/workflows/`; backfill, dry run e primeiro deploy por artefato; etapa D.
