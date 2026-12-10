"""Liga cada filme do export a um filme da TMDB, na ordem do mais confiavel ao menos.

1. `overrides.csv` (correcao manual): `Name,Year,TmdbId`. `TmdbId` numerico forca aquele filme;
   `ignore` marca como "nao encontrado" e nunca mais busca. Sempre vence.
2. cache (`tmdb_cache.csv`): entrada com detalhes atuais e usada como esta, a menos que o RSS
   aponte outro id (o RSS e a ligacao feita pelo proprio Letterboxd).
3. id vindo do RSS (`tmdb:movieId` em `rss_entries.csv`): detalhes direto pelo id, sem busca.
4. busca por titulo com o ano conferido (+/-1); sem resultado compativel, "nao encontrado".
"""

from __future__ import annotations

import argparse
import csv
import logging
import os
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path

from .ingest import norm
from .models import CacheEntry, CacheKey, MovieRecord
from .rss import STORE_NAME, RssEntry, load_store

logger = logging.getLogger(__name__)

OVERRIDE_COLUMNS = ["Name", "Year", "TmdbId"]
IGNORE = "ignore"

# fontes, para o resumo (contagens)
FROM_OVERRIDE = "override"
FROM_CACHE = "cache"
FROM_RSS = "rss"
FROM_SEARCH = "busca"


class OverridesError(ValueError):
    """overrides.csv com formato invalido (a mensagem cita a linha, nao o titulo)."""


@dataclass(frozen=True, slots=True)
class Plan:
    """O que fazer com um filme: usar o cache, buscar por id, buscar por titulo ou marcar ignorado."""

    source: str
    tmdb_id: str = ""  # para buscar por id (override ou RSS)
    ignore: bool = False
    use_cache: bool = False


def _key(name: str, year: str) -> tuple[str, str]:
    return norm(name), year.strip()


def load_overrides(path: Path) -> dict[tuple[str, str], str]:
    """(nome normalizado, ano) -> id numerico ou "ignore"."""
    if not path.exists():
        return {}
    overrides: dict[tuple[str, str], str] = {}
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames or [c.strip() for c in reader.fieldnames[:3]] != OVERRIDE_COLUMNS:
            raise OverridesError(f"{path.name}: o cabecalho precisa comecar com {','.join(OVERRIDE_COLUMNS)}")
        for line, row in enumerate(reader, start=2):
            name, year, value = (str(row.get(c) or "").strip() for c in OVERRIDE_COLUMNS)
            if not name:
                raise OverridesError(f"{path.name}, linha {line}: Name vazio")
            value = value.lower() if value.lower() == IGNORE else value
            if value != IGNORE and not (value.isdigit() and int(value) > 0):
                raise OverridesError(f"{path.name}, linha {line}: TmdbId precisa ser um numero ou '{IGNORE}'")
            overrides[_key(name, year)] = value
    return overrides


def rss_hints(entries: Iterable[RssEntry]) -> dict[tuple[str, str], str]:
    """(nome normalizado, ano) -> id da TMDB, pelo RSS acumulado (a entrada mais recente vence)."""
    hints: dict[tuple[str, str], str] = {}
    for entry in sorted(entries, key=lambda e: (e.published, e.guid)):
        if entry.tmdb_id:
            hints[_key(entry.film_title, entry.film_year)] = entry.tmdb_id
    return hints


def plan(
    movie: MovieRecord,
    cached: CacheEntry | None,
    *,
    overrides: dict[tuple[str, str], str],
    hints: dict[tuple[str, str], str],
    is_hit: Callable[[CacheEntry | None], bool],
) -> Plan:
    key = _key(movie.name, movie.year)
    forced = overrides.get(key)
    if forced == IGNORE:
        return Plan(FROM_OVERRIDE, ignore=True)
    if forced:
        if cached is not None and cached.tmdb_id == forced and cached.has_details:
            return Plan(FROM_OVERRIDE, use_cache=True)
        return Plan(FROM_OVERRIDE, tmdb_id=forced)

    hint = hints.get(key, "")
    if is_hit(cached):
        assert cached is not None
        if not hint or cached.tmdb_id == hint:
            return Plan(FROM_CACHE, use_cache=True)
        # o cache veio de uma busca que discorda do Letterboxd (ou e um "nao encontrado"): corrige
        return Plan(FROM_RSS, tmdb_id=hint)
    if hint:
        return Plan(FROM_RSS, tmdb_id=hint)
    return Plan(FROM_SEARCH)


