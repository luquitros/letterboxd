from __future__ import annotations

import logging
from collections.abc import Mapping, Sequence
from html import escape

import pandas as pd
import plotly.express as px
import pycountry

logger = logging.getLogger(__name__)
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
        color_continuous_scale=["#2c3440", "#00c030", "#00e054"],
        projection="natural earth",
        template="plotly_dark",
        title=" Filmes por País de Produção",
        labels={"Count": "Filmes assistidos"},
    )
    fig.update_traces(
        hovertemplate="<b>%{hovertext}</b><br>%{z} filmes<br><br>%{customdata[0]}<extra></extra>",
    )

    fig.update_layout(
        margin={"r": 0, "t": 50, "l": 0, "b": 0},
        paper_bgcolor="#14181c",
        plot_bgcolor="#14181c",
        geo={"bgcolor": "#14181c", "showframe": False, "showcoastlines": True},
    )

    fig.write_html(output_path)
    logger.info("Mapa salvo em: %s", output_path)
