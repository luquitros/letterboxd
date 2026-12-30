"""Mapa de filmes por pais de producao: uma pagina HTML autonoma com o SVG pre-renderizado em Python.

Nao ha biblioteca de graficos no navegador. A geometria dos paises vem pre-projetada de
`geo/world_110m.json` (veja `worldgeo.py`), cada pais e um `<path id="ISO3">` e o unico JavaScript
e o do tooltip, do zoom e do arraste (`templates/mapa.js`). A pagina e servida como esta pelo
GitHub Pages, sem backend e sem nenhuma requisicao externa.
"""

from __future__ import annotations

import json
import logging
import math
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from html import escape
from pathlib import Path
from typing import Any

import pycountry

from .csp import map_policy, with_csp
from .worldgeo import ANTARCTICA, load_world

logger = logging.getLogger(__name__)

TEMPLATE_DIR = Path(__file__).resolve().parent / "templates"

# Mesmas cores do site (static/css/tokens.css).
MAP_COLORS = {
    "bg": "#0a0d12",
    "surface": "#13171d",
    "land": "#1a1f27",
    "line": "#262c35",
    "muted": "#9aa3ae",
}
MAP_COLOR_SCALE = ["#1c3b2a", "#00a03c", "#00e054"]
MAX_TITLES = 8  # titulos listados no tooltip; o resto vira "… e mais N"
_PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")

_OVERRIDES = {
    "United States of America": "USA",
    "United States": "USA",
    "South Korea": "KOR",
    "North Korea": "PRK",
    "Russia": "RUS",
    "Bolivia": "BOL",
    "Venezuela": "VEN",
    "Tanzania": "TZA",
    "Syria": "SYR",
    "Iran": "IRN",
    "Vietnam": "VNM",
    "Czech Republic": "CZE",
    "Taiwan": "TWN",
    "Kosovo": "XKX",
    "Palestine": "PSE",
    "Macau": "MAC",
    "Hong Kong": "HKG",
    "United Kingdom": "GBR",
    "Moldova": "MDA",
    "South Sudan": "SSD",
    "Ivory Coast": "CIV",
    "Cote D'Ivoire": "CIV",
    "Soviet Union": "RUS",
    "Yugoslavia": "SRB",
    "Serbia and Montenegro": "SRB",
    "Czechoslovakia": "CZE",
    "Turkey": "TUR",  # pycountry agora chama de "Türkiye"; a TMDB ainda usa "Turkey"
    "East Germany": "DEU",
    "West Germany": "DEU",
}


def get_iso3(country_name: str) -> str | None:
    """Converte nome do pais para codigo ISO-3166-1 alpha-3."""
    if not country_name or not country_name.strip():
        return None
    if country_name in _OVERRIDES:
        return _OVERRIDES[country_name]
    try:
        return str(pycountry.countries.lookup(country_name).alpha_3)
    except LookupError:
        pass
    try:
        results = pycountry.countries.search_fuzzy(country_name)
        if results:
            return str(results[0].alpha_3)
    except LookupError:
        pass
    return None


SMALL_LABEL = "1–2"


@dataclass(frozen=True)
class CountryEntry:
    """Um pais no mapa: `iso` casa com o id do `<path>`; `titles` ja vem sem repeticao e limitado."""

    iso: str
    name: str
    count: int
    titles: tuple[str, ...] = ()
    extra: int = 0  # titulos que nao couberam em `titles`
    small: bool = False  # site publico: contagem abaixo de k, mostrada como "1–2"


def _rows(dados: Any) -> list[tuple[str, int, list[str]]]:
    """Normaliza as entradas aceitas em (pais, quantidade, titulos)."""
    if hasattr(dados, "itertuples"):  # DataFrame com colunas Country/Count (formato antigo)
        return [(str(row.Country), int(row.Count), []) for row in dados.itertuples()]
    rows: list[tuple[str, int, list[str]]] = []
    for country, value in dados.items():
        name = country[0] if isinstance(country, list) else country
        if isinstance(value, int):
            rows.append((str(name), value, []))
        else:
            rows.append((str(name), len(value), [str(v) for v in value]))
    return rows


def build_country_entries(dados: Mapping[str, int | Sequence[str]] | Any) -> list[CountryEntry]:
    """
    Normaliza a entrada do mapa em uma lista de paises, do mais para o menos assistido.

    Aceita {pais: quantidade}, {pais: [filmes]} ou um DataFrame com colunas Country/Count.
    Paises historicos (ex.: West Germany + Germany) caem no mesmo ISO e somam as contagens.
    """
    rows = _rows(dados)
    sem_iso = sorted({name for name, _, _ in rows if get_iso3(name) is None})
    if sem_iso:
        logger.warning("\n%s paises sem codigo ISO (ignorados no mapa): %s", len(sem_iso), ", ".join(sem_iso))

    merged: dict[str, tuple[list[str], int, list[str]]] = {}
    for name, count, titles in rows:
        iso = get_iso3(name)
        if iso is None or count < 1:
            continue
        names, total, all_titles = merged.setdefault(iso, ([], 0, []))
        if name not in names:
            names.append(name)
        merged[iso] = (names, total + count, all_titles + titles)

    entries = []
    for iso, (names, total, titles) in merged.items():
        unique = list(dict.fromkeys(titles))
        entries.append(
            CountryEntry(
                iso=iso,
                name=" / ".join(names),
                count=total,
                titles=tuple(unique[:MAX_TITLES]),
                extra=max(0, len(unique) - MAX_TITLES),
            )
        )
    return sorted(entries, key=lambda e: (-e.count, e.name))


