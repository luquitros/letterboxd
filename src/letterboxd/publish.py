"""Gera o site publico a partir de uma pasta de dados privada (o checkout do letterboxd-data).

    letterboxd-publish --data ../letterboxd-data --out build/site

Passos, todos sem rede e sem alterar a pasta de dados:

1. Copia so os arquivos da allowlist (`PRIVATE_ALLOWLIST`) para uma pasta temporaria. O resto do
   export (profile.csv com e-mail, deleted/, comentarios, watchlist...) nao e aberto.
2. Gera stats.json e o mapa a partir dessa copia. O mapa usa so o cache da TMDB que veio junto:
   filme sem cache fica fora do mapa (nada e consultado na TMDB aqui).
3. Renderiza as paginas na versao publica (sem films/film_meta) em `--out`.
4. Roda `check_public_dir` em `--out`; qualquer problema faz o comando falhar.

Antes de renderizar, confere a cobertura do cache da TMDB: sem `tmdb_cache.csv`, com menos de
`--min-coverage` dos filmes no cache (padrao 90%) ou com o mapa sem nenhum pais, o comando falha
e nada e gerado. Assim um site com mapa vazio nunca e publicado em silencio.
"""

from __future__ import annotations

import argparse
import logging
import os
import shutil
import tempfile
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from pathlib import Path

import pandas as pd

from .cache import cache_miss, carregar_cache
from .config import CONFIG, AppConfig
from .disclosure import optin_from_env
from .ingest import IngestResult, merge_rss
from .mapa import gerar_mapa
from .models import MovieRecord, split_list
from .pipeline import load_watched_csv
from .privacy import FORBIDDEN_DIRS, FORBIDDEN_NAMES, check_public_dir, install_log_redaction
from .rss import STORE_NAME, RSSError, load_store
from .site_renderer import render_docs_pages
from .stats import gerar_stats

logger = logging.getLogger(__name__)

# cobertura minima do cache da TMDB para publicar (fracao dos filmes com entrada no cache)
DEFAULT_MIN_COVERAGE = 0.9

# Unicos arquivos lidos da pasta privada: nomes exatos, na raiz.
PRIVATE_ALLOWLIST = ("watched.csv", "ratings.csv", "diary.csv", "tmdb_cache.csv", "rss_entries.csv")


class PublishError(Exception):
    """Configuracao invalida ou site que nao pode ser publicado."""


class CoverageError(PublishError):
    """Cache da TMDB ausente ou incompleto demais para publicar."""


def check_coverage(films: int, without_cache: int, countries: int, *, has_cache: bool, min_coverage: float) -> float:
    """Cobertura do cache (0 a 1). Levanta CoverageError se a publicacao sairia incompleta."""
    if not has_cache:
        raise CoverageError(
            "tmdb_cache.csv ausente na pasta de dados: o mapa e as secoes da TMDB sairiam vazios. "
            "Rode o backfill (letterboxd-match --backfill) no repositorio de dados."
        )
    coverage = (films - without_cache) / films if films else 0.0
    if coverage < min_coverage:
        raise CoverageError(
            f"cobertura do cache da TMDB em {coverage:.1%} ({films - without_cache} de {films} filmes), "
            f"abaixo do minimo de {min_coverage:.0%}. Rode o backfill para completar o cache."
        )
    if countries == 0:
        raise CoverageError("nenhum pais no mapa com o cache atual: confira o tmdb_cache.csv (formato ou conteudo).")
    return coverage


@dataclass(slots=True)
class PublishResult:
    out_dir: Path
    copied: list[str] = field(default_factory=list)
    ignored: list[str] = field(default_factory=list)
    films: int = 0
    countries: int = 0
    without_cache: int = 0
    coverage: float = 0.0
    rss: IngestResult | None = None


def stage_private_data(source: Path, work_dir: Path) -> tuple[list[str], list[str]]:
    """Copia a allowlist de `source` para `work_dir`. Devolve (copiados, sensiveis ignorados)."""
    if not source.is_dir():
        raise PublishError(f"pasta de dados nao encontrada: {source}")
    if not (source / "watched.csv").is_file():
        raise PublishError(f"{source} nao tem watched.csv (o unico arquivo obrigatorio)")
    work_dir.mkdir(parents=True, exist_ok=True)
    copied = []
    for name in PRIVATE_ALLOWLIST:
        path = source / name
        if path.is_file() and not path.is_symlink():
            shutil.copyfile(path, work_dir / name)
            copied.append(name)
    sensitive = FORBIDDEN_NAMES | FORBIDDEN_DIRS
    ignored = sorted(entry.name for entry in source.iterdir() if entry.name.lower() in sensitive and entry.name not in copied)
    return copied, ignored


def countries_from_cache(watched: pd.DataFrame, cache_path: Path) -> tuple[dict[str, list[str]], int]:
    """Filmes por pais usando so o cache da TMDB. Devolve (por pais, filmes sem cache)."""
    _, cache = carregar_cache(cache_path)
    by_country: dict[str, list[str]] = {}
    without_cache = 0
    for row in watched.itertuples(index=False):
        movie = MovieRecord.from_row(row)
        entry = cache.get(movie.cache_key)
        if entry is None:
            without_cache += 1
            continue
        if cache_miss(entry.countries):
            continue
        for country in split_list(entry.countries):
            by_country.setdefault(country, []).append(movie.name)
    return by_country, without_cache


def _check_paths(data_dir: Path, out_dir: Path) -> None:
    data, out = data_dir.resolve(), out_dir.resolve()
    if out == data or data in out.parents or out in data.parents:
        raise PublishError("--out nao pode ficar dentro da pasta de dados (nem conte-la)")


