import json
import math
import re

import pytest

from letterboxd.worldgeo import (
    GEO_PATH,
    TOLERANCE,
    WIDTH,
    build_world,
    encode_geometry,
    encode_ring,
    load_world,
    main,
    natural_earth,
    project,
    simplify,
)


def decode(d: str) -> list[list[tuple[int, int]]]:
    """Inverso de encode_ring: `Mx yl dx dy ...z` -> aneis de pontos absolutos."""
    rings = []
    for chunk in d.split("z")[:-1]:
        head, rest = chunk.split("l")
        x, y = (int(v) for v in head[1:].split())
        points = [(x, y)]
        nums = [int(n) for n in re.findall(r"-?\d+", rest)]
        for dx, dy in zip(nums[::2], nums[1::2], strict=True):
            x, y = x + dx, y + dy
            points.append((x, y))
        rings.append(points)
    return rings


def square(x0: float, y0: float, size: float) -> list[list[float]]:
    return [[x0, y0], [x0 + size, y0], [x0 + size, y0 + size], [x0, y0 + size], [x0, y0]]


def feature(iso: str, ring: list[list[float]], **props: str) -> dict:
    return {
        "type": "Feature",
        "properties": {"ISO_A3_EH": iso, "ADM0_A3": iso, **props},
        "geometry": {"type": "Polygon", "coordinates": [ring]},
    }


# ------------------------------------------------------------- projecao


def test_projecao_natural_earth_nos_pontos_conhecidos():
    assert natural_earth(0, 0) == (0, 0)
    x, _ = natural_earth(180, 0)
    assert x == pytest.approx(0.8707 * math.pi)  # no equador a escala e 0,8707
    _, y = natural_earth(0, 90)
    assert 1.9 < 2 * x / (2 * y) < 1.95  # o mundo da Natural Earth e cerca de 1,92 vezes mais largo que alto
    assert natural_earth(-40, -30) == pytest.approx((-natural_earth(40, -30)[0], natural_earth(40, -30)[1]))


def test_projecao_ocupa_exatamente_a_largura_do_viewbox():
    assert project(-180, 0) == (0, 0)
    assert project(180, 0) == (WIDTH, 0)
    assert project(0, 0) == (WIDTH // 2, 0)


def test_norte_fica_para_cima():
    assert project(0, 60)[1] < project(0, 0)[1] < project(0, -60)[1]


# -------------------------------------------------------- caminhos e DP


def test_simplify_remove_pontos_colineares_e_guarda_os_cantos():
    linha = [(0, 0), (10, 0), (20, 0), (30, 0), (30, 40)]
    assert simplify(linha, TOLERANCE) == [(0, 0), (30, 0), (30, 40)]


def test_simplify_nao_mexe_em_aneis_curtos():
    assert simplify([(0, 0), (5, 5)], 100) == [(0, 0), (5, 5)]


def test_encode_ring_vai_e_volta():
    ring = [(100, 200), (150, 180), (140, 260), (90, 255)]
    assert decode(encode_ring(ring)) == [ring]


def test_encode_ring_usa_o_sinal_de_menos_como_separador():
    assert encode_ring([(0, 0), (5, -3), (1, -4)]) == "M0 0l5-3-4-1z"


def test_encode_geometry_guarda_os_furos_como_aneis_extras():
    furo = [[2, 2], [2, 4], [4, 4], [4, 2], [2, 2]]
    geometry = {"type": "Polygon", "coordinates": [square(0, 0, 10), furo]}
    assert len(decode(encode_geometry(geometry, tolerance=0))) == 2


def test_encode_geometry_multipoligono():
    geometry = {"type": "MultiPolygon", "coordinates": [[square(0, 0, 10)], [square(40, 40, 10)]]}
    assert len(decode(encode_geometry(geometry, tolerance=0))) == 2


# ------------------------------------------------------------- build


def test_build_world_resolve_ids_sem_iso():
    land = {
        "features": [
            feature("-99", square(20, 40, 3), ADM0_A3="KOS"),  # Kosovo: o projeto usa XKX
            feature("-99", square(30, 40, 3), ADM0_A3="SOL"),
            feature("BRA", square(-60, -10, 5)),
        ]
    }
    assert set(build_world(land)["countries"]) == {"XKX", "SOL", "BRA"}


def test_build_world_pontos_so_para_quem_nao_tem_poligono():
    land = {"features": [feature("BRA", square(-60, -10, 5))]}
    detail = {
        "features": [
            feature("BRA", square(-60, -10, 5)),  # ja existe como poligono
            feature("SGP", square(103.8, 1.3, 0.1)),
            feature("-99", square(0, 0, 1), ADM0_A3="KAS"),  # sem ISO: fora
        ]
    }
    world = build_world(land, detail)
    assert list(world["points"]) == ["SGP"]
    x, y = world["points"]["SGP"]
    assert abs(x - project(103.85, 1.35)[0]) < 20 and abs(y - project(103.85, 1.35)[1]) < 20


def test_build_world_viewbox_ignora_antartida_mas_guarda_a_versao_completa():
    land = {"features": [feature("BRA", square(-60, -30, 20)), feature("ATA", square(-100, -85, 30))]}
    world = build_world(land)
    assert world["view"][3] < world["view_with_antarctica"][3]
    assert world["view"][0:3:2] == [0, WIDTH]


def test_main_gera_o_arquivo(tmp_path, capsys):
    land = tmp_path / "land.geojson"
    land.write_text(json.dumps({"features": [feature("BRA", square(-60, -10, 5))]}))
    out = tmp_path / "out" / "world.json"
    assert main([str(land), "--out", str(out)]) == 0
    assert set(json.loads(out.read_text())["countries"]) == {"BRA"}
    assert "1 paises" in capsys.readouterr().out


# ----------------------------------------------- geometria empacotada


def test_geometria_empacotada_tem_os_paises_do_mapa_antigo():
    world = load_world()
    for iso in ("BRA", "USA", "FRA", "NOR", "JPN", "RUS", "AUS", "XKX", "TWN", "ESH", "PSE", "GBR"):
        assert iso in world["countries"], iso
    assert len(world["countries"]) >= 170


def test_geometria_empacotada_tem_marcadores_para_os_minusculos():
    points = load_world()["points"]
    for iso in ("HKG", "SGP", "MAC", "MLT", "MCO", "LIE"):
        assert iso in points, iso
    assert not set(points) & set(load_world()["countries"])


def test_geometria_empacotada_e_enxuta_e_bem_formada():
    world = load_world()
    assert GEO_PATH.stat().st_size < 80_000
    assert all(re.fullmatch(r"[A-Z]{3}", iso) for iso in {*world["countries"], *world["points"]})
    x0, y0, w, h = world["view"]
    assert (x0, w) == (0, WIDTH) and h > 0
    for iso, d in world["countries"].items():
        assert d.startswith("M") and d.endswith("z"), iso
        for ring in decode(d):
            assert all(-10 <= x <= WIDTH + 10 for x, _ in ring), f"{iso} cruza o antimeridiano"


def test_paises_ficam_no_lugar_certo():
    """Sanidade da projecao: o centro do Brasil cai a oeste da Africa, a leste dos EUA."""
    world = load_world()

    def centro(iso: str) -> tuple[float, float]:
        pts = [p for ring in decode(world["countries"][iso]) for p in ring]
        return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)

    assert centro("USA")[0] < centro("BRA")[0] < centro("ZAF")[0] < centro("JPN")[0]
    assert centro("USA")[1] < centro("BRA")[1] < centro("ARG")[1]
