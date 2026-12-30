import html
import json
import re
import shutil
from pathlib import Path
from typing import Any

from .budget import module_graph
from .config import CONFIG, AppConfig
from .csp import site_policy, with_csp
from .og import OG_HEIGHT, OG_WIDTH, render_og_image
from .privacy import public_stats_payload

PACKAGE_DIR = Path(__file__).resolve().parent
TEMPLATE_DIR = PACKAGE_DIR / "templates"
STATIC_DIR = PACKAGE_DIR / "static"
STATIC_OUTPUT_NAME = "static"
PAGE_TEMPLATES = ("index.html", "dashboard.html", "wrapped_generator.html")
STATS_PLACEHOLDER = "{{EMBEDDED_STATS}}"
OG_PLACEHOLDER = "{{OG_TAGS}}"
OG_IMAGE_NAME = "og.png"
SITE_NAME = "luquitros \u00b7 cinema"
_MODULE_ENTRY = re.compile(r'<script type="module" src="static/([^"]+)"></script>')


def module_preloads(page: str, static_dir: Path = STATIC_DIR) -> str:
    """Declara no <head> os modulos que a entrada importa (rel=modulepreload).

    Sem isso o navegador so descobre lib/*.js depois de baixar e analisar a entrada: uma ida e
    volta a mais antes do primeiro render feito por JS (LCP do dashboard).
    """
    match = _MODULE_ENTRY.search(page)
    if not match or "</head>" not in page:
        return page
    entry = (static_dir / match.group(1)).resolve()
    if not entry.is_file():
        return page
    root = static_dir.resolve()
    links = "".join(
        f'<link rel="modulepreload" href="static/{module.relative_to(root).as_posix()}">\n'
        for module in module_graph(static_dir, entry)
        if module != entry
    )
    return page.replace("</head>", links + "</head>", 1)


def load_stats_payload(config: AppConfig = CONFIG) -> str:
    if not config.stats_json.exists():
        raise FileNotFoundError(
            f"Arquivo nao encontrado: {config.stats_json}\n"
            "Execute `letterboxd-build-data` antes de renderizar o site."
        )

    payload = config.stats_json.read_text(encoding="utf-8")
    try:
        json.loads(payload)
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"stats.json invalido em {config.stats_json}: {exc.msg} (linha {exc.lineno}, coluna {exc.colno}).\n"
            "Regere os dados com `letterboxd-build-data --clear-cache`."
        ) from exc
    return payload


