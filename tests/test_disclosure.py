"""Regras de divulgacao do site publico: k = 3, supressao complementar, classes, opt-in.

Os testes adversariais atacam so o que e publicado (como faria quem le o stats.json) e falham
se alguma celula escondida puder ser recalculada exatamente por diferenca.
"""

from __future__ import annotations

import json
import logging
import re
from collections import Counter
from pathlib import Path

import pytest

from letterboxd.disclosure import (
    ALL,
    HEAT_CLASSES,
    K,
    build_public_stats,
    heat_class,
    parse_optin,
    suppress_table,
)
from letterboxd.mapa import CountryEntry, public_entries
from letterboxd.metrics import wilson
from letterboxd.privacy import check_public_dir
from letterboxd.verdicts import build_verdicts
from tests.e2e.fixture_site import build_site

SERIES_TOTAL = {"months": "viewings", "weekdays": "viewings", "ratings": "rated"}


# --- dados sinteticos ------------------------------------------------------------------------


def _row(name: str, iso: str, *, year: str = "1990", rating: float | None = 3.5, genres=("Drama",), lang="en", directors=(0,), runtime=100, rewatch=0):
    return {"n": name, "y": year, "d": iso, "r": rating, "w": rewatch, "g": list(genres), "l": lang, "D": list(directors), "m": runtime, "t": None, "v": None}


def _stats(rows, **extra):
    heatmap = Counter(r["d"] for r in rows)
    by_year = Counter(r["d"][:4] for r in rows)
    base = {
        "schema_version": 8,
        "gerado_em": "2026-12-11",
        "total": len({(r["n"], r["y"]) for r in rows}),
        "viewings": len(rows),
        "date_source": "diary",
        "films": rows,
        "film_meta": {"directors": ["Diretora Comum", "Diretor Unico"], "languages": {"en": "Inglês", "fr": "Francês"}},
        "heatmap": dict(heatmap),
        "monthly": {},
        "rewatch_days": {},
        "by_year": dict(by_year),
        "year_edges": {},
        "ratings": {"total_avaliados": 0, "media_geral": 3.5, "distribuicao": {}, "media_por_ano": {}, "avaliacoes_por_ano": {}, "nota_maxima": []},
    }
    base.update(extra)
    return base


def _adversarial_rows():
    """
    Tres anos cheios e casos dificeis: um diretor com um unico filme, um ano com uma unica nota,
    um genero com um unico filme num ano, um idioma raro e um mes com 1 visualizacao.
    """
    rows = []
    i = 0
    for year, n in (("2022", 30), ("2023", 30), ("2024", 30)):
        for k in range(n):
            i += 1
            month = 1 + (k % 6)  # jan-jun cheios
            rows.append(_row(f"F{i:03d}", f"{year}-{month:02d}-{1 + k % 27:02d}", year=str(1950 + (i % 7) * 10), rating=3.0 + (k % 4) * 0.5 if year != "2023" else None))
    rows.append(_row("Unico do diretor", "2024-07-10", directors=(1,)))  # diretor com 1 filme; julho de 2024 com 1
    rows.append(_row("Unica nota de 2023", "2023-08-03", rating=4.5))  # unica nota de 2023
    rows.append(_row("Musical solitario", "2022-09-09", genres=("Musical",)))  # genero com 1 filme no ano
    rows.append(_row("Em frances", "2022-10-10", lang="fr"))  # idioma raro
    return rows


@pytest.fixture(scope="module")
def adversarial():
    return build_public_stats(_stats(_adversarial_rows()), optin=())


# --- unidades ----------------------------------------------------------------------------------


def test_heat_class_nas_fronteiras():
    assert [heat_class(n) for n in (0, 1, 2, 3, 5, 6, 40)] == [0, 1, 1, 2, 2, 3, 3]
    assert [label for label, _, _ in HEAT_CLASSES] == ["1–2", "3–5", "6+"]


def test_opt_in_ignora_chave_desconhecida_com_aviso(caplog):
    with caplog.at_level(logging.WARNING):
        assert parse_optin(" Nota_Maxima ; mapa_titulos, cpf") == {"nota_maxima", "mapa_titulos"}
    assert "cpf" in caplog.text
    assert parse_optin(None) == frozenset() and parse_optin("") == frozenset()


def test_supressao_primaria_e_complementar_por_linha():
    hidden = suppress_table({"all": {"a": 10, "b": 7, "c": 1}}, total_row=None)
    assert hidden["all"] == {"c", "b"}  # o 1 sozinho sairia pelo total: o menor visivel vai junto


def test_supressao_complementar_por_coluna_contra_o_total():
    rows = {"all": {"x": 12}, "2023": {"x": 2}, "2024": {"x": 4}, "2025": {"x": 6}}
    hidden = suppress_table(rows, total_row=ALL, by_row=False)
    assert hidden["2023"] == {"x"} and hidden["2024"] == {"x"}  # 12 - 6 = 6 nao separa 2 de 4
    assert hidden["2025"] == set() and hidden["all"] == set()


