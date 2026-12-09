"""letterboxd-publish: le so a allowlist da pasta privada, nao altera nada e so entrega site revisado."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pandas as pd
import pytest

from letterboxd.privacy import check_public_dir
from letterboxd.publish import (
    PRIVATE_ALLOWLIST,
    PublishError,
    build_public_site,
    countries_from_cache,
    main,
    stage_private_data,
)
from tests.e2e.fixture_site import build_private_folder

SECRETS = ("pessoa.teste@", "Filme Apagado", "comentario privado")


def _fingerprint(folder: Path) -> dict[str, str]:
    return {p.relative_to(folder).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(folder.rglob("*")) if p.is_file()}


@pytest.fixture(scope="module")
def private(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return build_private_folder(tmp_path_factory.mktemp("letterboxd-data"))


@pytest.fixture(scope="module")
def published(private: Path, tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, str], dict[str, str]]:
    before = _fingerprint(private)
    out = tmp_path_factory.mktemp("site") / "site"
    build_public_site(private, out)
    return out, before, _fingerprint(private)


def test_stage_copia_so_a_allowlist(private, tmp_path):
    copied, ignored = stage_private_data(private, tmp_path / "work")
    assert copied == list(PRIVATE_ALLOWLIST)
    assert sorted(p.name for p in (tmp_path / "work").iterdir()) == sorted(PRIVATE_ALLOWLIST)
    assert ignored == ["comments.csv", "deleted", "profile.csv"]


def test_stage_exige_watched(tmp_path):
    with pytest.raises(PublishError, match="watched.csv"):
        stage_private_data(tmp_path, tmp_path / "work")
    with pytest.raises(PublishError, match="nao encontrada"):
        stage_private_data(tmp_path / "nada", tmp_path / "work")


def test_stage_nao_segue_link_simbolico(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    (data / "watched.csv").write_text("Date,Name,Year,Letterboxd URI\n", encoding="utf-8")
    (tmp_path / "fora.csv").write_text("segredo", encoding="utf-8")
    try:
        (data / "ratings.csv").symlink_to(tmp_path / "fora.csv")
    except OSError:
        pytest.skip("sem suporte a link simbolico")
    copied, _ = stage_private_data(data, tmp_path / "work")
    assert copied == ["watched.csv"]


def test_rss_acumulado_entra_sem_duplicar(private, tmp_path):
    from letterboxd.publish import build_public_site as build

    result = build(private, tmp_path / "site")
    assert result.rss is not None
    assert (result.rss.new_viewings, result.rss.new_films, result.rss.already_in_export) == (2, 1, 1)
    stats = json.loads((tmp_path / "site" / "stats.json").read_text(encoding="utf-8"))
    without = build(_without_rss(private, tmp_path), tmp_path / "site2")
    stats_without = json.loads((tmp_path / "site2" / "stats.json").read_text(encoding="utf-8"))
    assert without.rss is None
    assert stats["viewings"] == stats_without["viewings"] + 2
    assert stats["total"] == stats_without["total"] + 1


def _without_rss(private: Path, tmp_path: Path) -> Path:
    import shutil

    copy = tmp_path / "sem-rss"
    shutil.copytree(private, copy)
    (copy / "rss_entries.csv").unlink()
    return copy


def test_pasta_de_dados_fica_intacta(published):
    _, before, after = published
    assert before == after


def test_site_publicado_passa_na_revisao_e_nao_tem_nada_privado(published):
    out, _, _ = published
    assert check_public_dir(out) == []
    assert {"index.html", "dashboard.html", "wrapped_generator.html", "mapa_cinema.html", "stats.json"} <= {p.name for p in out.iterdir()}
    for path in out.rglob("*"):
        if path.suffix in {".html", ".json", ".js", ".css", ".svg"}:
            text = path.read_text(encoding="utf-8")
            assert not any(secret in text for secret in SECRETS), path.name
    stats = json.loads((out / "stats.json").read_text(encoding="utf-8"))
    assert "films" not in stats and stats["public"] is True
    assert stats["total"] > 100  # os dados vieram mesmo da pasta privada


def test_mapa_vem_so_do_cache():
    watched = pd.DataFrame([{"Name": "A", "Year": "2000"}, {"Name": "B", "Year": "2001"}, {"Name": "C", "Year": "2002"}])
    cache = Path(__file__).parent / "_cache_tmp.csv"
    try:
        pd.DataFrame(
            [
                {"Name": "A", "Year": "2000", "Countries": "Brazil|Japan", "FetchedAt": "2024-01-01"},
                {"Name": "B", "Year": "2001", "Countries": "__NOT_FOUND__", "FetchedAt": "2024-01-01"},
            ]
        ).to_csv(cache, index=False)
        by_country, without_cache = countries_from_cache(watched, cache)
    finally:
        cache.unlink(missing_ok=True)
    assert by_country == {"Brazil": ["A"], "Japan": ["A"]}
    assert without_cache == 1  # C nao tem cache; B e um "nao encontrado" conhecido


def test_out_dentro_da_pasta_de_dados_e_recusado(private):
    with pytest.raises(PublishError, match="--out"):
        build_public_site(private, private / "site")
    with pytest.raises(PublishError, match="--out"):
        build_public_site(private, private)


def test_site_que_falha_na_revisao_e_apagado(private, tmp_path, monkeypatch):
    monkeypatch.setattr("letterboxd.publish.check_public_dir", lambda *_a, **_k: ["stats.json: historico individual em 'films'"])
    out = tmp_path / "site"
    with pytest.raises(PublishError, match="revisao de privacidade"):
        build_public_site(private, out)
    assert not out.exists()


def test_cli_loga_so_contagens_e_nomes_de_arquivo(private, tmp_path, caplog, capsys):
    import logging

    with caplog.at_level(logging.INFO):
        assert main(["--data", str(private), "--out", str(tmp_path / "site")]) == 0
    assert "Ignorados de proposito (nunca abertos): comments.csv, deleted, profile.csv" in caplog.text
    assert "Filme 0" not in caplog.text + capsys.readouterr().out  # nenhum titulo no log nem no stdout
    assert main(["--data", str(tmp_path / "nao-existe"), "--out", str(tmp_path / "x")]) == 1
