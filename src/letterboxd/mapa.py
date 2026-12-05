from __future__ import annotations

import logging
from collections.abc import Mapping, Sequence
from html import escape
from pathlib import Path

import pandas as pd
import plotly.express as px
import pycountry

logger = logging.getLogger(__name__)

# Mesmas cores do site (static/css/tokens.css).
MAP_COLORS = {
    "bg": "#0e1116",
    "surface": "#13171d",
    "land": "#1a1f27",
    "line": "#262c35",
    "muted": "#9aa3ae",
}
MAP_COLOR_SCALE = ["#1c3b2a", "#00a03c", "#00e054"]
_HOVER_TITLES = 8

_OVERRIDES = {
    "United States of America": "USA",
    "United States": "USA",
    "South Korea": "KOR",
    "North Korea": "PRK",
    "Russia": "RUS",
    "Bolivia": "BOL",
    "Venezuela": "VEN",
    "Tanzania": "TZA",
    "Syria": "SYR",
    "Iran": "IRN",
    "Vietnam": "VNM",
    "Czech Republic": "CZE",
    "Taiwan": "TWN",
    "Kosovo": "XKX",
    "Palestine": "PSE",
    "Macau": "MAC",
    "Hong Kong": "HKG",
    "United Kingdom": "GBR",
    "Moldova": "MDA",
    "South Sudan": "SSD",
    "Ivory Coast": "CIV",
    "Cote D'Ivoire": "CIV",
    "Soviet Union": "RUS",
    "Yugoslavia": "SRB",
    "Serbia and Montenegro": "SRB",
    "Czechoslovakia": "CZE",
    "East Germany": "DEU",
    "West Germany": "DEU",
}


def get_iso3(country_name: str) -> str | None:
    """Converte nome do pais para codigo ISO-3166-1 alpha-3."""
    if not country_name or not country_name.strip():
        return None
    if country_name in _OVERRIDES:
        return _OVERRIDES[country_name]
    try:
        return str(pycountry.countries.lookup(country_name).alpha_3)
    except LookupError:
        pass
    try:
        results = pycountry.countries.search_fuzzy(country_name)
        if results:
            return str(results[0].alpha_3)
    except LookupError:
        pass
    return None


def _hover_titles(filmes: Sequence[str]) -> str:
    unique = list(dict.fromkeys(filmes))
    shown = "<br>".join(f"• {escape(title)}" for title in unique[:_HOVER_TITLES])
    extra = len(unique) - _HOVER_TITLES
    if extra > 0:
        shown += f"<br>… e mais {extra}"
    return shown


def build_country_frame(dados: Mapping[str, int | Sequence[str]] | pd.DataFrame) -> pd.DataFrame:
    """
    Normaliza a entrada do mapa em um DataFrame com Country, Count, Films e ISO_CODE.

    Aceita {pais: quantidade}, {pais: [filmes]} ou um DataFrame com colunas Country/Count.
    """
    if isinstance(dados, pd.DataFrame):
        df_counts = dados.copy()
        if "Films" not in df_counts.columns:
            df_counts["Films"] = ""
    else:
        rows = []
        for country, value in dados.items():
            if isinstance(value, int):
                rows.append({"Country": country, "Count": value, "Films": ""})
            else:
                rows.append({"Country": country, "Count": len(value), "Films": _hover_titles(value)})
        df_counts = pd.DataFrame(rows, columns=["Country", "Count", "Films"])

    df_counts["Country"] = df_counts["Country"].apply(lambda x: x[0] if isinstance(x, list) else x)

    # Paises historicos (ex.: West Germany + Germany) caem no mesmo ISO: soma as contagens.
    df_counts["ISO_CODE"] = df_counts["Country"].apply(get_iso3)
    sem_iso = sorted(df_counts.loc[df_counts["ISO_CODE"].isna(), "Country"].unique())
    if sem_iso:
        logger.warning("\n%s paises sem codigo ISO (ignorados no mapa): %s", len(sem_iso), ", ".join(sem_iso))

    df_counts = df_counts.dropna(subset=["ISO_CODE"])
    if df_counts.empty:
        return pd.DataFrame(columns=["ISO_CODE", "Country", "Count", "Films"])

    grouped = (
        df_counts.groupby("ISO_CODE", as_index=False)
        .agg(
            Country=("Country", lambda names: " / ".join(dict.fromkeys(names))),
            Count=("Count", "sum"),
            Films=("Films", lambda films: "<br>".join(f for f in films if f)),
        )
        .sort_values("Count", ascending=False)
        .reset_index(drop=True)
    )
    return grouped


def gerar_mapa(dados: Mapping[str, int | Sequence[str]] | pd.DataFrame, output_path: str = "mapa_filmes.html") -> None:
    df_counts = build_country_frame(dados)

    if not df_counts.empty:
        logger.info("\nTop 10 paises:\n%s", df_counts.head(10)[["Country", "Count"]].to_string(index=False))

    fig = px.choropleth(
        df_counts,
        locations="ISO_CODE",
        locationmode="ISO-3",
        color="Count",
        hover_name="Country",
        custom_data=["Films"],
        color_continuous_scale=MAP_COLOR_SCALE,
        projection="natural earth",
        template="plotly_dark",
        labels={"Count": "Filmes"},
    )
    fig.update_traces(
        hovertemplate="<b>%{hovertext}</b><br>%{z} filmes<br><br>%{customdata[0]}<extra></extra>",
        marker_line_color=MAP_COLORS["line"],
        marker_line_width=0.5,
    )

    fig.update_layout(
        margin={"r": 0, "t": 0, "l": 0, "b": 0},
        paper_bgcolor=MAP_COLORS["bg"],
        plot_bgcolor=MAP_COLORS["bg"],
        font={"family": "Inter, system-ui, sans-serif", "color": MAP_COLORS["muted"]},
        hoverlabel={"bgcolor": MAP_COLORS["surface"], "bordercolor": MAP_COLORS["line"], "font_color": "#f2eee6"},
        coloraxis_colorbar={"thickness": 10, "len": 0.6, "outlinewidth": 0, "title": {"text": "Filmes"}},
        geo={
            "bgcolor": MAP_COLORS["bg"],
            "showframe": False,
            "showcoastlines": False,
            "showland": True,
            "landcolor": MAP_COLORS["land"],
            "showcountries": True,
            "countrycolor": MAP_COLORS["line"],
        },
    )

    fig.write_html(
        output_path,
        default_width="100%",
        default_height="100%",
        config={"displaylogo": False, "responsive": True},
    )
    _apply_page_style(Path(output_path))
    logger.info("Mapa salvo em: %s", output_path)


def _apply_page_style(path: Path) -> None:
    """Deixa a pagina do mapa sem margem e com o fundo do site (ela roda dentro de um iframe)."""
    html = path.read_text(encoding="utf-8")
    style = (
        f"<style>html,body{{margin:0;height:100%;background:{MAP_COLORS['bg']};}}"
        ".plotly-graph-div{height:100vh !important;}</style>"
    )
    if "<head>" in html and style not in html:
        path.write_text(html.replace("<head>", f"<head>{style}", 1), encoding="utf-8")