def test_linha_secreta_conta_como_escondida():
    rows = {"all": {"x": 9}, "2023": {"x": 2}, "2024": {"x": 4}, "_resto": {"x": 3}}
    hidden = suppress_table(rows, total_row=ALL, by_row=False, secret_rows=["_resto"])
    assert hidden["2024"] == set()  # 2023 + _resto ja sao duas celulas escondidas na coluna


def test_wilson_contra_valores_de_referencia():
    assert wilson(5, 10) == {"n": 10, "k": 5, "p": 0.5, "lo": 0.2366, "hi": 0.7634}
    zero = wilson(0, 10)
    assert zero["lo"] == 0.0 and zero["hi"] == 0.2775
    assert wilson(0, 0) is None


# --- ataques ao que e publicado ------------------------------------------------------------------


def test_nenhuma_celula_publicada_entre_1_e_2(adversarial):
    for period, agg in adversarial["years"].items():
        for key in ("months", "weekdays", "ratings", "runtime"):
            assert not [v for v in agg[key] if v in (1, 2)], f"{period}.{key}"
        for key in ("decades", "genres", "languages", "directors"):
            assert all(item.get("other") or item["count"] >= K for item in agg[key]), f"{period}.{key}"


def test_ataque_por_diferenca_na_linha(adversarial):
    """Com o total da linha publico, uma unica celula omitida sairia por subtracao."""
    for period, agg in adversarial["years"].items():
        totals = {"viewings": agg["viewings"], "rated": agg["rated"], "runtime": agg["coverage"]["runtime"]}
        for key, total_key in [*SERIES_TOTAL.items(), ("runtime", "runtime")]:
            hidden = [i for i, v in enumerate(agg[key]) if v is None]
            visible = sum(v for v in agg[key] if v is not None)
            if len(hidden) == 1 and totals[total_key] is not None:
                pytest.fail(f"{period}.{key}: celula {hidden[0]} = {totals[total_key] - visible} recalculavel")


def test_ataque_por_diferenca_entre_anos(adversarial):
    """Total do historico menos os anos visiveis: so pode sobrar soma de 2+ celulas omitidas."""
    years = [y for y in adversarial["years"] if y != ALL]
    total = adversarial["years"][ALL]
    for key in ("months", "weekdays", "ratings", "runtime"):
        for i, value in enumerate(total[key]):
            column = [adversarial["years"][y][key][i] for y in years]
            if value is not None and column.count(None) == 1:
                rest = value - sum(v for v in column if v is not None)
                assert not 0 < rest < K, f"{key}[{i}]: {rest} recalculavel"
    for key in ("decades", "genres", "languages", "directors"):
        for item in total[key]:
            if item.get("other"):
                continue
            seen = [next((x["count"] for x in adversarial["years"][y][key] if x["name"] == item["name"]), None) for y in years]
            rest = item["count"] - sum(v for v in seen if v is not None)
            if seen.count(None) == 1:
                assert not 0 < rest < K, f"{key}.{item['name']}: {rest} recalculavel"


def test_outros_nunca_e_uma_unica_categoria_pequena(adversarial):
    agg = adversarial["years"]["2022"]
    others = [item for item in agg["genres"] if item.get("other")]
    assert others and others[0]["count"] >= 2
    assert "Musical" not in {item["name"] for item in agg["genres"]}


def test_casos_dificeis_nao_aparecem(adversarial):
    text = json.dumps(adversarial, ensure_ascii=False)
    for name in ("Unico do diretor", "Unica nota de 2023", "Musical solitario", "Em frances", "Diretor Unico"):
        assert name not in text
    assert adversarial["years"]["2023"]["avg_rating"] is None  # 1 nota no ano: media nao sai
    assert adversarial["years"]["2023"]["rated"] is None  # nem o total de notas (1)
    assert "2023" not in adversarial["ratings"]["media_por_ano"]


def test_sem_contagens_exatas_por_dia_nem_titulos_com_data(adversarial):
    for key in ("films", "film_meta", "heatmap", "monthly", "rewatch_days"):
        assert key not in adversarial
    assert set(adversarial["heat"].values()) <= {1, 2, 3}
    assert all("multi_days" not in agg["rhythm"] for agg in adversarial["years"].values())
    assert not re.search(r'"name": "[^"]+", "iso"', json.dumps(adversarial))


def test_somas_consistentes(adversarial):
    years = [y for y in adversarial["years"] if y != ALL]
    assert sum(adversarial["years"][y]["viewings"] for y in years) == adversarial["years"][ALL]["viewings"]
    for key in ("films", "rated", "rewatches"):
        for agg in adversarial["years"].values():
            assert agg[key] is None or agg[key] == 0 or agg[key] >= K, key
    assert adversarial["by_year"] == {y: adversarial["years"][y]["viewings"] for y in years}
    for agg in adversarial["years"].values():
        if None not in agg["months"]:
            assert sum(agg["months"]) == agg["viewings"]