def build_public_site(
    data_dir: Path,
    out_dir: Path,
    *,
    site_url: str = "",
    config: AppConfig = CONFIG,
    min_coverage: float = DEFAULT_MIN_COVERAGE,
) -> PublishResult:
    """Gera o site publico de `data_dir` em `out_dir` (apagado e recriado) e revisa o resultado."""
    _check_paths(data_dir, out_dir)
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)

    with tempfile.TemporaryDirectory(prefix="letterboxd-data-") as tmp:
        work = Path(tmp)
        copied, ignored = stage_private_data(data_dir, work)
        # RSS acumulado pelo repositorio privado: completa o export nas copias de trabalho
        rss = merge_rss(work, load_store(work / STORE_NAME)) if (work / STORE_NAME).exists() else None
        run_config = replace(
            config,
            data_dir=work,
            docs_dir=out_dir,
            tmdb_api_key="",
            csv_path=work / "watched.csv",
            ratings_path=work / "ratings.csv",
            diary_path=work / "diary.csv",
            cache_path=work / "tmdb_cache.csv",
            output_html=out_dir / "mapa_cinema.html",
            stats_json=out_dir / "stats.json",
            site_url=site_url or config.site_url,
        )
        watched = load_watched_csv(run_config.csv_path)
        by_country, without_cache = countries_from_cache(watched, run_config.cache_path)
        try:
            coverage = check_coverage(
                len(watched), without_cache, len(by_country), has_cache=run_config.cache_path.exists(), min_coverage=min_coverage
            )
        except CoverageError:
            shutil.rmtree(out_dir)
            raise
        gerar_stats(
            run_config.csv_path,
            run_config.stats_json,
            run_config.ratings_path if run_config.ratings_path.exists() else None,
            diary_path=run_config.diary_path if run_config.diary_path.exists() else None,
            cache_path=run_config.cache_path if run_config.cache_path.exists() else None,
        )
        optin = optin_from_env()
        gerar_mapa(by_country, str(run_config.output_html), public=True, titles="mapa_titulos" in optin)
        render_docs_pages(config=run_config, public=True)

    problems = check_public_dir(out_dir, secrets=[config.tmdb_api_key])
    if problems:
        shutil.rmtree(out_dir)  # nada do que falhou fica para um upload acidental
        raise PublishError("o site gerado nao passou na revisao de privacidade:\n" + "\n".join(f"  - {p}" for p in problems))
    return PublishResult(out_dir, copied, ignored, films=len(watched), countries=len(by_country), without_cache=without_cache, coverage=coverage, rss=rss)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Gera o site publico a partir da pasta de dados privada.")
    parser.add_argument("--data", type=Path, required=True, help="pasta com watched.csv, diary.csv, ratings.csv e tmdb_cache.csv")
    parser.add_argument("--out", type=Path, default=Path("build/site"), help="pasta do site gerado (apagada e recriada)")
    parser.add_argument("--site-url", default="", help="endereco publicado, para as tags Open Graph")
    parser.add_argument(
        "--min-coverage",
        type=float,
        default=None,
        help=f"cobertura minima do cache da TMDB, de 0 a 1 (padrao: LETTERBOXD_MIN_COVERAGE ou {DEFAULT_MIN_COVERAGE})",
    )
    args = parser.parse_args(argv)
    try:
        min_coverage = args.min_coverage if args.min_coverage is not None else float(os.getenv("LETTERBOXD_MIN_COVERAGE") or DEFAULT_MIN_COVERAGE)
    except ValueError:
        parser.error("LETTERBOXD_MIN_COVERAGE precisa ser um numero de 0 a 1")
    if not 0 <= min_coverage <= 1:
        parser.error("--min-coverage precisa estar entre 0 e 1")

    logging.basicConfig(level=logging.INFO, format="%(message)s")
    install_log_redaction([CONFIG.tmdb_api_key])
    try:
        result = build_public_site(args.data, args.out, site_url=args.site_url.rstrip("/"), min_coverage=min_coverage)
    except (PublishError, RSSError, FileNotFoundError, ValueError) as exc:
        logger.error("Nada foi gerado: %s", exc)
        _write_step_summary(["### Publicacao bloqueada", "", f"- {exc}"] if isinstance(exc, CoverageError) else [])
        return 1
    # so contagens e nomes de arquivo: nada de titulo ou dado pessoal no log
    logger.info("Lidos da pasta de dados: %s", ", ".join(result.copied))
    if result.ignored:
        logger.info("Ignorados de proposito (nunca abertos): %s", ", ".join(result.ignored))
    if result.rss is not None:
        r = result.rss
        logger.info(
            "RSS (depois do export, que vai ate %s): %s visualizacao(oes) nova(s), %s filme(s) novo(s), %s nota(s) atualizada(s); %s ja estavam no export.",
            r.export_until or "?", r.new_viewings, r.new_films, r.rating_updates, r.already_in_export,
        )
    logger.info(
        "Filmes: %s | paises no mapa: %s | filmes sem cache da TMDB: %s | cobertura: %.1f%%",
        result.films, result.countries, result.without_cache, result.coverage * 100,
    )
    logger.info("Site publico em %s (revisao de privacidade ok).", result.out_dir)
    _write_step_summary(
        [f"- Cobertura do cache da TMDB: {result.films - result.without_cache} de {result.films} filmes ({result.coverage:.1%}); {result.countries} paises no mapa"]
    )
    return 0


def _write_step_summary(lines: Sequence[str]) -> None:
    """Resumo do run no GitHub Actions (so contagens)."""
    target = os.getenv("GITHUB_STEP_SUMMARY")
    if target and lines:
        with open(target, "a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    raise SystemExit(main())
