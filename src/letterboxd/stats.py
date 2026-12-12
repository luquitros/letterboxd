from __future__ import annotations

import json
import logging
from dataclasses import asdict, dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

import pandas as pd

from .bayes import mean_or_none
from .bulk import BULK_DAY_LIMIT, BulkReport, detect_bulk_days
from .cache import carregar_cache
from .filmlog import FilmMeta, build_film_log
from .insights import (
    build_poster_lookup,
    build_rating_lookup,
    build_tmdb_summary,
    normalize_key,
    parse_runtime,
    rank_by_rating,
)
from .metrics import build_coverage, build_metrics
from .models import CacheEntry, CacheKey
from .verdicts import build_verdicts

logger = logging.getLogger(__name__)
STATS_SCHEMA_VERSION = 8
MIN_RELEASE_YEAR = 1870
MAX_RELEASE_YEAR = 2100


@dataclass(frozen=True, slots=True)
class TopDay:
    date: str
    count: int
    iso: str = ""


@dataclass(frozen=True, slots=True)
class DatedFilm:
    """Um registro com data: o filme, o dia e quantos outros entraram no mesmo dia."""

    name: str
    year: str
    iso: str
    same_day: int = 0


@dataclass(frozen=True, slots=True)
class YearEdges:
    """
    Primeiro e ultimo filme do ano com e sem os dias de importacao suspeita.
    `first`/`last` ficam None num ano que so tem dias suspeitos.
    """

    first: DatedFilm | None
    last: DatedFilm | None
    first_with_bulk: DatedFilm
    last_with_bulk: DatedFilm


@dataclass(frozen=True, slots=True)
class RatedMovie:
    name: str
    year: str
    poster: str = ""


@dataclass(frozen=True, slots=True)
class RatingsSummary:
    total_avaliados: int
    media_geral: float
    distribuicao: dict[str, int]
    media_por_ano: dict[str, float]
    nota_maxima: list[RatedMovie]
    # quantas notas entraram em cada media anual (para exibir ao lado da media)
    avaliacoes_por_ano: dict[str, int] = field(default_factory=dict)
    # decadas de lancamento pela media bayesiana das notas (filmes unicos)
    melhores_decadas: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["nota_maxima"] = [asdict(movie) for movie in self.nota_maxima]
        return data


@dataclass(frozen=True, slots=True)
class SourceFiles:
    watched_csv: str
    ratings_csv: str | None
    ratings_included: bool
    diary_csv: str | None = None
    diary_included: bool = False
    tmdb_cache_included: bool = False


@dataclass(frozen=True, slots=True)
class StatsPayload:
    schema_version: int
    gerado_em: str
    total: int
    active_years: int
    avg_per_year: int
    top_day: TopDay
    by_year: dict[str, int]
    by_decade: dict[str, int]
    monthly: dict[str, int]
    heatmap: dict[str, int]
    ratings: RatingsSummary | None
    source_files: SourceFiles
    date_source: str = "watched"
    viewings: int = 0
    rewatches: int = 0
    # reassistidos por dia (so com diary.csv); o site filtra por ano e por importacao suspeita
    rewatch_days: dict[str, int] = field(default_factory=dict)
    # uma linha por visualizacao datada (ver filmlog.py): base dos filtros e graficos por filme
    films: list[dict[str, Any]] = field(default_factory=list)
    # tabelas de diretores e idiomas usadas pelas linhas de `films`
    film_meta: FilmMeta = field(default_factory=FilmMeta)
    # primeiro e ultimo filme de cada ano com data valida
    year_edges: dict[str, YearEdges] = field(default_factory=dict)
    # dias de importacao suspeita (excluidos por padrao no site); detalhes em bulk_detection
    bulk_days: list[TopDay] = field(default_factory=list)
    bulk_detection: BulkReport | None = None
    tmdb: dict[str, Any] | None = None
    # item 12 do roteiro (metrics.py) e os denominadores de cada secao
    metrics: dict[str, Any] = field(default_factory=dict)
    coverage: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        data = self._base_dict()
        data["verdicts"] = build_verdicts(data)
        return data

    def _base_dict(self) -> dict[str, Any]:
        return {
            "schema_version": self.schema_version,
            "gerado_em": self.gerado_em,
            "total": self.total,
            "active_years": self.active_years,
            "avg_per_year": self.avg_per_year,
            "top_day": asdict(self.top_day),
            "by_year": self.by_year,
            "by_decade": self.by_decade,
            "monthly": self.monthly,
            "heatmap": self.heatmap,
            "ratings": self.ratings.to_dict() if self.ratings else None,
            "source_files": asdict(self.source_files),
            "date_source": self.date_source,
            "viewings": self.viewings,
            "rewatches": self.rewatches,
            "rewatch_days": self.rewatch_days,
            "films": self.films,
            "film_meta": self.film_meta.to_dict(),
            "year_edges": {year: asdict(edges) for year, edges in self.year_edges.items()},
            "bulk_days": [asdict(day) for day in self.bulk_days],
            "bulk_detection": self.bulk_detection.to_dict() if self.bulk_detection else None,
            "tmdb": self.tmdb,
            "metrics": self.metrics,
            "coverage": self.coverage,
        }


