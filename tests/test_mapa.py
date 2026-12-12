import json
import re
import xml.etree.ElementTree as ET

import pandas as pd

from letterboxd.mapa import (
    MAP_COLOR_SCALE,
    MAP_COLORS,
    MAX_TITLES,
    CountryEntry,
    build_country_entries,
    color_at,
    color_position,
    gerar_mapa,
    get_iso3,
    render_page,
    render_svg,
)
from letterboxd.worldgeo import load_world


def svg_root(page: str) -> ET.Element:
    """O <svg> da pagina como XML: se escapamos tudo direito, ele precisa ser XML valido."""
    match = re.search(r"<svg .*?</svg>", page, re.S)
    assert match, "pagina sem <svg>"
    return ET.fromstring(match.group(0))


def data_blob(page: str) -> dict:
    match = re.search(r'<script type="application/json" id="data">(.*?)</script>', page, re.S)
    assert match
    return json.loads(match.group(1))


def ids(root: ET.Element, only_data: bool = False) -> list[str]:
    nodes = [n for n in root.iter() if n.get("id")]
    if only_data:
        nodes = [n for n in nodes if "has" in (n.get("class") or "").split()]
    return [n.get("id") for n in nodes]


# ------------------------------------------------------------------- ISO


def test_iso3_paises_comuns():
    assert get_iso3("Brazil") == "BRA"
    assert get_iso3("Japan") == "JPN"
    assert get_iso3("France") == "FRA"
    assert get_iso3("Germany") == "DEU"


def test_iso3_overrides():
    assert get_iso3("South Korea") == "KOR"
    assert get_iso3("Russia") == "RUS"
    assert get_iso3("United States of America") == "USA"
    assert get_iso3("Turkey") == "TUR"  # nome da TMDB; o pycountry usa "Türkiye"
    assert get_iso3("Hong Kong") == "HKG"
    assert get_iso3("Taiwan") == "TWN"


def test_iso3_pais_invalido():
    assert get_iso3("Narnia") is None
    assert get_iso3("") is None


def test_iso3_united_kingdom():
    assert get_iso3("United Kingdom") == "GBR"


# --------------------------------------------------------------- entradas


def test_entradas_com_listas_de_filmes():
    entries = build_country_entries({"Japan": ["Akira", "Perfect Blue"], "Narnia": ["X"]})
    assert [e.iso for e in entries] == ["JPN"]
    assert entries[0].count == 2
    assert entries[0].titles == ("Akira", "Perfect Blue")
    assert entries[0].extra == 0


def test_entradas_somam_paises_historicos():
    entries = build_country_entries({"Germany": 3, "West Germany": 2})
    assert len(entries) == 1
    assert entries[0].iso == "DEU"
    assert entries[0].count == 5
    assert entries[0].name == "Germany / West Germany"


def test_entradas_limitam_titulos_do_tooltip():
    filmes = [f"Filme {i}" for i in range(12)]
    (entry,) = build_country_entries({"France": filmes})
    assert len(entry.titles) == MAX_TITLES
    assert entry.extra == 4
    assert entry.count == 12


def test_entradas_nao_repetem_titulos_mas_contam_todas_as_sessoes():
    (entry,) = build_country_entries({"Japan": ["Akira", "Akira", "Perfect Blue"]})
    assert entry.count == 3
    assert entry.titles == ("Akira", "Perfect Blue")


def test_entradas_ordenadas_do_mais_para_o_menos_assistido():
    entries = build_country_entries({"Japan": 2, "Brazil": 9, "France": 5})
    assert [e.iso for e in entries] == ["BRA", "FRA", "JPN"]


def test_entradas_ignoram_contagem_zero():
    assert build_country_entries({"Japan": 0, "Brazil": []}) == []


def test_entradas_aceitam_dataframe_do_formato_antigo():
    frame = pd.DataFrame({"Country": ["Brazil", "Japan"], "Count": [3, 1]})
    assert [(e.iso, e.count) for e in build_country_entries(frame)] == [("BRA", 3), ("JPN", 1)]


