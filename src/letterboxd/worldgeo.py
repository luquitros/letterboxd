"""Geometria do mapa-mundi: Natural Earth (GeoJSON) -> caminhos SVG ja projetados.

O mapa do dashboard e um SVG gerado em Python, sem biblioteca de graficos no navegador. Para isso a
geometria dos paises vive em `geo/world_110m.json`, pre-projetada (projecao Natural Earth, a mesma do
mapa antigo) e simplificada. Este modulo e o que gera esse arquivo; em tempo de execucao so o
`load_world()` e usado, sem rede.

    python -m letterboxd.worldgeo ne_110m_admin_0_countries.geojson ne_50m_admin_0_countries.geojson

Dados: Natural Earth 1:110m e 1:50m (dominio publico), v5.1.2. O 50m so fornece o ponto dos paises
pequenos demais para existir em 110m (Hong Kong, Singapura, Malta, Monaco...).
"""

from __future__ import annotations

import argparse
import json
import math
import re
from collections.abc import Iterable, Sequence
from functools import lru_cache
from pathlib import Path
from typing import Any

GEO_PATH = Path(__file__).resolve().parent / "geo" / "world_110m.json"
SOURCE = "Natural Earth 1:110m admin 0 countries v5.1.2 (dominio publico)"

# 1 unidade do viewBox = 0,1 px de um mapa de 1000px de largura: coordenadas inteiras bastam.
WIDTH = 10_000
TOLERANCE = 2.0  # Douglas-Peucker, em unidades do viewBox (0,2 px)
ANTARCTICA = "ATA"

# O Natural Earth nao tem ISO para alguns territorios; o mapa antigo ja usava XKX para Kosovo.
_FALLBACK_IDS = {"KOS": "XKX"}

Point = tuple[float, float]
Ring = Sequence[Point]


def natural_earth(lon: float, lat: float) -> Point:
    """Projecao Natural Earth (Savric, 2011) em coordenadas planas sem escala. y cresce para o norte."""
    lam, phi = math.radians(lon), math.radians(lat)
    p2, p4 = phi * phi, phi**4
    x = lam * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)))
    y = phi * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))
    return x, y


def _scale() -> float:
    return WIDTH / (2 * natural_earth(180, 0)[0])


def project(lon: float, lat: float) -> tuple[int, int]:
    """(lon, lat) em graus -> inteiros do viewBox, com o norte para cima (y de tela cresce para baixo)."""
    x, y = natural_earth(lon, lat)
    k = _scale()
    return round(WIDTH / 2 + x * k), round(-y * k)


def simplify(points: Sequence[tuple[int, int]], tolerance: float = TOLERANCE) -> list[tuple[int, int]]:
    """Douglas-Peucker iterativo (evita estourar a pilha em aneis grandes)."""
    n = len(points)
    if n < 3:
        return list(points)
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        lo, hi = stack.pop()
        (x1, y1), (x2, y2) = points[lo], points[hi]
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        far, far_i = -1.0, -1
        for i in range(lo + 1, hi):
            px, py = points[i]
            if length == 0:
                dist = math.hypot(px - x1, py - y1)
            else:
                dist = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / length
            if dist > far:
                far, far_i = dist, i
        if far > tolerance:
            keep[far_i] = True
            stack.append((lo, far_i))
            stack.append((far_i, hi))
    return [p for p, k in zip(points, keep, strict=True) if k]


