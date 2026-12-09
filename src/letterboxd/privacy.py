"""Fronteira entre os dados pessoais e o que vai para o site publico.

Tres garantias, aplicadas em codigo:

1. `public_stats` tira do stats.json o historico individual (`films`, `film_meta`: uma linha por
   visualizacao, com data e nota). Ficam os agregados e os destaques (titulos de nota maxima,
   primeiro e ultimo filme do ano...), que sao uma amostra pequena e escolhida.
2. `check_public_dir` revisa a pasta que vai ser publicada e falha se achar CSV/zip do export,
   `profile.csv`, `deleted/`, e-mail, token ou o historico individual (inclusive no JSON
   embutido nos HTMLs). As mensagens citam so caminho e tipo de problema, nunca o conteudo.
3. `redact` e `install_log_redaction` mascaram chaves e tokens antes de qualquer linha de log;
   `safe_logs_enabled` tira titulos de filmes dos logs no GitHub Actions (logs de repositorio
   publico sao publicos).

    letterboxd-verify-public docs     # ou: python -m letterboxd.privacy docs
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import re
from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import Any

# Partes do export do Letterboxd que nunca podem aparecer no site publicado.
FORBIDDEN_NAMES = frozenset(
    {
        "profile.csv",
        "comments.csv",
        "reviews.csv",
        "watchlist.csv",
        "watched.csv",
        "ratings.csv",
        "diary.csv",
        "tmdb_cache.csv",
        "overrides.csv",
        ".env",
    }
)
FORBIDDEN_DIRS = frozenset({"deleted", "likes", "lists", "orphaned", "data"})
# dados tabulares ou o export inteiro: nada disso e servido pelo site
FORBIDDEN_SUFFIXES = frozenset({".csv", ".tsv", ".zip"})

# Chaves do stats.json que reconstroem o historico individual (uma linha por visualizacao).
PRIVATE_STATS_KEYS = ("films", "film_meta")

_TEXT_SUFFIXES = frozenset({".html", ".json", ".js", ".mjs", ".css", ".txt", ".svg", ".md", ".xml", ".webmanifest"})
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
# enderecos que aparecem de proposito (licencas das fontes, noreply de bots)
_EMAIL_OK = re.compile(r"(noreply|no-reply)@|@(example|exemplo)\.(com|org)$", re.IGNORECASE)
_EMBEDDED_JSON = re.compile(r'<script\b[^>]*type="application/json"[^>]*>(.*?)</script>', re.IGNORECASE | re.DOTALL)

# Formatos de segredo reconheciveis sem saber o valor.
# Cada padrao tem dois grupos: o prefixo que fica no texto e o segredo que vira ***.
_SECRET_PATTERNS = (
    # TMDB v3 (e outras APIs) com a chave na URL: ?api_key=...
    re.compile(r"(?i)(\b(?:api_key|apikey|access_token)=)([^&\s\"'<>]+)"),
    re.compile(r"(?i)(\bauthorization:\s*(?:bearer|token)\s+)([^\s\"']+)"),
    re.compile(r"(?i)(\bbearer\s+)([A-Za-z0-9._~+/=-]{16,})"),
    # tokens do GitHub: classicos, fine-grained, de app e de Actions
    re.compile(r"()\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"),
)
MASK = "***"


# --- stats publico -----------------------------------------------------------------------


def public_stats(stats: dict[str, Any]) -> dict[str, Any]:
    """Copia do stats.json sem o historico individual. Nao altera o dicionario recebido."""
    public = {key: value for key, value in stats.items() if key not in PRIVATE_STATS_KEYS}
    public["public"] = True
    return public


def public_stats_payload(payload: str) -> str:
    """`public_stats` para o texto do stats.json (mesma formatacao do gerador)."""
    return json.dumps(public_stats(json.loads(payload)), ensure_ascii=False, indent=2)


# --- segredos nos logs -------------------------------------------------------------------


def redact(text: str, secrets: Iterable[str] = ()) -> str:
    """Mascara tokens conhecidos e os valores em `secrets` (os vazios e curtos sao ignorados)."""
    for secret in sorted({s for s in secrets if s and len(s) >= 6}, key=len, reverse=True):
        text = text.replace(secret, MASK)
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub(lambda match: match.group(1) + MASK, text)
    return text


class RedactingFilter(logging.Filter):
    """Filtro de handler: formata a mensagem, mascara segredos e entrega texto pronto."""

    def __init__(self, secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self.secrets = tuple(secrets)

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        cleaned = redact(message, self.secrets)
        if cleaned != message or record.args:
            record.msg, record.args = cleaned, None
        if record.exc_info and record.exc_info[1] is not None:
            # o traceback seria formatado depois, com a mensagem original: vira texto mascarado
            record.exc_text = redact(logging.Formatter().formatException(record.exc_info), self.secrets)
            record.exc_info = None
        return True


def install_log_redaction(secrets: Iterable[str] = ()) -> None:
    """Liga o `RedactingFilter` em todos os handlers do logger raiz (chame depois do basicConfig)."""
    values = tuple(secrets)
    for handler in logging.getLogger().handlers:
        if not any(isinstance(f, RedactingFilter) for f in handler.filters):
            handler.addFilter(RedactingFilter(values))


def safe_logs_enabled() -> bool:
    """Logs sem titulos de filmes: automatico no GitHub Actions; `LETTERBOXD_SAFE_LOGS=0/1` decide."""
    flag = os.getenv("LETTERBOXD_SAFE_LOGS", "").strip().lower()
    if flag in {"0", "false", "no"}:
        return False
    return flag in {"1", "true", "yes"} or os.getenv("GITHUB_ACTIONS", "").lower() == "true"


# --- revisao da pasta publicada ----------------------------------------------------------


def _private_keys(value: object, path: str = "") -> list[str]:
    found: list[str] = []
    if isinstance(value, dict):
        for key, inner in value.items():
            where = f"{path}.{key}" if path else str(key)
            # so colecoes com conteudo contam: `runtime.films` e um numero agregado
            if key in PRIVATE_STATS_KEYS and isinstance(inner, list | dict) and inner:
                found.append(where)
            else:
                found.extend(_private_keys(inner, where))
    elif isinstance(value, list):
        for index, inner in enumerate(value[:5]):  # listas repetem a estrutura: amostra basta
            found.extend(_private_keys(inner, f"{path}[{index}]"))
    return found


def _json_problems(relative: Path, text: str, where: str = "") -> list[str]:
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return [f"{relative}{where}: JSON invalido"]
    return [f"{relative}{where}: historico individual em '{key}'" for key in _private_keys(data)]


def check_public_dir(public_dir: Path, *, secrets: Iterable[str] = ()) -> list[str]:
    """Problemas que impedem publicar `public_dir` (lista vazia = pode publicar)."""
    if not public_dir.is_dir():
        return [f"{public_dir}: pasta nao existe"]
    secret_values = tuple(s for s in secrets if s and len(s) >= 6)

    problems: list[str] = []
    for path in sorted(public_dir.rglob("*")):
        relative = path.relative_to(public_dir)
        name = relative.name.lower()
        if path.is_dir():
            if name in FORBIDDEN_DIRS:
                problems.append(f"{relative}/: pasta do export nao pode ser publicada")
            continue
        if name in FORBIDDEN_NAMES or path.suffix.lower() in FORBIDDEN_SUFFIXES:
            problems.append(f"{relative}: arquivo de dados nao pode ser publicado")
            continue
        if path.suffix.lower() not in _TEXT_SUFFIXES:
            continue

        text = path.read_text(encoding="utf-8", errors="replace")
        if any(not _EMAIL_OK.search(match.group(0)) for match in _EMAIL.finditer(text)):
            problems.append(f"{relative}: contem endereco de e-mail")
        if any(secret in text for secret in secret_values) or redact(text) != text:
            problems.append(f"{relative}: contem token ou chave de API")
        if path.suffix.lower() == ".json":
            problems.extend(_json_problems(relative, text))
        elif path.suffix.lower() == ".html":
            for index, match in enumerate(_EMBEDDED_JSON.finditer(text)):
                problems.extend(_json_problems(relative, match.group(1), f" (JSON embutido #{index + 1})"))
    return problems


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Confere se uma pasta pode ir para o site publico.")
    parser.add_argument("public_dir", type=Path, nargs="?", default=Path("docs"))
    args = parser.parse_args(argv)

    # a chave da TMDB, se estiver no ambiente, tambem e procurada literalmente
    problems = check_public_dir(args.public_dir, secrets=[os.getenv("TMDB_API_KEY", "")])
    if problems:
        print(f"{len(problems)} problema(s) de privacidade em {args.public_dir}; nada foi publicado:")
        for problem in problems:
            print(f"  - {problem}")
        return 1
    print(f"{args.public_dir}: nenhum dado privado encontrado.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
