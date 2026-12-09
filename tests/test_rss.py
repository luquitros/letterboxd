"""Feed RSS: leitura segura, so campos estruturados, acumulo sem duplicar."""

from __future__ import annotations

import logging
from dataclasses import replace
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
import requests

from letterboxd.rss import (
    FEED_URL,
    MAX_BYTES,
    STORE_COLUMNS,
    RSSError,
    fetch_feed,
    load_store,
    main,
    merge_entries,
    parse_feed,
    render_store,
    save_store,
    sync,
    validate_user,
)

FEED = (Path(__file__).parent / "fixtures" / "letterboxd_rss.xml").read_bytes()


def test_parse_so_diario_sem_repetir_e_sem_texto_da_review():
    entries = parse_feed(FEED)
    assert [e.guid for e in entries] == ["letterboxd-review-100000001", "letterboxd-watch-100000002", "letterboxd-watch-100000003"]
    first = entries[0]
    assert (first.film_title, first.film_year, first.watched_date, first.published) == ("Perfect Days", "2023", "2025-02-21", "2025-02-22")
    assert (first.rating, first.rewatch, first.tmdb_id, first.kind) == ("4.5", False, "976893", "review")
    assert entries[1].rewatch is True and entries[1].rating == ""
    assert entries[2].tmdb_id == "" and entries[2].rating == "3"
    assert "texto privado" not in render_store(entries)


@pytest.mark.parametrize(
    "payload",
    [
        b'<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaa">]><rss><channel></channel></rss>',
        b'<?xml version="1.0"?><!DOCTYPE r SYSTEM "file:///etc/passwd"><rss/>',
        b"<rss><channel><item>",
        b"nao e xml",
    ],
)
def test_xml_perigoso_ou_quebrado_e_recusado(payload):
    with pytest.raises(RSSError):
        parse_feed(payload)


def test_campos_invalidos_viram_vazio():
    item = FEED.replace(b"<letterboxd:memberRating>4.5", b"<letterboxd:memberRating>9").replace(b"<tmdb:movieId>976893", b"<tmdb:movieId>-3")
    entry = parse_feed(item.replace(b"2025-02-21</letterboxd:watchedDate>", b"ontem</letterboxd:watchedDate>"))[0]
    assert (entry.rating, entry.tmdb_id, entry.watched_date) == ("", "", "")


@pytest.mark.parametrize("user", ["fulano", "Fulano_99"])
def test_usuario_valido(user):
    assert validate_user(f" {user} ") == user


@pytest.mark.parametrize("user", ["", "a/b", "../x", "fulano?x=1", "a b", "x" * 41])
def test_usuario_invalido_nao_entra_na_url(user):
    with pytest.raises(RSSError):
        validate_user(user)


def _response(status=200, body=b""):
    response = MagicMock(status_code=status)
    response.__enter__.return_value = response
    response.raw.read.return_value = body
    if status >= 400:
        response.raise_for_status.side_effect = requests.exceptions.HTTPError(response=response)
    return response


@patch("letterboxd.rss.requests.get")
def test_fetch_limita_tamanho_e_esconde_detalhes(mock_get):
    mock_get.return_value = _response(body=b"x" * (MAX_BYTES + 1))
    with pytest.raises(RSSError, match="maior"):
        fetch_feed("https://letterboxd.com/fulano/rss/")
    mock_get.return_value = _response(status=404)
    with pytest.raises(RSSError, match="HTTP 404") as info:
        fetch_feed("https://letterboxd.com/fulano/rss/")
    assert "fulano" not in str(info.value)
    mock_get.side_effect = requests.exceptions.ConnectTimeout("https://letterboxd.com/fulano/rss/")
    with pytest.raises(RSSError, match="tempo esgotado"):
        fetch_feed("https://letterboxd.com/fulano/rss/")
    assert mock_get.call_args.kwargs["timeout"] == 15


def test_merge_por_guid_o_feed_novo_vence():
    old = parse_feed(FEED)
    edited = replace(old[0], rating="5")
    new = replace(old[0], guid="letterboxd-watch-100000009", published="2025-02-23")
    merged, added, updated = merge_entries(old, [edited, new])
    assert (added, updated, len(merged)) == (1, 1, 4)
    assert next(e for e in merged if e.guid == old[0].guid).rating == "5"
    assert merge_entries(merged, merged)[1:] == (0, 0)


def test_store_ida_e_volta_e_so_grava_se_mudou(tmp_path):
    store = tmp_path / "rss_entries.csv"
    entries = merge_entries([], parse_feed(FEED))[0]
    assert save_store(store, entries) is True
    assert store.read_text(encoding="utf-8").splitlines()[0] == ",".join(STORE_COLUMNS)
    assert load_store(store) == entries
    assert save_store(store, entries) is False
    assert not list(tmp_path.glob(".rss_entries*"))  # sem temporario esquecido


def test_store_com_colunas_estranhas_e_recusado(tmp_path):
    store = tmp_path / "rss_entries.csv"
    store.write_text("a,b\n1,2\n", encoding="utf-8")
    with pytest.raises(RSSError, match="colunas"):
        load_store(store)


def test_sync_acumula_entre_execucoes(tmp_path):
    store = tmp_path / "rss_entries.csv"
    urls = []
    assert sync("fulano", store, fetcher=lambda url: urls.append(url) or FEED) == (3, 0, 3)
    assert urls == [FEED_URL.format(user="fulano")]
    # o feed seguinte ja nao tem a entrada mais antiga: ela continua acumulada
    newer = FEED.replace(b"letterboxd-watch-100000003", b"letterboxd-watch-100000004")
    assert sync("fulano", store, fetcher=lambda _u: newer) == (1, 0, 4)
    assert {e.guid for e in load_store(store)} >= {"letterboxd-watch-100000003", "letterboxd-watch-100000004"}


def test_cli_falha_sem_mexer_no_acumulado(tmp_path, caplog):
    store = tmp_path / "rss_entries.csv"
    feed = tmp_path / "feed.xml"
    feed.write_bytes(FEED)
    with caplog.at_level(logging.INFO):
        assert main(["--user", "fulano", "--store", str(store), "--feed-file", str(feed)]) == 0
    assert "3 entrada(s) nova(s)" in caplog.text
    assert "Perfect Days" not in caplog.text  # log so com contagens
    before = store.read_text(encoding="utf-8")
    feed.write_bytes(b"<html>erro</html")
    assert main(["--user", "fulano", "--store", str(store), "--feed-file", str(feed)]) == 1
    assert store.read_text(encoding="utf-8") == before
    assert main(["--user", "a/b", "--store", str(store), "--feed-file", str(feed)]) == 1