# ------------------------------------------------------------------ cores

def _hex_to_rgb(color: str) -> tuple[int, int, int]:
    return int(color[1:3], 16), int(color[3:5], 16), int(color[5:7], 16)


def color_at(t: float, scale: Sequence[str] = MAP_COLOR_SCALE) -> str:
    """Cor da escala em t (0 a 1), interpolando entre os pontos."""
    t = min(1.0, max(0.0, t))
    pos = t * (len(scale) - 1)
    i = min(int(pos), len(scale) - 2)
    frac = pos - i
    a, b = _hex_to_rgb(scale[i]), _hex_to_rgb(scale[i + 1])
    return "#" + "".join(f"{round(a[k] + (b[k] - a[k]) * frac):02x}" for k in range(3))


def color_position(count: int, low: int, high: int) -> float:
    """Posicao (0 a 1) de uma contagem na escala logaritmica.

    Os filmes por pais sao muito desiguais (894 nos EUA contra 1 em quase metade da lista); numa escala
    linear tudo que nao fosse o primeiro colocado ficava com a mesma cor escura.
    """
    if high <= low:
        return 1.0
    return (math.log(count) - math.log(low)) / (math.log(high) - math.log(low))


def _ticks(low: int, high: int) -> list[tuple[int, float]]:
    """Rotulos da legenda: o minimo, as potencias de 10 do meio e o maximo, sem se amontoarem."""
    marks = [low] + [v for v in (10, 100, 1000, 10000) if low < v < high] + ([high] if high > low else [])
    out: list[tuple[int, float]] = []
    for value in marks:
        pos = color_position(value, low, high)
        if not out or pos - out[-1][1] >= 0.1:
            out.append((value, pos))
    if len(out) > 1 and out[-1][0] != high:
        out[-1] = (high, 1.0)
    return out


# -------------------------------------------------------------------- svg

def _plural(count: int) -> str:
    return f"{count} filme" if count == 1 else f"{count} filmes"


def _count_text(entry: CountryEntry) -> str:
    return f"{SMALL_LABEL} filmes" if entry.small else _plural(entry.count)


def public_entries(entries: Sequence[CountryEntry], *, titles: bool = False, k: int = 3) -> list[CountryEntry]:
    """
    Versao do site publico: sem titulos (salvo opt-in `mapa_titulos`) e paises com menos de `k`
    filmes num grupo unico "1–2": mesma cor, mesma contagem interna e ordem alfabetica, para que
    nem a cor nem a ordem do Tab distingam 1 de 2.
    """
    out = []
    for e in entries:
        small = e.count < k
        out.append(
            CountryEntry(
                iso=e.iso,
                name=e.name,
                count=1 if small else e.count,
                titles=e.titles if titles else (),
                extra=e.extra if titles else 0,
                small=small,
            )
        )
    return sorted(out, key=lambda e: (-e.count, e.name))


def _attr(value: str) -> str:
    return escape(value, quote=True)


def render_svg(entries: Sequence[CountryEntry]) -> tuple[str, str]:
    """(viewBox, camadas SVG). Terra sem dados primeiro; paises com dados por cima, do maior para o menor."""
    world = load_world()
    by_iso = {e.iso: e for e in entries}
    countries: dict[str, str] = world["countries"]
    points: dict[str, list[int]] = world["points"]
    with_antarctica = ANTARCTICA in by_iso
    view = world["view_with_antarctica" if with_antarctica else "view"]

    counts = [e.count for e in entries]
    low, high = (min(counts), max(counts)) if counts else (1, 1)

    land = [
        f'<path id="{iso}" d="{d}"/>'
        for iso, d in countries.items()
        if iso not in by_iso and (iso != ANTARCTICA or with_antarctica)
    ]

    def fill(entry: CountryEntry) -> str:
        return color_at(color_position(entry.count, low, high))

    def label(entry: CountryEntry) -> str:
        return _attr(f"{entry.name}: {_count_text(entry)}")

    data = []
    for entry in entries:  # ja ordenado por contagem: a ordem do Tab vai dos mais para os menos assistidos
        d = countries.get(entry.iso)
        if d is None:
            continue
        data.append(
            f'<path id="{entry.iso}" class="has" tabindex="0" role="button" aria-label="{label(entry)}" '
            f'style="fill:{fill(entry)}" d="{d}"><title>{escape(entry.name)}: {_count_text(entry)}</title></path>'
        )
    for entry in entries:
        xy = points.get(entry.iso)
        if xy is None:
            if entry.iso not in countries:
                logger.warning("Sem geometria para %s (%s): fora do mapa.", entry.iso, entry.name)
            continue
        data.append(
            f'<circle id="{entry.iso}" class="has dot" tabindex="0" role="button" aria-label="{label(entry)}" '
            f'cx="{xy[0]}" cy="{xy[1]}" r="45" style="fill:{fill(entry)}">'
            f"<title>{escape(entry.name)}: {_count_text(entry)}</title></circle>"
        )

    layers = f'<g class="land">{"".join(land)}</g><g class="data">{"".join(data)}</g>'
    return " ".join(str(v) for v in view), layers


