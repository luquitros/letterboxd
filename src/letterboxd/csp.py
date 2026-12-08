"""Content Security Policy das paginas, via <meta http-equiv> (o GitHub Pages nao deixa definir headers).

Scripts e <style> inline sao liberados pelo hash SHA-256 do conteudo exato, calculado depois da
renderizacao; assim nenhuma pagina precisa de 'unsafe-inline' para scripts. O que continua liberado:

- `style-src-attr 'unsafe-inline'`: os graficos usam atributos style="--w:42%" com variaveis CSS.
  Atributo de estilo nao executa codigo; o risco residual e so de aparencia.
- `img-src https://image.tmdb.org`: posteres; `data:`/`blob:` para o PNG do Wrapped.

Limites do <meta> (exigiriam headers HTTP, indisponiveis no Pages): `frame-ancestors`,
`report-uri`/`report-to` e `sandbox` sao ignorados pelo navegador.
"""

from __future__ import annotations

import base64
import hashlib
import re

# <script> sem src e que nao seja um bloco de dados (type="application/json")
_INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)(?![^>]*application/json)[^>]*>(.*?)</script>", re.DOTALL | re.IGNORECASE)
_INLINE_STYLE = re.compile(r"<style[^>]*>(.*?)</style>", re.DOTALL | re.IGNORECASE)
_CHARSET_META = re.compile(r"(<meta charset=[\"']?utf-8[\"']?>)", re.IGNORECASE)

META_PREFIX = '<meta http-equiv="Content-Security-Policy" content="'


def _hash(content: str) -> str:
    digest = hashlib.sha256(content.encode("utf-8")).digest()
    return f"'sha256-{base64.b64encode(digest).decode('ascii')}'"


def inline_hashes(page: str) -> tuple[list[str], list[str]]:
    """Hashes dos scripts e dos <style> inline, na ordem em que aparecem."""
    scripts = [_hash(m.group(1)) for m in _INLINE_SCRIPT.finditer(page)]
    styles = [_hash(m.group(1)) for m in _INLINE_STYLE.finditer(page)]
    return scripts, styles


def site_policy(page: str) -> str:
    """Politica das paginas do site (inicio, dashboard, wrapped)."""
    scripts, styles = inline_hashes(page)
    directives = {
        "default-src": ["'none'"],
        "script-src": ["'self'", *scripts],
        "style-src": ["'self'", *styles],
        "style-src-attr": ["'unsafe-inline'"],
        "img-src": ["'self'", "https://image.tmdb.org", "data:", "blob:"],
        "font-src": ["'self'"],
        "connect-src": ["'self'"],
        "frame-src": ["'self'"],
        "manifest-src": ["'self'"],
        "base-uri": ["'none'"],
        "form-action": ["'none'"],
        "object-src": ["'none'"],
    }
    return _join(directives)


def map_policy(page: str) -> str:
    """Politica do mapa: pagina autonoma, sem nenhuma requisicao alem dela mesma."""
    scripts, styles = inline_hashes(page)
    directives = {
        "default-src": ["'none'"],
        "script-src": scripts or ["'none'"],
        "style-src": styles or ["'none'"],
        "style-src-attr": ["'unsafe-inline'"],
        "img-src": ["data:"],
        "font-src": ["'self'"],
        "base-uri": ["'none'"],
        "form-action": ["'none'"],
        "object-src": ["'none'"],
    }
    return _join(directives)


def _join(directives: dict[str, list[str]]) -> str:
    return "; ".join(f"{name} {' '.join(values)}" for name, values in directives.items())


def with_csp(page: str, policy: str) -> str:
    """Insere a <meta> da CSP logo depois do <meta charset> (tem que vir antes de qualquer script)."""
    if META_PREFIX in page:
        raise ValueError("a pagina ja tem uma meta de Content-Security-Policy")
    tag = f'{META_PREFIX}{policy}">'
    if _CHARSET_META.search(page):
        return _CHARSET_META.sub(lambda m: f"{m.group(1)}\n{tag}", page, count=1)
    head = re.search(r"<head[^>]*>", page, re.IGNORECASE)
    if head:
        return f"{page[: head.end()]}\n{tag}{page[head.end() :]}"
    return f"{tag}\n{page}"
