"""Fixa as GitHub Actions dos workflows por SHA completo de commit.

    python scripts/pin_actions.py            # reescreve .github/workflows/*.yml
    python scripts/pin_actions.py --check    # so confere (sai com 1 se houver action sem SHA)

`uses: actions/checkout@v4` vira `uses: actions/checkout@<sha de 40 caracteres> # v4`. O comentario
com a tag e o formato que o Dependabot entende: ele atualiza o SHA e o comentario juntos.

Resolve as tags com o `gh` (`gh api repos/<dono>/<repo>/commits/<tag>`), que ja usa o seu login
do GitHub. Por que nao `actions.lock`: o GitHub Actions nao tem arquivo de lock de actions; o
mecanismo suportado e o SHA no proprio `uses:`.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from collections.abc import Callable, Iterable
from pathlib import Path

USES = re.compile(r"^(?P<indent>\s*-?\s*uses:\s*)(?P<repo>[\w.-]+/[\w.-]+)(?P<path>/[\w./-]+)?@(?P<ref>[\w.-]+)(?P<comment>\s*#.*)?$")
SHA = re.compile(r"^[0-9a-f]{40}$")

type Resolver = Callable[[str, str], str]


def resolve_with_gh(repo: str, ref: str) -> str:
    """SHA do commit apontado por `ref` (tag ou branch), via API do GitHub."""
    out = subprocess.run(["gh", "api", f"repos/{repo}/commits/{ref}"], capture_output=True, text=True, check=True).stdout
    sha = json.loads(out)["sha"]
    if not SHA.fullmatch(sha):
        raise ValueError(f"resposta inesperada para {repo}@{ref}")
    return str(sha)


def unpinned(lines: Iterable[str]) -> list[tuple[int, str, str]]:
    """(numero da linha, repo, ref) de cada `uses:` que ainda nao esta num SHA."""
    found = []
    for number, line in enumerate(lines, start=1):
        match = USES.match(line.rstrip("\n"))
        if match and not SHA.fullmatch(match["ref"]):
            found.append((number, match["repo"], match["ref"]))
    return found


def pin_text(text: str, resolve: Resolver, cache: dict[tuple[str, str], str] | None = None) -> str:
    cache = {} if cache is None else cache
    out = []
    for line in text.splitlines(keepends=True):
        body = line.rstrip("\n")
        match = USES.match(body)
        if not match or SHA.fullmatch(match["ref"]):
            out.append(line)
            continue
        key = (match["repo"], match["ref"])
        if key not in cache:
            cache[key] = resolve(*key)
        newline = line[len(body) :]
        out.append(f"{match['indent']}{match['repo']}{match['path'] or ''}@{cache[key]} # {match['ref']}{newline}")
    return "".join(out)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="so confere; sai com 1 se houver action sem SHA")
    parser.add_argument("--dir", type=Path, default=Path(".github/workflows"))
    args = parser.parse_args(argv)

    files = sorted([*args.dir.glob("*.yml"), *args.dir.glob("*.yaml")])
    if args.check:
        missing = [(f, n, r, ref) for f in files for n, r, ref in unpinned(f.read_text(encoding="utf-8").splitlines())]
        for file, number, repo, ref in missing:
            # formato de anotacao do GitHub Actions: aparece no resumo do job e no arquivo
            print(f"::warning file={file},line={number}::{repo}@{ref} nao esta fixada por SHA")
        return 1 if missing else 0

    cache: dict[tuple[str, str], str] = {}
    for file in files:
        before = file.read_text(encoding="utf-8")
        after = pin_text(before, resolve_with_gh, cache)
        if after != before:
            file.write_text(after, encoding="utf-8")
            print(f"fixado: {file}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
