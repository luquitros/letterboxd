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
- [ ] **C. Publicacao so por artefato (item 2)**
  - [x] fluxo novo validado ate onde depende so do codigo (ver Evidencias)
  - [ ] dry run real verde: depende do backfill no `letterboxd-data` (pendencias 1-2)
  - [ ] voce: Pages Source = GitHub Actions e `LETTERBOXD_PUBLISH_ENABLED=true` (pendencia 3)
  - [ ] primeiro deploy real conferido no Playwright
- [ ] **D. Remover o fluxo antigo (item 2)**, so depois de C: `git rm -r --cached docs`, `docs/` no
      `.gitignore`, apagar `pages.yml` e `update_dashboard.yml`, trocar os 3 testes de
      `test_workflows.py` que os leem. A geracao local continua em `docs/`; `test_public_data`
      ja pula sem `docs/stats.json`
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
- [ ] **F. Heartbeat e Lighthouse (item 5)**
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

## Testes executados (11/12)

| Verificacao | Resultado |
|---|---|
| `pytest` | 353 passaram |
| Playwright + axe (`npm run test:e2e`) | 40 passaram (6 novos, da atribuicao) |
| `node --test tests/js` | 66 passaram |
| `ruff`, `mypy`, `actionlint` | sem erros |
| `zizmor --offline` | sem achados |
| `pin_actions.py --check` e `--verify` | OK (6 arquivos; SHA falso `ffff...` e recusado) |

## Pendencias manuais (suas)

1. No `letterboxd-data`: secret `TMDB_API_KEY` e copiar `deploy/letterboxd-data/backfill.yml` para
   `.github/workflows/backfill.yml`; recopiar o `rss.yml` (mudou)
2. Rodar "reconstruir o cache da tmdb" uma vez; atualizar `LETTERBOXD_CODE_REF` para o commit do
   merge que trouxer este codigo para a `main`
3. Com o dry run verde: Pages Source = GitHub Actions e `LETTERBOXD_PUBLISH_ENABLED=true`
   (so com a sua autorizacao)
4. Autorizar a remocao do fluxo antigo (etapa D) depois do primeiro deploy
5. Autorizar: merge dos PRs do Dependabot #6 e #8 e fechamento do #7 (substituido pela etapa E)
6. Opcional: `gh extension install github/gh-actions-lock` e `gh actions-lock` neste repositorio

Atencao: depois do merge na `main`, o `publish.yml` agendado passa a **falhar** todo dia ate o
backfill rodar. E o comportamento pedido (cache ausente nunca publica), mas gera avisos de falha.

## Registro

- 10/12: levantamento do estado real e confirmacao das fontes oficiais. Nenhum codigo alterado.
- 11/12: itens 1 (completo) e 2 (validacao do fluxo novo; remocao aguardando o primeiro deploy).
- 11/12: itens 3, 4 e 18 concluidos (ver etapas B e E). Falta o item 5 (heartbeat e Lighthouse).
