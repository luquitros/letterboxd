"""Fronteira entre dados pessoais e site publico: stats publico, revisao da pasta e logs."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
import requests

from letterboxd.privacy import (
    MASK,
    RedactingFilter,
    check_public_dir,
    install_log_redaction,
    main,
    public_stats,
    public_stats_payload,
    redact,
    safe_logs_enabled,
)
from letterboxd.site_renderer import embed_json
from letterboxd.tmdb import TMDBTemporaryError, _get
from tests.e2e.fixture_site import build_site

KEY = "c0ffee1234567890abcdef1234567890"
STATS = {
    "total": 2,
    "films": [{"n": "Akira", "d": "2024-01-02", "r": 4.5}],
    "film_meta": {"directors": ["Otomo"]},
    "ratings": {"nota_maxima": [{"name": "Akira", "year": "1988"}]},
    "tmdb": {"runtime": {"films": 2, "total_minutes": 250}},
}


# --- stats publico -----------------------------------------------------------------------


def test_public_stats_tira_historico_e_lista_de_5_estrelas_e_opt_in():
    public = public_stats(STATS, optin=())
    assert "films" not in public and "film_meta" not in public
    assert public["ratings"]["nota_maxima"] == []  # titulo + nota: so com opt-in
    assert public_stats(STATS, optin={"nota_maxima"})["ratings"]["nota_maxima"] == [{"name": "Akira", "year": "1988"}]
    assert public["tmdb"]["runtime"]["films"] == 2  # numero agregado, nao lista
    assert public["public"] is True
    assert "films" in STATS  # o original nao e alterado


def test_public_stats_payload_e_json_valido():
    assert "films" not in json.loads(public_stats_payload(json.dumps(STATS)))


# --- revisao da pasta publicada ----------------------------------------------------------


def _site(tmp_path: Path, files: dict[str, str]) -> Path:
    for name, text in files.items():
        path = tmp_path / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return tmp_path


def test_pasta_limpa_passa(tmp_path):
    site = _site(
        tmp_path,
        {
            "index.html": "<p>oi</p>",
            "stats.json": json.dumps(public_stats(STATS)),
            "static/fonts/LICENSE.txt": "Contato: fonts-noreply@example.com",
        },
    )
    assert check_public_dir(site) == []


@pytest.mark.parametrize(
    ("files", "expected"),
    [
        ({"profile.csv": "Username,Email\n"}, "profile.csv: arquivo de dados"),
        ({"deleted/diary.csv": "x"}, "deleted/: pasta do export"),
        ({"export.zip": "PK"}, "export.zip: arquivo de dados"),
        ({"data/x.txt": "x"}, "data/: pasta do export"),
        ({"watched.csv": "Name\n"}, "watched.csv: arquivo de dados"),
        ({"about.html": "<p>pessoa@dominio.invalid</p>"}, "about.html: contem endereco de e-mail"),
        ({"app.js": "fetch('https://api.themoviedb.org/3/movie/1?api_key=abcdef123')"}, "app.js: contem token"),
        ({"stats.json": json.dumps(STATS)}, "stats.json: historico individual em 'films'"),
    ],
)
def test_pasta_com_dado_privado_e_barrada(tmp_path, files, expected):
    problems = check_public_dir(_site(tmp_path, files))
    assert any(p.replace("\\", "/").startswith(expected) for p in problems), problems


def test_json_embutido_no_html_tambem_e_revisado(tmp_path):
    page = f'<script id="stats-data" type="application/json">{embed_json(json.dumps(STATS))}</script>'
    problems = check_public_dir(_site(tmp_path, {"dashboard.html": page}))
    assert problems == [
        "dashboard.html (JSON embutido #1): historico individual em 'films'",
        "dashboard.html (JSON embutido #1): historico individual em 'film_meta'",
        "dashboard.html (JSON embutido #1): lista de 5 estrelas sem opt-in",
    ]


def test_chave_conhecida_e_procurada_literalmente(tmp_path):
    site = _site(tmp_path, {"og.svg": f"<svg><!-- {KEY} --></svg>"})
    assert check_public_dir(site) == []
    assert check_public_dir(site, secrets=[KEY]) == ["og.svg: contem token ou chave de API"]


def test_mensagens_nao_repetem_o_conteudo_achado(tmp_path):
    site = _site(tmp_path, {"a.html": "<p>pessoa@dominio.invalid</p>", "b.js": f"x = '{KEY}'"})
    problems = " ".join(check_public_dir(site, secrets=[KEY]))
    assert "pessoa@" not in problems and KEY not in problems


def test_cli_falha_com_dado_privado_e_passa_sem(tmp_path, capsys):
    bad = _site(tmp_path / "bad", {"stats.json": json.dumps(STATS)})
    good = _site(tmp_path / "good", {"stats.json": json.dumps(public_stats(STATS))})
    assert main([str(bad)]) == 1
    assert "nada foi publicado" in capsys.readouterr().out
    assert main([str(good)]) == 0
    assert main([str(tmp_path / "nao-existe")]) == 1


def test_site_publico_gerado_passa_e_o_completo_nao(tmp_path):
    full = build_site(tmp_path / "full", posters=False)
    public = build_site(tmp_path / "public", posters=False, public=True)
    assert check_public_dir(full), "o site local (com historico) nao pode passar na revisao"
    assert check_public_dir(public) == []
    stats = json.loads((public / "stats.json").read_text(encoding="utf-8"))
    assert "films" not in stats and stats["public"] is True
    assert stats["ratings"]["nota_maxima"] == [], "titulos com 5 estrelas so com opt-in"
    assert stats["year_edges"] and all("iso" not in v["first"] for v in stats["year_edges"].values())


# --- segredos nos logs -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("url: https://api.themoviedb.org/3/search/movie?api_key=abc123&query=Akira", "?api_key=***&query=Akira"),
        ("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.e30.abc", "Authorization: Bearer ***"),
        ("token ghp_" + "a" * 36, "token ***"),
        ("token github_pat_" + "b" * 40, "token ***"),
    ],
)
def test_redact_mascara_formatos_conhecidos(text, expected):
    assert redact(text).endswith(expected)


def test_redact_mascara_valor_conhecido_e_ignora_vazio():
    assert redact(f"chave {KEY} usada", [KEY, ""]) == f"chave {MASK} usada"
    assert redact("nada aqui", [""]) == "nada aqui"


def test_filtro_de_log_mascara_mensagem_argumentos_e_traceback():
    record = logging.LogRecord("t", logging.WARNING, __file__, 1, "erro em %s", (f"?api_key={KEY}",), None)
    try:
        raise RuntimeError(f"falhou com {KEY}")
    except RuntimeError:
        import sys

        record.exc_info = sys.exc_info()
    assert RedactingFilter([KEY]).filter(record)
    formatted = logging.Formatter().format(record)
    assert KEY not in formatted
    assert "erro em ?api_key=***" in formatted


def test_install_log_redaction_vale_para_os_handlers(caplog):
    root = logging.getLogger()
    install_log_redaction([KEY])
    try:
        assert all(any(isinstance(f, RedactingFilter) for f in h.filters) for h in root.handlers)
    finally:
        for handler in root.handlers:
            handler.filters = [f for f in handler.filters if not isinstance(f, RedactingFilter)]


def test_safe_logs(monkeypatch):
    monkeypatch.delenv("LETTERBOXD_SAFE_LOGS", raising=False)
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    assert not safe_logs_enabled()
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    assert safe_logs_enabled()
    monkeypatch.setenv("LETTERBOXD_SAFE_LOGS", "0")
    assert not safe_logs_enabled()


@patch("letterboxd.tmdb.time.sleep")
@patch("letterboxd.tmdb.requests.get")
def test_erro_da_tmdb_nao_carrega_a_chave(mock_get, _sleep):
    response = MagicMock(status_code=500)
    url = f"https://api.themoviedb.org/3/search/movie?api_key={KEY}&query=Akira"
    response.raise_for_status.side_effect = requests.exceptions.HTTPError(f"500 Server Error: Internal for url: {url}")
    mock_get.return_value = response

    with pytest.raises(TMDBTemporaryError) as info:
        _get("https://api.themoviedb.org/3/search/movie", {"api_key": KEY, "query": "Akira"})

    assert KEY not in str(info.value)
    assert "api_key=***" in str(info.value)
    assert info.value.__cause__ is None and info.value.__suppress_context__  # sem traceback com a URL


def test_log_do_actions_nao_tem_titulo(monkeypatch, caplog, workspace_tmp_path, make_config):
    import pandas as pd

    from letterboxd.main import enrich_movies_with_countries

    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.delenv("LETTERBOXD_SAFE_LOGS", raising=False)
    df = pd.DataFrame([{"Name": "Titulo Secreto", "Year": "1988"}])
    with patch("letterboxd.main.buscar_detalhes", side_effect=TMDBTemporaryError("timeout")), caplog.at_level(logging.WARNING):
        enrich_movies_with_countries(df, {}, config=make_config(workspace_tmp_path))
    assert "Falha temporaria" in caplog.text
    assert "Titulo Secreto" not in caplog.text
