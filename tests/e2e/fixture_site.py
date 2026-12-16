"""Gera um site completo com dados sinteticos para os testes de navegador e o Lighthouse.

    python -m tests.e2e.fixture_site build/e2e-site

Os dados sao deterministicos (semente fixa) e nao saem de nenhum export real. Incluem
casos dificeis de proposito: um dia de importacao em massa, reassistidos, filmes sem nota,
sem cache da TMDB, e titulos com `</script>` e HTML para provar que o escape funciona.
"""

from __future__ import annotations

import csv
import io
import random
import sys
from datetime import date, timedelta
from pathlib import Path

from letterboxd.config import AppConfig
from letterboxd.mapa import gerar_mapa
from letterboxd.models import split_list
from letterboxd.site_renderer import render_docs_pages
from letterboxd.stats import gerar_stats

# titulos que tentam quebrar o HTML; se o escape falhar, o teste de navegador acha o <img> injetado
HOSTILE_TITLES = ['</script><img src=x onerror="window.__xss=1">', 'Tom & Jerry "<b>Live</b>"']

COUNTRIES = ["United States of America", "Japan", "France", "Brazil", "South Korea", "Italy", "United Kingdom", "Germany", "Hong Kong", "Mexico"]
GENRES = ["Drama", "Comedy", "Horror", "Science Fiction", "Animation", "Thriller", "Romance", "Documentary", "Crime", "Action"]
DIRECTORS = [f"Diretora {chr(65 + i)}" for i in range(14)]
LANGUAGES = ["en", "ja", "fr", "pt", "ko", "it", "de"]
# escala real (--films 1300): mais paises, como num historico de verdade (o site no ar tinha 44)
EXTRA_COUNTRIES = [
    "Spain", "Canada", "Australia", "India", "China", "Taiwan", "Sweden", "Denmark", "Norway", "Finland",
    "Poland", "Russia", "Argentina", "Chile", "Colombia", "Portugal", "Belgium", "Netherlands", "Austria",
    "Switzerland", "Ireland", "Iran", "Turkey", "Egypt", "Nigeria", "South Africa", "Thailand",
    "Philippines", "Indonesia", "Israel", "Greece", "Hungary", "Czech Republic", "Romania", "New Zealand",
]
DEFAULT_FILMS = 140
REAL_SCALE_FILMS = 1300


