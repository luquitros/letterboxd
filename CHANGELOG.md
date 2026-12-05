# Changelog

Todas as mudancas relevantes deste projeto serao documentadas aqui.

## [Unreleased]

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
