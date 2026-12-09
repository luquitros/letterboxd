import pytest

from letterboxd.config import AppConfig
from letterboxd.site_renderer import load_stats_payload, render_docs_pages


def test_render_docs_pages_embute_stats_e_copia_paginas(workspace_tmp_path):
    template_dir = workspace_tmp_path / "templates"
    docs_dir = workspace_tmp_path / "docs"
    data_dir = workspace_tmp_path / "data"
    stats_path = docs_dir / "stats.json"
    template_dir.mkdir()
    docs_dir.mkdir()
    data_dir.mkdir()

    (template_dir / "index.html").write_text(
        '<script id="embedded-stats" type="application/json">{{EMBEDDED_STATS}}</script>',
        encoding="utf-8",
    )
    (template_dir / "dashboard.html").write_text(
        '<script id="embedded-stats" type="application/json">{{EMBEDDED_STATS}}</script>',
        encoding="utf-8",
    )
    (template_dir / "wrapped_generator.html").write_text("wrapped static", encoding="utf-8")
    stats_path.write_text('{"total": 10}', encoding="utf-8")

    config = AppConfig(
        base_dir=workspace_tmp_path,
        data_dir=data_dir,
        docs_dir=docs_dir,
        tmdb_api_key="",
        cache_ttl_days=0,
        csv_path=data_dir / "watched.csv",
        ratings_path=data_dir / "ratings.csv",
        diary_path=data_dir / "diary.csv",
        cache_path=data_dir / "tmdb_cache.csv",
        output_html=docs_dir / "mapa_cinema.html",
        stats_json=stats_path,
    )

    import letterboxd.site_renderer as site_renderer_module

    original_template_dir = site_renderer_module.TEMPLATE_DIR
    site_renderer_module.TEMPLATE_DIR = template_dir
    try:
        render_docs_pages(config=config)
    finally:
        site_renderer_module.TEMPLATE_DIR = original_template_dir

    assert '{"total": 10}' in (docs_dir / "index.html").read_text(encoding="utf-8")
    assert '{"total": 10}' in (docs_dir / "dashboard.html").read_text(encoding="utf-8")
    assert (docs_dir / "wrapped_generator.html").read_text(encoding="utf-8").endswith("wrapped static")


def test_load_stats_payload_falha_quando_arquivo_nao_existe(workspace_tmp_path):
    docs_dir = workspace_tmp_path / "docs"
    data_dir = workspace_tmp_path / "data"
    docs_dir.mkdir()
    data_dir.mkdir()
    config = AppConfig(
        base_dir=workspace_tmp_path,
        data_dir=data_dir,
        docs_dir=docs_dir,
        tmdb_api_key="",
        cache_ttl_days=0,
        csv_path=data_dir / "watched.csv",
        ratings_path=data_dir / "ratings.csv",
        diary_path=data_dir / "diary.csv",
        cache_path=data_dir / "tmdb_cache.csv",
        output_html=docs_dir / "mapa_cinema.html",
        stats_json=docs_dir / "stats.json",
    )

    with pytest.raises(FileNotFoundError):
        load_stats_payload(config)


def test_load_stats_payload_falha_quando_json_invalido(workspace_tmp_path):
    docs_dir = workspace_tmp_path / "docs"
    data_dir = workspace_tmp_path / "data"
    docs_dir.mkdir()
    data_dir.mkdir()
    stats_path = docs_dir / "stats.json"
    stats_path.write_text('{"total":', encoding="utf-8")

    config = AppConfig(
        base_dir=workspace_tmp_path,
        data_dir=data_dir,
        docs_dir=docs_dir,
        tmdb_api_key="",
        cache_ttl_days=0,
        csv_path=data_dir / "watched.csv",
        ratings_path=data_dir / "ratings.csv",
        diary_path=data_dir / "diary.csv",
        cache_path=data_dir / "tmdb_cache.csv",
        output_html=docs_dir / "mapa_cinema.html",
        stats_json=stats_path,
    )

    with pytest.raises(ValueError):
        load_stats_payload(config)


def test_embed_json_escapa_fechamento_de_script():
    import json

    from letterboxd.site_renderer import embed_json

    payload = json.dumps({"name": "</script><script>alert(1)</script>"})
    embedded = embed_json(payload)

    assert "</script" not in embedded
    assert json.loads(embedded) == json.loads(payload)


@pytest.mark.parametrize(
    "value",
    ["</script><script>alert(1)</script>", "<!--<script>", "</SCRIPT >", "a & b > c", "linha\u2028separada\u2029fim", "{{EMBEDDED_STATS}}"],
)
def test_embed_json_nao_deixa_nenhum_caractere_de_marcacao(value):
    import json

    from letterboxd.site_renderer import embed_json

    payload = json.dumps({"name": value}, ensure_ascii=False)
    embedded = embed_json(payload)

    assert not set("<>&\u2028\u2029") & set(embedded)
    assert json.loads(embedded) == {"name": value}


def test_render_copia_arquivos_estaticos(workspace_tmp_path, make_config):
    import letterboxd.site_renderer as site_renderer_module

    config = make_config(workspace_tmp_path)
    config.docs_dir.mkdir(parents=True)
    stale = config.docs_dir / "static" / "antigo.js"
    stale.parent.mkdir()
    stale.write_text("velho", encoding="utf-8")

    template_dir = workspace_tmp_path / "templates"
    static_dir = workspace_tmp_path / "static"
    (static_dir / "css").mkdir(parents=True)
    (static_dir / "css" / "site.css").write_text("body{}", encoding="utf-8")
    template_dir.mkdir()
    for page in site_renderer_module.PAGE_TEMPLATES:
        (template_dir / page).write_text("<p>{{EMBEDDED_STATS}}</p>", encoding="utf-8")

    original = (site_renderer_module.TEMPLATE_DIR, site_renderer_module.STATIC_DIR)
    site_renderer_module.TEMPLATE_DIR, site_renderer_module.STATIC_DIR = template_dir, static_dir
    try:
        render_docs_pages('{"title": "</b>"}', config=config)
    finally:
        site_renderer_module.TEMPLATE_DIR, site_renderer_module.STATIC_DIR = original

    assert (config.docs_dir / "static" / "css" / "site.css").read_text(encoding="utf-8") == "body{}"
    assert not stale.exists()
    assert "\\u003c/b\\u003e" in (config.docs_dir / "wrapped_generator.html").read_text(encoding="utf-8")


def test_pacote_tem_os_arquivos_estaticos_usados_pelos_templates():
    import re

    from letterboxd.site_renderer import STATIC_DIR, TEMPLATE_DIR

    for page in ("index.html", "dashboard.html", "wrapped_generator.html"):
        html = (TEMPLATE_DIR / page).read_text(encoding="utf-8")
        for ref in re.findall(r'(?:href|src)="static/([^"]+)"', html):
            assert (STATIC_DIR / ref).exists(), f"{page} referencia static/{ref}, que nao existe"
