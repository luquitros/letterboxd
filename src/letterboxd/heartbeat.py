"""Heartbeat: falha se o site publicado estiver desatualizado.

    letterboxd-heartbeat --url https://luquitros.github.io/letterboxd/stats.json --max-age-days 3

Le o `stats.json` publicado e compara `gerado_em` (data em UTC do build) com hoje. Sai com 1 se
o arquivo nao abrir, nao for o esperado, estiver velho demais ou trouxer o historico individual
(`films`/`film_meta`), que nunca deveria estar no site publico. O log tem so datas e motivos,
nunca o conteudo do arquivo.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any
from urllib.parse import urlsplit

import requests

MAX_BYTES = 5 * 1024 * 1024
TIMEOUT = 20
DEFAULT_MAX_AGE_DAYS = 3


class HeartbeatError(Exception):
    """O site publicado nao passou na verificacao."""


@dataclass(frozen=True)
class HeartbeatResult:
    generated: date
    age_days: int


def _today_utc() -> date:
    return datetime.now(UTC).date()


def check_url(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname:
        raise HeartbeatError("a URL precisa ser https")
    if parts.username or parts.password:
        raise HeartbeatError("a URL nao pode ter credenciais")


def fetch_stats(url: str, *, session: Any = requests) -> dict[str, Any]:
    """Baixa o JSON com limite de tamanho; sem cache do CDN (parametro de consulta unico)."""
    check_url(url)
    try:
        response = session.get(
            url,
            params={"heartbeat": datetime.now(UTC).strftime("%Y%m%d%H%M%S")},
            headers={"Cache-Control": "no-cache", "Accept": "application/json"},
            timeout=TIMEOUT,
            stream=True,
            allow_redirects=False,
        )
    except requests.RequestException as exc:
        raise HeartbeatError(f"site inacessivel ({type(exc).__name__})") from None
    if response.status_code != 200:
        raise HeartbeatError(f"site respondeu HTTP {response.status_code}")
    body = b""
    for chunk in response.iter_content(65536):
        body += chunk
        if len(body) > MAX_BYTES:
            raise HeartbeatError("stats.json maior que o limite")
    try:
        data = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise HeartbeatError("stats.json nao e um JSON valido") from None
    if not isinstance(data, dict):
        raise HeartbeatError("stats.json com formato inesperado")
    return data


def evaluate(
    data: dict[str, Any], *, max_age_days: int, today: date | None = None, expect: date | None = None
) -> HeartbeatResult:
    if "films" in data or "film_meta" in data:
        raise HeartbeatError("o stats.json publicado traz o historico individual")
    raw = data.get("gerado_em")
    if not isinstance(raw, str):
        raise HeartbeatError("stats.json sem gerado_em")
    try:
        generated = date.fromisoformat(raw[:10])
    except ValueError:
        raise HeartbeatError("gerado_em invalido") from None
    if expect is not None and generated != expect:
        raise HeartbeatError(f"o site no ar e de {generated.isoformat()}, esperado {expect.isoformat()}")
    today = today or _today_utc()
    age = (today - generated).days
    if age < -1:  # fuso de quem gerou pode estar um dia a frente; mais que isso e erro
        raise HeartbeatError(f"gerado_em no futuro ({generated.isoformat()})")
    if age > max_age_days:
        raise HeartbeatError(
            f"site desatualizado: gerado em {generated.isoformat()}, ha {age} dias (limite {max_age_days})"
        )
    return HeartbeatResult(generated=generated, age_days=max(age, 0))


def _summary(line: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(line + "\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Falha se o site publicado estiver desatualizado.")
    parser.add_argument("--url", required=True, help="URL https do stats.json publicado")
    parser.add_argument("--max-age-days", type=int, default=DEFAULT_MAX_AGE_DAYS)
    parser.add_argument("--expect-date", type=date.fromisoformat, default=None,
                        help="exige exatamente este gerado_em (AAAA-MM-DD), para conferir um deploy")
    args = parser.parse_args(argv)
    if args.max_age_days < 0:
        parser.error("--max-age-days nao pode ser negativo")
    try:
        result = evaluate(fetch_stats(args.url), max_age_days=args.max_age_days, expect=args.expect_date)
    except HeartbeatError as exc:
        print(f"heartbeat: FALHOU - {exc}", file=sys.stderr)
        if os.environ.get("GITHUB_ACTIONS") == "true":
            print(f"::error::heartbeat: {exc}")
        _summary(f"**Heartbeat falhou:** {exc}")
        return 1
    message = f"heartbeat: ok - gerado em {result.generated.isoformat()} (ha {result.age_days} dia(s))"
    print(message)
    _summary(message)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
