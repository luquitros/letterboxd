from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import pandas as pd
from tqdm import tqdm

from .cache import cache_miss, carregar_cache, limpar_cache, miss_sentinel, salvar_cache
from .config import CONFIG, AppConfig
from .mapa import gerar_mapa
from .matching import FROM_OVERRIDE, FROM_RSS, load_overrides, plan, rss_hints
from .models import DETAILS_VERSION, CacheEntry, CountryAggregation, MovieRecord, join_list, split_list
from .privacy import safe_logs_enabled
from .rss import STORE_NAME, load_store
from .stats import gerar_stats
from .tmdb import MovieDetails, TMDBTemporaryError, buscar_detalhes, buscar_por_id

REQUIRED_COLUMNS = {"Name", "Year"}
TMDB_RATE_LIMIT_SECONDS = 0.25


class LoggerLike(Protocol):
    def info(self, msg: str, *args: object) -> None: ...
    def warning(self, msg: str, *args: object) -> None: ...


class SleepFn(Protocol):
    def __call__(self, seconds: float, /) -> object: ...


class DetailsLookupFn(Protocol):
    def __call__(self, name: str, year: str, api_key: str, /) -> MovieDetails | None: ...


class IdLookupFn(Protocol):
    def __call__(self, movie_id: str, api_key: str, /) -> MovieDetails | None: ...


@dataclass(slots=True)
class PipelineOptions:
    no_open: bool = False
    stats_only: bool = False
    map_only: bool = False
    refresh_cache: bool = False
    clear_cache: bool = False


@dataclass(slots=True)
class ExecutionSummary:
    cache_hits: int = 0
    api_requests: int = 0
    temporary_failures: int = 0
    without_country: int = 0
    upgraded_entries: int = 0
    # de onde veio a ligacao com a TMDB nas consultas feitas nesta execucao
    from_override: int = 0
    from_rss: int = 0
    from_search: int = 0
    ignored_by_override: int = 0


@dataclass(slots=True)
class DataArtifacts:
    summary: ExecutionSummary
    total_movies: int
    distinct_countries: int
    stats_generated: bool
    map_generated: bool


def ensure_output_dirs(config: AppConfig = CONFIG) -> None:
    config.data_dir.mkdir(parents=True, exist_ok=True)
    config.docs_dir.mkdir(parents=True, exist_ok=True)


def validate_runtime_config(config: AppConfig = CONFIG) -> None:
    if not config.tmdb_api_key:
        raise ValueError(
            "TMDB_API_KEY nao configurada.\n"
            "Crie um arquivo .env na raiz do projeto com:\n"
            "TMDB_API_KEY=sua_chave_aqui"
        )


def normalize_year(value: str) -> str:
    if not value:
        return ""
    return value.split(".", 1)[0].strip()


def load_watched_csv(csv_path: Path) -> pd.DataFrame:
    if not csv_path.exists():
        raise FileNotFoundError(
            f"Arquivo nao encontrado: {csv_path}\n"
            "Exporte o arquivo watched.csv do Letterboxd e coloque-o na pasta data/."
        )

    df = pd.read_csv(csv_path, dtype=str).fillna("")
    missing_columns = REQUIRED_COLUMNS - set(df.columns)
    if missing_columns:
        missing = ", ".join(sorted(missing_columns))
        raise ValueError(
            f"CSV invalido. Colunas obrigatorias ausentes: {missing}\n"
            "Confira se voce selecionou o watched.csv correto do export do Letterboxd."
        )

    if df.empty:
        raise ValueError(
            f"O arquivo {csv_path.name} esta vazio.\n"
            "Verifique se o export do Letterboxd contem filmes assistidos."
        )

    return df


def load_cache_state(
    options: PipelineOptions,
    config: AppConfig,
    logger: LoggerLike,
) -> tuple[pd.DataFrame, dict[tuple[str, str], CacheEntry]]:
    if options.clear_cache:
        removed = limpar_cache(config.cache_path)
        logger.info("Cache fisico removido: %s", "sim" if removed else "nao havia arquivo")

    if options.refresh_cache or options.clear_cache:
        empty_df = pd.DataFrame(columns=["Name", "Year", "Countries", "FetchedAt"])
        return empty_df, {}

    return carregar_cache(config.cache_path, ttl_days=config.cache_ttl_days)