def _load_ratings(ratings_path: Path) -> pd.DataFrame:
    ratings_df = pd.read_csv(ratings_path, dtype=str).fillna("")
    for column in ("Name", "Year", "Rating", "Date"):
        if column not in ratings_df.columns:
            ratings_df[column] = ""
    ratings_df["Rating"] = pd.to_numeric(ratings_df["Rating"], errors="coerce")
    ratings_df["Date"] = pd.to_datetime(ratings_df["Date"], errors="coerce")
    ratings_df = ratings_df.dropna(subset=["Rating", "Date"]).copy()
    # um filme, uma nota: se o mesmo filme aparecer mais de uma vez, vale a nota mais recente
    keys = [normalize_key(n, y) for n, y in zip(ratings_df["Name"], ratings_df["Year"], strict=True)]
    ratings_df["_key"] = keys
    ratings_df = ratings_df.sort_values("Date", kind="stable").drop_duplicates("_key", keep="last")
    return ratings_df.drop(columns="_key").sort_index()


def _build_ratings_summary(ratings_df: pd.DataFrame, posters: dict[CacheKey, str] | None = None) -> RatingsSummary | None:
    if ratings_df.empty:
        return None

    posters = posters or {}
    ratings_df = ratings_df.copy()
    ratings_df["year"] = ratings_df["Date"].dt.year

    distribution = ratings_df["Rating"].value_counts().sort_index()
    average_by_year = ratings_df.groupby("year")["Rating"].mean().round(2)
    count_by_year = ratings_df.groupby("year")["Rating"].count()
    top_rated = ratings_df[ratings_df["Rating"] == 5.0][["Name", "Year"]]

    nota_maxima = []
    for _, row in top_rated.iterrows():
        key = normalize_key(row["Name"], row["Year"])
        nota_maxima.append(RatedMovie(name=key[0], year=key[1], poster=posters.get(key, "")))

    summary = RatingsSummary(
        total_avaliados=len(ratings_df),
        media_geral=round(float(ratings_df["Rating"].mean()), 2),
        distribuicao={str(k): int(v) for k, v in distribution.items()},
        media_por_ano={str(k): float(v) for k, v in average_by_year.items()},
        nota_maxima=nota_maxima,
        avaliacoes_por_ano={str(k): int(v) for k, v in count_by_year.items()},
        melhores_decadas=_best_decades(ratings_df),
    )
    logger.info("   %s avaliacoes processadas, media %s", summary.total_avaliados, summary.media_geral)
    return summary


