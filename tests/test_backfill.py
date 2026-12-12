"""Backfill da TMDB (retomavel, com limite de taxa e tratamento de erros) e bloqueio por cobertura."""

from __future__ import annotations

import logging
from pathlib import Path
from unittest.mock import MagicMock, patch

import pandas as pd
import pytest

from letterboxd import matching
from letterboxd.matching import BackfillAborted, cache_coverage, update_cache
from letterboxd.models import MovieRecord
from letterboxd.publish import CoverageError, build_public_site, check_coverage, countries_from_cache
from letterboxd.publish import main as publish_main
from letterboxd.tmdb import RateLimiter, TMDBAuthError, TMDBTemporaryError, _get, buscar_por_id
from tests.e2e.fixture_site import build_private_folder

KEY = "chave-secreta-123"


def _watched(folder: Path, films: list[tuple[str, str]]) -> None:
    pd.DataFrame([{"Date": "2024-01-01", "Name": n, "Year": y, "Letterboxd URI": ""} for n, y in films]).to_csv(folder / "watched.csv", index=False)


def _films(n: int) -> list[tuple[str, str]]:
    return [(f"Filme {i:04d}", str(1950 + i % 70)) for i in range(n)]


class Tmdb:
    """TMDB falsa: conta as buscas e pode falhar/interromper em pontos escolhidos."""

    def __init__(self, *, interrupt_at: int | None = None, fail_from: int | None = None, auth_fail: bool = False):
        self.calls: list[tuple[str, str]] = []
        self.interrupt_at, self.fail_from, self.auth_fail = interrupt_at, fail_from, auth_fail

    def search(self, name, year, _key):
        from letterboxd.tmdb import MovieDetails

        self.calls.append((name, year))
        n = len(self.calls)
        if self.auth_fail:
            raise TMDBAuthError("a TMDB recusou a chave (401)")
        if self.interrupt_at is not None and n == self.interrupt_at:
            raise KeyboardInterrupt
        if self.fail_from is not None and n >= self.fail_from:
            raise TMDBTemporaryError("timeout")
        return MovieDetails(tmdb_id=n, countries=["Brazil"])

    def get(self, movie_id, _key):  # pragma: no cover - sem RSS nestes testes
        raise AssertionError("busca por id inesperada")


def _run(folder: Path, tmdb: Tmdb, **kwargs):
    return update_cache(folder, KEY, sleep_fn=lambda _s: None, search_fn=tmdb.search, by_id_fn=tmdb.get, **kwargs)


def _cached_names(folder: Path) -> set[str]:
    return set(pd.read_csv(folder / "tmdb_cache.csv", dtype=str, keep_default_na=False)["Name"])


# --- backfill ------------------------------------------------------------------------------


def test_backfill_nao_tem_teto(tmp_path):
    _watched(tmp_path, _films(320))
    tmdb = Tmdb()
    counts = _run(tmp_path, tmdb, limit=None, checkpoint_every=100)
    assert counts["consultados"] == 320 and counts["para_depois"] == 0
    assert cache_coverage(tmp_path) == (320, 320)


def test_interrupcao_preserva_os_checkpoints_e_a_retomada_continua_dali(tmp_path):
    _watched(tmp_path, _films(25))
    with pytest.raises(KeyboardInterrupt):
        _run(tmp_path, Tmdb(interrupt_at=23), limit=None, checkpoint_every=10)
    # dois blocos completos (20 filmes) ficaram gravados; o bloco interrompido nao
    assert len(_cached_names(tmp_path)) == 20

    resumed = Tmdb()
    counts = _run(tmp_path, resumed, limit=None, checkpoint_every=10)
    assert len(resumed.calls) == 5  # so o que faltava
    assert counts["pendentes"] == 5 and cache_coverage(tmp_path) == (25, 25)


def test_tmdb_fora_do_ar_aborta_sem_perder_o_que_foi_salvo(tmp_path):
    _watched(tmp_path, _films(30))
    with pytest.raises(BackfillAborted, match="falharam"):
        _run(tmp_path, Tmdb(fail_from=11), limit=None, checkpoint_every=10)
    assert len(_cached_names(tmp_path)) == 10


