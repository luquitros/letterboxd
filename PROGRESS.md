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

Dependencias: A e B nao dependem de nada. C depende de A (cobertura) e de configuracao sua. D so
depois de C estar publicando. E e independente.

- [ ] **A. Dados da TMDB (item 1)**
  - [ ] `letterboxd-match --backfill`: sem teto, checkpoint em blocos (grava o cache a cada N
        filmes, retoma de onde parou), limite de taxa configuravel, 429 com `Retry-After`, erros
        transitorios com nova tentativa, interrupcao segura
  - [ ] coluna `FetchedAt` no cache (pre-requisito do refresh de 6 meses; o refresh em si e item 6)
  - [ ] workflow de backfill no modelo do repositorio privado (`workflow_dispatch`)
  - [ ] `letterboxd-publish` falha se a cobertura do cache ficar abaixo de um minimo (padrao 90%)
  - [ ] README "Problemas comuns"
- [ ] **B. Atribuicao a TMDB (item 4)**: logo aprovado (arquivo local, sem requisicao externa) e
      o aviso dos Termos numa secao de creditos nas paginas
- [ ] **C. Publicacao so por artefato (item 2)**
  - [ ] dry run verde com cobertura >= minimo (depende de A e da `TMDB_API_KEY` no privado)
  - [ ] voce: Pages Source = GitHub Actions e `LETTERBOXD_PUBLISH_ENABLED=true`
  - [ ] primeiro deploy real conferido no Playwright
- [ ] **D. Remover o fluxo antigo (item 2)**: apagar `pages.yml`, `update_dashboard.yml`, tirar `docs/`
      do repositorio e por no `.gitignore`, ajustar testes e README
- [ ] **E. Actions (item 3)**: subir para as majors atuais e fixar por SHA (substitui o PR #7),
      tirar `continue-on-error`, zizmor no CI, `cooldown` 7 dias no Dependabot, PRs #6 e #8
- [ ] **F. Heartbeat e Lighthouse (item 5)**: verificacao de idade do site publicado (falha se
      `gerado_em` > 3 dias) no workflow do privado; Lighthouse com fixture de ~1300 filmes

## Pendencias manuais (suas)

1. `TMDB_API_KEY` como secret no `letterboxd-data` e rodar o backfill uma vez
2. Depois do dry run verde: Pages Source = GitHub Actions e variable `LETTERBOXD_PUBLISH_ENABLED=true`
3. Autorizar: merge dos PRs do Dependabot (#6, #8) e fechamento do #7 (substituido)
4. Recopiar o `rss.yml` atualizado para o `letterboxd-data` e atualizar `LETTERBOXD_CODE_REF`

## Registro

- 10/12: levantamento do estado real e confirmacao das fontes oficiais. Nenhum codigo alterado.