def details_to_cache_entry(movie: MovieRecord, details: MovieDetails | None) -> CacheEntry:
    if details is None:
        return CacheEntry(name=movie.name, year=movie.year, countries=miss_sentinel())
    return CacheEntry(
        name=movie.name,
        year=movie.year,
        countries=join_list(details.countries) or miss_sentinel(),
        tmdb_id=str(details.tmdb_id),
        genres=join_list(details.genres),
        directors=join_list(details.directors),
        cast=join_list(details.cast),
        runtime=str(details.runtime) if details.runtime else "",
        language=details.original_language,
        poster=details.poster_path,
        vote_average=f"{details.vote_average:.1f}" if details.vote_average is not None else "",
        details_version=DETAILS_VERSION,
        vote_count=str(details.vote_count) if details.vote_count is not None else "",
    )


def is_cache_hit(entry: CacheEntry | None) -> bool:
    """Uma entrada vale como hit se ja tem os detalhes atuais ou se e um 'nao encontrado' conhecido."""
    if entry is None:
        return False
    return entry.has_details or cache_miss(entry.countries)


def enrich_movies_with_countries(
    df: pd.DataFrame,
    cache_dict: dict[tuple[str, str], CacheEntry],
    *,
    tmdb_api_key: str,
    logger: LoggerLike,
    sleep_fn: SleepFn,
    buscar_detalhes_fn: DetailsLookupFn = buscar_detalhes,
    buscar_por_id_fn: IdLookupFn = buscar_por_id,
    overrides: dict[tuple[str, str], str] | None = None,
    hints: dict[tuple[str, str], str] | None = None,
) -> tuple[list[dict[str, str]], dict[str, list[str]], set[str], ExecutionSummary]:
    """Liga cada filme a TMDB (overrides > cache > id do RSS > busca) e agrega por pais de producao."""
    aggregation = CountryAggregation(new_cache_entries=[], movies_by_country={}, distinct_countries=set())
    summary = ExecutionSummary()

    # disable=None: sem barra de progresso fora de um terminal (log do Actions)
    for row in tqdm(df.itertuples(index=False), total=len(df), disable=None):
        movie = MovieRecord.from_row(row)
        chave = movie.cache_key
        cached = cache_dict.get(chave)
        step = plan(movie, cached, overrides=overrides or {}, hints=hints or {}, is_hit=is_cache_hit)

        if step.use_cache:
            assert cached is not None
            paises_str = cached.countries
            summary.cache_hits += 1
        elif step.ignore:
            summary.ignored_by_override += 1
            entry = CacheEntry(name=movie.name, year=movie.year, countries=miss_sentinel())
            if cached != entry:
                cache_dict[chave] = entry
                aggregation.new_cache_entries.append(entry)
            paises_str = entry.countries
        else:
            summary.api_requests += 1
            if cached is not None:
                summary.upgraded_entries += 1
            try:
                if step.tmdb_id:
                    details = buscar_por_id_fn(step.tmdb_id, tmdb_api_key)
                else:
                    details = buscar_detalhes_fn(movie.name, movie.year, tmdb_api_key)
            except TMDBTemporaryError as exc:
                summary.temporary_failures += 1
                if safe_logs_enabled():
                    # log do Actions em repositorio publico: sem titulo (o historico e privado)
                    logger.warning("   Falha temporaria ao consultar TMDB (filme %s de %s): %s", summary.api_requests, len(df), exc)
                else:
                    logger.warning("   Falha temporaria ao consultar TMDB para '%s' (%s): %s", movie.name, movie.year or "?", exc)
                if cached is not None:
                    paises_str = cached.countries
                else:
                    continue
            else:
                if step.source == FROM_OVERRIDE:
                    summary.from_override += 1
                elif step.source == FROM_RSS:
                    summary.from_rss += 1
                else:
                    summary.from_search += 1
                entry = details_to_cache_entry(movie, details)
                paises_str = entry.countries
                cache_dict[chave] = entry
                aggregation.new_cache_entries.append(entry)
                sleep_fn(TMDB_RATE_LIMIT_SECONDS)

        if cache_miss(paises_str) or not paises_str:
            summary.without_country += 1
            continue

        for country_name in split_list(paises_str):
            aggregation.distinct_countries.add(country_name)
            aggregation.movies_by_country.setdefault(country_name, []).append(movie.name)

    return (
        [entry.to_mapping() for entry in aggregation.new_cache_entries],
        aggregation.movies_by_country,
        aggregation.distinct_countries,
        summary,
    )


