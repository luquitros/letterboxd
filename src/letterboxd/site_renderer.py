import json
import shutil
from pathlib import Path

from .config import CONFIG, AppConfig

PACKAGE_DIR = Path(__file__).resolve().parent
TEMPLATE_DIR = PACKAGE_DIR / "templates"
STATIC_DIR = PACKAGE_DIR / "static"
STATIC_OUTPUT_NAME = "static"
PAGE_TEMPLATES = ("index.html", "dashboard.html", "wrapped_generator.html")
STATS_PLACEHOLDER = "{{EMBEDDED_STATS}}"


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

    Escapa `</` (ex.: um titulo com "</script>") e os separadores U+2028/U+2029;
    o resultado continua sendo JSON valido.
    """
    return payload.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def copy_static_assets(docs_dir: Path, static_dir: Path | None = None) -> Path:
    """Copia CSS, JS e bibliotecas para docs/static, removendo arquivos antigos."""
    source = static_dir or STATIC_DIR
    target = docs_dir / STATIC_OUTPUT_NAME
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store"))
    return target


def render_docs_pages(stats_payload: str | None = None, *, config: AppConfig = CONFIG) -> None:
    payload = embed_json(stats_payload if stats_payload is not None else load_stats_payload(config))
    config.docs_dir.mkdir(parents=True, exist_ok=True)

    for page_name in PAGE_TEMPLATES:
        template_path = TEMPLATE_DIR / page_name
        output_path = config.docs_dir / page_name
        html = template_path.read_text(encoding="utf-8")
        if STATS_PLACEHOLDER in html:
            html = html.replace(STATS_PLACEHOLDER, payload)
        output_path.write_text(html, encoding="utf-8")

    if STATIC_DIR.exists():
        copy_static_assets(config.docs_dir)
