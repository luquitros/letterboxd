"""Feed RSS publico do Letterboxd: leitura segura e acumulo em `rss_entries.csv`.

O feed so traz as ~50 atividades mais recentes. Para nada se perder entre um export e outro, o
workflow do repositorio privado roda `letterboxd-rss-sync` de tempos em tempos e soma as entradas
novas em `rss_entries.csv`, sem duplicar (chave: o `guid` de cada entrada do diario).

Regras:

- so campos estruturados sao guardados; o texto da review (`<description>`) e descartado;
- o usuario e validado antes de entrar na URL; XML com DOCTYPE ou entidades e recusado;
- resposta limitada a 2 MB e 15 s;
- o log tem so contagens: nenhum titulo, nota ou data.
"""

from __future__ import annotations

import argparse
import csv
import io
import logging
import os
import re
import tempfile
import xml.etree.ElementTree as ET
from collections.abc import Callable, Iterable, Sequence
from dataclasses import asdict, dataclass, fields
from datetime import date
from email.utils import parsedate_to_datetime
from pathlib import Path

import requests

logger = logging.getLogger(__name__)

FEED_URL = "https://letterboxd.com/{user}/rss/"
NS = {"lb": "https://letterboxd.com", "tmdb": "https://themoviedb.org"}
USER_RE = re.compile(r"^[A-Za-z0-9_]{1,40}$")
MAX_BYTES = 2 * 1024 * 1024
TIMEOUT = 15
# so atividades do diario: "watch" (sem texto) e "review". Listas e outras ficam de fora.
KIND_BY_PREFIX = {"letterboxd-watch-": "watch", "letterboxd-review-": "review"}
STORE_NAME = "rss_entries.csv"

type Fetcher = Callable[[str], bytes]


class RSSError(Exception):
    """Falha ao obter ou interpretar o feed. A mensagem nunca traz URL, titulo ou conteudo."""


@dataclass(frozen=True, slots=True)
class RssEntry:
    guid: str
    kind: str
    published: str  # data (AAAA-MM-DD) em que a atividade foi registrada no Letterboxd
    watched_date: str  # AAAA-MM-DD ou vazio
    film_title: str
    film_year: str
    rating: str  # "0.5" a "5" ou vazio
    rewatch: bool
    tmdb_id: str  # id numerico da TMDB ou vazio


STORE_COLUMNS = [f.name for f in fields(RssEntry)]


# --- leitura do feed ---------------------------------------------------------------------


def validate_user(user: str) -> str:
    user = user.strip()
    if not USER_RE.fullmatch(user):
        raise RSSError("usuario do Letterboxd invalido: use so letras, numeros e underscore")
    return user


def fetch_feed(url: str) -> bytes:
    try:
        with requests.get(url, timeout=TIMEOUT, stream=True, headers={"User-Agent": "letterboxd-dashboard"}) as response:
            response.raise_for_status()
            body = response.raw.read(MAX_BYTES + 1, decode_content=True)
    except requests.exceptions.HTTPError as exc:
        status = exc.response.status_code if exc.response is not None else "?"
        raise RSSError(f"o feed respondeu HTTP {status}") from None
    except requests.exceptions.Timeout:
        raise RSSError("tempo esgotado ao ler o feed") from None
    except requests.exceptions.RequestException:
        raise RSSError("falha de conexao ao ler o feed") from None
    if len(body) > MAX_BYTES:
        raise RSSError("feed maior que o esperado")
    return body


def parse_feed(data: bytes) -> list[RssEntry]:
    lowered = data.lower()
    if b"<!doctype" in lowered or b"<!entity" in lowered:
        raise RSSError("feed com DOCTYPE ou entidades nao e aceito")
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        raise RSSError("o feed nao e um XML valido") from None

    entries: dict[str, RssEntry] = {}
    for item in root.iterfind("./channel/item"):
        entry = _parse_item(item)
        if entry is not None:
            entries.setdefault(entry.guid, entry)
    return list(entries.values())


def _text(item: ET.Element, path: str) -> str:
    node = item.find(path, NS)
    return (node.text or "").strip() if node is not None else ""