def test_chave_recusada_para_na_primeira_consulta(tmp_path):
    _watched(tmp_path, _films(30))
    tmdb = Tmdb(auth_fail=True)
    with pytest.raises(TMDBAuthError):
        _run(tmp_path, tmdb, limit=None, checkpoint_every=10)
    assert len(tmdb.calls) == 1
    assert not (tmp_path / "tmdb_cache.csv").exists()


def test_falhas_isoladas_nao_param_e_o_filme_fica_para_depois(tmp_path):
    _watched(tmp_path, _films(10))

    class Instavel(Tmdb):
        def search(self, name, year, key):
            if name == "Filme 0003":
                self.calls.append((name, year))
                raise TMDBTemporaryError("timeout")
            return super().search(name, year, key)

    counts = _run(tmp_path, Instavel(), limit=None, checkpoint_every=50)
    assert counts["falhas"] == 1
    assert cache_coverage(tmp_path) == (9, 10)


def test_cli_backfill_resume_so_com_contagens(tmp_path, monkeypatch, caplog):
    _watched(tmp_path, [("Titulo Secreto", "1999"), ("Outro Secreto", "2001")])
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("TMDB_API_KEY", KEY)
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    tmdb = Tmdb()
    with (
        patch("letterboxd.tmdb.buscar_detalhes", side_effect=tmdb.search),
        patch.object(matching, "update_cache", wraps=lambda *a, **k: update_cache(*a, **k, sleep_fn=lambda _s: None, search_fn=tmdb.search)),
        caplog.at_level(logging.INFO),
    ):
        assert matching.main(["--data", str(tmp_path), "--backfill", "--min-coverage", "1"]) == 0
    assert "Cobertura do cache: 2 de 2" in caplog.text
    text = summary.read_text(encoding="utf-8")
    assert "2 de 2" in text and "Secreto" not in text and KEY not in caplog.text


def test_cli_falha_quando_a_cobertura_fica_abaixo_do_minimo(tmp_path, monkeypatch):
    _watched(tmp_path, _films(4))
    monkeypatch.setenv("TMDB_API_KEY", KEY)
    with patch.object(matching, "update_cache", return_value={"consultados": 0}):
        assert matching.main(["--data", str(tmp_path), "--min-coverage", "0.5"]) == 1


def test_cli_recusa_parametros_invalidos(tmp_path, monkeypatch):
    monkeypatch.setenv("TMDB_API_KEY", KEY)
    assert matching.main(["--data", str(tmp_path), "--rate", "0"]) == 2
    assert matching.main(["--data", str(tmp_path), "--min-coverage", "1.5"]) == 2


# --- HTTP: limite de taxa, 429, 401 ---------------------------------------------------------------


def _response(status: int, headers: dict[str, str] | None = None, payload: dict | None = None) -> MagicMock:
    response = MagicMock(status_code=status, headers=headers or {})
    response.json.return_value = payload or {}
    return response


@patch("letterboxd.tmdb.time.sleep")
@patch("letterboxd.tmdb.requests.get")
def test_429_respeita_o_retry_after(mock_get, mock_sleep):
    mock_get.side_effect = [_response(429, {"Retry-After": "3"}), _response(200, payload={"ok": 1})]
    assert _get("https://api.themoviedb.org/3/movie/1", {"api_key": KEY}) == {"ok": 1}
    mock_sleep.assert_called_once_with(3.0)


@patch("letterboxd.tmdb.time.sleep")
@patch("letterboxd.tmdb.requests.get")
def test_429_com_espera_longa_demais_vira_falha_temporaria(mock_get, mock_sleep):
    mock_get.return_value = _response(429, {"Retry-After": "3600"})
    with pytest.raises(TMDBTemporaryError, match="3600s"):
        _get("https://api.themoviedb.org/3/movie/1", {"api_key": KEY})
    mock_sleep.assert_not_called()


@patch("letterboxd.tmdb.time.sleep")
@patch("letterboxd.tmdb.requests.get")
def test_401_para_na_hora_sem_repetir_e_sem_a_chave(mock_get, _sleep):
    mock_get.return_value = _response(401)
    with pytest.raises(TMDBAuthError) as info:
        buscar_por_id(1, KEY)
    assert mock_get.call_count == 1
    assert KEY not in str(info.value)


