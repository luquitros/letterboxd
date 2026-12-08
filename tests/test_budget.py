"""Orcamento de bytes por pagina e modulepreload, medidos no site de teste deterministico."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from letterboxd.budget import BUDGETS, PAGES, PageWeight, module_graph, over_budget, page_weight
from letterboxd.site_renderer import STATIC_DIR, module_preloads
from tests.e2e.fixture_site import build_site


@pytest.fixture(scope="module")
def site(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return build_site(tmp_path_factory.mktemp("budget") / "site", posters=False)


@pytest.mark.parametrize("page", PAGES)
def test_pagina_dentro_do_orcamento(site: Path, page: str) -> None:
    weight = page_weight(site, page)
    assert weight.total > 0
    assert over_budget(weight) == []


def test_peso_conta_o_grafo_de_modulos_inteiro(site: Path) -> None:
    weight = page_weight(site, "dashboard.html")
    assert "static/js/dashboard.js" in weight.files
    assert "static/js/lib/charts.js" in weight.files  # importado pelo dashboard.js
    assert any(name.endswith(".woff2") for name in weight.files)  # fontes pre-carregadas
    assert page_weight(site, "mapa_cinema.html").sizes["js"] == 0  # o mapa nao tem JS


def test_over_budget_aponta_o_que_passou() -> None:
    weight = PageWeight("index.html", {"html": 10, "css": 0, "js": 999_999_999, "font": 0})
    problems = over_budget(weight)
    assert any(p.startswith("index.html: js") for p in problems)
    assert any(p.startswith("index.html: total") for p in problems)
    assert set(BUDGETS) == set(PAGES)


def test_module_graph_ignora_import_em_comentario_jsdoc(tmp_path: Path) -> None:
    (tmp_path / "a.js").write_text('/** @param {import("./nada.js").X} x */\nimport { b } from "./b.js";\n', encoding="utf-8")
    (tmp_path / "b.js").write_text("export const b = 1;\n", encoding="utf-8")
    names = [p.name for p in module_graph(tmp_path, tmp_path / "a.js")]
    assert names == ["a.js", "b.js"]


def test_paginas_declaram_modulepreload_de_todo_o_grafo(site: Path) -> None:
    html = (site / "dashboard.html").read_text(encoding="utf-8")
    head = html.split("</head>", 1)[0]
    declared = set(re.findall(r'<link rel="modulepreload" href="([^"]+)">', head))
    expected = {f"static/{p.relative_to(STATIC_DIR.resolve()).as_posix()}" for p in module_graph(STATIC_DIR, STATIC_DIR / "js" / "dashboard.js")}
    assert declared == expected - {"static/js/dashboard.js"}
    assert all((site / ref).is_file() for ref in declared)


def test_module_preloads_sem_modulo_nao_muda_a_pagina() -> None:
    page = "<html><head></head><body></body></html>"
    assert module_preloads(page) == page
