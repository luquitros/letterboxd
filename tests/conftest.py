import shutil
import uuid
from collections.abc import Callable
from pathlib import Path

import pytest

from letterboxd.config import AppConfig

WATCHED_CSV = """Date,Name,Year,Letterboxd URI
2023-01-10,The Godfather,1972,https://boxd.it/abc
2023-03-15,Akira,1988,https://boxd.it/def
2023-07-23,Perfect Blue,1997,https://boxd.it/ghi
2024-02-01,Dune,2021,https://boxd.it/jkl
2024-05-10,Alien,1979,https://boxd.it/mno
"""

RATINGS_CSV = """Date,Name,Year,Letterboxd URI,Rating
2023-01-10,The Godfather,1972,https://boxd.it/abc,5
2023-03-15,Akira,1988,https://boxd.it/def,4.5
2023-07-23,Perfect Blue,1997,https://boxd.it/ghi,5
2024-02-01,Dune,2021,https://boxd.it/jkl,3.5
"""

CACHE_CSV = """Name,Year,Countries
The Godfather,1972,United States of America
Akira,1988,Japan
"""


@pytest.fixture
def workspace_tmp_path() -> Path:
    base_dir = Path.cwd() / ".test-workspace"
    base_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir = base_dir / f"case-{uuid.uuid4().hex}"
    tmp_dir.mkdir()
    try:
        yield tmp_dir
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@pytest.fixture
def watched_csv(workspace_tmp_path: Path) -> Path:
    path = workspace_tmp_path / "watched.csv"
    path.write_text(WATCHED_CSV, encoding="utf-8")
    return path


@pytest.fixture
def ratings_csv(workspace_tmp_path: Path) -> Path:
    path = workspace_tmp_path / "ratings.csv"
    path.write_text(RATINGS_CSV, encoding="utf-8")
    return path


@pytest.fixture
def cache_csv(workspace_tmp_path: Path) -> Path:
    path = workspace_tmp_path / "cache.csv"
    path.write_text(CACHE_CSV, encoding="utf-8")
    return path


DIARY_CSV = """Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2023-01-11,The Godfather,1972,https://boxd.it/a1,5,,,2023-01-10
2023-03-16,Akira,1988,https://boxd.it/a2,4.5,,,2023-03-15
2023-07-23,Perfect Blue,1997,https://boxd.it/a3,5,,,2023-07-20
2024-02-01,Dune,2021,https://boxd.it/a4,3.5,,,2024-02-01
2024-06-01,Akira,1988,https://boxd.it/a5,5,Yes,,2024-06-01
"""

DETAILED_CACHE_CSV = """Name,Year,Countries,FetchedAt,TmdbId,Genres,Directors,Cast,Runtime,Language,Poster,VoteAverage,DetailsVersion
The Godfather,1972,United States of America,,238,Drama|Crime,Francis Ford Coppola,Marlon Brando|Al Pacino,175,en,/god.jpg,8.7,2
Akira,1988,Japan,,149,Animation|Science Fiction|Action,Katsuhiro Otomo,Mitsuo Iwata,124,ja,/akira.jpg,8.0,2
Perfect Blue,1997,Japan,,10494,Animation|Thriller|Horror,Satoshi Kon,Junko Iwao,81,ja,/pb.jpg,8.2,2
Dune,2021,United States of America|Canada,,438631,Science Fiction|Adventure,Denis Villeneuve,Timothee Chalamet,155,en,/dune.jpg,7.8,2
Alien,1979,__NOT_FOUND__,,,,,,,,,,2
"""


@pytest.fixture
def diary_csv(workspace_tmp_path: Path) -> Path:
    path = workspace_tmp_path / "diary.csv"
    path.write_text(DIARY_CSV, encoding="utf-8")
    return path


@pytest.fixture
def detailed_cache_csv(workspace_tmp_path: Path) -> Path:
    path = workspace_tmp_path / "tmdb_cache.csv"
    path.write_text(DETAILED_CACHE_CSV, encoding="utf-8")
    return path


@pytest.fixture
def make_config() -> Callable[..., AppConfig]:
    def factory(base: Path, *, tmdb_api_key: str = "fake-key", stats_json: Path | None = None) -> AppConfig:
        data_dir = base / "data"
        docs_dir = base / "docs"
        return AppConfig(
            base_dir=base,
            data_dir=data_dir,
            docs_dir=docs_dir,
            tmdb_api_key=tmdb_api_key,
            cache_ttl_days=0,
            csv_path=data_dir / "watched.csv",
            ratings_path=data_dir / "ratings.csv",
            diary_path=data_dir / "diary.csv",
            cache_path=data_dir / "tmdb_cache.csv",
            output_html=docs_dir / "mapa_cinema.html",
            stats_json=stats_json or docs_dir / "stats.json",
        )

    return factory