def render_legend(entries: Sequence[CountryEntry]) -> str:
    if not entries:
        return '<p class="empty">Ainda não há países de produção para mostrar.</p>'
    counts = [e.count for e in entries]
    low, high = min(counts), max(counts)
    stops = ", ".join(f"{color} {round(i / (len(MAP_COLOR_SCALE) - 1) * 100)}%" for i, color in enumerate(MAP_COLOR_SCALE))
    ticks = "".join(
        f'<span style="left:{round(pos * 100, 1)}%">{value}</span>' for value, pos in _ticks(low, high)
    )
    return (
        f'<div class="scale" aria-hidden="true"><div class="ramp" style="background:linear-gradient(90deg, {stops})"></div>'
        f'<div class="ticks">{ticks}</div></div>'
        '<p class="scale-note">filmes por país · escala logarítmica</p>'
    )


def _json_for_script(payload: object) -> str:
    """JSON seguro dentro de <script type="application/json">: titulos vem dos CSVs e nao podem fechar a tag."""
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return text.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")


def map_description(entries: Sequence[CountryEntry]) -> str:
    """Resumo em texto do mapa (o <desc> do SVG): quantos paises e quais lideram."""
    if not entries:
        return "Nenhum país com filmes."
    top = sorted(entries, key=lambda e: -e.count)[:3]
    leaders = ", ".join(f"{e.name} ({_count_text(e)})" for e in top)
    noun = "país" if len(entries) == 1 else "países"
    return f"{len(entries)} {noun} com filmes. Mais filmes: {leaders}. A tabela abaixo do mapa lista todos."


def render_page(entries: Sequence[CountryEntry]) -> str:
    """A pagina inteira: HTML, CSS e JS inline, para a unica requisicao ser a do proprio arquivo."""
    view, layers = render_svg(entries)
    world = load_world()
    shown = [e for e in entries if e.iso in world["countries"] or e.iso in world["points"]]
    payload = {
        e.iso: {"n": e.name, "c": SMALL_LABEL if e.small else e.count, "t": list(e.titles), **({"x": e.extra} if e.extra else {})}
        for e in shown
    }
    listing = "".join(
        f'<tr data-country="{escape(e.iso)}"><th scope="row">{escape(e.name)}</th><td>{SMALL_LABEL if e.small else e.count}</td></tr>'
        for e in sorted(shown, key=lambda entry: (-(0 if entry.small else entry.count), entry.name))
    )
    parts = {
        "STYLE": (TEMPLATE_DIR / "mapa.css").read_text(encoding="utf-8").strip(),
        "SCRIPT": (TEMPLATE_DIR / "mapa.js").read_text(encoding="utf-8").strip(),
        "VIEW": view,
        "LAYERS": layers,
        "LEGEND": render_legend(entries),
        "DATA": _json_for_script(payload),
        "LIST": listing,
        "DESC": escape(map_description(shown)),
    }
    template = (TEMPLATE_DIR / "mapa.html").read_text(encoding="utf-8")
    # uma passada so: um titulo de filme com "{{...}}" nao pode virar placeholder
    page = _PLACEHOLDER.sub(lambda m: parts[m.group(1)], template)
    return with_csp(page, map_policy(page))


def gerar_mapa(
    dados: Mapping[str, int | Sequence[str]] | Any,
    output_path: str = "mapa_filmes.html",
    *,
    public: bool = False,
    titles: bool = False,
) -> None:
    """`public=True`: regras do site publico (ver `public_entries`); `titles` so com opt-in."""
    entries = build_country_entries(dados)
    if public:
        entries = public_entries(entries, titles=titles)
    if entries:
        top = "\n".join(f"  {e.name}: {e.count}" for e in entries[:10])
        logger.info("\nTop 10 paises:\n%s", top)
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_page(entries), encoding="utf-8")
    logger.info("Mapa salvo em: %s (%s bytes)", output_path, f"{path.stat().st_size:,}")
