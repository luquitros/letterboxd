from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

type CacheKey = tuple[str, str]

# Versao do formato de detalhes salvos no cache. Entradas com versao diferente
# (ex.: caches antigos que so guardavam paises) sao consultadas novamente na TMDB.
DETAILS_VERSION = "2"
LIST_SEPARATOR = "|"


def split_list(value: str) -> list[str]:
    return [item.strip() for item in value.split(LIST_SEPARATOR) if item.strip()]


def join_list(values: list[str]) -> str:
    return LIST_SEPARATOR.join(value.replace(LIST_SEPARATOR, "/") for value in values if value)


@dataclass(frozen=True, slots=True)
class MovieRecord:
    name: str
    year: str

    @classmethod
    def from_row(cls, row: object) -> MovieRecord:
        name = str(getattr(row, "Name", "")).strip()
        raw_year = str(getattr(row, "Year", ""))
        year = raw_year.split(".", 1)[0].strip() if raw_year else ""
        return cls(name=name, year=year)

    @property
    def cache_key(self) -> CacheKey:
        return self.name, self.year


@dataclass(frozen=True, slots=True)
class CacheEntry:
    name: str
    year: str
    countries: str
    fetched_at: str = ""
    tmdb_id: str = ""
    genres: str = ""
    directors: str = ""
    cast: str = ""
    runtime: str = ""
    language: str = ""
    poster: str = ""
    vote_average: str = ""
    details_version: str = ""
    # quantidade de votos na TMDB; vazio em entradas antigas do cache
    vote_count: str = ""

    @property
    def cache_key(self) -> CacheKey:
        return self.name.strip(), self.year.strip()

    @property
    def has_details(self) -> bool:
        return self.details_version == DETAILS_VERSION

    @classmethod
    def from_mapping(cls, row: dict[str, Any]) -> CacheEntry:
        def get(key: str) -> str:
            value = row.get(key, "")
            return "" if value is None else str(value)

        return cls(
            name=get("Name").strip(),
            year=get("Year").strip(),
            countries=get("Countries"),
            fetched_at=get("FetchedAt"),
            tmdb_id=get("TmdbId"),
            genres=get("Genres"),
            directors=get("Directors"),
            cast=get("Cast"),
            runtime=get("Runtime"),
            language=get("Language"),
            poster=get("Poster"),
            vote_average=get("VoteAverage"),
            details_version=get("DetailsVersion"),
            vote_count=get("VoteCount"),
        )

    def to_mapping(self, *, fetched_at: str | None = None) -> dict[str, str]:
        return {
            "Name": self.name,
            "Year": self.year,
            "Countries": self.countries,
            "FetchedAt": fetched_at if fetched_at is not None else self.fetched_at,
            "TmdbId": self.tmdb_id,
            "Genres": self.genres,
            "Directors": self.directors,
            "Cast": self.cast,
            "Runtime": self.runtime,
            "Language": self.language,
            "Poster": self.poster,
            "VoteAverage": self.vote_average,
            "DetailsVersion": self.details_version,
            "VoteCount": self.vote_count,
        }


CACHE_COLUMNS = list(CacheEntry(name="", year="", countries="").to_mapping().keys())


@dataclass(slots=True)
class CountryAggregation:
    new_cache_entries: list[CacheEntry]
    movies_by_country: dict[str, list[str]]
    distinct_countries: set[str]


@dataclass(frozen=True, slots=True)
class TimestampFactory:
    @staticmethod
    def now_iso() -> str:
        return datetime.now(UTC).isoformat()