def _rows_to_csv(header: list[str], rows: list[list[object]]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return buffer.getvalue()


def build_data(
    data_dir: Path, seed: int = 42, *, posters: bool = True, n_films: int = DEFAULT_FILMS
) -> dict[str, list[str]]:
    """Escreve watched/ratings/diary/tmdb_cache em `data_dir`; devolve {pais: [titulos]} para o mapa.

    `n_films` acima do padrao gera a escala de um historico real (diario com ~3 registros por
    filme ao longo de 8 anos e ~45 paises); o padrao mantem a fixture dos testes de navegador.
    """
    rng = random.Random(seed)
    extra = random.Random(seed + 1)  # campos novos (votos, atraso de registro) sem mexer na sequencia de `rng`
    data_dir.mkdir(parents=True, exist_ok=True)
    real_scale = n_films > DEFAULT_FILMS
    countries_pool = COUNTRIES + EXTRA_COUNTRIES if real_scale else COUNTRIES

    films = [(f"Filme {i:03d}", str(rng.randint(1950, 2024))) for i in range(n_films)] + [(t, "2001") for t in HOSTILE_TITLES]
    start = date(2018, 1, 1) if real_scale else date(2022, 1, 1)
    span_days = 8 * 365 + 300 if real_scale else 3 * 365 + 300
    diary: list[list[object]] = []
    seen: set[tuple[str, str]] = set()
    for _ in range(3 * n_films if real_scale else 320):
        name, year = rng.choice(films)
        watched = start + timedelta(days=rng.randint(0, span_days))
        rating = rng.choice(["", "2", "2.5", "3", "3.5", "4", "4.5", "5"])
        rewatch = "Yes" if (name, year) in seen and rng.random() < 0.6 else ""
        seen.add((name, year))
        logged = watched + timedelta(days=extra.choice([0, 0, 0, 0, 1, 2, 5, 12, 40]))
        diary.append([logged.isoformat(), name, year, "https://example.invalid/d", rating, rewatch, "", watched.isoformat()])
    # importacao em massa: 30 registros no mesmo dia
    bulk_day = date(2023, 6, 18).isoformat()
    for name, year in films[:30]:
        diary.append([bulk_day, name, year, "https://example.invalid/d", "", "", "", bulk_day])
        seen.add((name, year))
    diary.sort(key=lambda row: str(row[7]))

    watched_rows = [[d[0], d[1], d[2], "https://example.invalid/f"] for d in diary if not d[5]]
    unique_watched = list({(r[1], r[2]): r for r in watched_rows}.values())
    latest_rating: dict[tuple[str, str], list[object]] = {}
    for d in diary:
        if d[4]:
            latest_rating[(str(d[1]), str(d[2]))] = [d[0], d[1], d[2], "https://example.invalid/f", d[4]]

    cache: list[list[object]] = []
    by_country: dict[str, list[str]] = {}
    for index, (name, year) in enumerate(films):
        if index % 23 == 22:  # alguns sem correspondencia na TMDB
            cache.append([name, year, "__NOT_FOUND__", "", "", "", "", "", "", "", "", "", "2", ""])
            continue
        countries = rng.sample(countries_pool, k=rng.choice([1, 1, 1, 2]))
        for country in countries:
            by_country.setdefault(country, []).append(name)
        cache.append(
            [
                name,
                year,
                "|".join(countries),
                "2024-01-01T00:00:00+00:00",
                str(1000 + index),
                "|".join(rng.sample(GENRES, k=rng.choice([1, 2, 3]))),
                rng.choice(DIRECTORS),
                "|".join(f"Ator {rng.randint(1, 40)}" for _ in range(3)),
                str(rng.randint(70, 190)),
                rng.choice(LANGUAGES),
                f"/poster{index:03d}.jpg" if posters else "",
                f"{rng.uniform(5.0, 8.8):.1f}",
                "2",
                str(extra.choice([30, 120, 300, 800, 2400, 4000, 9000, 25000])),
            ]
        )

    (data_dir / "diary.csv").write_text(
        _rows_to_csv(["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Tags", "Watched Date"], diary), encoding="utf-8"
    )
    (data_dir / "watched.csv").write_text(_rows_to_csv(["Date", "Name", "Year", "Letterboxd URI"], unique_watched), encoding="utf-8")
    (data_dir / "ratings.csv").write_text(
        _rows_to_csv(["Date", "Name", "Year", "Letterboxd URI", "Rating"], list(latest_rating.values())), encoding="utf-8"
    )
    (data_dir / "tmdb_cache.csv").write_text(
        _rows_to_csv(
            ["Name", "Year", "Countries", "FetchedAt", "TmdbId", "Genres", "Directors", "Cast", "Runtime", "Language", "Poster", "VoteAverage", "DetailsVersion", "VoteCount"],
            cache,
        ),
        encoding="utf-8",
    )
    return {country: titles for country, titles in by_country.items() if split_list(country)}


def build_private_folder(data_dir: Path) -> Path:
    """Pasta como o checkout do letterboxd-data: CSVs usados + partes sensiveis do export.

    `profile.csv` (com e-mail) e `deleted/` estao ali de proposito: o publish nao pode le-los nem
    deixa-los chegar ao site.
    """
    build_data(data_dir)
    (data_dir / "profile.csv").write_text("Date Joined,Username,Email\n2020-01-01,pessoa,pessoa.teste@dominio.invalid\n", encoding="utf-8")
    (data_dir / "deleted").mkdir(exist_ok=True)
    (data_dir / "deleted" / "diary.csv").write_text("Date,Name,Year\n2021-01-01,Filme Apagado,2001\n", encoding="utf-8")
    (data_dir / "comments.csv").write_text("Date,Content\n2021-01-01,comentario privado\n", encoding="utf-8")
    _write_rss_store(data_dir)
    return data_dir


def _write_rss_store(data_dir: Path) -> None:
    """RSS acumulado: repete o ultimo registro do diario e soma duas visualizacoes depois do export."""
    from letterboxd.rss import RssEntry, save_store

    with (data_dir / "diary.csv").open(encoding="utf-8", newline="") as handle:
        last = max(csv.DictReader(handle), key=lambda r: r["Date"])
    end = date.fromisoformat(last["Date"])
    after = [(end + timedelta(days=d)).isoformat() for d in (1, 2)]
    save_store(
        data_dir / "rss_entries.csv",
        [
            RssEntry("letterboxd-watch-900001", "watch", last["Date"], last["Watched Date"], last["Name"], last["Year"], last["Rating"], False, ""),
            RssEntry("letterboxd-review-900002", "review", after[0], after[0], "Filme do RSS", "2024", "4.5", False, "990001"),
            RssEntry("letterboxd-watch-900003", "watch", after[1], after[1], last["Name"], last["Year"], "", True, ""),
        ],
    )


def build_site(out_dir: Path, *, posters: bool = True, public: bool = False, n_films: int = DEFAULT_FILMS, diary: bool = True) -> Path:
    """Monta o site em `out_dir` (pagina inicial, dashboard, wrapped, mapa, estaticos).

    `posters=False` deixa os filmes sem poster: e o modo do Lighthouse CI, que roda com rede de
    verdade e, com posteres ficticios, mediria 404 da TMDB em vez do site. `public=True` gera a
    versao de publicacao (sem historico individual), como o workflow do Pages. `diary=False`
    gera o stats.json so com o watched.csv: um registro por titulo, na data do registro.
    """
    data_dir = out_dir.parent / f"{out_dir.name}-data"
    by_country = build_data(data_dir, posters=posters, n_films=n_films)
    config = AppConfig(
        base_dir=out_dir.parent,
        data_dir=data_dir,
        docs_dir=out_dir,
        tmdb_api_key="",
        cache_ttl_days=0,
        csv_path=data_dir / "watched.csv",
        ratings_path=data_dir / "ratings.csv",
        diary_path=data_dir / "diary.csv",
        cache_path=data_dir / "tmdb_cache.csv",
        output_html=out_dir / "mapa_cinema.html",
        stats_json=out_dir / "stats.json",
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    gerar_stats(config.csv_path, config.stats_json, config.ratings_path, diary_path=config.diary_path if diary else None, cache_path=config.cache_path)
    gerar_mapa(by_country, str(config.output_html), public=public)
    render_docs_pages(config=config, public=public)
    return out_dir


if __name__ == "__main__":
    argv = sys.argv[1:]
    n_films = DEFAULT_FILMS
    if "--films" in argv:  # --films 1300: escala de um historico real (Lighthouse CI)
        index = argv.index("--films")
        n_films = int(argv[index + 1])
        del argv[index : index + 2]
    args = [a for a in argv if not a.startswith("--")]
    target = Path(args[0] if args else "build/e2e-site").resolve()
    if "--private-folder" in argv:
        build_private_folder(target)
    else:
        build_site(target, posters="--no-posters" not in argv, public="--public" in argv, n_films=n_films, diary="--no-diary" not in argv)
    print(target)