def _ring_points(ring: Iterable[Sequence[float]]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for lon, lat in ((c[0], c[1]) for c in ring):
        point = project(lon, lat)
        if not out or point != out[-1]:
            out.append(point)
    if len(out) > 1 and out[0] == out[-1]:
        out.pop()  # o `z` do caminho ja fecha o anel
    return out


def _num(value: int, previous: bool) -> str:
    """Numero em SVG: o sinal de menos ja separa, so os positivos precisam de espaco."""
    return f" {value}" if previous and value >= 0 else str(value)


def encode_ring(points: Sequence[tuple[int, int]]) -> str:
    """Anel -> `Mx yl dx dy ...z`, em coordenadas relativas (deltas pequenos comprimem bem)."""
    (x0, y0), rest = points[0], points[1:]
    parts = [f"M{x0} {y0}l"]
    px, py = x0, y0
    first = True
    for x, y in rest:
        parts.append(_num(x - px, not first))
        parts.append(_num(y - py, True))
        px, py = x, y
        first = False
    parts.append("z")
    return "".join(parts)


def _polygons(geometry: dict[str, Any]) -> list[list[list[Sequence[float]]]]:
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    return list(geometry["coordinates"])  # MultiPolygon


def encode_geometry(geometry: dict[str, Any], tolerance: float = TOLERANCE) -> str:
    """Todos os aneis de um pais num unico `d`. Furos (ex.: Lesoto) saem com fill-rule evenodd."""
    rings: list[str] = []
    for polygon in _polygons(geometry):
        for ring in polygon:
            points = simplify(_ring_points(ring), tolerance)
            if len(points) >= 3:
                rings.append(encode_ring(points))
    return "".join(rings)


def _country_id(props: dict[str, Any]) -> str:
    iso = str(props.get("ISO_A3_EH") or "-99")
    if iso != "-99":
        return iso
    adm = str(props.get("ADM0_A3") or "")
    return _FALLBACK_IDS.get(adm, adm)


def _is_iso(code: str) -> bool:
    return bool(re.fullmatch(r"[A-Z]{3}", code))


def _largest_ring(geometry: dict[str, Any]) -> list[Sequence[float]]:
    best: list[Sequence[float]] = []
    best_area = -1.0
    for polygon in _polygons(geometry):
        ring = polygon[0]
        lons = [c[0] for c in ring]
        lats = [c[1] for c in ring]
        area = (max(lons) - min(lons)) * (max(lats) - min(lats))
        if area > best_area:
            best, best_area = list(ring), area
    return best


def centroid_point(geometry: dict[str, Any]) -> tuple[int, int]:
    """Centro (media dos vertices) do maior pedaco do territorio, ja projetado."""
    ring = _largest_ring(geometry)
    lon = sum(c[0] for c in ring) / len(ring)
    lat = sum(c[1] for c in ring) / len(ring)
    return project(lon, lat)


def _bounds(items: Iterable[tuple[int, int]]) -> tuple[int, int, int, int]:
    xs, ys = zip(*items, strict=True)
    return min(xs), min(ys), max(xs), max(ys)


def build_world(land: dict[str, Any], detail: dict[str, Any] | None = None) -> dict[str, Any]:
    """GeoJSON 110m (+ 50m opcional, so para os pontos dos paises minusculos) -> dicionario do JSON final."""
    countries: dict[str, str] = {}
    coords: dict[str, list[tuple[int, int]]] = {}
    for feature in land["features"]:
        cid = _country_id(feature["properties"])
        d = encode_geometry(feature["geometry"])
        if not d:
            continue
        countries[cid] = countries.get(cid, "") + d
        coords.setdefault(cid, []).extend(
            p for polygon in _polygons(feature["geometry"]) for ring in polygon for p in _ring_points(ring)
        )

    points: dict[str, list[int]] = {}
    for feature in (detail or {}).get("features", []):
        cid = str(feature["properties"].get("ISO_A3_EH") or "")  # so quem tem ISO de verdade
        if cid in countries or cid in points or not _is_iso(cid):
            continue
        points[cid] = list(centroid_point(feature["geometry"]))

    main = [p for cid, pts in coords.items() if cid != ANTARCTICA for p in pts]
    x0, y0, x1, y1 = _bounds(main)
    pad = 60
    view = [0, y0 - pad, WIDTH, (y1 - y0) + 2 * pad]
    full = [0, view[1], WIDTH, _bounds(coords[ANTARCTICA])[3] + pad - view[1]] if ANTARCTICA in coords else view
    return {
        "source": SOURCE,
        "projection": "natural earth",
        "view": view,
        "view_with_antarctica": full,
        "countries": dict(sorted(countries.items())),
        "points": dict(sorted(points.items())),
    }


@lru_cache(maxsize=1)
def load_world() -> dict[str, Any]:
    """Le a geometria empacotada. Nao usa rede."""
    data: dict[str, Any] = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    return data


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Gera geo/world_110m.json a partir do Natural Earth.")
    parser.add_argument("land", type=Path, help="ne_110m_admin_0_countries.geojson")
    parser.add_argument("detail", type=Path, nargs="?", help="ne_50m_admin_0_countries.geojson (pontos dos paises minusculos)")
    parser.add_argument("--out", type=Path, default=GEO_PATH)
    args = parser.parse_args(argv)

    land = json.loads(args.land.read_text(encoding="utf-8"))
    detail = json.loads(args.detail.read_text(encoding="utf-8")) if args.detail else None
    world = build_world(land, detail)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(world, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{args.out}: {args.out.stat().st_size:,} bytes, {len(world['countries'])} paises, {len(world['points'])} pontos")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
