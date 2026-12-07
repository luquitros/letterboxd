"""
Imagem Open Graph (1200x630) em PNG, sem dependencia: so `zlib` da biblioteca padrao.

A imagem e geometrica e **nao tem dados pessoais**: barras de letterbox, uma tira de filme
com perfuracoes e as duas bobinas da marca. Quem busca essa imagem sao os servidores do
Facebook, do X e do WhatsApp quando alguem compartilha o link; os numeros do ano ficam nas
tags `og:title` e `og:description`, que e onde o texto do preview aparece.

Desenha em dobro e reduz pela media (2x2), o que suaviza as bordas dos circulos.
"""

from __future__ import annotations

import struct
import zlib

OG_WIDTH = 1200
OG_HEIGHT = 630
SCALE = 2

# mesmas cores de static/css/tokens.css
BG = (0x0E, 0x11, 0x16)
BLACK = (0x00, 0x00, 0x00)
SURFACE = (0x13, 0x17, 0x1D)
TRACK = (0x1F, 0x25, 0x2E)
WARM = (0xFF, 0x8A, 0x3D)
ACCENT = (0x00, 0xE0, 0x54)


class Raster:
    """Buffer RGB simples, em coordenadas ja multiplicadas por `scale`."""

    def __init__(self, width: int, height: int, background: tuple[int, int, int], scale: int = 1) -> None:
        self.scale = scale
        self.width = width * scale
        self.height = height * scale
        self.pixels = bytearray(bytes(background) * (self.width * self.height))

    def rect(self, x: float, y: float, w: float, h: float, color: tuple[int, int, int]) -> None:
        x0 = max(0, int(x * self.scale))
        y0 = max(0, int(y * self.scale))
        x1 = min(self.width, int((x + w) * self.scale))
        y1 = min(self.height, int((y + h) * self.scale))
        if x1 <= x0 or y1 <= y0:
            return
        row = bytes(color) * (x1 - x0)
        for py in range(y0, y1):
            start = (py * self.width + x0) * 3
            self.pixels[start : start + len(row)] = row

    def disc(self, cx: float, cy: float, radius: float, color: tuple[int, int, int]) -> None:
        self.ring(cx, cy, radius, radius, color)

    def ring(self, cx: float, cy: float, radius: float, width: float, color: tuple[int, int, int]) -> None:
        """Anel de `width` de espessura para dentro de `radius`; width == radius enche o circulo."""
        s = self.scale
        ccx, ccy, outer = cx * s, cy * s, radius * s
        inner = max(0.0, outer - width * s)
        outer_sq, inner_sq = outer * outer, inner * inner
        pixel = bytes(color)
        top = max(0, int(ccy - outer))
        bottom = min(self.height, int(ccy + outer) + 1)
        for py in range(top, bottom):
            dy = py + 0.5 - ccy
            remaining = outer_sq - dy * dy
            if remaining <= 0:
                continue
            half = remaining**0.5
            left = max(0, int(ccx - half))
            right = min(self.width, int(ccx + half) + 1)
            for px in range(left, right):
                dx = px + 0.5 - ccx
                distance = dx * dx + dy * dy
                if distance <= outer_sq and distance >= inner_sq:
                    start = (py * self.width + px) * 3
                    self.pixels[start : start + 3] = pixel

    def downsampled(self) -> tuple[int, int, bytearray]:
        """Reduz pela media de blocos scale x scale (suaviza as bordas)."""
        if self.scale == 1:
            return self.width, self.height, self.pixels
        s = self.scale
        out_w, out_h = self.width // s, self.height // s
        out = bytearray(out_w * out_h * 3)
        area = s * s
        for y in range(out_h):
            for x in range(out_w):
                r = g = b = 0
                for dy in range(s):
                    base = ((y * s + dy) * self.width + x * s) * 3
                    for dx in range(s):
                        offset = base + dx * 3
                        r += self.pixels[offset]
                        g += self.pixels[offset + 1]
                        b += self.pixels[offset + 2]
                index = (y * out_w + x) * 3
                out[index] = r // area
                out[index + 1] = g // area
                out[index + 2] = b // area
        return out_w, out_h, out

    def to_png(self) -> bytes:
        width, height, pixels = self.downsampled()
        stride = width * 3
        raw = bytearray()
        for y in range(height):
            raw.append(0)  # filtro "None" em cada linha
            raw += pixels[y * stride : (y + 1) * stride]

        def chunk(tag: bytes, payload: bytes) -> bytes:
            return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload))

        header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)  # 8 bits, RGB
        return (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
            + chunk(b"IEND", b"")
        )


def _hex_color(value: str, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    text = value.strip().lstrip("#")
    if len(text) != 6:
        return fallback
    try:
        return int(text[0:2], 16), int(text[2:4], 16), int(text[4:6], 16)
    except ValueError:
        return fallback


def render_og_image(accent: str = "#00E054") -> bytes:
    """PNG 1200x630: barras de letterbox, bobinas e uma tira de filme com cinco quadros."""
    color = _hex_color(accent, ACCENT)
    image = Raster(OG_WIDTH, OG_HEIGHT, BG, SCALE)

    # barras de letterbox (a origem do nome Letterboxd)
    image.rect(0, 0, OG_WIDTH, 56, BLACK)
    image.rect(0, OG_HEIGHT - 56, OG_WIDTH, 56, BLACK)

    # bobinas da marca, centralizadas acima da tira
    image.disc(566, 150, 34, color)
    image.ring(648, 150, 32, 10, WARM)

    # tira de filme
    strip_top, strip_height = 250, 220
    image.rect(0, strip_top, OG_WIDTH, strip_height, SURFACE)
    hole_w, hole_h = 26, 16
    for x in range(24, OG_WIDTH, 60):
        image.rect(x, strip_top + 14, hole_w, hole_h, BG)
        image.rect(x, strip_top + strip_height - 14 - hole_h, hole_w, hole_h, BG)

    # cinco quadros; o do meio em destaque
    frame_w, gap, count = 168, 38, 5
    start = (OG_WIDTH - (count * frame_w + (count - 1) * gap)) // 2
    for i in range(count):
        fill = color if i == count // 2 else TRACK
        image.rect(start + i * (frame_w + gap), strip_top + 46, frame_w, strip_height - 92, fill)

    return image.to_png()
