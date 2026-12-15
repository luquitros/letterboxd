"""O repositorio e publico: nada versionado pode trazer dados pessoais do export."""

import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# enderecos que podem aparecer: exemplos e o noreply de commits/bots
# .invalid e um dominio reservado (RFC 2606): nunca e o endereco de alguem, serve para testes
ALLOWED_EMAIL = re.compile(r"(@(example\.(com|org)|exemplo\.com|users\.noreply\.github\.com|anthropic\.com)|\.invalid)$")
SENSITIVE_NAMES = {"profile.csv", "comments.csv", "reviews.csv", "watchlist.csv", "watched.csv", "ratings.csv", "diary.csv", "tmdb_cache.csv"}
SENSITIVE_DIRS = {"deleted", "likes", "lists", "orphaned", "data"}


def tracked_files() -> list[str]:
    try:
        out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        pytest.skip("fora de um checkout git")
    return [line for line in out.splitlines() if line]


def test_nenhum_arquivo_do_export_versionado():
    for path in tracked_files():
        parts = Path(path).parts
        assert Path(path).name not in SENSITIVE_NAMES, path
        assert not (set(parts[:-1]) & SENSITIVE_DIRS), path
        assert not path.endswith((".zip", ".env")), path


def test_nenhum_email_pessoal_versionado():
    found = []
    for path in tracked_files():
        file = ROOT / path
        if file.suffix in {".png", ".woff2", ".ico", ".jpg"} or not file.is_file():
            continue
        text = file.read_text(encoding="utf-8", errors="ignore")
        found += [f"{path}: {m}" for m in EMAIL.findall(text) if not ALLOWED_EMAIL.search(m)]
    # so o caminho do arquivo e a contagem: a mensagem do teste nao deve repetir o endereco achado
    assert not found, f"{len(found)} e-mail(s) em: {sorted({f.split(':')[0] for f in found})}"


def test_docs_nao_e_versionado():
    # o site publicado sai do publish.yml (dados do repositorio privado); docs/ e so a saida local,
    # com o historico individual, e nao pode voltar ao repositorio publico
    tracked = [path for path in tracked_files() if path.split("/", 1)[0] == "docs"]
    assert not tracked, f"{len(tracked)} arquivo(s) de docs/ versionado(s)"
