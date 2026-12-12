"""Fixa as GitHub Actions dos workflows por SHA completo de commit e confere a origem do SHA.

    python scripts/pin_actions.py            # fixa o que ainda usa tag (reescreve os .yml)
    python scripts/pin_actions.py --check    # offline: sai com 1 se houver action sem SHA ou de dono nao confiavel
    python scripts/pin_actions.py --verify   # rede: confere que cada SHA e ponta de uma TAG do repositorio de origem

`uses: actions/checkout@v7` vira `uses: actions/checkout@<sha de 40 caracteres> # v7.0.1`. O
comentario com a tag e o formato que o Dependabot entende: ele atualiza SHA e comentario juntos.

Origem confiavel: o SHA vem das tags do proprio repositorio da action (`git ls-remote --tags`,
usando o commit apontado pela tag anotada), nunca de um branch nem de uma busca por SHA. Um
commit que so existe num fork ("impostor commit") resolve na API do repositorio original, mas
nao e ponta de nenhuma tag dele; por isso `--verify` rejeita esse caso. Donos fora de
TRUSTED_OWNERS tambem sao recusados (ajuste a lista de forma consciente).

Sobre `actions.lock`: o GitHub documenta um arquivo `.github/workflows/actions.lock`, gerado pela
extensao `gh actions-lock`, que tambem cobre as dependencias transitivas (action composta que usa
outras actions). Ele nao e gerado aqui porque depende da extensao e da sua conta; veja o README.
Com o lockfile adotado, este script continua valido: SHA no `uses:` nao atrapalha.
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from collections.abc import Callable, Iterable
from pathlib import Path

USES = re.compile(r"^(?P<indent>\s*-?\s*uses:\s*)(?P<repo>[\w.-]+/[\w.-]+)(?P<path>/[\w./-]+)?@(?P<ref>[\w.-]+)(?P<comment>\s*#.*)?$")
SHA = re.compile(r"^[0-9a-f]{40}$")
SEMVER = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")

# donos de actions aceitos: GitHub e a ferramenta de varredura de segredos do CI
TRUSTED_OWNERS = frozenset({"actions", "github", "gitleaks"})
DEFAULT_DIRS = (Path(".github/workflows"), Path("deploy/letterboxd-data"))

type Resolver = Callable[[str, str], str]
type TagLister = Callable[[str], dict[str, str]]


def list_tags(repo: str) -> dict[str, str]:
    """{tag: sha do commit} do repositorio de origem. Tag anotada: vale o commit apontado (`^{}`)."""
    out = subprocess.run(
        ["git", "ls-remote", "--tags", f"https://github.com/{repo}.git"], capture_output=True, text=True, check=True, timeout=60
    ).stdout
    tags: dict[str, str] = {}
    peeled: dict[str, str] = {}
    for line in out.splitlines():
        sha, _, ref = line.partition("\t")
        if not SHA.fullmatch(sha) or not ref.startswith("refs/tags/"):
            continue
        name = ref.removeprefix("refs/tags/")
        if name.endswith("^{}"):
            peeled[name.removesuffix("^{}")] = sha
        else:
            tags[name] = sha
    return {**tags, **peeled}


def _semver_key(tag: str) -> tuple[int, int, int]:
    match = SEMVER.fullmatch(tag)
    assert match
    return int(match[1]), int(match[2]), int(match[3])


def resolve_tag(repo: str, ref: str, tags: dict[str, str]) -> tuple[str, str]:
    """(sha, tag para o comentario). So aceita tag existente; o comentario prefere a versao completa."""
    if ref not in tags:
        raise ValueError(f"{repo}@{ref}: nao e uma tag do repositorio (branches nao sao fixados)")
    sha = tags[ref]
    if SEMVER.fullmatch(ref):
        return sha, ref
    same = sorted((t for t, s in tags.items() if s == sha and SEMVER.fullmatch(t)), key=_semver_key)
    return sha, (same[-1] if same else ref)


def make_resolver(lister: TagLister = list_tags) -> Callable[[str, str], tuple[str, str]]:
    cache: dict[str, dict[str, str]] = {}

    def resolve(repo: str, ref: str) -> tuple[str, str]:
        if repo not in cache:
            cache[repo] = lister(repo)
        return resolve_tag(repo, ref, cache[repo])

    return resolve


def untrusted(repo: str) -> bool:
    return repo.split("/", 1)[0] not in TRUSTED_OWNERS


def unpinned(lines: Iterable[str]) -> list[tuple[int, str, str]]:
    """(numero da linha, repo, ref) de cada `uses:` que ainda nao esta num SHA."""
    found = []
    for number, line in enumerate(lines, start=1):
        match = USES.match(line.rstrip("\n"))
        if match and not SHA.fullmatch(match["ref"]):
            found.append((number, match["repo"], match["ref"]))
    return found


def pin_text(text: str, resolve: Callable[[str, str], tuple[str, str]]) -> str:
    out = []
    for line in text.splitlines(keepends=True):
        body = line.rstrip("\n")
        match = USES.match(body)
        if not match or SHA.fullmatch(match["ref"]):
            out.append(line)
            continue
        if untrusted(match["repo"]):
            raise ValueError(f"{match['repo']}: dono fora de TRUSTED_OWNERS ({', '.join(sorted(TRUSTED_OWNERS))})")
        sha, tag = resolve(match["repo"], match["ref"])
        newline = line[len(body) :]
        out.append(f"{match['indent']}{match['repo']}{match['path'] or ''}@{sha} # {tag}{newline}")
    return "".join(out)


def pinned(lines: Iterable[str]) -> list[tuple[int, str, str]]:
    """(numero da linha, repo, sha) de cada `uses:` ja fixado por SHA."""
    found = []
    for number, line in enumerate(lines, start=1):
        match = USES.match(line.rstrip("\n"))
        if match and SHA.fullmatch(match["ref"]):
            found.append((number, match["repo"], match["ref"]))
    return found


def check_problems(lines: list[str]) -> list[tuple[int, str]]:
    """Problemas que se veem sem rede: action sem SHA, dono nao confiavel, SHA sem comentario de versao."""
    problems = [(n, f"{repo}@{ref} nao esta fixada por SHA") for n, repo, ref in unpinned(lines)]
    for number, line in enumerate(lines, start=1):
        match = USES.match(line.rstrip("\n"))
        if not match:
            continue
        if untrusted(match["repo"]):
            problems.append((number, f"{match['repo']}: dono fora de TRUSTED_OWNERS"))
        if SHA.fullmatch(match["ref"]) and not re.search(r"#\s*v\d", match["comment"] or ""):
            problems.append((number, f"{match['repo']}@{match['ref'][:7]}: falta o comentario com a versao (# v1.2.3)"))
    return sorted(problems)


def verify_problems(lines: list[str], lister: TagLister = list_tags) -> list[tuple[int, str]]:
    """SHA fixado que nao e ponta de nenhuma tag do repositorio de origem (fork, branch, tag apagada)."""
    cache: dict[str, set[str]] = {}
    problems = []
    for number, repo, sha in pinned(lines):
        if repo not in cache:
            cache[repo] = set(lister(repo).values())
        if sha not in cache[repo]:
            problems.append((number, f"{repo}@{sha[:7]}: nao e ponta de nenhuma tag de {repo} (commit de fork ou tag removida?)"))
    return problems


def workflow_files(dirs: Iterable[Path]) -> list[Path]:
    files: list[Path] = []
    for directory in dirs:
        files += [*directory.glob("*.yml"), *directory.glob("*.yaml")]
    return sorted(files)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="offline; sai com 1 se algo nao estiver fixado")
    mode.add_argument("--verify", action="store_true", help="rede; confere a origem de cada SHA")
    parser.add_argument("--dir", type=Path, action="append", help="pasta com workflows (repetivel)")
    args = parser.parse_args(argv)

    files = workflow_files(args.dir or DEFAULT_DIRS)
    if args.check or args.verify:
        failed = False
        for file in files:
            lines = file.read_text(encoding="utf-8").splitlines()
            for number, message in check_problems(lines) if args.check else verify_problems(lines):
                # formato de anotacao do GitHub Actions: aparece no resumo do job e no arquivo
                print(f"::error file={file},line={number}::{message}")
                failed = True
        if not failed:
            print(f"{len(files)} arquivo(s) conferidos: tudo fixado por SHA" + (" de tags de origem." if args.verify else "."))
        return 1 if failed else 0

    resolve = make_resolver()
    for file in files:
        before = file.read_text(encoding="utf-8")
        try:
            after = pin_text(before, resolve)
        except (ValueError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            print(f"::error file={file}::{exc}", file=sys.stderr)
            return 1
        if after != before:
            file.write_text(after, encoding="utf-8")
            print(f"fixado: {file}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
