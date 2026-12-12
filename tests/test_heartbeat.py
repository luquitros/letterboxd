"""Heartbeat: o site publicado tem de estar em dia e sem o historico individual."""

from __future__ import annotations

import json
from datetime import date

import pytest
import requests

from letterboxd import heartbeat
from letterboxd.heartbeat import HeartbeatError, evaluate, fetch_stats, main

TODAY = date(2026, 12, 11)


class _Resp:
    def __init__(self, status: int = 200, body: bytes = b"{}") -> None:
        self.status_code = status
        self._body = body

    def iter_content(self, size: int):
        for i in range(0, len(self._body), size):
            yield self._body[i : i + size]


class _Session:
    def __init__(self, resp: _Resp | Exception) -> None:
        self.resp = resp
        self.calls: list[dict] = []

    def get(self, url, **kwargs):
        self.calls.append({"url": url, **kwargs})
        if isinstance(self.resp, Exception):
            raise self.resp
        return self.resp


def test_em_dia_passa():
    result = evaluate({"gerado_em": "2026-12-10"}, max_age_days=3, today=TODAY)
    assert result.age_days == 1


def test_no_limite_passa_e_um_dia_alem_falha():
    assert evaluate({"gerado_em": "2026-12-08"}, max_age_days=3, today=TODAY).age_days == 3
    with pytest.raises(HeartbeatError, match="desatualizado.*ha 4 dias"):
        evaluate({"gerado_em": "2026-12-07"}, max_age_days=3, today=TODAY)


@pytest.mark.parametrize("data", [{}, {"gerado_em": 20261211}, {"gerado_em": "ontem"}])
def test_sem_data_valida_falha(data):
    with pytest.raises(HeartbeatError):
        evaluate(data, max_age_days=3, today=TODAY)


def test_data_no_futuro_falha_mas_tolera_um_dia_de_fuso():
    assert evaluate({"gerado_em": "2026-12-12"}, max_age_days=3, today=TODAY).age_days == 0
    with pytest.raises(HeartbeatError, match="futuro"):
        evaluate({"gerado_em": "2026-12-20"}, max_age_days=3, today=TODAY)


@pytest.mark.parametrize("key", ["films", "film_meta"])
def test_historico_individual_no_ar_falha(key):
    with pytest.raises(HeartbeatError, match="historico individual"):
        evaluate({"gerado_em": "2026-12-11", key: []}, max_age_days=3, today=TODAY)


def test_expect_date_exige_o_build_certo():
    evaluate({"gerado_em": "2026-12-11"}, max_age_days=1, today=TODAY, expect=TODAY)
    with pytest.raises(HeartbeatError, match="esperado 2026-12-11"):
        evaluate({"gerado_em": "2026-12-10"}, max_age_days=1, today=TODAY, expect=TODAY)


@pytest.mark.parametrize(
    "url", ["http://site.invalid/stats.json", "file:///etc/passwd", "https://user:senha@site.invalid/s.json", "stats.json"]
)
def test_url_insegura_recusada_sem_requisicao(url):
    session = _Session(_Resp())
    with pytest.raises(HeartbeatError):
        fetch_stats(url, session=session)
    assert session.calls == []


def test_fetch_sem_redirecionamento_e_sem_cache():
    session = _Session(_Resp(body=json.dumps({"gerado_em": "2026-12-11"}).encode()))
    assert fetch_stats("https://site.invalid/stats.json", session=session)["gerado_em"] == "2026-12-11"
    call = session.calls[0]
    assert call["allow_redirects"] is False
    assert "heartbeat" in call["params"]
    assert call["timeout"] > 0


@pytest.mark.parametrize(
    ("resp", "pattern"),
    [
        (_Resp(status=404), "HTTP 404"),
        (_Resp(status=301), "HTTP 301"),
        (_Resp(body=b"<html>"), "JSON"),
        (_Resp(body=b"[1, 2]"), "formato"),
        (requests.ConnectionError("x"), "inacessivel"),
    ],
)
def test_falhas_de_rede_e_formato(resp, pattern):
    with pytest.raises(HeartbeatError, match=pattern):
        fetch_stats("https://site.invalid/stats.json", session=_Session(resp))


def test_limite_de_tamanho(monkeypatch):
    monkeypatch.setattr(heartbeat, "MAX_BYTES", 100)
    with pytest.raises(HeartbeatError, match="limite"):
        fetch_stats("https://site.invalid/stats.json", session=_Session(_Resp(body=b" " * 200)))


def test_main_escreve_resumo_e_nao_vaza_conteudo(monkeypatch, tmp_path, capsys):
    secret_title = "Filme Que Nao Pode Aparecer"
    body = json.dumps({"gerado_em": "2020-01-01", "destaque": secret_title}).encode()
    session = _Session(_Resp(body=body))
    monkeypatch.setattr(heartbeat, "fetch_stats", lambda url: fetch_stats(url, session=session))
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    assert main(["--url", "https://site.invalid/stats.json", "--max-age-days", "3"]) == 1
    out = capsys.readouterr()
    assert "desatualizado" in out.err
    assert secret_title not in out.out + out.err + summary.read_text(encoding="utf-8")
    assert "Heartbeat falhou" in summary.read_text(encoding="utf-8")
