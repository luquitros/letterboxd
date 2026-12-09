import base64
import hashlib
import re

import pytest

from letterboxd.csp import META_PREFIX, inline_hashes, map_policy, site_policy, with_csp

PAGE = """<!DOCTYPE html>
<html><head>
<meta charset="UTF-8">
<title>x</title>
<style>body{color:red}</style>
</head><body>
<script>
  if (location.protocol === "file:") document.body.hidden = false;
</script>
<script id="embedded-stats" type="application/json">{"a": 1}</script>
<script type="module" src="static/js/app.js"></script>
</body></html>"""


def sha(content: str) -> str:
    return "'sha256-" + base64.b64encode(hashlib.sha256(content.encode()).digest()).decode() + "'"


def directive(policy: str, name: str) -> list[str]:
    for part in policy.split(";"):
        tokens = part.split()
        if tokens and tokens[0] == name:
            return tokens[1:]
    raise AssertionError(f"sem {name}")


def test_hash_so_dos_scripts_executaveis():
    scripts, styles = inline_hashes(PAGE)
    inline = '\n  if (location.protocol === "file:") document.body.hidden = false;\n'
    assert scripts == [sha(inline)]
    assert styles == [sha("body{color:red}")]


def test_politica_do_site_nao_libera_script_inline_nem_eval():
    policy = site_policy(PAGE)
    script_src = directive(policy, "script-src")
    assert "'unsafe-inline'" not in script_src and "'unsafe-eval'" not in script_src
    assert script_src[0] == "'self'" and len(script_src) == 2
    assert directive(policy, "default-src") == ["'none'"]
    assert directive(policy, "object-src") == ["'none'"]
    assert directive(policy, "base-uri") == ["'none'"]
    assert directive(policy, "form-action") == ["'none'"]
    assert "https://image.tmdb.org" in directive(policy, "img-src")
    assert directive(policy, "frame-src") == ["'self'"]


def test_politica_do_mapa_nao_busca_nada():
    policy = map_policy(PAGE)
    assert "'self'" not in directive(policy, "script-src")
    assert directive(policy, "default-src") == ["'none'"]
    assert "connect-src" not in policy


def test_meta_entra_logo_depois_do_charset_e_antes_dos_scripts():
    page = with_csp(PAGE, site_policy(PAGE))
    assert page.index(META_PREFIX) < page.index("<script")
    assert re.search(r'<meta charset="UTF-8">\n<meta http-equiv="Content-Security-Policy"', page)


def test_nao_duplica_a_meta():
    page = with_csp(PAGE, "default-src 'none'")
    with pytest.raises(ValueError):
        with_csp(page, "default-src 'none'")


def test_pagina_sem_charset_recebe_a_meta_no_head_ou_no_comeco():
    assert with_csp("<html><head><title>x</title></head></html>", "default-src 'none'").startswith("<html><head>\n" + META_PREFIX)
    assert with_csp("<p>x</p>", "default-src 'none'").startswith(META_PREFIX)


def test_mudar_um_script_inline_muda_o_hash():
    other = PAGE.replace("hidden = false", "hidden = true")
    assert inline_hashes(other)[0] != inline_hashes(PAGE)[0]