def films_to_match(watched_names: Iterable[CacheKey], entries: Iterable[RssEntry]) -> list[MovieRecord]:
    """Filmes do watched.csv mais os que so existem no RSS acumulado (sem repetir)."""
    seen: set[tuple[str, str]] = set()
    films: list[MovieRecord] = []
    for name, year in list(watched_names) + [(e.film_title, e.film_year) for e in entries]:
        key = _key(name, year)
        if name and key not in seen:
            seen.add(key)
            films.append(MovieRecord(name=name.strip(), year=year.strip()))
    return films


class BackfillAborted(RuntimeError):
    """A TMDB falhou para um bloco inteiro: para aqui, com o que ja foi salvo preservado."""


def update_cache(
    data_dir: Path,
    api_key: str,
    *,
    limit: int | None = 300,
    checkpoint_every: int = 50,
    sleep_fn: Callable[[float], object] | None = None,
    search_fn: Callable[[str, str, str], object] | None = None,
    by_id_fn: Callable[[str, str], object] | None = None,
) -> dict[str, int]:
    """Atualiza `tmdb_cache.csv` em `data_dir` para os filmes do export e do RSS acumulado.

    So o cache e escrito. `limit` limita as consultas por execucao (o resto fica para a proxima);
    `None` e o backfill, sem teto. O cache e gravado a cada `checkpoint_every` filmes (troca
    atomica do arquivo), entao uma execucao interrompida perde no maximo um bloco e a proxima
    retoma de onde parou: o que ja esta no cache nao e consultado de novo.
    """
    import pandas as pd

    from .cache import carregar_cache, salvar_cache
    from .pipeline import enrich_movies_with_countries, is_cache_hit, load_watched_csv
    from .tmdb import buscar_detalhes, buscar_por_id

    watched = load_watched_csv(data_dir / "watched.csv")
    entries = load_store(data_dir / STORE_NAME)
    overrides = load_overrides(data_dir / "overrides.csv")
    hints = rss_hints(entries)
    films = films_to_match(zip(watched["Name"].astype(str), watched["Year"].astype(str), strict=True), entries)

    cache_path = data_dir / "tmdb_cache.csv"
    cache_df, cache = carregar_cache(cache_path)
    pending = [f for f in films if not plan(f, cache.get(f.cache_key), overrides=overrides, hints=hints, is_hit=is_cache_hit).use_cache]
    batch = pending if limit is None else pending[: max(limit, 0)]
    step = max(checkpoint_every, 1)

    counts = {"consultados": 0, "por_correcao": 0, "pelo_rss": 0, "por_busca": 0, "ignorados": 0, "falhas": 0, "salvos": 0}
    try:
        for start in range(0, len(batch), step):
            chunk = batch[start : start + step]
            frame = pd.DataFrame([{"Name": f.name, "Year": f.year} for f in chunk], columns=["Name", "Year"])
            new_entries, _, _, summary = enrich_movies_with_countries(
                frame,
                cache,
                tmdb_api_key=api_key,
                logger=logger,
                # o intervalo entre requisicoes fica com o RATE_LIMITER da tmdb.py (vale para todas)
                sleep_fn=sleep_fn or (lambda _seconds: None),
                buscar_detalhes_fn=search_fn or buscar_detalhes,  # type: ignore[arg-type]
                buscar_por_id_fn=by_id_fn or buscar_por_id,  # type: ignore[arg-type]
                overrides=overrides,
                hints=hints,
            )
            # checkpoint: grava o bloco antes de seguir (salvar_cache troca o arquivo de forma atomica)
            salvar_cache(cache_df, new_entries, cache_path)
            cache_df, cache = carregar_cache(cache_path)
            counts["consultados"] += summary.api_requests
            counts["por_correcao"] += summary.from_override
            counts["pelo_rss"] += summary.from_rss
            counts["por_busca"] += summary.from_search
            counts["ignorados"] += summary.ignored_by_override
            counts["falhas"] += summary.temporary_failures
            counts["salvos"] += len(new_entries)
            logger.info("Checkpoint: %s de %s filme(s) processado(s); cache salvo.", min(start + step, len(batch)), len(batch))
            if summary.api_requests >= 5 and summary.temporary_failures == summary.api_requests:
                raise BackfillAborted(
                    f"todas as {summary.api_requests} consultas do ultimo bloco falharam (TMDB fora do ar?); "
                    "o que ja foi salvo fica no cache e a proxima execucao continua dali."
                )
    finally:
        counts.update(filmes=len(films), pendentes=len(pending), para_depois=len(pending) - len(batch))
    return counts