# ------------------------------------------------------------------ cores


def test_escala_de_cores_vai_das_pontas_da_paleta_do_site():
    assert color_at(0) == MAP_COLOR_SCALE[0]
    assert color_at(1) == MAP_COLOR_SCALE[-1]
    assert color_at(0.5) == MAP_COLOR_SCALE[1]
    assert color_at(-3) == MAP_COLOR_SCALE[0]
    assert color_at(9) == MAP_COLOR_SCALE[-1]


def test_posicao_na_escala_logaritmica():
    assert color_position(1, 1, 100) == 0
    assert color_position(100, 1, 100) == 1
    assert abs(color_position(10, 1, 100) - 0.5) < 1e-9
    assert color_position(5, 5, 5) == 1.0  # um unico valor: cor cheia, sem dividir por zero


# -------------------------------------------------------------------- svg


def test_svg_tem_um_path_por_pais_com_id_iso():
    root = svg_root(render_page(build_country_entries({"Brazil": ["Cidade de Deus"], "Japan": 2})))
    all_ids = ids(root)
    assert "BRA" in all_ids and "JPN" in all_ids and "USA" in all_ids
    assert len(all_ids) == len(set(all_ids)), "ids repetidos"
    assert ids(root, only_data=True) == ["JPN", "BRA"][::-1] or set(ids(root, only_data=True)) == {"BRA", "JPN"}


def test_so_paises_com_dados_sao_interativos():
    root = svg_root(render_page(build_country_entries({"Brazil": 3})))
    interativos = [n for n in root.iter() if n.get("tabindex") == "0"]
    assert [n.get("id") for n in interativos] == ["BRA"]
    assert interativos[0].get("role") == "button"
    assert interativos[0].get("aria-label") == "Brazil: 3 filmes"


def test_aria_label_no_singular():
    root = svg_root(render_page(build_country_entries({"Brazil": 1})))
    (node,) = [n for n in root.iter() if n.get("id") == "BRA"]
    assert node.get("aria-label") == "Brazil: 1 filme"


def test_paises_com_dados_ficam_por_cima_e_na_ordem_do_tab():
    page = render_page(build_country_entries({"Japan": 2, "Brazil": 9}))
    assert page.index('id="BRA"') < page.index('id="JPN"')
    assert page.index('class="land"') < page.index('class="data"')
    assert page.index('class="data"') < page.index('id="BRA"')


def test_pais_pequeno_sem_poligono_vira_marcador():
    root = svg_root(render_page(build_country_entries({"Hong Kong": ["Chungking Express"], "Singapore": 1})))
    circulos = {n.get("id"): n for n in root.iter() if n.tag.endswith("circle")}
    assert set(circulos) == {"HKG", "SGP"}
    assert all("dot" in (c.get("class") or "") for c in circulos.values())
    assert all(c.get("cx") and c.get("cy") for c in circulos.values())


def test_antartida_so_aparece_com_dados():
    sem = render_page(build_country_entries({"Brazil": 1}))
    com = render_page(build_country_entries({"Antarctica": 1}))
    assert 'id="ATA"' not in sem
    assert 'id="ATA"' in com
    altura = lambda page: float(svg_root(page).get("viewBox").split()[3])  # noqa: E731
    assert altura(com) > altura(sem)


def test_viewbox_vem_da_geometria():
    world = load_world()
    root = svg_root(render_page(build_country_entries({"Brazil": 1})))
    assert root.get("viewBox") == " ".join(str(v) for v in world["view"])


def test_mapa_sem_dados_ainda_renderiza():
    page = render_page([])
    assert svg_root(page).find(".//{*}g") is not None
    assert "Ainda não há países" in page
    assert data_blob(page) == {}


# ---------------------------------------------------------------- pagina


