import struct
import zlib

from letterboxd.og import OG_HEIGHT, OG_WIDTH, Raster, render_og_image
from letterboxd.site_renderer import OG_IMAGE_NAME, og_tags, og_texts, write_og_image


def _decode(png: bytes) -> tuple[int, int, bytes]:
    """Le um PNG RGB simples (um unico IDAT, filtro None) e devolve largura, altura e pixels."""
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    chunks: dict[bytes, bytes] = {}
    offset = 8
    while offset < len(png):
        (length,) = struct.unpack(">I", png[offset : offset + 4])
        tag = png[offset + 4 : offset + 8]
        payload = png[offset + 8 : offset + 8 + length]
        (crc,) = struct.unpack(">I", png[offset + 8 + length : offset + 12 + length])
        assert crc == zlib.crc32(tag + payload), f"CRC invalido em {tag!r}"
        chunks[tag] = payload
        offset += 12 + length

    width, height, depth, color, *_ = struct.unpack(">IIBBBBB", chunks[b"IHDR"])
    assert (depth, color) == (8, 2)  # 8 bits por canal, RGB
    assert b"IEND" in chunks
    raw = zlib.decompress(chunks[b"IDAT"])
    stride = width * 3
    pixels = bytearray()
    for y in range(height):
        start = y * (stride + 1)
        assert raw[start] == 0  # filtro "None"
        pixels += raw[start + 1 : start + 1 + stride]
    return width, height, bytes(pixels)


def _pixel(pixels: bytes, width: int, x: int, y: int) -> tuple[int, int, int]:
    i = (y * width + x) * 3
    return pixels[i], pixels[i + 1], pixels[i + 2]


def test_png_tem_o_tamanho_do_open_graph_e_decodifica():
    width, height, pixels = _decode(render_og_image())
    assert (width, height) == (OG_WIDTH, OG_HEIGHT)
    assert len(pixels) == width * height * 3


def test_barras_de_letterbox_em_cima_e_embaixo():
    width, height, pixels = _decode(render_og_image())
    assert _pixel(pixels, width, 10, 10) == (0, 0, 0)
    assert _pixel(pixels, width, 10, height - 10) == (0, 0, 0)
    # o meio nunca e preto: la ficam a tira e os quadros
    assert _pixel(pixels, width, width // 2, height // 2) != (0, 0, 0)


def test_cor_de_destaque_aparece_no_quadro_central():
    width, _, pixels = _decode(render_og_image("#FF0000"))
    assert _pixel(pixels, width, width // 2, 360) == (255, 0, 0)


def test_cor_invalida_cai_no_verde_padrao():
    width, _, pixels = _decode(render_og_image("nao e uma cor"))
    assert _pixel(pixels, width, width // 2, 360) == (0x00, 0xE0, 0x54)


def test_retangulo_fora_do_quadro_nao_quebra():
    image = Raster(4, 4, (0, 0, 0))
    image.rect(-50, -50, 10, 10, (255, 255, 255))
    image.rect(100, 100, 10, 10, (255, 255, 255))
    image.disc(-20, -20, 5, (255, 255, 255))
    assert set(image.pixels) == {0}


def test_write_og_image_grava_o_arquivo(tmp_path):
    target = write_og_image(tmp_path)
    assert target.name == OG_IMAGE_NAME
    assert _decode(target.read_bytes())[:2] == (OG_WIDTH, OG_HEIGHT)


def test_og_do_wrapped_usa_o_ano_mais_recente():
    stats = {
        "total": 300,
        "active_years": 5,
        "by_year": {"2022": 40, "2024": 120},
        "films": [{"d": "2024-01-02", "m": 100}] * 10,
    }
    title, description = og_texts(stats, "wrapped_generator.html")
    assert "2024" in title
    assert "120 filmes em 2024" in description
    # 10 filmes de 100 minutos = 1000 minutos ~ 17 horas
    assert "cerca de 17 horas" in description


def test_og_omite_as_horas_quando_falta_duracao():
    stats = {
        "total": 10,
        "by_year": {"2024": 10},
        # so metade das sessoes tem duracao: um total de horas seria enganoso
        "films": [{"d": "2024-01-02", "m": 100}] * 5 + [{"d": "2024-01-03"}] * 5,
    }
    _, description = og_texts(stats, "wrapped_generator.html")
    assert "horas" not in description


def test_og_do_dashboard_mostra_a_media():
    stats = {"total": 300, "active_years": 5, "ratings": {"total_avaliados": 120, "media_geral": 3.75}}
    title, description = og_texts(stats, "dashboard.html")
    assert title.startswith("Dashboard")
    assert "300 filmes" in description
    assert "nota média 3,75" in description


def test_og_da_capa_sem_notas():
    title, description = og_texts({"total": 42, "active_years": 3}, "index.html")
    assert title == "luquitros · cinema"
    assert "42 filmes em 3 anos" in description


def test_tags_sem_site_url_usam_caminho_relativo():
    tags = og_tags({"total": 1, "active_years": 1}, "index.html")
    assert f'<meta property="og:image" content="{OG_IMAGE_NAME}">' in tags
    assert "og:url" not in tags
    assert f'<meta property="og:image:width" content="{OG_WIDTH}">' in tags
    assert '<meta name="twitter:card" content="summary_large_image">' in tags


def test_tags_com_site_url_viram_absolutas():
    tags = og_tags({"total": 1, "active_years": 1}, "dashboard.html", "https://exemplo.com")
    assert '<meta property="og:url" content="https://exemplo.com/dashboard.html">' in tags
    assert '<meta property="og:image" content="https://exemplo.com/og.png">' in tags


def test_aspas_no_texto_nao_escapam_do_atributo():
    tags = og_tags({"total": 1, "active_years": 1}, "index.html", 'https://x.com/"><script>')
    assert '"><script>' not in tags
    assert "&quot;&gt;&lt;script&gt;" in tags