def cache_coverage(data_dir: Path) -> tuple[int, int]:
    """(filmes do watched.csv e do RSS com entrada no cache, total). "Nao encontrado" conta como coberto."""
    from .cache import carregar_cache
    from .pipeline import load_watched_csv

    watched = load_watched_csv(data_dir / "watched.csv")
    films = films_to_match(zip(watched["Name"].astype(str), watched["Year"].astype(str), strict=True), load_store(data_dir / STORE_NAME))
    _, cache = carregar_cache(data_dir / "tmdb_cache.csv")
    return sum(1 for f in films if f.cache_key in cache), len(films)


def _write_step_summary(lines: Sequence[str]) -> None:
    """Resumo no GitHub Actions (so contagens)."""
    target = os.getenv("GITHUB_STEP_SUMMARY")
    if target:
        with open(target, "a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")


def main(argv: Sequence[str] | None = None) -> int:
    import signal

    from .privacy import install_log_redaction
    from .tmdb import RATE_LIMITER, TMDBAuthError

    parser = argparse.ArgumentParser(description="Atualiza o tmdb_cache.csv da pasta de dados (overrides > cache > RSS > busca).")
    parser.add_argument("--data", type=Path, required=True, help="pasta com watched.csv (e rss_entries.csv, overrides.csv)")
    parser.add_argument("--limit", type=int, default=300, help="maximo de consultas a TMDB nesta execucao")
    parser.add_argument("--backfill", action="store_true", help="sem teto de consultas: reconstroi o cache inteiro (retomavel)")
    parser.add_argument("--rate", type=float, default=20.0, help="maximo de requisicoes por segundo a TMDB (padrao 20)")
    parser.add_argument("--checkpoint-every", type=int, default=50, help="grava o cache a cada N filmes (padrao 50)")
    parser.add_argument("--min-coverage", type=float, default=0.0, help="sai com 1 se a cobertura final ficar abaixo disso (0 a 1)")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    api_key = os.getenv("TMDB_API_KEY", "").strip()
    install_log_redaction([api_key])
    if not api_key:
        logger.error("TMDB_API_KEY nao definida: nada foi consultado.")
        return 1
    if args.rate <= 0 or args.checkpoint_every <= 0 or not 0 <= args.min_coverage <= 1:
        logger.error("--rate e --checkpoint-every precisam ser positivos e --min-coverage entre 0 e 1.")
        return 2
    RATE_LIMITER.set_rate(args.rate)

    # cancelamento no Actions manda SIGTERM: vira KeyboardInterrupt, e o ultimo checkpoint fica no disco
    def _terminate(signum: int, frame: object) -> None:
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, _terminate)
    status = 0
    counts: dict[str, int] = {}
    try:
        counts = update_cache(args.data, api_key, limit=None if args.backfill else args.limit, checkpoint_every=args.checkpoint_every)
    except TMDBAuthError as exc:
        logger.error("Interrompido: %s", exc)
        status = 1
    except BackfillAborted as exc:
        logger.error("Interrompido: %s", exc)
        status = 1
    except KeyboardInterrupt:
        logger.error("Interrompido: o cache tem tudo ate o ultimo checkpoint; rode de novo para continuar.")
        status = 130
    except (OSError, ValueError) as exc:
        logger.error("Cache nao atualizado: %s", exc)
        return 1
    if counts:
        logger.info("TMDB: %s", ", ".join(f"{k.replace('_', ' ')} {v}" for k, v in counts.items()))
    try:
        covered, total = cache_coverage(args.data)
    except (OSError, ValueError):
        return status or 1
    ratio = covered / total if total else 0.0
    logger.info("Cobertura do cache: %s de %s filme(s) (%.1f%%).", covered, total, ratio * 100)
    _write_step_summary([f"- Cobertura do cache da TMDB: {covered} de {total} filme(s) ({ratio:.1%})"])
    if status == 0 and ratio < args.min_coverage:
        logger.error("Cobertura abaixo do minimo pedido (%.0f%%): rode de novo para continuar.", args.min_coverage * 100)
        status = 1
    return status


if __name__ == "__main__":
    raise SystemExit(main())
