# Operação real e escopo de "linha de chegada" (1.0 até 31/12/2026)

Levantamento feito em 15/12/2026 (terça), só leitura: arquivos do repositório (`main` = `7180b0d`),
API REST do GitHub via `gh` (repo `luquitros/letterboxd`), site publicado (curl + Playwright/Chromium),
docs.github.com e developer.themoviedb.org. Nada foi alterado, commitado ou re-executado.

**Limites de acesso**: o repositório privado de dados (`luquitros/letterboxd-data`) **não estava
acessível** nesta sessão (HTTP 403 "GitHub access to this repository is not enabled for this
session"); os endpoints `repos/.../pages` e `repos/.../environments` foram bloqueados pelo proxy
(HTTP 403). O estado do privado foi inferido pelos logs dos runs do `publish.yml` no público.

---

## 1. Quais pendências restam (PROGRESS.md, CHANGELOG, README, deploy/, workflows)?

### Takeaway
O código da "fase urgente" (itens 1–5, 10–13, 18) está todo na `main`; o que falta para a 1.0 é quase
só **configuração do dono** (backfill da TMDB no privado, ligar o fluxo novo, migrar o Pages) e a
**remoção do fluxo antigo** (etapa D). Das 8 pendências manuais do PROGRESS, só a nº 5 (PRs do
Dependabot) foi resolvida desde 12/12; as demais seguem abertas, e o próprio PROGRESS lista os itens
6–9, 14–17 e 19 do relatório como "próximos", sem escopo descrito no repositório.

### Cited Findings
- Estado verificado em 10/12: site no ar pelo fluxo antigo (Pages "deploy from branch", `docs/`), `stats.json` de 2026-04-10, schema antigo, sem TMDB, fontes do Google; `publish.yml` em modo teste porque `LETTERBOXD_PUBLISH_ENABLED` não existe; cache TMDB **ausente** no privado ("1329 filmes, países no mapa: 0, sem cache: 1329") — [PROGRESS.md, "Estado verificado em 10/12/2026"](../../PROGRESS.md)
- Plano executivo: A (TMDB/backfill), B (atribuição), E (Actions por SHA), F (heartbeat/Lighthouse) e item 18 (PATs) marcados como concluídos em 11/12; **C** (publicação só por artefato: dry run real verde, Pages Source = GitHub Actions, `LETTERBOXD_PUBLISH_ENABLED=true`, primeiro deploy conferido) e **D** (remover `pages.yml`, `update_dashboard.yml`, parar de versionar `docs/`, ajustar 3 testes de `test_workflows.py`) seguem **abertos** — [PROGRESS.md, "Plano executivo"](../../PROGRESS.md)
- Pendências manuais listadas: (1) `TMDB_API_KEY` e copiar `backfill.yml`/recopiar `rss.yml` no privado; (2) rodar o backfill e atualizar `LETTERBOXD_CODE_REF`; (3) Pages Source = GitHub Actions + `LETTERBOXD_PUBLISH_ENABLED=true`; (4) autorizar etapa D; (5) merge de #6 e #8 e fechar #7; (6) opcional `gh actions-lock`; (7) copiar `heartbeat.yml` para o privado; (8) opcional `LETTERBOXD_PUBLIC_OPTIN` — [PROGRESS.md, "Pendências manuais (suas)"](../../PROGRESS.md)
- Aviso explícito: "depois do merge na `main`, o `publish.yml` agendado passa a **falhar** todo dia até o backfill rodar" — [PROGRESS.md](../../PROGRESS.md)
- Próximos itens declarados: "itens 6-9 e 14-17/19 do relatório"; o item 6 é o refresh de 6 meses do cache ("o refresh de 6 meses é o item 6") — [PROGRESS.md, "Registro" e etapa A](../../PROGRESS.md)
- O relatório que define esses itens foi removido do repositório (commit `dd643b4` "Remove notas e relatório de pesquisa do repositório"); a pasta `reports/` está vazia — `git log` local / listagem do repo
- README já documenta a ordem segura: só apagar o fluxo antigo **depois** do primeiro deploy por artefato, porque "enquanto o Pages estiver em 'Deploy from a branch', ele publica justamente a pasta `docs/` da `main`"; rollback = apagar `LETTERBOXD_PUBLISH_ENABLED` — [README.md, "Configuração (feita por você, uma vez)"](../../README.md)
- Fontes: o código novo hospeda Inter/Space Grotesk/IBM Plex Mono localmente (WOFF2/OFL) — [CHANGELOG.md, Added](../../CHANGELOG.md); o site no ar ainda usa Google Fonts (ver seção 2), ou seja, "fontes" não é pendência de código, só de publicação.
- Atribuição TMDB: implementada no código (logo `blue_short` local + aviso dos Termos em "Créditos") — [PROGRESS.md, etapa B](../../PROGRESS.md); ausente no ar (ver seção 2).
- `dependabot.yml`: atualizações **semanais** para Actions, pip e npm, agrupadas, cooldown 7 dias — [.github/dependabot.yml](../../.github/dependabot.yml)

### Inferences
- A situação de 15/12 é a pior combinação transitória: o código novo está na `main` (o publish agendado falha todo dia), o fluxo antigo **também já não consegue publicar** (ver seção 3) e o site no ar é o de abril. Ou seja, hoje **nenhum** caminho atualiza o site. Isso torna a etapa C a prioridade nº 1.
- "Fontes" e "atribuição TMDB" se resolvem sozinhas no primeiro deploy pelo `publish.yml`; não exigem trabalho de código.
- Os itens 6–9/14–17/19 devem ser tratados como "fora da 1.0" por padrão, com exceção do item 6 (refresh do cache), que tem implicação de conformidade com os Termos da TMDB num prazo conhecido (ver seção 4).

### Gaps
- Não foi possível saber o conteúdo dos itens 7–9, 14–17 e 19 do relatório "Melhorias para o dashboard Letterboxd 2": o relatório não está no repositório.
- Não foi possível confirmar no privado quais workflows já estão copiados (`rss.yml` novo, `backfill.yml`, `heartbeat.yml`) nem quais secrets/variables existem (repo inacessível). Pelos logs, `LETTERBOXD_DATA_REPO` e `LETTERBOXD_DATA_TOKEN` existem no público (o checkout privado funciona) e `tmdb_cache.csv` ainda não existe no privado.

---

## 2. O que está realmente no ar em https://luquitros.github.io/letterboxd/?

### Takeaway
O site no ar é o **fluxo antigo, com dados de 10/04/2026 (249 dias)**, schema antigo, **sem nenhum dado
da TMDB, sem atribuição, com Google Fonts e com a lista de 5 estrelas pública** — que pela política
nova (12/12) passou a ser opt-in desligado. O `stats.json` publicado é byte a byte igual ao
`docs/stats.json` commitado em junho.

### Cited Findings
- `GET https://luquitros.github.io/letterboxd/stats.json` → HTTP 200, `last-modified: Mon, 14 Dec 2026 11:30:12 GMT` (redeploy do mesmo arquivo pelo "pages build and deployment"), `cache-control: max-age=600` — [stats.json no ar](https://luquitros.github.io/letterboxd/stats.json)
- Conteúdo: chaves `active_years, avg_per_year, by_decade, by_year, gerado_em, heatmap, monthly, ratings, top_day, total`; `gerado_em = 2026-04-10`; `total = 1301`; **sem** `tmdb`, `years`, `public`, `privacy`, `films`, `film_meta` (schema antigo, sem TMDB) — [stats.json no ar](https://luquitros.github.io/letterboxd/stats.json)
- `ratings.nota_maxima` tem 20 títulos públicos e `top_day = {"date": "23 Jul 2023", "count": 328}` (contagem exata por dia) — [stats.json no ar](https://luquitros.github.io/letterboxd/stats.json); a política nova torna a lista de 5 estrelas opt-in ("Decisão que mudou o padrão anterior") e o `verify-public` passa a recusar "contagens exatas por dia/mês" — [PROGRESS.md, itens 10–13](../../PROGRESS.md), [CHANGELOG.md, Security](../../CHANGELOG.md)
- O arquivo no ar é idêntico (`cmp`) ao `docs/stats.json` da `main`, cujo último commit é `aa15301` de 2026-06-24 ("Projeto letterboxd") — `git log -- docs/stats.json`
- Playwright (Chromium) em `index`, `dashboard.html`, `wrapped_generator.html`: nenhuma página tem o aviso "not endorsed" nem seção "Créditos"; nenhum seletor de ano; únicos hosts externos requisitados: `fonts.googleapis.com` e `fonts.gstatic.com` — [site no ar](https://luquitros.github.io/letterboxd/)
- `static/vendor/tmdb-logo.svg` → HTTP 404 no ar — [logo](https://luquitros.github.io/letterboxd/static/vendor/tmdb-logo.svg)
- Rodando o heartbeat novo contra o site real em 11/12: "site desatualizado: gerado em 2026-04-10, há 245 dias" (exit 1) — [PROGRESS.md, etapa F](../../PROGRESS.md)
- Os Termos da TMDB exigem atribuição: "Our API is free to use for non-commercial purposes as long as you attribute TMDB as the source of the data and/or images" — [TMDB FAQ](https://developer.themoviedb.org/docs/faq)

### Inferences
- Como o site no ar não usa dados da TMDB, a falta de atribuição hoje é de baixo risco formal, mas o dashboard menciona "TMDB" 3 vezes no texto; a atribuição só chega com o primeiro deploy do fluxo novo.
- A exposição da lista de 5 estrelas e da contagem exata de 23/07/2023 contraria a política de divulgação que o próprio dono aprovou em 12/12 — mais um motivo para fazer a virada (etapa C) antes de qualquer melhoria.

### Gaps
- Não foi possível ler `repos/luquitros/letterboxd/pages` (proxy bloqueou) para confirmar o `build_type`; a evidência indireta (seção 3) indica "deploy from branch" (legacy).

---

## 3. Estado no GitHub (PRs, runs, Pages, branches)

### Takeaway
Não há PRs abertos (#6 e #8 mesclados em 14/12, #7 fechado sem merge). **Todos os fluxos que
deveriam atualizar o site estão falhando**: o `publish.yml` agendado falha diariamente desde 13/12
(cache TMDB ausente), o `pages.yml` falhou em 12/12 (o `verify-public` novo barra o `docs/` antigo) e o
"atualizar dashboard" semanal falhou em 15/12 no gitleaks (falso positivo num teste). Só o
"pages build and deployment" (deploy from branch) roda verde — republicando o `docs/` de abril.

### Cited Findings
- PRs: #10 (fase urgente) merged 12/12; #8 (17 bumps Python) merged 14/12 11:29; #6 (playwright 1.65.2) merged 14/12 11:29; #7 (8 bumps de Actions) **closed sem merge**; nenhum PR aberto — [API pulls](https://api.github.com/repos/luquitros/letterboxd/pulls?state=all)
- Branches remotas: `main` (`7180b0d`), `atualizacao` (`aa15301`, já contida na main), `claude/project-update-new-features-iw3un6` (`9fc95e2`, já mesclada), `dependabot/npm_and_yarn/testes-front-end-316e6e6ba4` (sobra do PR #6 mesclado) — [API branches](https://api.github.com/repos/luquitros/letterboxd/branches)
- Workflows ativos: `ci`, `publicar site` (pages.yml), `publicar a partir dos dados privados` (publish.yml), `atualizar dashboard`, `Dependabot Updates`, **`pages-build-deployment`** (dinâmico do Pages "deploy from branch") — [API workflows](https://api.github.com/repos/luquitros/letterboxd/actions/workflows)
- Deployments no ambiente `github-pages` criados em 14/12 (`7180b0d`), 12/12 (`45ea614`), 09/12 — todos do "pages build and deployment" a cada push na `main` — [API deployments](https://api.github.com/repos/luquitros/letterboxd/deployments)
- `publish.yml` agendado: sucesso (modo teste, 0 países) em 10, 11 e 12/12 com o código antigo `a984ead`; **falha** em 13, 14 e 15/12 com o código novo. Passo que falha: "gerar o site público", mensagem: "Nada foi gerado: tmdb_cache.csv ausente na pasta de dados: o mapa e as seções da TMDB sairiam vazios. Rode o backfill (letterboxd-match --backfill) no repositório de dados." — [run 49481930339](https://github.com/luquitros/letterboxd/actions/runs/49481930339)
- No mesmo log, `SITE_URL` vazio e o aviso "Publicação pedida, mas LETTERBOXD_PUBLISH_ENABLED não é 'true'" aparece no script — ainda em modo teste — [run 49481930339](https://github.com/luquitros/letterboxd/actions/runs/49481930339)
- `pages.yml` (push de 12/12, `45ea614`): falhou em "conferir que nada privado vai ser publicado": "1 problema(s) de privacidade em docs; nada foi publicado: mapa_cinema.html (JSON embutido #1): país com 1-2 filmes no mapa (deveria ser '1–2')" — [run 48968673857](https://github.com/luquitros/letterboxd/actions/runs/48968673857)
- "atualizar dashboard" (schedule, 15/12): falhou no job "secret scan": gitleaks 8.24.3 "leaks found: 1", RuleID `generic-api-key`, arquivo `tests/test_privacy.py` linha 28, commit `5830c6b`; os jobs seguintes foram pulados; o `pages.yml` encadeado ficou "skipped" — [run 49437186421](https://github.com/luquitros/letterboxd/actions/runs/49437186421), [run 49437226670](https://github.com/luquitros/letterboxd/actions/runs/49437226670)
- A linha 28 é `KEY = "c0ffee1234567890abcdef1234567890"`, chave falsa de teste; o repositório não tem `.gitleaks.toml` nem `.gitleaksignore` — [tests/test_privacy.py](../../tests/test_privacy.py)
- O `ci.yml` no push/PR passa verde (scan só dos commits novos); o scan agendado do `update_dashboard.yml` lê o histórico (`gitleaks detect`, "26 commits scanned") — [ci.yml](../../.github/workflows/ci.yml), [run 49437186421](https://github.com/luquitros/letterboxd/actions/runs/49437186421)
- CI na `main` verde em 14/12 (`77bfa2b` e `7180b0d`) — [API runs](https://api.github.com/repos/luquitros/letterboxd/actions/runs?per_page=40)
- Horários: o cron do `publish.yml` é `17 9 * * *` (09:17 UTC) em todos os commits, mas os runs agendados foram criados às 00:10, 02:41, 02:33, 01:14, 01:02 e 06:45 UTC; o `update_dashboard.yml` (`0 6 * * 1`, segunda 06:00) rodou terça 15/12 01:19 UTC — [API runs do publish](https://api.github.com/repos/luquitros/letterboxd/actions/workflows/446312941/runs?event=schedule); GitHub: "The schedule event can be delayed during periods of high loads ... some queued jobs may be dropped" — [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)
- Repo público, `has_pages: true`, `pushed_at` 2026-12-14 — [API repo](https://api.github.com/repos/luquitros/letterboxd)

### Inferences
- O Pages continua em "Deploy from a branch" (existe o workflow dinâmico `pages-build-deployment` e ele gera deployments a cada push). A migração para "GitHub Actions" não foi feita.
- Os horários dos agendamentos sugerem atrasos de ~15–21 h (ou disparos fora do slot) neste repositório; não dá para contar com horário fixo — o desenho com tolerância de 3 dias no heartbeat é adequado.
- O falso positivo do gitleaks faz o "atualizar dashboard" falhar toda segunda (e mandar e-mail) até a etapa D removê-lo; se a etapa D atrasar, um `.gitleaksignore` com o fingerprint `5830c6b5d5ec2bb8972d2772cc05966e66cb9184:tests/test_privacy.py:generic-api-key:28` resolve. Para o futuro, qualquer scan agendado de histórico completo vai tropeçar no mesmo ponto.
- A branch `dependabot/npm_and_yarn/...` órfã e `atualizacao` são lixo inofensivo; podem ser apagadas na limpeza.

### Gaps
- Configuração do Pages (`build_type`, source) e do ambiente `github-pages` (regras de proteção de branch) não puderam ser lidas (proxy 403).
- Runs do repositório privado (rss/backfill/heartbeat) não puderam ser vistos.

---

## 4. Modos de falha e como o dono seria avisado

### Takeaway
O desenho cobre bem falhas "barulhentas" (feed fora do ar, chave TMDB recusada, cache incompleto, site
velho, vazamento de privacidade) — todas viram run falho. Os pontos cegos são: (a) **mudança de formato
do RSS que não gera erro** (0 itens parseados, exit 0), (b) o heartbeat mede a **data do build, não a
dos dados** — com a publicação diária forçada, o site parece "fresco" mesmo com dados congelados, (c)
expiração dos PATs (~90 dias) e (d) o cache TMDB precisa ser renovado em ≤ 6 meses pelos Termos
(item 6 não implementado). O aviso depende das notificações de Actions por e-mail do GitHub estarem
ligadas para a conta.

### Cited Findings
**Desativação por inatividade**
- "In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days." — [Disabling and enabling a workflow](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow); mesma frase em [Events that trigger workflows](https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows)
- Mitigação já desenhada: o `heartbeat.yml` (privado, diário) pede a publicação ao público via `workflow_dispatch`, "para o site ficar em dia mesmo ... que o GitHub desligue o agendamento do repositório público (60 dias sem atividade; repositório privado não tem essa regra)" — [deploy/letterboxd-data/heartbeat.yml](../../deploy/letterboxd-data/heartbeat.yml)
- Atrasos/perdas de agendamento: "The schedule event can be delayed during periods of high loads ... some queued jobs may be dropped." — [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

**Notificações (como o dono fica sabendo)**
- "If you enable email or web notifications for GitHub Actions, you'll receive a notification when any workflow runs that you've triggered have completed ... You can also choose to receive a notification only when a workflow run has failed." — [Notifications for workflow runs](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)
- Destinatário de agendados: "Notifications for scheduled workflows are sent to the user who initially created the workflow" — [Notifications for workflow runs](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs); **contradito** por "sent to the user who last modified the cron syntax in the workflow file" — [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows). Nos dois casos, num projeto de 1 pessoa, é o próprio dono (desde que ele tenha commitado os workflows no privado).
- O heartbeat diz: "Run falho = e-mail do GitHub para você (aviso de workflow falho)"; limite padrão de 3 dias "tolera uma ou duas falhas seguidas antes de avisar" — [heartbeat.yml](../../deploy/letterboxd-data/heartbeat.yml)

**RSS do Letterboxd**
- Erros de rede/HTTP/XML inválido/DOCTYPE/feed > 2 MB levantam `RSSError` → `letterboxd-rss-sync` retorna 1 sem tocar no acumulado (run falha no agendado; num push o passo tem `continue-on-error`) — [src/letterboxd/rss.py](../../src/letterboxd/rss.py), [deploy/letterboxd-data/rss.yml](../../deploy/letterboxd-data/rss.yml)
- Itens sem `guid` no formato `letterboxd-<tipo>-<número>` ou sem `lb:filmTitle` são descartados silenciosamente (`return None`); se todos forem descartados, o comando loga "0 entrada(s) nova(s)" e retorna 0 — [src/letterboxd/rss.py, `_parse_item` e `main`](../../src/letterboxd/rss.py)

**Export não atualizado**
- O RSS cobre o período depois do export: "o export manda até a data dele; depois, sem duplicar" — [CHANGELOG.md](../../CHANGELOG.md). Não há nenhum alerta para "export muito antigo" ou "nenhuma entrada nova há N dias" (busca por `last_entry|stale|newest|dados_ate` em `src/letterboxd/*.py` sem resultados).
- `letterboxd-heartbeat` confere `gerado_em` (data do build), arquivo inválido e histórico individual no ar — [PROGRESS.md, etapa F](../../PROGRESS.md)

**TMDB**
- "They sit somewhere in the 40 requests per second range. This limit could change at any time ... respect the 429" — [TMDB Rate Limiting](https://developer.themoviedb.org/docs/rate-limiting)
- Código: limitador global 20 req/s, `Retry-After` no 429 (teto 60 s), 401 = `TMDBAuthError` (para na hora), 5xx repetido trata; backfill com checkpoint a cada 50 e retomada — [PROGRESS.md, etapa A](../../PROGRESS.md)
- `rss.yml` consulta no máximo 300 filmes por run; sem `TMDB_API_KEY` só emite `::warning::` (run verde) e a publicação "passa a falhar quando entram filmes novos" por cobertura < 90% — [rss.yml](../../deploy/letterboxd-data/rss.yml), [README "Problemas comuns"](../../README.md)
- Termos TMDB proíbem "Cache, for longer than 6 months"; `FetchedAt` já existe no cache, mas o refresh de 6 meses é o item 6, não feito — [PROGRESS.md](../../PROGRESS.md) (fonte citada ali: www.themoviedb.org/api-terms-of-use)
- API gratuita para uso não comercial com atribuição — [TMDB FAQ](https://developer.themoviedb.org/docs/faq)

**Secrets/PATs**
- Política escolhida: 2 PATs fine-grained (leitura de 1 repo; Actions r/w só no público) "com expiração de ~90 dias"; "Docs oficiais confirmam expiração e revogação; não confirmam aviso por e-mail" — [PROGRESS.md, item 18](../../PROGRESS.md)
- Expiração de fine-grained PAT: "Integer between 1 and 366, or none" dias; PATs "will become inactive if the user loses access to the resource"; GitHub "highly recommend[s] adding an expiration" — [Managing your personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- Efeito de PAT vencido: `LETTERBOXD_DATA_TOKEN` vencido → checkout privado falha → `publish.yml` falha (barulhento). `PUBLISH_DISPATCH_PAT` vencido → no `heartbeat.yml` só vira `::warning::` e a conferência segue; no `rss.yml`/`backfill.yml` o `gh api` falha o passo — [heartbeat.yml](../../deploy/letterboxd-data/heartbeat.yml), [rss.yml](../../deploy/letterboxd-data/rss.yml)

**Código fixado no privado**
- O privado instala o código público por `LETTERBOXD_CODE_REF` (SHA completo); "Sem ela, usa 'main'" — [rss.yml](../../deploy/letterboxd-data/rss.yml)

**Custo**
- Runners padrão são gratuitos em repositórios públicos, no Pages e no Dependabot; uso em repositório privado consome a cota incluída da conta — [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

### Inferences
- **Matriz de falhas → sinal** (inferida do código/workflows citados):
  | Falha | O que acontece | Aviso |
  |---|---|---|
  | Letterboxd fora do ar / HTTP erro / XML inválido | `rss.yml` falha; acumulado preservado | e-mail de run falho (a cada 6 h — ruidoso) |
  | Letterboxd muda o formato (namespace/guid) | 0 itens novos, exit 0; site segue publicando dados velhos | **nenhum** (ponto cego) |
  | Export nunca mais atualizado | RSS cobre o período (só as entradas que o feed expõe) | nenhum; aceitável se o RSS funcionar |
  | TMDB 429 | espera e segue; filmes pendentes ficam para o próximo run | nenhum (correto) |
  | TMDB fora do ar / chave revogada | `rss.yml` falha no passo da TMDB; cobertura cai; publicação bloqueia < 90% | e-mail (rss) e depois e-mail (publish) |
  | Cache > 6 meses (Termos) | nada | **nenhum** (item 6) |
  | `LETTERBOXD_DATA_TOKEN` vence | publish falha | e-mail; heartbeat falha após 3 dias |
  | `PUBLISH_DISPATCH_PAT` vence | publicação diária deixa de ser pedida; agendamento do público é reserva | só `::warning::` no heartbeat; e-mail quando o site passar de 3 dias **só se** o agendamento público também tiver parado |
  | Agendamento público desligado (60 dias) | sem efeito enquanto o heartbeat privado dispara | nenhum necessário |
  | Pages/CDN/deploy falha | job `verify` falha | e-mail |
  | GitHub Actions do privado parado (conta/cota) | nada roda, nada avisa | **nenhum** — único alerta externo possível seria um monitor fora do GitHub |
- Como o heartbeat dispara uma publicação por dia, `gerado_em` sempre será recente se o pipeline rodar; o heartbeat **não detecta dados congelados**. Uma checagem barata para a 1.0: publicar no `stats.json` a data da última visualização registrada e o heartbeat avisar se ela passar de N dias (ex.: 21), ou o `rss-sync` falhar quando o feed tem `<item>` mas 0 são parseados.
- Com PATs de 90 dias, o dono terá ~4 trocas por ano — contradiz "manutenção quase zero". Alternativa coerente com a doc: expiração de 366 dias (máximo com data) e um lembrete no calendário; o escopo mínimo (1 repo, read-only / só Actions) limita o risco.
- O cache TMDB será criado em dez/2026; pelos Termos ele precisa ser renovado até ~jun/2027. Ou o item 6 entra na 1.0 (refresh automático de entradas com `FetchedAt` > ~150 dias, em lotes, dentro do `rss.yml`), ou fica um lembrete datado para rodar o backfill com "forçar refresh" — que hoje não existe como opção.

### Gaps
- Não encontrei na doc oficial confirmação de e-mail automático antes da expiração de PAT fine-grained (o PROGRESS também não confirmou).
- Não verifiquei quantas entradas o RSS do Letterboxd expõe (limite do feed); se o dono registrar mais filmes que esse limite entre dois runs de 6 h, entradas se perdem até o próximo export. Improvável no uso normal.
- Cota exata de minutos de Actions incluída no plano Free para repositórios privados não foi confirmada nesta pesquisa (a página de billing consultada não trouxe o número do plano Free). Estimativa de uso do privado: ~4 runs/dia do rss + 1 heartbeat, poucos minutos cada.
- O que conta como "repository activity" para a regra de 60 dias (ex.: se merges do Dependabot contam) não foi verificado; é irrelevante enquanto o heartbeat privado existir.

---

## 5. Documentação/handover: o README basta para operar daqui a 6 meses?

### Takeaway
O README é completo (≈40 KB, 30+ seções) mas é **documentação de desenvolvedor**, não de operação:
falta uma página curta "Operação" com o que roda sozinho, onde olhar quando chega e-mail de falha,
calendário de renovações e o passo a passo pelo celular. Partes do README descrevem o fluxo antigo
(`data/` local, `pages.yml`, "Atualização automática") que vai sair na etapa D.

### Cited Findings
- Seções existentes incluem "Atualização automática", "Publicação (GitHub Pages)", "Publicação a partir do repositório privado", "Configuração (feita por você, uma vez)", "Backfill", "Heartbeat", "Disparo da publicação", "RSS", "Ligação com a TMDB", "Problemas comuns" — [README.md](../../README.md)
- "Problemas comuns" cobre cache ausente, cobertura < 90%, 401 da TMDB e 429, mas os primeiros itens ainda são do uso local (`.env`, `data/watched.csv`) — [README.md, "Problemas comuns"](../../README.md)
- O passo 2 da configuração pede "anote a data para trocar o secret antes" (expiração do PAT) — não há registro centralizado de datas — [README.md](../../README.md)
- Nenhuma menção a celular/telefone para atualizar dados (as ocorrências de "celular" no README são sobre testes de layout) — busca `grep -i celular|mobile|upload` no [README.md](../../README.md)
- O `rss.yml` reage a push de `watched.csv`, `diary.csv`, `ratings.csv`, `overrides.csv` na `main` do privado e pede a publicação na hora — [rss.yml](../../deploy/letterboxd-data/rss.yml)

### Inferences
- O fluxo "atualizar pelo celular" já é possível sem código novo: exportar no Letterboxd (site no navegador do celular) → abrir o `letterboxd-data` no github.com (navegador do celular) → "Add file > Upload files" dos CSVs na raiz → commit na `main` → `rss.yml` dispara por `push` → `publish.yml`. Para o dia a dia nem isso é preciso: logar filmes no app do Letterboxd alimenta o RSS, que é lido a cada 6 h. Falta documentar isso (não verifiquei a UI de upload do GitHub no celular nesta sessão).
- Após a etapa D, as seções do fluxo antigo devem ir para um apêndice "uso local" para não confundir o dono em 6 meses.

### Gaps
- Não testei o upload pelo navegador móvel do GitHub (só leitura nesta sessão).

---

## 6. Plano dia a dia (15–31/12), definição de pronto, o que adiar e modelo de operação

### Takeaway
A 1.0 mínima é: **(1) backfill + virada para o fluxo novo (C), (2) remoção do fluxo antigo (D),
(3) dois remendos de observabilidade baratos (dados congelados / RSS mudou) e decisão sobre o item 6,
(4) uma página de operação e (5) 3–5 dias de observação verde** antes de marcar `v1.0.0` em 31/12.
Todo o resto (itens 7–9, 14–17, 19, opt-ins, gh actions-lock) fica para depois.

### Cited Findings
- Dependências do plano: "C depende de A e de configuração sua. D só depois de C estar publicando." — [PROGRESS.md](../../PROGRESS.md)
- Ordem segura de virada e rollback documentados — [README.md, "Configuração"](../../README.md)
- Backfill local com 1329 filmes levou 81 s a 40 req/s numa TMDB falsa; no workflow o limite é 20 req/s, `timeout-minutes: 120` — [PROGRESS.md, Evidências](../../PROGRESS.md), [backfill.yml](../../deploy/letterboxd-data/backfill.yml)
- `main` atual (que contém PR #10 e os bumps): `7180b0d19c07ec219d6d8a4578a953b8f31b2123` — [API branches](https://api.github.com/repos/luquitros/letterboxd/branches)

### Inferences — plano ordenado (mínimo para uma 1.0 defensável)

| Dia | Quem | Tarefa | Critério de saída |
|---|---|---|---|
| **Ter 15/12** | dono | No `letterboxd-data`: secret `TMDB_API_KEY`; copiar `backfill.yml` e `heartbeat.yml`, recopiar `rss.yml` de `deploy/letterboxd-data/`; variable `LETTERBOXD_CODE_REF=7180b0d19c07ec219d6d8a4578a953b8f31b2123`; conferir `PUBLISH_DISPATCH_PAT`. Rodar "reconstruir o cache da tmdb". | run do backfill verde, cobertura ≥ 90% no resumo |
| **Qua 16/12** | dono | Actions > "publicar a partir dos dados privados" > Run workflow com modo teste. Se verde: Settings > Pages > Source = **GitHub Actions**; variable `LETTERBOXD_PUBLISH_ENABLED=true`; Run workflow sem modo teste. | jobs `build`, `deploy`, `verify` verdes; workflow `pages-build-deployment` some dos novos runs |
| **Qua 16/12** | dev | Conferência no Playwright do site no ar: `gerado_em` = hoje, chaves `years`/`public`/`privacy`, sem `films`/`nota_maxima`, "Créditos" + logo TMDB, nenhum host externo (sem Google Fonts), mapa com países. | todos os itens ok; se falhar, rollback = apagar a variable |
| **Qui 17/12** | dev (PR) + dono (merge) | Etapa D: apagar `pages.yml` e `update_dashboard.yml`, `git rm -r --cached docs`, `docs/` no `.gitignore`, ajustar os 3 testes de `test_workflows.py`; apagar branches `atualizacao` e a do Dependabot. Depois do merge, atualizar `LETTERBOXD_CODE_REF` para o SHA do merge. | CI verde; nenhum workflow do fluxo antigo; e-mails de segunda (gitleaks) param |
| **Sex 18/12** | dev | Observabilidade mínima: (a) `stats.json` público com a data da última visualização (granularidade de mês, para não ferir a política de divulgação) e `letterboxd-heartbeat` avisando se > N dias (ex.: 30); (b) `rss-sync` falha se o feed tiver `<item>` mas 0 forem reconhecidos. Recopiar `heartbeat.yml`/`rss.yml` se mudarem. | testes novos; heartbeat verde no real |
| **Sáb 19 – Dom 20/12** | dono | Observar: runs do `rss.yml` (a cada 6 h), heartbeat diário, publish disparado. Logar um filme no app → aparece no site em ≤ ~6 h + deploy. | ciclo ponta a ponta comprovado |
| **Seg 21/12** | dono | Notificações: GitHub > Settings > Notifications > Actions: e-mail, "only failed workflows". Recriar os 2 PATs com expiração longa (até 366 dias) e anotar as datas na página de operação + calendário. Testar o fluxo do celular: subir um export novo pelo navegador no `letterboxd-data`. | e-mail de falha recebido num teste controlado (ex.: rodar o heartbeat com `LETTERBOXD_MAX_AGE_DAYS=0` manualmente); upload pelo celular publica |
| **Ter 22 – Qua 23/12** | dev | **Decisão sobre o item 6** (refresh do cache ≤ 6 meses): opção mínima = `letterboxd-match` renova, em cada run do `rss.yml`, até ~50 entradas com `FetchedAt` mais antigo que ~150 dias (cabe no teto de 300 e completa o ciclo bem antes de 6 meses). Se não couber no prazo, adiar com lembrete datado (ex.: 01/05/2027). Dependabot: trocar `interval: weekly` por `monthly` para reduzir PRs. | decisão registrada no PROGRESS |
| **Qui 24 – Sáb 26/12** | — | Congelamento (feriado). Só observar e-mails. | sem falhas |
| **Dom 27/12** | dev | README: nova seção curta "Operação (1.0)" no topo (o que roda, onde olhar, como reagir a cada e-mail, calendário de renovações, celular, rollback); mover uso local/fluxo antigo para apêndice. PROGRESS e CHANGELOG fechados. | dono consegue seguir sem ajuda |
| **Seg 28 – Qua 30/12** | dono | 3 dias de observação: todos os runs verdes; heartbeat verde; site com os filmes de dezembro. | zero falhas não explicadas |
| **Qui 31/12** | dono | Checklist de pronto (abaixo) e tag/release `v1.0.0` na `main`; `LETTERBOXD_CODE_REF` do privado apontando para o SHA da tag. (O Wrapped de 2026 fecha com os filmes do dia 31 no run seguinte.) | release publicada |

Folga: 24–26/12 e 28–30/12 absorvem um dia perdido. Se o backfill ou a virada falharem, cortar primeiro 18/12 (b) e 22–23/12 (item 6 vira lembrete datado).

### Inferences — Definição de pronto (1.0)
- [ ] `https://luquitros.github.io/letterboxd/stats.json` com `gerado_em` ≤ 1 dia, schema novo (`years`, `public: true`, `privacy`), sem `films`/`film_meta`/`nota_maxima` (opt-in desligado)
- [ ] Dados TMDB no ar (mapa com países, gêneros/diretores) e cobertura do cache ≥ 90% no resumo do último publish
- [ ] Seção "Créditos" com logo TMDB e o aviso "not endorsed" em index, dashboard e wrapped; nenhuma requisição externa (sem Google Fonts)
- [ ] Pages Source = GitHub Actions; `pages-build-deployment`, `pages.yml` e `update_dashboard.yml` não existem/rodam mais; `docs/` não versionado
- [ ] No privado: `rss.yml`, `backfill.yml`, `heartbeat.yml` atualizados; `LETTERBOXD_CODE_REF` = SHA da `v1.0.0`; secrets `TMDB_API_KEY` e `PUBLISH_DISPATCH_PAT` presentes
- [ ] Último ciclo ponta a ponta comprovado: filme logado no app → no site sem ação manual
- [ ] Teste de alarme: um run falho gerou e-mail na caixa do dono
- [ ] Datas de expiração dos PATs anotadas (README "Operação" + calendário); decisão do item 6 registrada (implementado ou lembrete datado antes de jun/2027)
- [ ] CI verde na `main`; nenhum PR aberto; nenhuma falha agendada recorrente (gitleaks, publish)
- [ ] README com seção "Operação" curta; PROGRESS e CHANGELOG fechados; release `v1.0.0`

### Inferences — O que adiar explicitamente (pós-1.0)
- Itens 7–9, 14–17 e 19 do relatório (escopo não está no repositório; nenhum é pré-requisito de operação)
- Item 6 completo (se não entrar na versão mínima de 22–23/12) — com lembrete datado obrigatório
- `gh actions-lock` (pendência 6, opcional) e GitHub App (já descartado)
- `LETTERBOXD_PUBLIC_OPTIN` (decisão de conteúdo, não de operação)
- Monitor externo ao GitHub (ex.: serviço de uptime) — só se o dono quiser cobrir "GitHub Actions do privado parado"
- Novas métricas/painéis, domínio próprio, melhorias de Lighthouse

### Inferences — Modelo de operação "sem manutenção"
- **Roda sozinho**:
  - Privado `rss.yml`: a cada 6 h lê o RSS, acumula `rss_entries.csv`, completa o cache TMDB (≤ 300/run), commita e pede a publicação; também roda em todo push de export.
  - Privado `heartbeat.yml`: 1×/dia pede uma publicação e confere o site (falha se `gerado_em` > 3 dias).
  - Público `publish.yml`: gera, revisa privacidade, publica e confere (`verify`); agendamento diário como reserva (pode ser desligado pelo GitHub após 60 dias sem atividade — sem efeito porque o privado dispara).
  - Público `ci.yml` + Dependabot: só quando há PR/push; PRs do Dependabot não afetam o site (o privado usa SHA fixo).
- **Como falhas chegam**: e-mail do GitHub de run falho (precisa estar ligado em Notifications > Actions). Regra prática: e-mail do `rss.yml` isolado = ignorar (Letterboxd instável); repetido por > 1 dia ou e-mail do heartbeat = abrir o resumo do run e seguir "Problemas comuns".
- **Atualizar pelo celular**: no dia a dia, só logar no app do Letterboxd. Export completo (opcional, ex.: 1×/ano): exportar no site do Letterboxd → github.com no navegador → `letterboxd-data` → Add file > Upload files (`watched.csv`, `diary.csv`, `ratings.csv`) → Commit na `main`; o resto é automático. Corrigir um filme errado: editar `overrides.csv` pelo mesmo caminho.
- **Calendário fixo** (únicas manutenções previstas): renovar os 2 PATs na data anotada (com 366 dias: 1×/ano); refresh do cache TMDB até jun/2027 se o item 6 não for automatizado; olhar PRs do Dependabot mensalmente (opcional — ignorá-los não quebra o site).

### Gaps
- Os prazos assumem que o dono consegue fazer as etapas de configuração nos dias indicados; não há como verificar disponibilidade.
- A estimativa de que o backfill no GitHub termina bem dentro de 120 min vem do teste local (81 s a 40 req/s); no real a 20 req/s, ~1300 filmes e múltiplas chamadas por filme, não foi medido.
