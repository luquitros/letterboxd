"""
Media bayesiana para rankings com amostras pequenas.

    W = (v / (v + m)) * R + (m / (v + m)) * C

- v: quantidade de notas do grupo (ex.: filmes avaliados de um diretor)
- R: media simples dessas notas
- m: regularizacao (peso da referencia, em "notas ficticias")
- C: media geral das notas do usuario

Com poucas notas, W fica perto de C; com muitas, perto de R. As notas originais
nunca sao alteradas: W so serve para ordenar e exibir medias de grupos.
"""

from __future__ import annotations

import math
from collections.abc import Iterable

# Entre 3 e 5: um grupo precisa de ~4 notas para pesar tanto quanto a media geral.
BAYES_M = 4.0


def _finite(value: float | None) -> bool:
    return value is not None and math.isfinite(value)


def bayesian_average(
    group_mean: float | None,
    count: int,
    global_mean: float | None,
    m: float = BAYES_M,
) -> float | None:
    """
    Media bayesiana de um grupo. Nunca divide por zero:

    - sem notas no grupo (count <= 0 ou media invalida) -> a referencia C (ou None);
    - sem referencia valida -> a media simples do grupo;
    - m <= 0 -> a media simples (sem regularizacao).
    """
    if count <= 0 or group_mean is None or not math.isfinite(group_mean):
        return float(global_mean) if global_mean is not None and math.isfinite(global_mean) else None
    if global_mean is None or not math.isfinite(global_mean) or not math.isfinite(m) or m <= 0:
        return float(group_mean)
    weight = count / (count + m)
    return weight * group_mean + (1 - weight) * global_mean


def bayesian_from_ratings(ratings: Iterable[float], global_mean: float | None, m: float = BAYES_M) -> float | None:
    """Atalho: calcula R e v a partir das notas do grupo (ignora valores invalidos)."""
    valid = [float(r) for r in ratings if _finite(r)]
    mean = sum(valid) / len(valid) if valid else None
    return bayesian_average(mean, len(valid), global_mean, m)


def mean_or_none(values: Iterable[float]) -> float | None:
    """Media simples, ou None sem valores validos."""
    valid = [float(v) for v in values if _finite(v)]
    return sum(valid) / len(valid) if valid else None
