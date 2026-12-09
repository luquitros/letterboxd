"""Soma as entradas acumuladas do RSS as copias de trabalho do export, sem duplicar.

Regras (sempre sobre as COPIAS em `work_dir`; os arquivos do repositorio privado nao mudam):

- o export manda ate a data dele: entradas do RSS registradas antes do ultimo registro do
  `diary.csv` sao ignoradas (o export ja as tem, com edicoes e exclusoes aplicadas);
- dali em diante, uma entrada do RSS so vira visualizacao nova se o diario nao tiver a mesma
  visualizacao: mesma data assistida e mesmo filme. "Mesmo filme" e o mesmo `tmdb:movieId`
  quando os dois lados tem id (o do diario vem do cache da TMDB); senao, nome normalizado + ano.
  A comparacao e por contagem: dois registros do mesmo filme no mesmo dia continuam dois;
- filme que nao esta no `watched.csv` entra nele; a nota mais recente do RSS atualiza o
  `ratings.csv` (o export guarda a nota atual de cada filme);
- `diary.csv` e `ratings.csv` so recebem linhas se ja existirem.
"""

from __future__ import annotations

import logging
import unicodedata
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from .rss import RssEntry

logger = logging.getLogger(__name__)

# perto de 50 entradas, o feed pode ter cortado atividades antigas
FEED_FULL_THRESHOLD = 45

type FilmKey = tuple[str, str]  # (nome normalizado, ano)


@dataclass(slots=True)
class IngestResult:
    new_viewings: int = 0
    new_films: int = 0
    rating_updates: int = 0
    already_in_export: int = 0
    before_export: int = 0
    # (Name, Year) do watched.csv -> id da TMDB vindo do RSS; alimenta o matching da TMDB
    tmdb_hints: dict[tuple[str, str], str] = field(default_factory=dict)
    export_until: str = ""
    gap_days: int = 0


