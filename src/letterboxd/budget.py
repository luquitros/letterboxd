"""Peso de cada pagina do site gerado: HTML + CSS + grafo de modulos JS + fontes pre-carregadas.

Medida estatica e deterministica (bytes dos arquivos, sem compressao), usada pelo teste de
orcamento (`tests/test_budget.py`) e pelo comando `letterboxd-budget docs`. O Lighthouse CI mede o
mesmo em transferencia real; esta versao roda em qualquer lugar, sem navegador.
"""

from __future__ import annotations

import re
import sys
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

_LINK = re.compile(r'<link\b[^>]*\bhref="([^"]+)"[^>]*>', re.IGNORECASE)
_SCRIPT = re.compile(r'<script\b[^>]*\bsrc="([^"]+)"', re.IGNORECASE)
_IFRAME = re.compile(r'<iframe\b[^>]*\bsrc="([^"]+)"', re.IGNORECASE)
_IMPORT = re.compile(r'''(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']''')

PAGES = ("index.html", "dashboard.html", "wrapped_generator.html", "mapa_cinema.html")

# Orcamento por pagina, em bytes sem compressao, com ~30% de folga sobre o medido no site de
# teste (tests/e2e/fixture_site.py, 140 filmes). Da para crescer, mas um salto (uma biblioteca
# nova, um JSON que dobrou) quebra o teste. O HTML do dashboard cresce com o historico real:
# rode `letterboxd-budget docs` depois de gerar o site para ver os numeros de verdade.
BUDGETS: dict[str, dict[str, int]] = {
    "index.html": {"html": 160_000, "css": 45_000, "js": 90_000, "font": 120_000, "total": 330_000},
    # js: 145 KB desde as animacoes da troca de ano (lib/motion.js), com ~142 KB medidos
    "dashboard.html": {"html": 170_000, "css": 45_000, "js": 145_000, "font": 120_000, "total": 430_000},
    "wrapped_generator.html": {"html": 160_000, "css": 60_000, "js": 280_000, "font": 120_000, "total": 580_000},
    "mapa_cinema.html": {"html": 100_000, "css": 0, "js": 0, "font": 0, "total": 100_000},
}


@dataclass(slots=True)
class PageWeight:
    page: str
    sizes: dict[str, int] = field(default_factory=lambda: {"html": 0, "css": 0, "js": 0, "font": 0})
    files: list[str] = field(default_factory=list)

    @property
    def total(self) -> int:
        return sum(self.sizes.values())


def _local(site: Path, base: Path, ref: str) -> Path | None:
    if re.match(r"^[a-z]+:", ref) or ref.startswith("//"):
        return None  # externo (a CSP e os testes ja barram)
    target = (base / ref.split("?")[0].split("#")[0]).resolve()
    return target if target.is_file() and site.resolve() in target.parents else None


def _module_graph(site: Path, entry: Path, seen: set[Path]) -> None:
    if entry in seen:
        return
    seen.add(entry)
    source = entry.read_text(encoding="utf-8")
    # comentarios JSDoc tem import("..."): so contam imports reais de topo
    for match in _IMPORT.finditer(source):
        ref = match.group(1) or match.group(2)
        if ref and ref.startswith("."):
            target = _local(site, entry.parent, ref)
            if target:
                _module_graph(site, target, seen)


def module_graph(site: Path, entry: Path) -> list[Path]:
    """Modulos importados estaticamente a partir de `entry` (inclusive), dentro de `site`."""
    seen: set[Path] = set()
    _module_graph(site, entry.resolve(), seen)
    return sorted(seen)


def page_weight(site: Path, page: str) -> PageWeight:
    html_path = site / page
    html = html_path.read_text(encoding="utf-8")
    weight = PageWeight(page)
    weight.sizes["html"] = html_path.stat().st_size

    for match in _LINK.finditer(html):
        tag = match.group(0).lower()
        target = _local(site, site, match.group(1))
        if not target:
            continue
        if 'rel="stylesheet"' in tag:
            weight.sizes["css"] += target.stat().st_size
        elif 'as="font"' in tag:
            weight.sizes["font"] += target.stat().st_size
        else:
            continue
        weight.files.append(target.relative_to(site.resolve()).as_posix())

    modules: set[Path] = set()
    for match in _SCRIPT.finditer(html):
        target = _local(site, site, match.group(1))
        if target:
            _module_graph(site, target, modules)
    for module in sorted(modules):
        weight.sizes["js"] += module.stat().st_size
        weight.files.append(module.relative_to(site.resolve()).as_posix())
    return weight


def over_budget(weight: PageWeight, budgets: dict[str, dict[str, int]] = BUDGETS) -> list[str]:
    limits = budgets.get(weight.page, {})
    problems = [f"{weight.page}: {kind} {size:,} B > {limits[kind]:,} B" for kind, size in weight.sizes.items() if kind in limits and size > limits[kind]]
    if "total" in limits and weight.total > limits["total"]:
        problems.append(f"{weight.page}: total {weight.total:,} B > {limits['total']:,} B")
    return problems


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    site = Path(args[0] if args else "docs")
    problems: list[str] = []
    print(f"{'pagina':<24}{'html':>10}{'css':>10}{'js':>10}{'fontes':>10}{'total':>10}  teto")
    for page in PAGES:
        if not (site / page).exists():
            continue
        w = page_weight(site, page)
        cap = BUDGETS.get(page, {}).get("total", 0)
        print(f"{page:<24}" + "".join(f"{w.sizes[k] / 1024:>9.1f}K" for k in ("html", "css", "js", "font")) + f"{w.total / 1024:>9.1f}K  {cap / 1024:.0f}K")
        problems += over_budget(w)
    for problem in problems:
        print(f"ACIMA DO ORCAMENTO: {problem}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
