"""Metricas do item 12 e veredictos: valores conferidos a mao e limiares das regras."""

from __future__ import annotations

from datetime import date

from letterboxd.metrics import (
    build_coverage,
    logging_lag,
    mean_ci,
    popularity_bias,
    runtime_classes,
    terra_incognita,
)
from letterboxd.verdicts import build_verdicts


def _r(name, rating, tmdb, votes, *, iso="2024-01-01", runtime=100):
    return {"n": name, "y": "2000", "d": iso, "r": rating, "t": tmdb, "v": votes, "m": runtime}


def test_mean_ci_confere_com_calculo_manual():
    # media 1, desvio amostral 1, n 4: 1 +- 1,96 * 1 / 2
    ci = mean_ci([0.0, 1.0, 1.0, 2.0])
    assert ci is not None and ci["mean"] == 1.0
    assert (ci["lo"], ci["hi"]) == (round(1 - 1.959963984540054 * (2 / 3) ** 0.5 / 2, 3), round(1 + 1.959963984540054 * (2 / 3) ** 0.5 / 2, 3))
    assert mean_ci([1.0]) is None


def test_popularidade_por_faixa_e_filtro_de_votos():
    rows = [
        _r("pouco votado", 4.0, 3.0, 100),
        _r("medio", 3.0, 3.5, 1000),
        _r("popular", 3.0, 4.0, 10000),
        _r("popular", 3.0, 4.0, 10000, iso="2024-02-01"),  # reassistido: conta uma vez
        _r("quase sem votos", 5.0, 1.0, 10),  # abaixo do minimo da TMDB: fora
        _r("sem nota", None, 3.0, 9000),
    ]
    bias = popularity_bias(rows)
    assert bias is not None and bias["n"] == 3
    assert [b["n"] for b in bias["bands"]] == [1, 1, 1]
    assert [b["diff"] for b in bias["bands"]] == [1.0, -0.5, -1.0]
    assert bias["diff"] == round((1.0 - 0.5 - 1.0) / 3, 2)


def test_atraso_de_registro_descarta_negativos():
    lag = logging_lag([0, 0, 1, 3, 10, 45, -2])
    assert lag is not None
    assert (lag["n"], lag["invalid"], lag["median_days"]) == (6, 1, 2.0)
    assert lag["same_day"] == round(2 / 6, 4) and lag["over_week"] == round(2 / 6, 4)
    assert lag["classes"] == {"no mesmo dia": 2, "1 a 7 dias depois": 2, "8 a 30 dias depois": 1, "mais de 30 dias depois": 1}
    assert logging_lag([-1]) is None


def test_terra_incognita_ate_a_decada_atual():
    terra = terra_incognita({"1950s": 3, "1970s": 1, "1990s": 0}, today=date(2026, 12, 11))
    assert terra == {"from": "1950s", "to": "2020s", "decades": 8, "missing": ["1960s", "1980s", "1990s", "2000s", "2010s", "2020s"]}
    assert terra_incognita({}) is None


def test_duracao_em_faixas_nas_fronteiras():
    rows = [_r(f"f{i}", 3.0, 3.0, 100, runtime=m) for i, m in enumerate((89, 90, 119, 120, 150, 151))]
    assert runtime_classes(rows) == {"menos de 90 min": 1, "90 a 120 min": 2, "120 a 150 min": 1, "150 min ou mais": 2}


def test_cobertura_conta_so_filmes_unicos():
    rows = [_r("a", 3.0, 3.0, 100), _r("a", 3.0, 3.0, 100, iso="2024-03-01"), _r("b", None, None, None, runtime=None)]
    cov = build_coverage(rows, total_films=2, viewings=3, date_source="diary", tmdb_matched=1, rated=1, bulk_days=0, bulk_records=0, lag_known=3)
    assert (cov["runtime_known"], cov["tmdb_votes_known"]) == (1, 1)


def test_veredicto_de_comparacao_so_quando_o_intervalo_exclui_zero():
    near = {"tmdb": {"rating_vs_tmdb": {"compared": 40, "avg_diff": 0.2}}, "metrics": {"popularity_bias": {"n": 40, "diff": 0.2, "lo": -0.1, "hi": 0.5, "bands": []}}}
    far = {"tmdb": {"rating_vs_tmdb": {"compared": 40, "avg_diff": 0.6}}, "metrics": {"popularity_bias": {"n": 40, "diff": 0.6, "lo": 0.3, "hi": 0.9, "bands": []}}}
    text_near = " ".join(v["text"] for v in build_verdicts(near))
    text_far = " ".join(v["text"] for v in build_verdicts(far))
    assert "não se distingue de zero" in text_near
    assert "a mais que o público" in text_far and "IC 95%: +0,30 a +0,90" in text_far


def test_veredicto_de_ritmo_ignora_importacao_em_massa():
    stats = {"by_year": {"2023": 107, "2024": 89, "2025": 72}, "bulk_days": [{"iso": "2023-06-18", "count": 30}]}
    [pace] = [v for v in build_verdicts(stats) if v["id"] == "ritmo"]
    assert "2024" in pace["text"] and "89" in pace["text"]