def generate_map_artifact(
    filmes_por_pais: dict[str, list[str]],
    logger: LoggerLike,
    config: AppConfig = CONFIG,
) -> None:
    logger.info("\nGerando mapa...")
    gerar_mapa(filmes_por_pais, str(config.output_html))


def generate_stats_artifact(logger: LoggerLike, config: AppConfig = CONFIG) -> None:
    logger.info("\nGerando stats.json...")
    ratings_path = config.ratings_path if config.ratings_path.exists() else None
    diary_path = config.diary_path if config.diary_path.exists() else None
    cache_path = config.cache_path if config.cache_path.exists() else None
    if ratings_path:
        logger.info("   ratings.csv encontrado, incluindo avaliacoes...")
    else:
        logger.info("   ratings.csv nao encontrado, gerando stats sem avaliacoes...")
    if diary_path:
        logger.info("   diary.csv encontrado, usando datas reais de visualizacao e reassistidos...")
    else:
        logger.info("   diary.csv nao encontrado, usando a data de registro do watched.csv...")
    if cache_path:
        logger.info("   cache da TMDB encontrado, incluindo generos, diretores, elenco e duracao...")
    gerar_stats(config.csv_path, config.stats_json, ratings_path, diary_path=diary_path, cache_path=cache_path)


def generate_data_artifacts(
    options: PipelineOptions,
    logger: LoggerLike,
    sleep_fn: SleepFn,
    *,
    config: AppConfig = CONFIG,
) -> DataArtifacts:
    ensure_output_dirs(config)

    if options.stats_only:
        # stats.json nao depende da TMDB: usa apenas os CSVs e o cache local, se existir.
        logger.info("Carregando watched.csv...")
        df = load_watched_csv(config.csv_path)
        logger.info("   %s filmes encontrados.", len(df))
        generate_stats_artifact(logger, config)
        return DataArtifacts(
            summary=ExecutionSummary(),
            total_movies=len(df),
            distinct_countries=0,
            stats_generated=True,
            map_generated=False,
        )

    validate_runtime_config(config)

    logger.info("Carregando watched.csv...")
    df = load_watched_csv(config.csv_path)
    logger.info("   %s filmes encontrados.\n", len(df))

    if options.refresh_cache:
        logger.info("Refresh de cache ativado: ignorando cache atual da TMDB.")
    cache_df, cache_dict = load_cache_state(options, config, logger)

    logger.info("Consultando TMDB API...")
    overrides = load_overrides(config.data_dir / "overrides.csv")
    hints = rss_hints(load_store(config.data_dir / STORE_NAME))
    if overrides or hints:
        logger.info("   Correcoes manuais: %s | ids da TMDB vindos do RSS: %s", len(overrides), len(hints))
    novos_registros, filmes_por_pais, paises_distintos, summary = enrich_movies_with_countries(
        df,
        cache_dict,
        tmdb_api_key=config.tmdb_api_key,
        logger=logger,
        sleep_fn=sleep_fn,
        overrides=overrides,
        hints=hints,
    )

    salvar_cache(cache_df, novos_registros, config.cache_path)
    logger.info("\n   %s paises distintos encontrados.", len(paises_distintos))

    if summary.upgraded_entries:
        logger.info("   %s entradas antigas do cache foram atualizadas com detalhes completos.", summary.upgraded_entries)

    generate_map_artifact(filmes_por_pais, logger, config)
    map_generated = True
    stats_generated = False

    if not options.map_only:
        generate_stats_artifact(logger, config)
        stats_generated = True

    return DataArtifacts(
        summary=summary,
        total_movies=len(df),
        distinct_countries=len(paises_distintos),
        stats_generated=stats_generated,
        map_generated=map_generated,
    )
