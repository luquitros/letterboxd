"""Metricas agregadas do item 12 do roteiro e a cobertura de cada secao.

Tudo sai do registro por visualizacao (`films` do stats.json, ver filmlog.py) e de agregados
que o stats.json ja tem; nada aqui identifica um filme. As regras de divulgacao (k minimo,
"Outros") ficam em disclosure.py e valem so para a versao publica.

- vies contra a TMDB por faixa de popularidade (votos na TMDB), com IC de 95% da diferenca media;
- atraso de registro: dias entre assistir (Watched Date) e registrar (Date) no diario;
- terra incognita: decadas de lancamento sem nenhum filme, da mais antiga vista ate hoje;
- % de notas altas (>= 4 estrelas) por ano assistido, com intervalo de Wilson de 95%;
- duracao em classes.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from statistics import mean, median, stdev
from typing import Any

from .insights import MIN_TMDB_VOTES

Z95 = 1.959963984540054
HIGH_RATING = 4.0
# faixas de votos na TMDB: abaixo de 500 (pouco conhecidos), 500 a 5.000, acima de 5.000
POPULARITY_BANDS: tuple[tuple[str, int, float], ...] = (
    ("menos de 500 votos", MIN_TMDB_VOTES, 500),
    ("500 a 5.000 votos", 500, 5000),
    ("mais de 5.000 votos", 5000, math.inf),
)
RUNTIME_CLASSES: tuple[tuple[str, int, float], ...] = (
    ("menos de 90 min", 0, 90),
    ("90 a 120 min", 90, 120),
    ("120 a 150 min", 120, 150),
    ("150 min ou mais", 150, math.inf),
)
# atraso de registro: no mesmo dia, ate uma semana, ate um mes, mais que isso
LAG_CLASSES: tuple[tuple[str, int, float], ...] = (
    ("no mesmo dia", 0, 1),
    ("1 a 7 dias depois", 1, 8),
    ("8 a 30 dias depois", 8, 31),
    ("mais de 30 dias depois", 31, math.inf),
)


def wilson(successes: int, n: int, z: float = Z95) -> dict[str, float | int] | None:
    """Proporcao com intervalo de Wilson (bom com n pequeno e p perto de 0 ou 1)."""
    if n <= 0 or not 0 <= successes <= n:
        return None
    p = successes / n
    denom = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return {"n": n, "k": successes, "p": round(p, 4), "lo": round(max(0.0, center - half), 4), "hi": round(min(1.0, center + half), 4)}


def mean_ci(values: Sequence[float], z: float = Z95) -> dict[str, float | int] | None:
    """Media com IC normal de 95% (precisa de pelo menos 2 valores)."""
    if len(values) < 2:
        return None
    m = mean(values)
    half = z * stdev(values) / math.sqrt(len(values))
    return {"n": len(values), "mean": round(m, 3), "lo": round(m - half, 3), "hi": round(m + half, 3)}


def classify(value: float, classes: Sequence[tuple[str, int, float]]) -> str | None:
    for label, low, high in classes:
        if low <= value < high:
            return label
    return None


def count_classes(values: Iterable[float], classes: Sequence[tuple[str, int, float]]) -> dict[str, int]:
    out = {label: 0 for label, _, _ in classes}
    for value in values:
        label = classify(value, classes)
        if label is not None:
            out[label] += 1
    return out


def row_key(row: Mapping[str, Any]) -> str:
    return f"{row.get('n', '')}|{row.get('y', '')}"


def unique_rows(rows: Iterable[Mapping[str, Any]]) -> list[Mapping[str, Any]]:
    """Primeira visualizacao de cada filme (as linhas ja vem em ordem cronologica)."""
    seen: set[str] = set()
    out = []
    for row in rows:
        key = row_key(row)
        if key not in seen:
            seen.add(key)
            out.append(row)
    return out


def popularity_bias(rows: Iterable[Mapping[str, Any]]) -> dict[str, Any] | None:
    """Sua nota menos a da TMDB, no geral e por faixa de votos (filmes unicos, >= 50 votos)."""
    pairs: list[tuple[float, float, int]] = []
    for row in unique_rows(rows):
        rating, tmdb, votes = row.get("r"), row.get("t"), row.get("v")
        if isinstance(rating, int | float) and isinstance(tmdb, int | float) and isinstance(votes, int) and votes >= MIN_TMDB_VOTES:
            pairs.append((float(rating), float(tmdb), votes))
    if not pairs:
        return None
    bands = []
    for label, low, high in POPULARITY_BANDS:
        inside = [(r, t) for r, t, v in pairs if low <= v < high]
        diffs = [r - t for r, t in inside]
        ci = mean_ci(diffs)
        bands.append(
            {
                "band": label,
                "n": len(inside),
                "your_avg": round(mean(r for r, _ in inside), 2) if inside else None,
                "tmdb_avg": round(mean(t for _, t in inside), 2) if inside else None,
                "diff": round(mean(diffs), 2) if diffs else None,
                "lo": ci["lo"] if ci else None,
                "hi": ci["hi"] if ci else None,
            }
        )
    overall = mean_ci([r - t for r, t, _ in pairs])
    return {
        "n": len(pairs),
        "diff": round(mean(r - t for r, t, _ in pairs), 2),
        "lo": overall["lo"] if overall else None,
        "hi": overall["hi"] if overall else None,
        "min_votes": MIN_TMDB_VOTES,
        "bands": bands,
    }


def high_ratings_by_year(rows: Iterable[Mapping[str, Any]], threshold: float = HIGH_RATING) -> dict[str, dict[str, Any]]:
    """% de filmes (unicos por ano assistido) com nota >= threshold, com IC de Wilson."""
    per_year: dict[str, dict[str, float]] = {}
    for row in rows:
        rating = row.get("r")
        if not isinstance(rating, int | float):
            continue
        per_year.setdefault(str(row.get("d", ""))[:4], {}).setdefault(row_key(row), float(rating))
    out = {}
    for year in sorted(per_year):
        ratings = list(per_year[year].values())
        result = wilson(sum(r >= threshold for r in ratings), len(ratings))
        if result:
            out[year] = result
    return out


def high_ratings(rows: Iterable[Mapping[str, Any]], threshold: float = HIGH_RATING) -> dict[str, Any] | None:
    """O mesmo para um periodo inteiro (filmes unicos)."""
    ratings = [float(r["r"]) for r in unique_rows(rows) if isinstance(r.get("r"), int | float)]
    return wilson(sum(r >= threshold for r in ratings), len(ratings))


def runtime_classes(rows: Iterable[Mapping[str, Any]]) -> dict[str, int]:
    return count_classes((row["m"] for row in unique_rows(rows) if isinstance(row.get("m"), int | float)), RUNTIME_CLASSES)


def terra_incognita(by_decade: Mapping[str, int], today: date | None = None) -> dict[str, Any] | None:
    """Decadas sem nenhum filme entre a mais antiga vista e a atual."""
    decades = sorted(int(d[:4]) for d, count in by_decade.items() if d[:4].isdigit() and count > 0)
    if not decades:
        return None
    current = (today or date.today()).year // 10 * 10
    span = range(decades[0], max(current, decades[-1]) + 10, 10)
    missing = [f"{d}s" for d in span if d not in decades]
    return {"from": f"{decades[0]}s", "to": f"{span[-1]}s", "decades": len(span), "missing": missing}


def logging_lag(lags_days: Sequence[int]) -> dict[str, Any] | None:
    """Atraso entre assistir e registrar. Atrasos negativos (registrado antes) sao erro de dado."""
    valid = [d for d in lags_days if d >= 0]
    if not valid:
        return None
    return {
        "n": len(valid),
        "invalid": len(lags_days) - len(valid),
        "median_days": median(valid),
        "same_day": round(sum(d == 0 for d in valid) / len(valid), 4),
        "over_week": round(sum(d > 7 for d in valid) / len(valid), 4),
        "classes": count_classes(valid, LAG_CLASSES),
    }


def build_metrics(rows: Sequence[Mapping[str, Any]], by_decade: Mapping[str, int], lags: Sequence[int] | None) -> dict[str, Any]:
    return {
        "popularity_bias": popularity_bias(rows),
        "logging_lag": logging_lag(lags) if lags else None,
        "terra_incognita": terra_incognita(by_decade),
        "high_ratings": {"threshold": HIGH_RATING, "overall": high_ratings(rows), "by_year": high_ratings_by_year(rows)},
        "runtime_classes": runtime_classes(rows),
    }


def build_coverage(
    rows: Sequence[Mapping[str, Any]],
    *,
    total_films: int,
    viewings: int,
    date_source: str,
    tmdb_matched: int,
    rated: int,
    bulk_days: int,
    bulk_records: int,
    lag_known: int,
) -> dict[str, Any]:
    """Sobre quantos filmes/visualizacoes cada secao fala (os denominadores do site)."""
    unique = unique_rows(rows)
    return {
        "films": total_films,
        "viewings": viewings,
        "date_source": date_source,
        "tmdb_matched": tmdb_matched,
        "rated": rated,
        "runtime_known": sum(isinstance(r.get("m"), int | float) for r in unique),
        "tmdb_votes_known": sum(isinstance(r.get("v"), int) and r["v"] >= MIN_TMDB_VOTES and isinstance(r.get("r"), int | float) for r in unique),
        "bulk_days": bulk_days,
        "bulk_records": bulk_records,
        "lag_known": lag_known,
    }
