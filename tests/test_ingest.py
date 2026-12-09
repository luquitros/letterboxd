"""Mescla do RSS acumulado com o export: o export manda ate a data dele, sem duplicar depois."""

from __future__ import annotations

import logging
from pathlib import Path

import pandas as pd

from letterboxd.ingest import FEED_FULL_THRESHOLD, merge_rss
from letterboxd.rss import RssEntry

DIARY_COLS = ["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Tags", "Watched Date"]


def entry(guid: int, title: str, year: str, watched: str, *, published: str = "", tmdb: str = "", rating: str = "", rewatch: bool = False) -> RssEntry:
    return RssEntry(f"letterboxd-watch-{guid}", "watch", published or watched, watched, title, year, rating, rewatch, tmdb)


def workdir(tmp_path: Path, *, diary: list[list[str]], ratings: list[list[str]] | None = None, cache: list[list[str]] | None = None) -> Path:
    films = {(r[1], r[2]) for r in diary}
    pd.DataFrame([[d, n, y, ""] for (n, y), d in zip(sorted(films), ["2024-01-01"] * len(films), strict=True)], columns=["Date", "Name", "Year", "Letterboxd URI"]).to_csv(tmp_path / "watched.csv", index=False)
    pd.DataFrame(diary, columns=DIARY_COLS).to_csv(tmp_path / "diary.csv", index=False)
    if ratings is not None:
        pd.DataFrame(ratings, columns=["Date", "Name", "Year", "Letterboxd URI", "Rating"]).to_csv(tmp_path / "ratings.csv", index=False)
    if cache is not None:
        pd.DataFrame(cache, columns=["Name", "Year", "Countries", "FetchedAt", "TmdbId"]).to_csv(tmp_path / "tmdb_cache.csv", index=False)
    return tmp_path


def read(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, dtype=str, keep_default_na=False)


def row(date: str, name: str, year: str, watched: str = "", rating: str = "") -> list[str]:
    return [date, name, year, "", rating, "", "", watched or date]


def test_rss_completa_o_que_vem_depois_do_export(tmp_path):
    work = workdir(tmp_path, diary=[row("2025-03-01", "Akira", "1988")], ratings=[["2025-03-01", "Akira", "1988", "", "4"]])
    result = merge_rss(work, [entry(1, "Ran", "1985", "2025-03-05", rating="5"), entry(2, "Akira", "1988", "2025-03-06", rating="4.5", rewatch=True)])
    assert (result.new_viewings, result.new_films, result.rating_updates) == (2, 1, 2)
    diary = read(work / "diary.csv")
    assert diary["Name"].tolist() == ["Akira", "Ran", "Akira"]
    assert diary.iloc[2]["Rewatch"] == "Yes"
    assert sorted(read(work / "watched.csv")["Name"]) == ["Akira", "Ran"]
    ratings = read(work / "ratings.csv").set_index("Name")["Rating"].to_dict()
    assert ratings == {"Akira": "4.5", "Ran": "5"}  # a nota mais recente vale


def test_export_manda_antes_da_data_dele(tmp_path):
    work = workdir(tmp_path, diary=[row("2025-03-10", "Akira", "1988")])
    # registrada antes do fim do export e nao esta nele: foi apagada no Letterboxd
    result = merge_rss(work, [entry(1, "Apagado", "2000", "2025-03-01")])
    assert (result.before_export, result.new_viewings, result.new_films) == (1, 0, 0)
    assert len(read(work / "diary.csv")) == 1
    assert result.export_until == "2025-03-10"


def test_rodar_duas_vezes_nao_duplica(tmp_path):
    work = workdir(tmp_path, diary=[row("2025-03-01", "Akira", "1988")])
    entries = [entry(1, "Akira", "1988", "2025-03-01"), entry(2, "Ran", "1985", "2025-03-02")]
    first = merge_rss(work, entries)
    second = merge_rss(work, entries)
    assert (first.already_in_export, first.new_viewings) == (1, 1)
    assert (second.already_in_export + second.before_export, second.new_viewings, second.new_films) == (2, 0, 0)
    assert len(read(work / "diary.csv")) == 2


def test_mesmo_filme_por_id_da_tmdb_mesmo_com_titulo_diferente(tmp_path):
    cache = [["Cidade de Deus", "2002", "Brazil", "2024-01-01", "598"]]
    work = workdir(tmp_path, diary=[row("2025-03-01", "Cidade de Deus", "2002")], cache=cache)
    result = merge_rss(work, [entry(1, "City of God", "2002", "2025-03-01", tmdb="598")])
    assert (result.already_in_export, result.new_viewings, result.new_films) == (1, 0, 0)
    assert result.tmdb_hints == {("Cidade de Deus", "2002"): "598"}


def test_ids_diferentes_nao_juntam_filmes_de_mesmo_nome(tmp_path):
    cache = [["Solaris", "1972", "Russia", "2024-01-01", "593"]]
    work = workdir(tmp_path, diary=[row("2025-03-01", "Solaris", "1972")], cache=cache)
    result = merge_rss(work, [entry(1, "Solaris", "2002", "2025-03-01", tmdb="2103")])
    assert (result.new_viewings, result.new_films) == (1, 1)


def test_dois_registros_do_mesmo_filme_no_mesmo_dia_contam_dois(tmp_path):
    work = workdir(tmp_path, diary=[row("2025-03-01", "Akira", "1988")])
    result = merge_rss(work, [entry(1, "Akira", "1988", "2025-03-01"), entry(2, "Akira", "1988", "2025-03-01")])
    assert (result.already_in_export, result.new_viewings) == (1, 1)
    assert len(read(work / "diary.csv")) == 2


def test_sem_diario_nao_cria_diario(tmp_path):
    pd.DataFrame([["2024-01-01", "Akira", "1988", ""]], columns=["Date", "Name", "Year", "Letterboxd URI"]).to_csv(tmp_path / "watched.csv", index=False)
    result = merge_rss(tmp_path, [entry(1, "Ran", "1985", "2025-03-02")])
    assert result.new_films == 1
    assert not (tmp_path / "diary.csv").exists() and not (tmp_path / "ratings.csv").exists()


def test_sem_entradas_nao_mexe_em_nada(tmp_path):
    work = workdir(tmp_path, diary=[row("2025-03-01", "Akira", "1988")])
    before = (work / "diary.csv").read_bytes()
    assert merge_rss(work, []).new_viewings == 0
    assert (work / "diary.csv").read_bytes() == before


def test_avisa_buraco_entre_export_e_rss_cheio(tmp_path, caplog):
    work = workdir(tmp_path, diary=[row("2025-01-01", "Akira", "1988")])
    entries = [entry(i, f"F{i}", "2000", f"2025-03-{1 + i % 28:02d}") for i in range(FEED_FULL_THRESHOLD)]
    with caplog.at_level(logging.WARNING):
        result = merge_rss(work, entries)
    assert result.gap_days == 59
    assert "F1" not in caplog.text  # sem titulos no log
    other = tmp_path / "poucas"
    other.mkdir()
    assert merge_rss(workdir(other, diary=[row("2025-01-01", "Akira", "1988")]), entries[:3]).gap_days == 0  # feed nunca encheu
