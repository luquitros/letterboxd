"""Estatisticas derivadas dos detalhes da TMDB guardados no cache local.

Tudo aqui e offline: le apenas o cache gerado pelo pipeline, entao pode rodar
em `--stats-only` (e no GitHub Actions) sem chave da TMDB.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import asdict, dataclass
from typing import Any

import pandas as pd
import pycountry

from .bayes import BAYES_M, bayesian_average, mean_or_none
from .cache import cache_miss
from .models import CacheEntry, CacheKey, split_list

POSTER_BASE_URL = "https://image.tmdb.org/t/p/w185"
TOP_PEOPLE = 15
TOP_LANGUAGES = 12
TOP_COUNTRIES = 15
TOP_DIFF = 8
# Na comparacao com a TMDB, filmes com menos votos que isso tem media publica instavel.
MIN_TMDB_VOTES = 50

GENRES_PT = {
    "Action": "Ação",
    "Adventure": "Aventura",
    "Animation": "Animação",
    "Comedy": "Comédia",
    "Crime": "Crime",
    "Documentary": "Documentário",
    "Drama": "Drama",
    "Family": "Família",
    "Fantasy": "Fantasia",
    "History": "História",
    "Horror": "Terror",
    "Music": "Música",
    "Mystery": "Mistério",
    "Romance": "Romance",
    "Science Fiction": "Ficção científica",
    "TV Movie": "Filme de TV",
    "Thriller": "Thriller",
    "War": "Guerra",
    "Western": "Faroeste",
}

LANGUAGES_PT = {
    "en": "Inglês",
    "pt": "Português",
    "fr": "Francês",
    "es": "Espanhol",
    "it": "Italiano",
    "de": "Alemão",
    "ja": "Japonês",
    "ko": "Coreano",
    "zh": "Chinês",
    "cn": "Cantonês",
    "ru": "Russo",
    "sv": "Sueco",
    "da": "Dinamarquês",
    "no": "Norueguês",
    "fi": "Finlandês",
    "nl": "Holandês",
    "pl": "Polonês",
    "cs": "Tcheco",
    "hu": "Húngaro",
    "ro": "Romeno",
    "el": "Grego",
    "tr": "Turco",
    "fa": "Persa",
    "ar": "Árabe",
    "he": "Hebraico",
    "hi": "Hindi",
    "th": "Tailandês",
    "id": "Indonésio",
    "uk": "Ucraniano",
    "sr": "Sérvio",
    "xx": "Sem diálogo",
}


@dataclass(frozen=True, slots=True)
class FilmInfo:
    name: str
    year: str
    entry: CacheEntry
    rating: float | None


def translate_genre(name: str) -> str:
    return GENRES_PT.get(name, name)


def language_name(code: str) -> str:
    if not code:
        return "Desconhecido"
    if code in LANGUAGES_PT:
        return LANGUAGES_PT[code]
    language = pycountry.languages.get(alpha_2=code)
    return str(language.name) if language is not None else code


def poster_url(poster_path: str) -> str:
    return f"{POSTER_BASE_URL}{poster_path}" if poster_path else ""


def normalize_key(name: object, year: object) -> CacheKey:
    raw_year = str(year or "").split(".", 1)[0].strip()
    return str(name or "").strip(), raw_year


def build_rating_lookup(ratings_df: pd.DataFrame | None) -> dict[CacheKey, float]:
    if ratings_df is None or ratings_df.empty:
        return {}
    lookup: dict[CacheKey, float] = {}
    for row in ratings_df.itertuples(index=False):
        rating = getattr(row, "Rating", None)
        if rating is None or pd.isna(rating):
            continue
        lookup[normalize_key(getattr(row, "Name", ""), getattr(row, "Year", ""))] = float(rating)
    return lookup


def _collect_films(
    watched_df: pd.DataFrame,
    cache: Mapping[CacheKey, CacheEntry],
    ratings: Mapping[CacheKey, float],
) -> list[FilmInfo]:
    films: list[FilmInfo] = []
    seen: set[CacheKey] = set()
    for row in watched_df.itertuples(index=False):
        key = normalize_key(getattr(row, "Name", ""), getattr(row, "Year", ""))
        if key in seen:
            continue
        seen.add(key)
        entry = cache.get(key)
        if entry is None or not entry.has_details or (cache_miss(entry.countries) and not entry.tmdb_id):
            continue
        films.append(FilmInfo(name=key[0], year=key[1], entry=entry, rating=ratings.get(key)))
    return films


def _round(value: float | None) -> float | None:
    return round(value, 2) if value is not None else None


def rating_fields(ratings: list[float], global_mean: float | None) -> dict[str, Any]:
    """
    Medias de um grupo: a simples (`avg_rating`, preservada) e a bayesiana
    (`bayes_rating`, usada para ordenar e exibir), mais quantas notas entraram (`rated`).
    Sem notas no grupo, as duas ficam None (a referencia nao vira nota do grupo).
    """
    mean = mean_or_none(ratings)
    return {
        "avg_rating": _round(mean),
        "bayes_rating": _round(bayesian_average(mean, len(ratings), global_mean)) if ratings else None,
        "rated": len(ratings),
    }


# Rankings por melhor avaliacao so entram grupos com pelo menos isso de notas: com uma nota
# so, a media bayesiana fica quase igual a media geral e o ranking vira sorteio.
MIN_RATED_FOR_BEST = 2


def rank_by_rating(
    groups: Mapping[str, list[float]],
    global_mean: float | None,
    *,
    counts: Mapping[str, int] | None = None,
    limit: int | None = None,
    min_rated: int = MIN_RATED_FOR_BEST,
) -> list[dict[str, Any]]:
    """
    Ranking por melhor avaliacao: ordena pela media bayesiana (desempate: mais notas, nome).
    `count` e quantos filmes o grupo tem (padrao: quantos foram avaliados).
    """
    rows = []
    for name, ratings in groups.items():
        fields = rating_fields(ratings, global_mean)
        if fields["rated"] < min_rated or fields["bayes_rating"] is None:
            continue
        count = counts.get(name, fields["rated"]) if counts else fields["rated"]
        rows.append({"name": name, "count": count, **fields})
    rows.sort(key=lambda row: (-row["bayes_rating"], -row["rated"], row["name"]))
    return rows[:limit] if limit is not None else rows


def _people_ratings(films: Iterable[FilmInfo], field_name: str) -> tuple[Counter[str], dict[str, list[float]]]:
    counts: Counter[str] = Counter()
    ratings: defaultdict[str, list[float]] = defaultdict(list)
    for film in films:
        for person in split_list(getattr(film.entry, field_name)):
            counts[person] += 1
            if film.rating is not None:
                ratings[person].append(film.rating)
    return counts, ratings


def _best_people(films: list[FilmInfo], field_name: str, global_mean: float | None) -> list[dict[str, Any]]:
    counts, ratings = _people_ratings(films, field_name)
    return rank_by_rating(ratings, global_mean, counts=counts, limit=TOP_PEOPLE)


def _ranked_people(
    films: Iterable[FilmInfo], field_name: str, limit: int, global_mean: float | None = None
) -> list[dict[str, Any]]:
    counts, ratings = _people_ratings(films, field_name)
    fields = {name: rating_fields(ratings.get(name, []), global_mean) for name in counts}

    def sort_key(item: tuple[str, int]) -> tuple[int, float, str]:
        # mais vistos primeiro; no empate, a media bayesiana (sem notas = fim da fila)
        name, count = item
        bayes = fields[name]["bayes_rating"]
        return -count, -(bayes if bayes is not None else -1.0), name

    ranked = sorted(counts.items(), key=sort_key)[:limit]
    return [{"name": name, "count": count, **fields[name]} for name, count in ranked]


def _genres(films: list[FilmInfo], global_mean: float | None = None) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    ratings: defaultdict[str, list[float]] = defaultdict(list)
    for film in films:
        for genre in split_list(film.entry.genres):
            translated = translate_genre(genre)
            counts[translated] += 1
            if film.rating is not None:
                ratings[translated].append(film.rating)
    return [
        {
            "name": name,
            "count": count,
            "share": round(count / len(films), 3) if films else 0.0,
            **rating_fields(ratings.get(name, []), global_mean),
        }
        for name, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))
    ]


def _languages(films: list[FilmInfo]) -> list[dict[str, Any]]:
    counts = Counter(film.entry.language for film in films if film.entry.language)
    return [
        {"code": code, "name": language_name(code), "count": count}
        for code, count in counts.most_common(TOP_LANGUAGES)
    ]


def _countries(films: list[FilmInfo]) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    for film in films:
        if cache_miss(film.entry.countries):
            continue
        counts.update(split_list(film.entry.countries))
    return [{"name": name, "count": count} for name, count in counts.most_common(TOP_COUNTRIES)]


def parse_runtime(value: str) -> int | None:
    try:
        runtime = int(float(value))
    except (TypeError, ValueError):
        return None
    return runtime if runtime > 0 else None


def _runtime(films: list[FilmInfo]) -> dict[str, Any] | None:
    timed = [(film, runtime) for film in films if (runtime := parse_runtime(film.entry.runtime)) is not None]
    if not timed:
        return None
    total = sum(runtime for _, runtime in timed)
    longest_film, longest = max(timed, key=lambda item: item[1])
    shortest_film, shortest = min(timed, key=lambda item: item[1])
    return {
        "films": len(timed),
        "total_minutes": total,
        "total_hours": round(total / 60, 1),
        "total_days": round(total / 60 / 24, 1),
        "avg_minutes": round(total / len(timed)),
        "longest": {"name": longest_film.name, "year": longest_film.year, "minutes": longest},
        "shortest": {"name": shortest_film.name, "year": shortest_film.year, "minutes": shortest},
    }


def _parse_vote(value: str) -> float | None:
    try:
        vote = float(value)
    except (TypeError, ValueError):
        return None
    return vote if vote > 0 else None


@dataclass(frozen=True, slots=True)
class RatingComparison:
    name: str
    year: str
    poster: str
    rating: float
    tmdb: float
    diff: float


def _parse_vote_count(value: str) -> int | None:
    try:
        count = int(float(value))
    except (TypeError, ValueError):
        return None
    return count if count >= 0 else None


def _rating_vs_tmdb(films: list[FilmInfo]) -> dict[str, Any] | None:
    pairs: list[RatingComparison] = []
    low_votes = 0
    for film in films:
        vote = _parse_vote(film.entry.vote_average)
        if film.rating is None or vote is None:
            continue
        votes = _parse_vote_count(film.entry.vote_count)
        if votes is not None and votes < MIN_TMDB_VOTES:
            # media publica com poucos votos e instavel; sem vote_count no cache, o filme entra
            low_votes += 1
            continue
        tmdb_stars = round(vote / 2, 2)
        pairs.append(
            RatingComparison(
                name=film.name,
                year=film.year,
                poster=poster_url(film.entry.poster),
                rating=film.rating,
                tmdb=tmdb_stars,
                diff=round(film.rating - tmdb_stars, 2),
            )
        )
    if not pairs:
        return None

    pairs.sort(key=lambda item: (item.diff, item.name))
    generous = [item for item in reversed(pairs) if item.diff > 0][:TOP_DIFF]
    harsh = [item for item in pairs if item.diff < 0][:TOP_DIFF]
    count = len(pairs)
    return {
        "compared": count,
        "avg_diff": round(sum(item.diff for item in pairs) / count, 2),
        "your_avg": round(sum(item.rating for item in pairs) / count, 2),
        "tmdb_avg": round(sum(item.tmdb for item in pairs) / count, 2),
        "min_votes": MIN_TMDB_VOTES,
        "skipped_low_votes": low_votes,
        "more_generous": [asdict(item) for item in generous],
        "harsher": [asdict(item) for item in harsh],
    }


def build_tmdb_summary(
    watched_df: pd.DataFrame,
    cache: Mapping[CacheKey, CacheEntry],
    ratings_df: pd.DataFrame | None = None,
) -> dict[str, Any] | None:
    """Monta a secao `tmdb` do stats.json. Retorna None quando o cache nao tem detalhes."""
    ratings = build_rating_lookup(ratings_df)
    films = _collect_films(watched_df, cache, ratings)
    if not films:
        return None
    # referencia C da media bayesiana: todas as notas do usuario, nao so as dos filmes no cache
    global_mean = mean_or_none(ratings.values())

    unique_total = len({normalize_key(n, y) for n, y in zip(watched_df["Name"], watched_df["Year"], strict=False)})
    return {
        "coverage": {"matched": len(films), "total": unique_total},
        "rating_reference": {
            "global_mean": _round(global_mean),
            "m": BAYES_M,
            "rated": len(ratings),
        },
        "genres": _genres(films, global_mean),
        "directors": _ranked_people(films, "directors", TOP_PEOPLE, global_mean),
        "actors": _ranked_people(films, "cast", TOP_PEOPLE, global_mean),
        "best_directors": _best_people(films, "directors", global_mean),
        "best_actors": _best_people(films, "cast", global_mean),
        "languages": _languages(films),
        "countries": _countries(films),
        "runtime": _runtime(films),
        "rating_vs_tmdb": _rating_vs_tmdb(films),
    }


def build_poster_lookup(cache: Mapping[CacheKey, CacheEntry]) -> dict[CacheKey, str]:
    return {key: poster_url(entry.poster) for key, entry in cache.items() if entry.poster}
