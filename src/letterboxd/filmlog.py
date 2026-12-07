"""
Registro por visualizacao para os filtros, graficos e slides do Wrapped.

Cada visualizacao datada vira uma linha compacta (chaves curtas, campos ausentes omitidos):

    n  nome                 y  ano de lancamento      d  dia assistido (AAAA-MM-DD)
    r  nota do usuario      w  1 se reassistido       t  nota publica da TMDB (0-5)
    v  votos na TMDB        g  generos (em portugues) m  duracao em minutos
    l  idioma original      D  diretores (indices em film_meta.directors)

Os campos vem so do que existe: sem nota nao ha `r`, sem cache da TMDB nao ha `t`, `m`,
`l` nem `D`. Nada e estimado.

Os nomes de diretor se repetem muito, entao ficam numa tabela a parte (`film_meta`) e as
linhas guardam so o indice.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

import pandas as pd

from .insights import (
    _parse_vote,
    _parse_vote_count,
    language_name,
    normalize_key,
    parse_runtime,
    split_list,
    translate_genre,
)
from .models import CacheEntry, CacheKey


@dataclass
class FilmMeta:
    """Tabelas compartilhadas pelas linhas do registro."""

    directors: list[str] = field(default_factory=list)
    # codigo do idioma -> nome em portugues, so dos idiomas que aparecem
    languages: dict[str, str] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {"directors": self.directors, "languages": self.languages}


class _DirectorTable:
    def __init__(self) -> None:
        self.names: list[str] = []
        self._index: dict[str, int] = {}

    def index_of(self, name: str) -> int:
        if name not in self._index:
            self._index[name] = len(self.names)
            self.names.append(name)
        return self._index[name]


def _diary_rating(value: object) -> float | None:
    try:
        rating = float(str(value))
    except ValueError:
        return None
    return rating if rating > 0 else None


def build_film_log(
    timeline: pd.DataFrame,
    ratings: Mapping[CacheKey, float],
    cache: Mapping[CacheKey, CacheEntry],
) -> tuple[list[dict[str, Any]], FilmMeta]:
    """
    Uma linha por visualizacao datada, em ordem cronologica (mesmo dia: ordem do CSV),
    mais as tabelas de diretores e idiomas usadas pelas linhas.
    A nota vem do ratings.csv; sem ele, da coluna Rating do diario quando existir.
    """
    meta = FilmMeta()
    if timeline.empty:
        return [], meta
    ordered = timeline.assign(_order=range(len(timeline)))
    ordered = ordered.sort_values(["Date", "_order"], kind="stable")
    has_rewatch = "Rewatch" in ordered.columns
    has_rating = "Rating" in ordered.columns
    directors = _DirectorTable()

    records: list[dict[str, Any]] = []
    for row in ordered.itertuples(index=False):
        name = str(getattr(row, "Name", "")).strip()
        if not name:
            continue
        key = normalize_key(name, getattr(row, "Year", ""))
        record: dict[str, Any] = {"n": key[0], "d": row.Date.strftime("%Y-%m-%d")}
        if key[1]:
            record["y"] = key[1]

        rating = ratings.get(key)
        if rating is None and has_rating:
            rating = _diary_rating(getattr(row, "Rating", ""))
        if rating is not None:
            record["r"] = rating
        if has_rewatch and str(getattr(row, "Rewatch", "")).strip().lower() == "yes":
            record["w"] = 1

        entry = cache.get(key)
        if entry is not None and entry.has_details:
            vote = _parse_vote(entry.vote_average)
            if vote is not None:
                record["t"] = round(vote / 2, 2)
                votes = _parse_vote_count(entry.vote_count)
                if votes is not None:
                    record["v"] = votes
            genres = [translate_genre(g) for g in split_list(entry.genres)]
            if genres:
                record["g"] = genres
            runtime = parse_runtime(entry.runtime)
            if runtime is not None:
                record["m"] = runtime
            language = entry.language.strip()
            if language:
                record["l"] = language
                meta.languages.setdefault(language, language_name(language))
            names = split_list(entry.directors)
            if names:
                record["D"] = [directors.index_of(person) for person in names]
        records.append(record)

    meta.directors = directors.names
    return records, meta
