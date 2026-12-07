"""
Deteccao de dias com registros em massa (provavel importacao).

Um dia com muitos registros pode ser uma maratona real ou o dia em que o historico
foi importado/marcado de uma vez. Por isso o volume sozinho so torna o dia
*candidato*; ele so vira *importacao suspeita* quando os dados confirmam:

1. duracao impossivel: as duracoes conhecidas (cache da TMDB) somam mais de 24h; ou
2. fora do padrao: o dia tem pelo menos OUTLIER_FACTOR vezes o "dia tipico" da
   pessoa (percentil 95 dos dias normais), a menos que as duracoes conhecidas
   mostrem uma sessao plausivel (ate 12h, com boa cobertura).

Nada aqui altera os dados: o resultado so descreve os dias. Quem exibe decide se
os exclui (o site exclui por padrao e permite incluir de volta).
A mesma regra existe em static/js/lib/bulk.js (sem a parte de duracao quando o
navegador nao tem esses dados); mantenha as duas em sincronia.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass, field
from datetime import date
from statistics import median
from typing import Any

# Dias com MAIS de BULK_DAY_LIMIT registros viram candidatos.
BULK_DAY_LIMIT = 8
OUTLIER_FACTOR = 3
TYPICAL_PERCENTILE = 0.95
MAX_DAY_MINUTES = 24 * 60
PLAUSIBLE_DAY_MINUTES = 12 * 60
# Cobertura minima de duracoes conhecidas para usar a duracao como evidencia...
MIN_RUNTIME_COVERAGE = 0.5
# ...e para usa-la como contra-evidencia (sessao plausivel).
TRUSTED_RUNTIME_COVERAGE = 0.8

REASON_IMPOSSIBLE_RUNTIME = "duracao_impossivel"
REASON_OUTLIER = "fora_do_padrao"
REASON_WITHIN_PATTERN = "dentro_do_padrao"
REASON_PLAUSIBLE_RUNTIME = "duracao_plausivel"

MONTHS_PT = ("jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez")


@dataclass(frozen=True, slots=True)
class BulkDay:
    iso: str
    date: str
    count: int
    suspected: bool
    reasons: list[str]
    runtime_minutes: int | None = None
    runtime_coverage: float = 0.0


@dataclass(frozen=True, slots=True)
class BulkReport:
    limit: int
    typical_day: int
    outlier_threshold: int
    candidates: list[BulkDay] = field(default_factory=list)

    @property
    def suspected(self) -> list[BulkDay]:
        return [day for day in self.candidates if day.suspected]

    @property
    def suspected_isos(self) -> set[str]:
        return {day.iso for day in self.suspected}

    @property
    def excluded_records(self) -> int:
        return sum(day.count for day in self.suspected)

    def to_dict(self) -> dict[str, Any]:
        return {
            "limit": self.limit,
            "typical_day": self.typical_day,
            "outlier_threshold": self.outlier_threshold,
            "excluded_days": len(self.suspected),
            "excluded_records": self.excluded_records,
            "candidates": [asdict(day) for day in self.candidates],
        }


def format_day(iso: str) -> str:
    parsed = date.fromisoformat(iso)
    return f"{parsed.day} {MONTHS_PT[parsed.month - 1]} {parsed.year}"


def typical_day(counts: Sequence[int], limit: int = BULK_DAY_LIMIT) -> int:
    """Percentil 95 (por posicao) dos dias ativos que nao sao candidatos. Minimo 1."""
    normal = sorted(count for count in counts if 0 < count <= limit)
    if not normal:
        return 1
    index = max(math.ceil(TYPICAL_PERCENTILE * len(normal)) - 1, 0)
    return max(normal[index], 1)


def _runtime_evidence(runtimes: Sequence[int | None], count: int) -> tuple[int | None, float, int | None]:
    """Soma conhecida, cobertura e estimativa do dia (desconhecidos = mediana dos conhecidos)."""
    known = [minutes for minutes in runtimes if minutes]
    if not known or not count:
        return None, 0.0, None
    coverage = min(len(known) / count, 1.0)
    known_sum = sum(known)
    estimate = known_sum + round(median(known)) * max(count - len(known), 0)
    return known_sum, round(coverage, 2), estimate


def detect_bulk_days(
    per_day: Mapping[str, int],
    runtimes_by_day: Mapping[str, Sequence[int | None]] | None = None,
    *,
    limit: int = BULK_DAY_LIMIT,
) -> BulkReport:
    """
    Classifica os dias com mais de `limit` registros.

    `per_day` mapeia "AAAA-MM-DD" -> registros. `runtimes_by_day` traz, para cada dia,
    a duracao em minutos de cada registro (None quando desconhecida).
    """
    typical = typical_day(list(per_day.values()), limit)
    threshold = max(limit + 1, math.ceil(OUTLIER_FACTOR * typical))
    runtimes_by_day = runtimes_by_day or {}

    candidates: list[BulkDay] = []
    for iso, count in per_day.items():
        if count <= limit:
            continue
        known_sum, coverage, estimate = _runtime_evidence(runtimes_by_day.get(iso, ()), count)
        impossible = estimate is not None and coverage >= MIN_RUNTIME_COVERAGE and estimate > MAX_DAY_MINUTES
        plausible = estimate is not None and coverage >= TRUSTED_RUNTIME_COVERAGE and estimate <= PLAUSIBLE_DAY_MINUTES
        outlier = count >= threshold

        reasons: list[str] = []
        if impossible:
            reasons.append(REASON_IMPOSSIBLE_RUNTIME)
        reasons.append(REASON_OUTLIER if outlier else REASON_WITHIN_PATTERN)
        if plausible:
            reasons.append(REASON_PLAUSIBLE_RUNTIME)

        candidates.append(
            BulkDay(
                iso=iso,
                date=format_day(iso),
                count=int(count),
                suspected=impossible or (outlier and not plausible),
                reasons=reasons,
                runtime_minutes=known_sum,
                runtime_coverage=coverage,
            )
        )

    candidates.sort(key=lambda day: (-day.count, day.iso))
    return BulkReport(limit=limit, typical_day=typical, outlier_threshold=threshold, candidates=candidates)