def embed_json(payload: str) -> str:
    """
    Prepara o JSON para ir dentro de <script type="application/json">.

    Escapa todo `<`, `>` e `&` como \\u003c/\\u003e/\\u0026: nao basta `</`, porque `<!--` e
    `<script` tambem mudam o estado do parser de HTML dentro de um <script>. Escapa tambem os
    separadores U+2028/U+2029. O resultado continua sendo JSON valido e com o mesmo conteudo
    (esses caracteres so aparecem dentro de strings).
    """
    return (
        payload.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def _year_hours(stats: dict[str, Any], year: str) -> int | None:
    """
    Horas do ano, so quando a duracao existe em quase todo o ano (>= 80% das sessoes).
    Com cobertura parcial o numero enganaria, entao preferimos nao mostrar nenhum.
    """
    runtimes = [row.get("m") for row in stats.get("films", []) if str(row.get("d", ""))[:4] == year]
    known = [m for m in runtimes if isinstance(m, int | float) and m > 0]
    if not runtimes or len(known) < 0.8 * len(runtimes):
        return None
    return round(sum(known) / 60)


def og_texts(stats: dict[str, Any], page_name: str) -> tuple[str, str]:
    """Titulo e descricao do preview de link. So numeros agregados: nenhum titulo de filme."""
    total = int(stats.get("total") or 0)
    years = int(stats.get("active_years") or 0)
    ratings = stats.get("ratings") or {}

    if page_name == "dashboard.html":
        parts = [f"{total} filmes"]
        if ratings.get("total_avaliados"):
            parts.append(f"{ratings['total_avaliados']} avaliados")
            parts.append(f"nota m\u00e9dia {str(ratings.get('media_geral', '')).replace('.', ',')}")
        resumo = " \u00b7 ".join(parts)
        return f"Dashboard \u00b7 {SITE_NAME}", f"{resumo}. Ritmo, g\u00eaneros, diretores, notas e mapa de produ\u00e7\u00e3o."

    if page_name == "wrapped_generator.html":
        by_year = {str(k): int(v) for k, v in (stats.get("by_year") or {}).items()}
        if not by_year:
            return f"Wrapped \u00b7 {SITE_NAME}", "Seu ano no cinema em slides, montado no pr\u00f3prio navegador."
        year = max(by_year)
        parts = [f"{by_year[year]} filmes em {year}"]
        hours = _year_hours(stats, year)
        if hours:
            parts.append(f"cerca de {hours} horas de cinema")
        return (
            f"Wrapped {year} \u00b7 {SITE_NAME}",
            f"{' \u00b7 '.join(parts)}. Seu ano no cinema em slides, montado no pr\u00f3prio navegador.",
        )

    resumo = f"{total} filmes em {years} anos" if years else f"{total} filmes"
    return SITE_NAME, f"{resumo}. Estat\u00edsticas, mapa de produ\u00e7\u00e3o e wrapped, a partir do export do Letterboxd."


def og_tags(stats: dict[str, Any], page_name: str, site_url: str = "") -> str:
    """Bloco de <meta> do Open Graph; sem site_url a imagem vai por caminho relativo."""
    title, description = og_texts(stats, page_name)
    image = f"{site_url}/{OG_IMAGE_NAME}" if site_url else OG_IMAGE_NAME
    tags = [
        ("og:type", "website"),
        ("og:site_name", SITE_NAME),
        ("og:locale", "pt_BR"),
        ("og:title", title),
        ("og:description", description),
        ("og:image", image),
        ("og:image:width", str(OG_WIDTH)),
        ("og:image:height", str(OG_HEIGHT)),
        ("og:image:alt", "Tira de filme com as bobinas do painel"),
    ]
    if site_url:
        tags.insert(3, ("og:url", f"{site_url}/{page_name}"))
    lines = [f'<meta property="{name}" content="{html.escape(value, quote=True)}">' for name, value in tags]
    lines.append('<meta name="twitter:card" content="summary_large_image">')
    return "\n".join(lines)


def write_og_image(docs_dir: Path) -> Path:
    """Gera docs/og.png (1200x630). Nao depende dos dados: so a identidade visual."""
    target = docs_dir / OG_IMAGE_NAME
    target.write_bytes(render_og_image())
    return target


def copy_static_assets(docs_dir: Path, static_dir: Path | None = None) -> Path:
    """Copia CSS, JS e bibliotecas para docs/static, removendo arquivos antigos."""
    source = static_dir or STATIC_DIR
    target = docs_dir / STATIC_OUTPUT_NAME
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store"))
    return target


def render_docs_pages(stats_payload: str | None = None, *, config: AppConfig = CONFIG, public: bool = False) -> None:
    """Renderiza as paginas em `config.docs_dir`.

    `public=True` e o modo de publicacao: tira do stats.json o historico individual (`films`,
    `film_meta`) antes de embutir nas paginas e regrava o `stats.json` da pasta so com a versao
    publica. O dashboard e o Wrapped funcionam com os agregados; filtros por filme, detalhe do dia
    e graficos por filme ficam so na versao local.
    """
    raw = stats_payload if stats_payload is not None else load_stats_payload(config)
    if public:
        raw = public_stats_payload(raw)
        if config.stats_json.parent.resolve() == config.docs_dir.resolve():
            config.stats_json.write_text(raw, encoding="utf-8")
    payload = embed_json(raw)
    stats = json.loads(raw)
    config.docs_dir.mkdir(parents=True, exist_ok=True)

    for page_name in PAGE_TEMPLATES:
        template_path = TEMPLATE_DIR / page_name
        output_path = config.docs_dir / page_name
        page = template_path.read_text(encoding="utf-8")
        if "{{HISTORY_MENU}}" in page:
            menu = (TEMPLATE_DIR / "history.html").read_text(encoding="utf-8")
            options = (TEMPLATE_DIR / "wrapped-options.html").read_text(encoding="utf-8") if page_name == "wrapped_generator.html" else ""
            page = page.replace("{{HISTORY_MENU}}", menu.replace("{{WRAPPED_OPTIONS}}", options))
        # A largura do título já nasce com o total formatado, antes da contagem animada.
        if "{{CATALOG_TOTAL}}" in page:
            total = stats.get("total")
            label = f"{total:,}".replace(",", ".") if type(total) is int else "—"
            page = page.replace("{{CATALOG_TOTAL}}", label)
        if STATS_PLACEHOLDER in page:
            page = page.replace(STATS_PLACEHOLDER, payload)
        if OG_PLACEHOLDER in page:
            page = page.replace(OG_PLACEHOLDER, og_tags(stats, page_name, config.site_url))
        page = module_preloads(page)
        # a CSP vai por ultimo: os hashes cobrem os scripts inline exatamente como ficaram
        page = with_csp(page, site_policy(page))
        output_path.write_text(page, encoding="utf-8")

    write_og_image(config.docs_dir)
    if STATIC_DIR.exists():
        copy_static_assets(config.docs_dir)
