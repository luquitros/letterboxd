"""Ligacao com a TMDB: overrides > cache > id do RSS > busca com ano."""

from __future__ import annotations

import logging

import pandas as pd
import pytest

from letterboxd.matching import (
    FROM_CACHE,
    FROM_OVERRIDE,
    FROM_RSS,
    FROM_SEARCH,
    OverridesError,
    films_to_match,
    load_overrides,
    main,
    plan,
    rss_hints,
    update_cache,
)
from letterboxd.models import DETAILS_VERSION, CacheEntry, MovieRecord
from letterboxd.pipeline import enrich_movies_with_countries, is_cache_hit
from letterboxd.rss import RssEntry, save_store
from letterboxd.tmdb import MovieDetails

AKIRA = MovieRecord("Akira", "1988")


def cached(tmdb_id: str = "149", countries: str = "Japan", version: str = DETAILS_VERSION) -> CacheEntry:
    return CacheEntry("Akira", "1988", countries, tmdb_id=tmdb_id, details_version=version)


def rss(guid: int, title: str, year: str, tmdb: str, published: str = "2025-03-01") -> RssEntry:
    return RssEntry(f"letterboxd-watch-{guid}", "watch", published, published, title, year, "", False, tmdb)


def p(movie=AKIRA, entry=None, overrides=None, hints=None):
    return plan(movie, entry, overrides=overrides or {}, hints=hints or {}, is_hit=is_cache_hit)


# --- ordem de precedencia ----------------------------------------------------------------


def test_override_vence_cache_e_rss():
    step = p(entry=cached("149"), overrides={("akira", "1988"): "999"}, hints={("akira", "1988"): "149"})
    assert (step.source, step.tmdb_id, step.use_cache) == (FROM_OVERRIDE, "999", False)


def test_override_igual_ao_cache_nao_consulta():
    step = p(entry=cached("999"), overrides={("akira", "1988"): "999"})
    assert (step.source, step.use_cache) == (FROM_OVERRIDE, True)


def test_override_ignore():
    assert p(entry=cached(), overrides={("akira", "1988"): "ignore"}).ignore is True


def test_cache_sem_rss_ou_concordando_com_rss():
    assert p(entry=cached("149")).source == FROM_CACHE
    assert p(entry=cached("149"), hints={("akira", "1988"): "149"}).use_cache is True


def test_rss_corrige_cache_que_discorda():
    step = p(entry=cached("777"), hints={("akira", "1988"): "149"})
    assert (step.source, step.tmdb_id) == (FROM_RSS, "149")
    # "nao encontrado" no cache tambem e corrigido pelo id do RSS
    step = p(entry=cached("", countries="__NOT_FOUND__"), hints={("akira", "1988"): "149"})
    assert (step.source, step.tmdb_id) == (FROM_RSS, "149")


def test_sem_cache_usa_rss_e_por_ultimo_a_busca():
    assert p(hints={("akira", "1988"): "149"}).tmdb_id == "149"
    assert p().source == FROM_SEARCH
    # cache antigo (versao de detalhes anterior) nao vale como hit
    assert p(entry=cached(version="1")).source == FROM_SEARCH


def test_chave_normaliza_maiusculas_e_espacos():
    assert p(MovieRecord("  AKIRA ", "1988"), overrides={("akira", "1988"): "ignore"}).ignore


# --- overrides.csv -----------------------------------------------------------------------


def test_load_overrides(tmp_path):
    path = tmp_path / "overrides.csv"
    path.write_text("Name,Year,TmdbId,Nota\nAkira,1988,149,anime\nSolaris,1972,IGNORE,\n", encoding="utf-8")
    assert load_overrides(path) == {("akira", "1988"): "149", ("solaris", "1972"): "ignore"}
    assert load_overrides(tmp_path / "nao-existe.csv") == {}


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("Titulo,Ano,Id\nA,1,2\n", "cabecalho"),
        ("Name,Year,TmdbId\nAkira,1988,abc\n", "linha 2"),
        ("Name,Year,TmdbId\nAkira,1988,-1\n", "linha 2"),
        ("Name,Year,TmdbId\n,1988,149\n", "Name vazio"),
    ],
)
def test_overrides_invalido_aponta_a_linha(tmp_path, text, message):
    path = tmp_path / "overrides.csv"
    path.write_text(text, encoding="utf-8")
    with pytest.raises(OverridesError, match=message):
        load_overrides(path)


def test_rss_hints_e_filmes_so_do_rss():
    entries = [rss(1, "Akira", "1988", "149", "2025-01-01"), rss(2, "Akira", "1988", "150", "2025-02-01"), rss(3, "Ran", "1985", "")]
    assert rss_hints(entries) == {("akira", "1988"): "150"}  # o mais recente vence
    films = films_to_match([("Akira", "1988")], entries)
    assert [(f.name, f.year) for f in films] == [("Akira", "1988"), ("Ran", "1985")]