def _parse_item(item: ET.Element) -> RssEntry | None:
    guid = _text(item, "guid")
    kind = next((k for prefix, k in KIND_BY_PREFIX.items() if guid.startswith(prefix)), "")
    title = _text(item, "lb:filmTitle")
    if not kind or not title or not guid[len(f"letterboxd-{kind}-"):].isdigit():
        return None
    year = _text(item, "lb:filmYear")
    tmdb_id = _text(item, "tmdb:movieId")
    return RssEntry(
        guid=guid,
        kind=kind,
        published=_published(_text(item, "pubDate")),
        watched_date=_iso_date(_text(item, "lb:watchedDate")),
        film_title=title,
        film_year=year if year.isdigit() and len(year) == 4 else "",
        rating=_rating(_text(item, "lb:memberRating")),
        rewatch=_text(item, "lb:rewatch").lower() == "yes",
        tmdb_id=tmdb_id if tmdb_id.isdigit() and int(tmdb_id) > 0 else "",
    )


def _iso_date(value: str) -> str:
    try:
        return date.fromisoformat(value).isoformat() if value else ""
    except ValueError:
        return ""


def _published(value: str) -> str:
    try:
        return parsedate_to_datetime(value).date().isoformat() if value else ""
    except (TypeError, ValueError):
        return ""


def _rating(value: str) -> str:
    try:
        rating = float(value)
    except ValueError:
        return ""
    return f"{rating:g}" if 0.5 <= rating <= 5 and (rating * 2).is_integer() else ""


# --- acumulo -----------------------------------------------------------------------------


def load_store(path: Path) -> list[RssEntry]:
    if not path.exists():
        return []
    with path.open(encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != STORE_COLUMNS:
            raise RSSError(f"{path.name} tem colunas inesperadas")
        return [RssEntry(**{**row, "rewatch": row["rewatch"] == "true"}) for row in reader]  # type: ignore[arg-type]


def merge_entries(stored: Iterable[RssEntry], fresh: Iterable[RssEntry]) -> tuple[list[RssEntry], int, int]:
    """Junta por `guid`; o feed novo vence (nota ou data editadas). Devolve (todas, novas, alteradas)."""
    merged = {entry.guid: entry for entry in stored}
    added = updated = 0
    for entry in fresh:
        old = merged.get(entry.guid)
        if old is None:
            added += 1
        elif old != entry:
            updated += 1
        merged[entry.guid] = entry
    ordered = sorted(merged.values(), key=lambda e: (e.published, e.watched_date, e.guid))
    return ordered, added, updated


def render_store(entries: Sequence[RssEntry]) -> str:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=STORE_COLUMNS, lineterminator="\n")
    writer.writeheader()
    for entry in entries:
        row = asdict(entry)
        row["rewatch"] = "true" if entry.rewatch else "false"
        writer.writerow(row)
    return buffer.getvalue()


def save_store(path: Path, entries: Sequence[RssEntry]) -> bool:
    """Grava so se mudou (commit so quando ha novidade), de forma atomica. Devolve se gravou."""
    text = render_store(entries)
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    with os.fdopen(fd, "w", encoding="utf-8", newline="") as handle:
        handle.write(text)
    os.replace(tmp, path)
    return True


def sync(user: str, store: Path, *, fetcher: Fetcher = fetch_feed) -> tuple[int, int, int]:
    """Le o feed e acumula em `store`. Devolve (novas, alteradas, total)."""
    fresh = parse_feed(fetcher(FEED_URL.format(user=validate_user(user))))
    merged, added, updated = merge_entries(load_store(store), fresh)
    save_store(store, merged)
    return added, updated, len(merged)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Acumula o feed RSS do Letterboxd em rss_entries.csv.")
    parser.add_argument("--user", default=os.getenv("LETTERBOXD_USER", ""), help="usuario do Letterboxd (ou LETTERBOXD_USER)")
    parser.add_argument("--store", type=Path, default=Path(STORE_NAME))
    parser.add_argument("--feed-file", type=Path, help="le o feed de um arquivo em vez da rede (testes)")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")

    fetcher: Fetcher = (lambda _url: args.feed_file.read_bytes()) if args.feed_file else fetch_feed
    try:
        added, updated, total = sync(args.user, args.store, fetcher=fetcher)
    except RSSError as exc:
        # falha do feed nao apaga nem altera o que ja foi acumulado
        logger.warning("RSS nao atualizado: %s. %s ficou como estava.", exc, args.store.name)
        return 1
    logger.info("RSS: %s entrada(s) nova(s), %s alterada(s), %s acumulada(s).", added, updated, total)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