def test_ano_pequeno_nao_vira_filtro_e_nao_sai_por_diferenca():
    rows = _adversarial_rows() + [_row("Solitario 2019", "2019-05-05"), _row("Outro 2019", "2019-06-06")]
    public = build_public_stats(_stats(rows), optin=())
    assert "2019" not in public["years"]
    assert "2019" not in public["by_year"]
    assert not any(iso.startswith("2019") for iso in public["heat"])
    # o "resto" (2019) entra no total; sozinho ele sairia por diferenca, entao outro ano e escondido junto
    shown = [y for y in public["years"] if y != ALL]
    assert sum(public["years"][y]["viewings"] for y in shown) != public["years"][ALL]["viewings"] - 2


def test_opt_in_libera_so_o_pedido():
    stats = _stats(_adversarial_rows())
    stats["ratings"]["nota_maxima"] = [{"name": "F001", "year": "1990"}]
    stats["tmdb"] = {"rating_vs_tmdb": {"compared": 50, "more_generous": [{"name": "F002"}], "harsher": []}}
    closed = build_public_stats(stats, optin=())
    assert closed["ratings"]["nota_maxima"] == [] and closed["tmdb"]["rating_vs_tmdb"]["more_generous"] == []
    opened = build_public_stats(stats, optin={"nota_maxima"})
    assert opened["ratings"]["nota_maxima"] and opened["tmdb"]["rating_vs_tmdb"]["more_generous"] == []
    assert opened["privacy"]["optin"] == ["nota_maxima"]


def test_veredictos_deterministicos_e_sem_titulos(adversarial):
    assert build_verdicts(adversarial) == build_verdicts(json.loads(json.dumps(adversarial)))
    assert adversarial["verdicts"] == build_verdicts(adversarial)
    assert all(not re.search(r"F\d{3}", v["text"]) for v in adversarial["verdicts"])


def test_mapa_publico_agrupa_paises_pequenos():
    entries = [CountryEntry("FRA", "France", 2, ("A", "B")), CountryEntry("ITA", "Italy", 1, ("C",)), CountryEntry("JPN", "Japan", 9, ("D",))]
    public = public_entries(entries)
    assert [(e.iso, e.count, e.small, e.titles) for e in public] == [("JPN", 9, False, ()), ("FRA", 1, True, ()), ("ITA", 1, True, ())]
    assert public_entries(entries, titles=True)[0].titles == ("D",)


# --- o site publico gerado -------------------------------------------------------------------------


@pytest.fixture(scope="module")
def public_site(tmp_path_factory) -> Path:
    return build_site(tmp_path_factory.mktemp("pub") / "site", posters=False, public=True)


def test_site_publico_passa_na_revisao_ampliada(public_site):
    assert check_public_dir(public_site) == []


def test_varredura_de_titulos_e_datas_em_todos_os_arquivos(public_site):
    """So os titulos previstos (pontas do ano, mais longo e mais curto), nunca ao lado de data."""
    stats = json.loads((public_site / "stats.json").read_text(encoding="utf-8"))
    allowed = {v[k]["name"] for v in stats["year_edges"].values() for k in ("first", "last")}
    allowed |= {stats["tmdb"]["runtime"][k]["name"] for k in ("longest", "shortest")}
    for path in public_site.rglob("*"):
        if path.suffix not in {".html", ".json", ".js", ".svg", ".xml", ".txt"}:
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        found = set(re.findall(r"Filme \d{3}", text))
        assert found <= allowed, f"{path.name}: {sorted(found - allowed)[:3]}"
        assert not re.search(r"Filme \d{3}[^<>\n]{0,40}\d{4}-\d{2}-\d{2}", text), path.name
    mapa = (public_site / "mapa_cinema.html").read_text(encoding="utf-8")
    assert '"t":[]' in mapa and not re.search(r'"t":\["', mapa)


def test_revisao_barra_site_publico_adulterado(public_site, tmp_path):
    """Se alguem reintroduzir dados exatos, a revisao barra antes do upload."""
    import shutil

    site = tmp_path / "adulterado"
    shutil.copytree(public_site, site)
    stats = json.loads((site / "stats.json").read_text(encoding="utf-8"))
    stats["heatmap"] = {"2024-01-01": 1}
    stats["years"]["all"]["months"][0] = 2
    stats["year_edges"]["2024"] = {"first": {"name": "X", "iso": "2024-01-01"}}
    (site / "stats.json").write_text(json.dumps(stats), encoding="utf-8")
    problems = check_public_dir(site)
    assert any("contagem exata em 'heatmap'" in p for p in problems)
    assert any("celula pequena (1-2) em 'years.all.months'" in p for p in problems)
    assert any("titulo com data" in p for p in problems)
