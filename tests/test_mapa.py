from letterboxd.mapa import build_country_frame, gerar_mapa, get_iso3


def test_iso3_paises_comuns():
    assert get_iso3("Brazil") == "BRA"
    assert get_iso3("Japan") == "JPN"
    assert get_iso3("France") == "FRA"
    assert get_iso3("Germany") == "DEU"


def test_iso3_overrides():
    assert get_iso3("South Korea") == "KOR"
    assert get_iso3("Russia") == "RUS"
    assert get_iso3("United States of America") == "USA"
    assert get_iso3("Hong Kong") == "HKG"
    assert get_iso3("Taiwan") == "TWN"


def test_iso3_pais_invalido():
    assert get_iso3("Narnia") is None
    assert get_iso3("") is None


def test_iso3_united_kingdom():
    assert get_iso3("United Kingdom") == "GBR"


def test_build_country_frame_com_listas_de_filmes():
    df = build_country_frame({"Japan": ["Akira", "Perfect Blue"], "Narnia": ["X"]})
    assert list(df["ISO_CODE"]) == ["JPN"]
    assert df.loc[0, "Count"] == 2
    assert "Akira" in df.loc[0, "Films"]


def test_build_country_frame_soma_paises_historicos():
    df = build_country_frame({"Germany": 3, "West Germany": 2})
    assert len(df) == 1
    assert df.loc[0, "Count"] == 5


def test_build_country_frame_limita_titulos_no_hover():
    filmes = [f"Filme {i}" for i in range(12)]
    df = build_country_frame({"France": filmes})
    assert "e mais 4" in df.loc[0, "Films"]


def test_gerar_mapa_escreve_html(workspace_tmp_path):
    out = workspace_tmp_path / "mapa.html"
    gerar_mapa({"Brazil": ["Cidade de Deus"]}, str(out))
    assert out.exists()
    assert "Cidade de Deus" in out.read_text(encoding="utf-8")


def test_gerar_mapa_usa_fundo_do_site(workspace_tmp_path):
    out = workspace_tmp_path / "mapa.html"
    gerar_mapa({"Japan": ["Akira"]}, str(out))
    html = out.read_text(encoding="utf-8")
    assert "background:#0e1116" in html
    assert html.count("html,body{margin:0") == 1