def _decade_counts(years: pd.Series) -> dict[str, int]:
    numeric = pd.to_numeric(years.astype(str).str.slice(0, 4), errors="coerce")
    valid = numeric[(numeric >= MIN_RELEASE_YEAR) & (numeric <= MAX_RELEASE_YEAR)].astype(int)
    decades = (valid // 10 * 10).astype(str) + "s"
    return {str(k): int(v) for k, v in decades.value_counts().sort_index().items()}


def _decade_of(year: str) -> str | None:
    value = pd.to_numeric(str(year)[:4], errors="coerce")
    if pd.isna(value) or not MIN_RELEASE_YEAR <= value <= MAX_RELEASE_YEAR:
        return None
    return f"{int(value) // 10 * 10}s"


def _best_decades(ratings_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Decadas pela media bayesiana (C = media geral das notas); exige MIN_RATED_FOR_BEST notas."""
    groups: dict[str, list[float]] = {}
    for year, rating in zip(ratings_df["Year"], ratings_df["Rating"], strict=True):
        decade = _decade_of(year)
        if decade is not None:
            groups.setdefault(decade, []).append(float(rating))
    global_mean = mean_or_none(ratings_df["Rating"].astype(float))
    return rank_by_rating(groups, global_mean)


def _load_diary(diary_path: Path) -> pd.DataFrame | None:
    """Le diary.csv e retorna uma linha por visualizacao (com a data real em `Date`)."""
    diary = pd.read_csv(diary_path, dtype=str).fillna("")
    date_column = "Watched Date" if "Watched Date" in diary.columns else "Date"
    if date_column not in diary.columns:
        logger.warning("   diary.csv sem coluna de data; usando watched.csv para as datas.")
        return None

    # linhas identicas (export duplicado) contam uma vez so
    diary = diary.drop_duplicates().reset_index(drop=True)
    # dia do registro no Letterboxd: so desempata a ordem de filmes do mesmo dia
    diary["Logged"] = pd.to_datetime(diary["Date"], errors="coerce") if "Date" in diary.columns else pd.NaT
    diary["Date"] = pd.to_datetime(diary[date_column], errors="coerce")
    # sem data assistida nao ha visualizacao datada (o dia do registro nao a substitui)
    diary = diary.dropna(subset=["Date"]).copy()
    if diary.empty:
        return None
    for column in ("Rewatch", "Name", "Year"):
        if column not in diary.columns:
            diary[column] = ""
    return diary


def _timeline_stats(timeline: pd.DataFrame) -> dict[str, Any]:
    if timeline.empty:
        return {
            "by_year": {},
            "monthly": {},
            "heatmap": {},
            "top_day": TopDay(date="", count=0),
            "active_years": 0,
        }

    dates = timeline["Date"].dt.normalize()
    by_year = dates.dt.year.value_counts().sort_index()
    monthly = dates.dt.to_period("M").astype(str).value_counts().sort_index()
    per_day = dates.value_counts().sort_index()

    top_date = per_day.idxmax()
    top_day = TopDay(date=top_date.strftime("%d %b %Y"), count=int(per_day.max()), iso=top_date.strftime("%Y-%m-%d"))

    return {
        "by_year": {str(k): int(v) for k, v in by_year.items()},
        "monthly": {str(k): int(v) for k, v in monthly.items()},
        "heatmap": {day.strftime("%Y-%m-%d"): int(count) for day, count in per_day.items()},
        "top_day": top_day,
        "active_years": int((by_year > 0).sum()),
    }


def _logging_lags(timeline: pd.DataFrame) -> list[int]:
    """Dias entre assistir (Watched Date) e registrar (Date), so do diario."""
    if "Logged" not in timeline.columns:
        return []
    both = timeline.dropna(subset=["Logged", "Date"])
    return [int(days) for days in (both["Logged"].dt.normalize() - both["Date"].dt.normalize()).dt.days]


def _rewatch_days(diary: pd.DataFrame) -> dict[str, int]:
    rewatched = diary[diary["Rewatch"].str.strip().str.lower().eq("yes")]
    per_day = rewatched["Date"].dt.strftime("%Y-%m-%d").value_counts().sort_index()
    return {str(day): int(count) for day, count in per_day.items()}


def _dated_film(rows: pd.DataFrame, position: int) -> DatedFilm:
    row = rows.iloc[position]
    iso = row["Date"].strftime("%Y-%m-%d")
    same_day = int((rows["_iso"] == iso).sum()) - 1
    return DatedFilm(name=str(row["Name"]).strip(), year=str(row["Year"]).strip(), iso=iso, same_day=same_day)


def _year_edges(timeline: pd.DataFrame, suspected: set[str]) -> dict[str, YearEdges]:
    """
    Primeiro e ultimo registro datado de cada ano. Filmes do mesmo dia seguem a ordem de
    registro (coluna Logged do diario, depois a ordem do CSV). A versao padrao ignora os dias
    de importacao suspeita; `*_with_bulk` considera todos.
    """
    if timeline.empty:
        return {}
    ordered = timeline.assign(_order=range(len(timeline)))
    sort_by = ["Date", "Logged", "_order"] if "Logged" in ordered.columns else ["Date", "_order"]
    ordered = ordered.sort_values(sort_by, kind="stable", na_position="last")
    ordered["_iso"] = ordered["Date"].dt.strftime("%Y-%m-%d")
    out: dict[str, YearEdges] = {}
    for year, rows in ordered.groupby(ordered["Date"].dt.year, sort=True):
        clean = rows[~rows["_iso"].isin(suspected)]
        out[str(year)] = YearEdges(
            first=_dated_film(clean, 0) if not clean.empty else None,
            last=_dated_film(clean, len(clean) - 1) if not clean.empty else None,
            first_with_bulk=_dated_film(rows, 0),
            last_with_bulk=_dated_film(rows, len(rows) - 1),
        )
    return out


def _runtimes_by_day(timeline: pd.DataFrame, cache: dict[CacheKey, CacheEntry], days: set[str]) -> dict[str, list[int | None]]:
    """Duracao (cache da TMDB) de cada registro dos dias informados; None quando desconhecida."""
    if not days or timeline.empty:
        return {}
    isos = timeline["Date"].dt.strftime("%Y-%m-%d")
    out: dict[str, list[int | None]] = {}
    for iso, name, year in zip(isos, timeline["Name"], timeline["Year"], strict=True):
        if iso not in days:
            continue
        entry = cache.get(normalize_key(name, year))
        out.setdefault(iso, []).append(parse_runtime(entry.runtime) if entry else None)
    return out


def _bulk_report(timeline: pd.DataFrame, heatmap: dict[str, int], cache: dict[CacheKey, CacheEntry]) -> BulkReport:
    candidate_days = {iso for iso, count in heatmap.items() if count > BULK_DAY_LIMIT}
    if not cache or not candidate_days:
        return detect_bulk_days(heatmap)
    return detect_bulk_days(heatmap, _runtimes_by_day(timeline, cache, candidate_days))


def gerar_stats(
    csv_path: Path,
    output_path: Path,
    ratings_path: Path | None = None,
    *,
    diary_path: Path | None = None,
    cache_path: Path | None = None,
) -> StatsPayload:
    """
    Le watched.csv (e opcionalmente ratings.csv, diary.csv e o cache da TMDB) e gera stats.json.

    - `watched.csv` define o catalogo (filmes unicos) e as decadas de lancamento.
    - `diary.csv`, quando presente, fornece as datas reais de visualizacao e os reassistidos;
      sem ele, as datas sao as de registro no Letterboxd.
    - O cache da TMDB alimenta generos, diretores, elenco, idiomas e duracao, sem acessar a API.
    """
    watched = pd.read_csv(csv_path, dtype=str).fillna("")
    for column in ("Name", "Year", "Date"):
        if column not in watched.columns:
            watched[column] = ""
    # linhas identicas (export duplicado) contam uma vez so
    watched = watched.drop_duplicates().reset_index(drop=True)
    watched["Date"] = pd.to_datetime(watched["Date"], errors="coerce")

    diary: pd.DataFrame | None = None
    resolved_diary_path = diary_path if diary_path and diary_path.exists() else None
    if resolved_diary_path:
        diary = _load_diary(resolved_diary_path)

    if diary is not None:
        timeline = diary
        date_source = "diary"
        rewatch_days = _rewatch_days(diary)
        rewatches = sum(rewatch_days.values())
    else:
        timeline = watched.dropna(subset=["Date"])
        date_source = "watched"
        rewatches = 0
        rewatch_days = {}

    time_stats = _timeline_stats(timeline)
    active_years = time_stats["active_years"]
    viewings = len(timeline)
    avg_per_year = round(viewings / active_years) if active_years else 0

    cache: dict[CacheKey, CacheEntry] = {}
    resolved_cache_path = cache_path if cache_path and cache_path.exists() else None
    if resolved_cache_path:
        _, cache = carregar_cache(resolved_cache_path)

    # Os dados brutos (heatmap, by_year, monthly) continuam completos; o relatorio so
    # descreve os dias suspeitos para o site exclui-los da visualizacao por padrao.
    bulk = _bulk_report(timeline, time_stats["heatmap"], cache)
    if bulk.candidates:
        logger.info(
            "   Dias com mais de %s registros: %s; com cara de importacao em massa: %s (%s registros, fora do site por padrao).",
            bulk.limit,
            len(bulk.candidates),
            len(bulk.suspected),
            bulk.excluded_records,
        )

    ratings_df: pd.DataFrame | None = None
    ratings_summary: RatingsSummary | None = None
    resolved_ratings_path = ratings_path if ratings_path and ratings_path.exists() else None
    if resolved_ratings_path:
        ratings_df = _load_ratings(resolved_ratings_path)
        ratings_summary = _build_ratings_summary(ratings_df, build_poster_lookup(cache))

    tmdb_summary = build_tmdb_summary(watched, cache, ratings_df) if cache else None
    film_log, film_meta = build_film_log(timeline, build_rating_lookup(ratings_df), cache)
    by_decade = _decade_counts(watched["Year"])
    lags = _logging_lags(timeline) if diary is not None else []
    # as metricas por filme valem o recorte padrao do site: sem os dias de importacao suspeita
    suspected_days = {day.iso for day in bulk.suspected}
    clean_log = [row for row in film_log if row["d"] not in suspected_days]

    payload = StatsPayload(
        schema_version=STATS_SCHEMA_VERSION,
        gerado_em=date.today().isoformat(),
        total=len(watched),
        active_years=active_years,
        avg_per_year=avg_per_year,
        top_day=time_stats["top_day"],
        by_year=time_stats["by_year"],
        by_decade=by_decade,
        monthly=time_stats["monthly"],
        heatmap=time_stats["heatmap"],
        ratings=ratings_summary,
        source_files=SourceFiles(
            watched_csv=csv_path.name,
            ratings_csv=resolved_ratings_path.name if resolved_ratings_path else None,
            ratings_included=resolved_ratings_path is not None,
            diary_csv=resolved_diary_path.name if diary is not None and resolved_diary_path else None,
            diary_included=diary is not None,
            tmdb_cache_included=tmdb_summary is not None,
        ),
        date_source=date_source,
        viewings=viewings,
        rewatches=rewatches,
        rewatch_days=rewatch_days,
        films=film_log,
        film_meta=film_meta,
        year_edges=_year_edges(timeline, {day.iso for day in bulk.suspected}),
        bulk_days=[TopDay(date=day.date, count=day.count, iso=day.iso) for day in bulk.suspected],
        bulk_detection=bulk,
        tmdb=tmdb_summary,
        metrics=build_metrics(clean_log, by_decade, lags),
        coverage=build_coverage(
            clean_log,
            total_films=len(watched),
            viewings=viewings,
            date_source=date_source,
            tmdb_matched=int(tmdb_summary["coverage"]["matched"]) if tmdb_summary else 0,
            rated=ratings_summary.total_avaliados if ratings_summary else 0,
            bulk_days=len(bulk.suspected),
            bulk_records=bulk.excluded_records,
            lag_known=sum(1 for d in lags if d >= 0),
        ),
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload.to_dict(), ensure_ascii=False, indent=2), encoding="utf-8")
    logger.info("stats.json gerado (%s filmes, %s visualizacoes, datas via %s)", len(watched), viewings, date_source)
    return payload