@patch("letterboxd.tmdb.time.sleep")
@patch("letterboxd.tmdb.requests.get")
def test_erro_5xx_e_repetido(mock_get, _sleep):
    import requests

    failing = _response(503)
    failing.raise_for_status.side_effect = requests.exceptions.HTTPError("503 Server Error")
    mock_get.side_effect = [failing, _response(200, payload={"ok": 1})]
    assert _get("https://api.themoviedb.org/3/movie/1", {"api_key": KEY}) == {"ok": 1}


def test_limitador_espaca_as_requisicoes():
    clock = {"t": 0.0}
    sleeps: list[float] = []

    def sleep(seconds: float) -> None:
        sleeps.append(round(seconds, 3))
        clock["t"] += seconds

    limiter = RateLimiter(4, clock=lambda: clock["t"], sleep=sleep)
    for _ in range(3):
        limiter.wait()
    assert sleeps == [0.25, 0.25]
    with pytest.raises(ValueError):
        limiter.set_rate(0)


# --- bloqueio por cobertura na publicacao -------------------------------------------------------


@pytest.mark.parametrize(
    ("films", "without", "countries", "has_cache", "message"),
    [
        (1329, 1329, 0, False, "tmdb_cache.csv ausente"),
        (1329, 1329, 0, True, "cobertura do cache da TMDB em 0.0%"),
        (100, 11, 30, True, "abaixo do minimo de 90%"),
        (100, 0, 0, True, "nenhum pais no mapa"),
    ],
)
def test_cobertura_insuficiente_bloqueia(films, without, countries, has_cache, message):
    with pytest.raises(CoverageError, match=message):
        check_coverage(films, without, countries, has_cache=has_cache, min_coverage=0.9)


def test_cobertura_suficiente_passa():
    assert check_coverage(100, 10, 30, has_cache=True, min_coverage=0.9) == pytest.approx(0.9)


def test_publicacao_sem_cache_falha_e_nao_deixa_nada_para_upload(tmp_path):
    data = build_private_folder(tmp_path / "letterboxd-data")
    (data / "tmdb_cache.csv").unlink()
    out = tmp_path / "site"
    with pytest.raises(CoverageError, match="ausente"):
        build_public_site(data, out)
    assert not out.exists()


def test_publicacao_com_cobertura_baixa_falha_so_com_contagens(tmp_path, caplog):
    data = build_private_folder(tmp_path / "letterboxd-data")
    cache = pd.read_csv(data / "tmdb_cache.csv", dtype=str, keep_default_na=False)
    cache.head(len(cache) // 3).to_csv(data / "tmdb_cache.csv", index=False)
    out = tmp_path / "site"
    with caplog.at_level(logging.ERROR):
        assert publish_main(["--data", str(data), "--out", str(out)]) == 1
    assert "abaixo do minimo" in caplog.text
    titles = set(pd.read_csv(data / "watched.csv", dtype=str)["Name"])
    assert not any(t in caplog.text for t in titles)
    assert not out.exists()


def test_minimo_de_cobertura_configuravel(tmp_path, monkeypatch):
    data = build_private_folder(tmp_path / "letterboxd-data")
    cache = pd.read_csv(data / "tmdb_cache.csv", dtype=str, keep_default_na=False)
    cache.head(len(cache) // 2).to_csv(data / "tmdb_cache.csv", index=False)
    monkeypatch.setenv("LETTERBOXD_MIN_COVERAGE", "0.3")
    assert publish_main(["--data", str(data), "--out", str(tmp_path / "a")]) == 0
    assert publish_main(["--data", str(data), "--out", str(tmp_path / "b"), "--min-coverage", "0.99"]) == 1


def test_cache_do_backfill_casa_com_as_chaves_da_publicacao(tmp_path):
    # anos vazios e espacos nas pontas: o que o backfill grava e o que a publicacao procura
    films = [("  Com Espacos ", "1999"), ("Sem Ano", ""), ("Normal", "2001")]
    _watched(tmp_path, films)
    _run(tmp_path, Tmdb(), limit=None)
    watched = pd.read_csv(tmp_path / "watched.csv", dtype=str).fillna("")
    by_country, without_cache = countries_from_cache(watched, tmp_path / "tmdb_cache.csv")
    assert without_cache == 0 and len(by_country["Brazil"]) == 3
    assert {MovieRecord.from_row(r).cache_key for r in watched.itertuples(index=False)} <= set(
        zip(*[pd.read_csv(tmp_path / "tmdb_cache.csv", dtype=str, keep_default_na=False)[c] for c in ("Name", "Year")], strict=True)
    )