def norm(name: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


def _year(value: object) -> str:
    return str(value).split(".", 1)[0].strip()


def _read(path: Path) -> pd.DataFrame | None:
    return pd.read_csv(path, dtype=str, keep_default_na=False) if path.exists() else None


def _iso(value: str) -> str:
    parsed = pd.to_datetime(value, errors="coerce")
    return "" if pd.isna(parsed) else parsed.date().isoformat()


def _tmdb_ids(cache: pd.DataFrame | None) -> dict[FilmKey, str]:
    if cache is None or "TmdbId" not in cache.columns:
        return {}
    return {(norm(str(r["Name"])), _year(r["Year"])): str(r["TmdbId"]) for r in cache.to_dict("records") if str(r.get("TmdbId", "")).isdigit()}


def _append(frame: pd.DataFrame, rows: list[dict[str, str]]) -> pd.DataFrame:
    if not rows:
        return frame
    return pd.concat([frame, pd.DataFrame(rows).reindex(columns=frame.columns, fill_value="")], ignore_index=True)


def merge_rss(work_dir: Path, entries: Sequence[RssEntry]) -> IngestResult:
    """Soma `entries` aos CSVs de `work_dir`. Devolve contagens (nada de titulos)."""
    result = IngestResult()
    watched = _read(work_dir / "watched.csv")
    if watched is None or not entries:
        return result
    diary = _read(work_dir / "diary.csv")
    ratings = _read(work_dir / "ratings.csv")
    ids = _tmdb_ids(_read(work_dir / "tmdb_cache.csv"))

    # ate onde o export vai: ultimo registro do diario (ou do watched, sem diario)
    log_dates = [_iso(str(v)) for v in (diary if diary is not None else watched).get("Date", [])]
    result.export_until = max((d for d in log_dates if d), default="")

    films: dict[FilmKey, tuple[str, str]] = {}
    for row in watched.to_dict("records"):
        films.setdefault((norm(str(row["Name"])), _year(row["Year"])), (str(row["Name"]), _year(row["Year"])))
    by_tmdb = {ids[key]: key for key in films if key in ids}

    # visualizacoes do diario por data assistida: lista de (id ou "", chave do filme)
    viewings: dict[str, list[tuple[str, FilmKey]]] = defaultdict(list)
    if diary is not None:
        column = "Watched Date" if "Watched Date" in diary.columns else "Date"
        for row in diary.to_dict("records"):
            when = _iso(str(row.get(column, "")))
            film_key = (norm(str(row.get("Name", ""))), _year(row.get("Year", "")))
            if when:
                viewings[when].append((ids.get(film_key, ""), film_key))

    rated = {(norm(str(r["Name"])), _year(r["Year"])): i for i, r in enumerate(ratings.to_dict("records"))} if ratings is not None else {}
    new_watched: list[dict[str, str]] = []
    new_diary: list[dict[str, str]] = []
    new_ratings: list[dict[str, str]] = []

    # do mais antigo ao mais novo: com o mesmo filme duas vezes, a nota mais recente vale
    for entry in sorted(entries, key=lambda e: (e.published, e.watched_date, e.guid)):
        if result.export_until and entry.published and entry.published < result.export_until:
            result.before_export += 1
            continue
        key = (by_tmdb.get(entry.tmdb_id) if entry.tmdb_id else None) or (norm(entry.film_title), entry.film_year)
        when = entry.watched_date or entry.published

        match = next(
            (
                i
                for i, (tmdb_id, film) in enumerate(viewings.get(when, []))
                if (entry.tmdb_id and tmdb_id and tmdb_id == entry.tmdb_id) or film == key
            ),
            None,
        )
        if key not in films:
            films[key] = (entry.film_title, entry.film_year)
            if entry.tmdb_id:
                by_tmdb[entry.tmdb_id] = key
            new_watched.append({"Date": when, "Name": entry.film_title, "Year": entry.film_year, "Letterboxd URI": ""})
            result.new_films += 1
        if entry.tmdb_id:
            result.tmdb_hints[films[key]] = entry.tmdb_id

        if match is not None:
            viewings[when].pop(match)  # consumida: um segundo registro igual no mesmo dia conta
            result.already_in_export += 1
        elif when:
            result.new_viewings += 1
            if diary is not None:
                name, year = films[key]
                new_diary.append(
                    {"Date": entry.published or when, "Name": name, "Year": year, "Letterboxd URI": "", "Rating": entry.rating, "Rewatch": "Yes" if entry.rewatch else "", "Watched Date": when}
                )

        if ratings is not None and entry.rating:
            index = rated.get(key)
            if index is None:
                rated[key] = len(ratings) + len(new_ratings)
                name, year = films[key]
                new_ratings.append({"Date": when, "Name": name, "Year": year, "Letterboxd URI": "", "Rating": entry.rating})
                result.rating_updates += 1
            elif index < len(ratings) and _same_rating(ratings.at[index, "Rating"], entry.rating) is False:
                ratings.at[index, "Rating"] = entry.rating
                result.rating_updates += 1

    _warn_gap(entries, result)
    _append(watched, new_watched).to_csv(work_dir / "watched.csv", index=False)
    if diary is not None:
        _append(diary, new_diary).to_csv(work_dir / "diary.csv", index=False)
    if ratings is not None:
        _append(ratings, new_ratings).to_csv(work_dir / "ratings.csv", index=False)
    return result


def _same_rating(a: str, b: str) -> bool:
    try:
        return float(a) == float(b)
    except ValueError:
        return False


def _warn_gap(entries: Sequence[RssEntry], result: IngestResult) -> None:
    """Acumulo comecou depois do fim do export: o que ficou no meio nao esta em lugar nenhum."""
    published = sorted(e.published for e in entries if e.published)
    # com poucas entradas o feed nunca encheu: o intervalo e so falta de atividade
    if len(published) < FEED_FULL_THRESHOLD or not result.export_until:
        return
    first = date.fromisoformat(published[0])
    until = date.fromisoformat(result.export_until)
    if first > until + timedelta(days=1):
        result.gap_days = (first - until).days
        logger.warning(
            "O RSS acumulado comeca %s dia(s) depois do fim do export: atividades desse intervalo podem faltar. Suba um export novo.",
            result.gap_days,
        )
