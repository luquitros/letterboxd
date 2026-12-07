"""
Registro por visualizacao para os filtros e graficos do dashboard.

Cada visualizacao datada vira uma linha compacta (chaves curtas, campos ausentes omitidos):

    n  nome                 y  ano de lancamento      d  dia assistido (AAAA-MM-DD)
    r  nota do usuario      w  1 se reassistido       t  nota publica da TMDB (0-5)
    v  votos na TMDB        g  generos (em portugues)

Os campos vem so do que existe: sem nota nao ha `r`, sem cache da TMDB nao ha `t`, `v` nem `g`.
Nada e estimado.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import pandas as pd

from .insights import _parse_vote, _parse_vote_count, normalize_key, split_list, translate_genre
from .models import CacheEntry, CacheKey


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
) -> list[dict[str, Any]]:
    """
    Uma linha por visualizacao datada, em ordem cronologica (mesmo dia: ordem do CSV).
    A nota vem do ratings.csv; sem ele, da coluna Rating do diario quando existir.
    """
    if timeline.empty:
        return []
    ordered = timeline.assign(_order=range(len(timeline)))
    ordered = ordered.sort_values(["Date", "_order"], kind="stable")
    has_rewatch = "Rewatch" in ordered.columns
    has_rating = "Rating" in ordered.columns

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
        records.append(record)
    return records
