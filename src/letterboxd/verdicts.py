"""Veredictos em texto gerados por regra a partir dos numeros do stats.json.

Deterministicos (mesmo stats.json, mesmas frases) e conservadores: uma frase so sai quando o
numero que a sustenta tem amostra minima (`MIN_N`) e, quando ha intervalo de confianca, quando
o intervalo aponta para um lado. Leem so agregados que existem nas duas versoes do site, entao
servem tanto ao dashboard local quanto ao publico; no publico, rodam depois das regras de
divulgacao e nunca citam um numero suprimido. Tambem servem de resumo para leitor de tela.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

MIN_N = 10  # amostra minima para qualquer afirmacao
MIN_DIFF = 0.15  # diferenca de nota (estrelas) que vale comentar
MIN_TREND = 0.3  # mudanca da nota media entre o primeiro e o ultimo ano

MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]


def _num(value: float, digits: int = 1) -> str:
    text = f"{value:.{digits}f}"
    return text.replace(".", ",")


def _int(value: int) -> str:
    return f"{value:,}".replace(",", ".")


def _pct(value: float) -> str:
    return f"{round(value * 100)}%"


def _stars(value: float) -> str:
    return f"{_num(abs(value), 1)}★"


def _films(n: int) -> str:
    return f"{_int(n)} filme" if n == 1 else f"{_int(n)} filmes"


def _decade(label: str) -> str:
    return label[:-1] if label.endswith("s") else label


def _verdict(section: str, key: str, text: str) -> dict[str, str]:
    return {"section": section, "id": key, "text": text}


def _clean_by_year(s: Mapping[str, Any]) -> dict[str, int]:
    """Visualizacoes por ano sem os dias de importacao suspeita (como o dashboard mostra por padrao).
    No stats publico o `by_year` ja vem limpo."""
    by_year = {str(y): v for y, v in (s.get("by_year") or {}).items() if isinstance(v, int)}
    if s.get("public"):
        return by_year
    for day in s.get("bulk_days") or []:
        year = str(day.get("iso") or "")[:4]
        if year in by_year and isinstance(day.get("count"), int):
            by_year[year] -= day["count"]
    return {y: v for y, v in by_year.items() if v > 0}


def _pace(s: Mapping[str, Any]) -> dict[str, str] | None:
    by_year = _clean_by_year(s)
    if len(by_year) < 2:
        return None
    best = max(sorted(by_year), key=lambda y: by_year[y])
    others = [v for y, v in by_year.items() if y != best]
    if by_year[best] < MIN_N or not others:
        return None
    ratio = by_year[best] / (sum(others) / len(others))
    if ratio >= 1.5:
        text = f"{best} foi o ano mais intenso: {_int(by_year[best])} visualizações, {_num(ratio)}× a média dos outros anos."
    else:
        text = f"Ritmo estável: o ano mais cheio, {best}, teve {_int(by_year[best])} visualizações, perto da média dos outros anos."
    return _verdict("tempo", "ritmo", text)


def _rating_trend(s: Mapping[str, Any]) -> dict[str, str] | None:
    ratings = s.get("ratings") or {}
    per_year = ratings.get("media_por_ano") or {}
    counts = ratings.get("avaliacoes_por_ano") or {}
    years = [y for y in sorted(per_year) if isinstance(counts.get(y), int) and counts[y] >= MIN_N]
    if len(years) < 2:
        return None
    first, last = years[0], years[-1]
    delta = per_year[last] - per_year[first]
    if delta >= MIN_TREND:
        how = "mais generoso"
    elif delta <= -MIN_TREND:
        how = "mais exigente"
    else:
        return _verdict("notas", "tendencia", f"Suas notas andam estáveis: {_stars(per_year[first])} em {first} e {_stars(per_year[last])} em {last}.")
    return _verdict("notas", "tendencia", f"Você ficou {how}: a nota média foi de {_stars(per_year[first])} em {first} para {_stars(per_year[last])} em {last}.")


def _vs_public(s: Mapping[str, Any]) -> dict[str, str] | None:
    bias = (s.get("metrics") or {}).get("popularity_bias") or {}
    n, diff, lo, hi = bias.get("n"), bias.get("diff"), bias.get("lo"), bias.get("hi")
    if not isinstance(n, int) or n < MIN_N or diff is None or lo is None or hi is None:
        return None
    if lo > 0 and diff >= MIN_DIFF:
        text = f"Você dá em média {_stars(diff)} a mais que o público da TMDB ({_films(n)} comparados; IC 95%: +{_num(lo, 2)} a +{_num(hi, 2)})."
    elif hi < 0 and diff <= -MIN_DIFF:
        text = f"Você dá em média {_stars(diff)} a menos que o público da TMDB ({_films(n)} comparados; IC 95%: {_num(lo, 2)} a {_num(hi, 2)})."
    else:
        text = f"Suas notas ficam alinhadas com as do público da TMDB: a diferença média ({'+' if diff >= 0 else '−'}{_num(abs(diff), 2)}★ em {_films(n)}) não se distingue de zero."
    return _verdict("notas", "publico", text)


def _popularity(s: Mapping[str, Any]) -> dict[str, str] | None:
    bands = [b for b in ((s.get("metrics") or {}).get("popularity_bias") or {}).get("bands") or [] if isinstance(b.get("n"), int) and b["n"] >= MIN_N and b.get("diff") is not None]
    if len(bands) < 2:
        return None
    low, high = bands[0], bands[-1]
    gap = low["diff"] - high["diff"]
    if abs(gap) < 2 * MIN_DIFF:
        return _verdict("notas", "popularidade", "A popularidade do filme quase não muda a sua diferença em relação ao público.")
    side = "mais generoso" if gap > 0 else "mais exigente"
    return _verdict(
        "notas",
        "popularidade",
        f"Com filmes de {low['band']} você é {side} ({'+' if low['diff'] >= 0 else '−'}{_num(abs(low['diff']), 2)}★ contra o público) "
        f"do que com os de {high['band']} ({'+' if high['diff'] >= 0 else '−'}{_num(abs(high['diff']), 2)}★).",
    )


def _high_ratings(s: Mapping[str, Any]) -> dict[str, str] | None:
    hr = (s.get("metrics") or {}).get("high_ratings") or {}
    by_year = {y: v for y, v in (hr.get("by_year") or {}).items() if isinstance(v, Mapping) and v.get("n", 0) >= MIN_N}
    if not by_year:
        return None
    year = max(by_year)
    v = by_year[year]
    return _verdict(
        "notas",
        "notas_altas",
        f"Em {year}, {_pct(v['p'])} dos filmes avaliados levaram {_num(hr.get('threshold', 4), 0)}★ ou mais (IC 95%: {_pct(v['lo'])} a {_pct(v['hi'])}, {_films(v['n'])}).",
    )


def _lag(s: Mapping[str, Any]) -> dict[str, str] | None:
    lag = (s.get("metrics") or {}).get("logging_lag") or {}
    if not isinstance(lag.get("n"), int) or lag["n"] < MIN_N:
        return None
    return _verdict(
        "tempo",
        "registro",
        f"{_pct(lag['same_day'])} das visualizações foram registradas no mesmo dia e {_pct(lag['over_week'])} mais de uma semana depois.",
    )


def _terra(s: Mapping[str, Any]) -> dict[str, str] | None:
    terra = (s.get("metrics") or {}).get("terra_incognita")
    if not terra:
        return None
    missing = [_decade(d) for d in terra.get("missing") or []]
    start = _decade(terra["from"])
    if not missing:
        return _verdict("decadas", "terra_incognita", f"Nenhuma década vazia: há filmes de todas, dos anos {start} até hoje.")
    names = ", ".join(missing[:-1]) + (" e " if len(missing) > 1 else "") + missing[-1]
    return _verdict("decadas", "terra_incognita", f"Nenhum filme dos anos {names}: terra incógnita entre os anos {start} e hoje.")


def _runtime(s: Mapping[str, Any]) -> dict[str, str] | None:
    classes = {k: v for k, v in ((s.get("metrics") or {}).get("runtime_classes") or {}).items() if isinstance(v, int)}
    total = sum(classes.values())
    if total < MIN_N:
        return None
    label, count = max(classes.items(), key=lambda item: (item[1], item[0]))
    return _verdict("tmdb", "duracao", f"A faixa mais comum é {label}: {_pct(count / total)} dos {_films(total)} com duração conhecida.")


def _genre(s: Mapping[str, Any]) -> dict[str, str] | None:
    tmdb = s.get("tmdb") or {}
    genres = [g for g in tmdb.get("genres") or [] if not g.get("other")]
    matched = (tmdb.get("coverage") or {}).get("matched") or 0
    if not genres or matched < MIN_N:
        return None
    top = genres[0]
    return _verdict("tmdb", "genero", f"{top['name']} aparece em {_pct(top['count'] / matched)} dos {_films(matched)} com dados da TMDB.")


RULES = (_pace, _lag, _terra, _rating_trend, _vs_public, _popularity, _high_ratings, _genre, _runtime)


def build_verdicts(stats: Mapping[str, Any]) -> list[dict[str, str]]:
    """Frases na ordem das secoes do dashboard; cada regra devolve no maximo uma."""
    return [v for rule in RULES if (v := rule(stats)) is not None]