# --- enrich: cada caminho chama a funcao certa -------------------------------------------


class FakeTMDB:
    def __init__(self):
        self.searches: list[tuple[str, str]] = []
        self.by_id: list[str] = []

    def search(self, name, year, _key):
        self.searches.append((name, year))
        return MovieDetails(tmdb_id=1, countries=["Brazil"]) if name == "Achado" else None

    def get(self, movie_id, _key):
        self.by_id.append(str(movie_id))
        return MovieDetails(tmdb_id=int(movie_id), countries=["Japan"])


def test_enrich_segue_o_plano():
    tmdb = FakeTMDB()
    df = pd.DataFrame([{"Name": n, "Year": y} for n, y in [("Akira", "1988"), ("Ran", "1985"), ("Achado", "2001"), ("Sumido", "2002"), ("Lixo", "1999")]])
    cache = {("Akira", "1988"): cached("149")}
    new, by_country, _, summary = enrich_movies_with_countries(
        df,
        cache,
        tmdb_api_key="k",
        logger=logging.getLogger("t"),
        sleep_fn=lambda _s: None,
        buscar_detalhes_fn=tmdb.search,
        buscar_por_id_fn=tmdb.get,
        overrides={("lixo", "1999"): "ignore"},
        hints={("ran", "1985"): "11645"},
    )
    assert tmdb.by_id == ["11645"]
    assert tmdb.searches == [("Achado", "2001"), ("Sumido", "2002")]
    assert (summary.cache_hits, summary.from_rss, summary.from_search, summary.ignored_by_override) == (1, 1, 2, 1)
    assert cache[("Ran", "1985")].tmdb_id == "11645"
    assert cache[("Lixo", "1999")].countries == "__NOT_FOUND__"
    assert sorted(by_country) == ["Brazil", "Japan"]
    assert len(new) == 4  # Ran, Achado, Sumido (nao encontrado) e Lixo (ignorado)


# --- letterboxd-match --------------------------------------------------------------------


def test_update_cache_inclui_filmes_so_do_rss_e_respeita_limite(tmp_path):
    pd.DataFrame([{"Date": "2024-01-01", "Name": "Akira", "Year": "1988", "Letterboxd URI": ""}]).to_csv(tmp_path / "watched.csv", index=False)
    save_store(tmp_path / "rss_entries.csv", [rss(1, "Ran", "1985", "11645"), rss(2, "Kagemusha", "1980", "11953")])
    tmdb = FakeTMDB()
    fake = {"sleep_fn": lambda _s: None, "search_fn": tmdb.search, "by_id_fn": tmdb.get}

    counts = update_cache(tmp_path, "k", limit=2, **fake)
    assert (counts["filmes"], counts["pendentes"], counts["consultados"], counts["para_depois"]) == (3, 3, 2, 1)
    counts = update_cache(tmp_path, "k", limit=2, **fake)
    assert (counts["pendentes"], counts["consultados"], counts["para_depois"]) == (1, 1, 0)
    cache = pd.read_csv(tmp_path / "tmdb_cache.csv", dtype=str, keep_default_na=False)
    assert set(cache["Name"]) == {"Akira", "Ran", "Kagemusha"}
    assert cache.set_index("Name").loc["Ran", "TmdbId"] == "11645"
    assert sorted(p.name for p in tmp_path.iterdir()) == ["rss_entries.csv", "tmdb_cache.csv", "watched.csv"]


def test_match_sem_chave_nao_consulta(tmp_path, monkeypatch, caplog):
    monkeypatch.delenv("TMDB_API_KEY", raising=False)
    with caplog.at_level(logging.ERROR):
        assert main(["--data", str(tmp_path)]) == 1
    assert "TMDB_API_KEY" in caplog.text


def test_filme_so_do_rss_chega_ao_mapa_publicado(tmp_path):
    from letterboxd.publish import build_public_site
    from tests.e2e.fixture_site import build_private_folder

    data = build_private_folder(tmp_path / "letterboxd-data")
    before = build_public_site(data, tmp_path / "antes")

    class Islandia(FakeTMDB):
        def get(self, movie_id, _key):
            self.by_id.append(str(movie_id))
            return MovieDetails(tmdb_id=int(movie_id), countries=["Iceland"])

    tmdb = Islandia()
    counts = update_cache(data, "k", sleep_fn=lambda _s: None, search_fn=tmdb.search, by_id_fn=tmdb.get)
    assert tmdb.by_id == ["990001"] and tmdb.searches == []  # so o filme do RSS, direto pelo id
    assert counts["pelo_rss"] == 1

    after = build_public_site(data, tmp_path / "depois")
    assert after.countries == before.countries + 1
    assert after.without_cache == before.without_cache - 1