def test_pagina_nao_faz_nenhuma_requisicao_externa():
    page = render_page(build_country_entries({"Brazil": ["Cidade de Deus"], "Japan": 4}))
    assert not re.search(r"https?://", page)
    assert "<link" not in page
    assert not re.search(r"<script[^>]+src=", page)
    assert "plotly" not in page.lower()


def test_dados_do_tooltip_batem_com_as_entradas():
    page = render_page(build_country_entries({"Brazil": ["Cidade de Deus", "Central do Brasil"], "Japan": 4}))
    blob = data_blob(page)
    assert blob["BRA"] == {"n": "Brazil", "c": 2, "t": ["Cidade de Deus", "Central do Brasil"]}
    assert blob["JPN"] == {"n": "Japan", "c": 4, "t": []}


def test_titulo_nao_fecha_o_script_nem_vira_placeholder():
    sujo = '</script><img src=x onerror=alert(1)> {{STYLE}} & "aspas"'
    page = render_page(build_country_entries({"Brazil": [sujo]}))
    assert "<img src=x" not in page
    assert page.count("</script>") == 2  # o JSON e o script da interacao, nenhum a mais
    assert data_blob(page)["BRA"]["t"] == [sujo]
    assert "{{STYLE}}" not in page.split('id="data">')[0]


def test_nome_do_pais_e_escapado_no_svg():
    entries = [CountryEntry(iso="BRA", name='Bra"<zil>', count=2)]
    root = svg_root(render_page(entries))  # XML invalido se algo escapasse
    (node,) = [n for n in root.iter() if n.get("id") == "BRA"]
    assert node.get("aria-label") == 'Bra"<zil>: 2 filmes'


def test_pagina_e_autonoma_e_leve():
    entries = build_country_entries({f: [f"Filme {i}" for i in range(20)] for f in ("Brazil", "Japan", "France", "United States of America")})
    page = render_page(entries)
    assert page.startswith("<!DOCTYPE html>")
    assert '<meta name="viewport"' in page
    assert len(page.encode("utf-8")) < 150_000  # o mapa antigo tinha 4,9 MB


def test_gerar_mapa_escreve_html(workspace_tmp_path):
    out = workspace_tmp_path / "mapa.html"
    gerar_mapa({"Brazil": ["Cidade de Deus"]}, str(out))
    assert out.exists()
    assert "Cidade de Deus" in out.read_text(encoding="utf-8")


def test_gerar_mapa_cria_a_pasta_de_saida(workspace_tmp_path):
    out = workspace_tmp_path / "novo" / "mapa.html"
    gerar_mapa({"Japan": 1}, str(out))
    assert out.exists()


def test_gerar_mapa_usa_fundo_do_site(workspace_tmp_path):
    out = workspace_tmp_path / "mapa.html"
    gerar_mapa({"Japan": ["Akira"]}, str(out))
    html = out.read_text(encoding="utf-8")
    assert f"--bg: {MAP_COLORS['bg']}" in html
    assert html.count("html,\nbody") == 1


def test_render_svg_devolve_viewbox_e_camadas():
    view, layers = render_svg(build_country_entries({"Brazil": 1}))
    assert len(view.split()) == 4
    assert layers.startswith('<g class="land">') and layers.endswith("</g>")


def test_svg_do_mapa_tem_title_desc_e_tabela():
    from letterboxd.mapa import build_country_entries, render_page

    page = render_page(build_country_entries({"Brazil": ["A", "B"], "Japan": ["C"]}))
    assert 'aria-labelledby="map-title"' in page and 'aria-describedby="map-desc"' in page
    assert '<title id="map-title">' in page
    assert "<desc id=\"map-desc\">2 países com filmes. Mais filmes: Brazil (2 filmes)" in page
    assert '<th scope="row">Brazil</th><td>2</td>' in page
    assert '<meta http-equiv="Content-Security-Policy"' in page


def test_descricao_do_mapa_escapa_nomes():
    from letterboxd.mapa import build_country_entries, render_page

    page = render_page(build_country_entries({"Brazil": ["<b>x</b>"]}))
    assert "<b>x</b>" not in page
