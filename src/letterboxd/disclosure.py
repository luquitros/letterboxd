"""Regras de divulgacao do site publico (controle de divulgacao estatistica).

O `stats.json` publico e montado por lista de permissao a partir do completo: so entra o que
esta escrito aqui, ja com as regras aplicadas. Nada da versao local muda.

O risco num site pessoal nao e identificar alguem, e sim **reconstruir o diario** (qual filme,
em que dia, com que nota). As regras:

1. **k minimo = 3** em toda celula publica. Uma contagem de 1 ou 2 some: em categorias
   (decadas, generos, idiomas, paises) vai para "Outros"; em series (meses, dias da semana,
   notas, faixas) vira `null` ("omitido"). Pessoas (diretores, atores) so com 3+ filmes e
   medias de grupo so com 3+ notas.
2. **Supressao complementar**: os totais sao publicos, entao uma unica celula escondida numa
   linha seria recalculada por subtracao. Quando uma linha (um ano) ou uma coluna (uma
   categoria ao longo dos anos, contra o total geral) tem exatamente uma celula escondida, a
   menor celula visivel tambem e escondida. Repete ate estabilizar.
3. **Heatmap por classes** (1-2, 3-5, 6+) em vez da contagem do dia. Risco residual aceito: a
   presenca por dia (em que dias houve filme) continua publica, e num mes com poucos dias a
   soma mensal pode fixar a contagem de um dia; nenhum dos dois diz *qual* filme.
4. **Destaques sem data**: primeiro e ultimo filme do ano so com titulo (e so em anos com 3+
   visualizacoes); dia recorde so com 3+ filmes.
5. **Opt-in** para o que liga titulo a nota ou o catalogo inteiro: `nota_maxima` (titulos com
   5 estrelas), `notas_vs_tmdb` (sua nota por titulo contra a TMDB) e `mapa_titulos` (titulos
   por pais no mapa). Desligados por padrao; ligue com LETTERBOXD_PUBLIC_OPTIN.

Os agregados por ano (`years`) levam o filtro de ano ao site publico sem enviar nenhuma linha
por visualizacao ao navegador.
"""

from __future__ import annotations

import logging
import os
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from datetime import date
from typing import Any

from .bayes import BAYES_M, bayesian_average, mean_or_none
from .metrics import (
    HIGH_RATING,
    LAG_CLASSES,
    RUNTIME_CLASSES,
    high_ratings,
    runtime_classes,
    unique_rows,
)
from .verdicts import build_verdicts

logger = logging.getLogger(__name__)

K = 3
OTHER = "Outros"
HEAT_CLASSES: tuple[tuple[str, int, int | None], ...] = (("1–2", 1, 2), ("3–5", 3, 5), ("6+", 6, None))
OPTIN_KEYS = frozenset({"nota_maxima", "notas_vs_tmdb", "mapa_titulos"})
OPTIN_ENV = "LETTERBOXD_PUBLIC_OPTIN"
RATING_STEPS = tuple(f"{i / 2:.1f}" for i in range(1, 11))  # "0.5" ... "5.0"
YEAR_MIN_VIEWINGS = 3  # anos com menos que isso nao viram filtro publico
TOP_CATEGORIES = 12
TOP_PEOPLE = 15
ALL = "all"
SCALARS = ("rewatches", "films", "rated", "cov_tmdb", "cov_runtime")


# --- opt-in -------------------------------------------------------------------------------


def parse_optin(text: str | None) -> frozenset[str]:
    """`"nota_maxima, mapa_titulos"` -> conjunto. Chave desconhecida e ignorada com aviso."""
    keys = {part.strip().lower() for part in (text or "").replace(";", ",").split(",") if part.strip()}
    unknown = keys - OPTIN_KEYS
    if unknown:
        logger.warning("Opt-in desconhecido ignorado: %s (validos: %s)", ", ".join(sorted(unknown)), ", ".join(sorted(OPTIN_KEYS)))
    return frozenset(keys & OPTIN_KEYS)


def optin_from_env() -> frozenset[str]:
    return parse_optin(os.environ.get(OPTIN_ENV))


# --- celulas pequenas -----------------------------------------------------------------------


def is_small(value: object, k: int = K) -> bool:
    return isinstance(value, int) and 0 < value < k


def heat_class(count: int) -> int:
    """Indice da classe do heatmap publico (1, 2 ou 3); 0 para dia sem filme."""
    for index, (_, low, high) in enumerate(HEAT_CLASSES, start=1):
        if count >= low and (high is None or count <= high):
            return index
    return 0


def suppress_table(
    rows: Mapping[str, Mapping[str, int]],
    *,
    total_row: str | None = ALL,
    k: int = K,
    complement_zero: bool = False,
    by_row: bool = True,
    secret_rows: Iterable[str] = (),
) -> dict[str, set[str]]:
    """
    Celulas a esconder em uma tabela {linha: {coluna: contagem}}.

    - primaria: 0 < valor < k;
    - por linha: com exatamente uma celula escondida (nao nula), esconde tambem a menor visivel
      (o total da linha e publico, ou "Outros" o revelaria). `complement_zero` deixa um zero ser
      o complemento (series, em que o zero aparece);
    - por coluna: as linhas que nao sao `total_row` somam ao total geral; se so uma delas esta
      escondida numa coluna visivel no total, esconde a menor visivel da coluna (ou o proprio
      total, se nao houver outra).

    `by_row=False` quando a soma da linha nao e publica nem ha "Outros" (pessoas).
    `secret_rows`: linhas que nunca sao publicadas mas entram na soma do total (ex.: anos sem
    filtro publico); contam como escondidas, porque saem por diferenca.
    """
    secret = set(secret_rows)
    hidden: dict[str, set[str]] = {
        row: {col for col, v in cells.items() if (v > 0 if row in secret else is_small(v, k))} for row, cells in rows.items()
    }
    parts = [row for row in rows if row != total_row]
    columns = sorted({col for cells in rows.values() for col in cells})

    def smallest(candidates: Iterable[tuple[str, str]]) -> tuple[str, str] | None:
        options = sorted(candidates, key=lambda rc: (rows[rc[0]].get(rc[1], 0), rc[0], rc[1]))
        return options[0] if options else None

    changed = True
    while changed:
        changed = False
        for row, cells in rows.items():
            if not by_row or row in secret:
                continue
            alone = [col for col in hidden[row] if cells.get(col, 0) > 0]
            if len(alone) != 1:
                continue
            pick = smallest((row, col) for col, v in cells.items() if col not in hidden[row] and (v > 0 or complement_zero))
            if pick:
                hidden[row].add(pick[1])
                changed = True
        if total_row is None or total_row not in rows or len(parts) < 2:
            continue
        for col in columns:
            if col in hidden[total_row] or rows[total_row].get(col, 0) <= 0:
                continue
            alone = [row for row in parts if col in hidden[row] and rows[row].get(col, 0) > 0]
            if len(alone) != 1:
                continue
            pick = smallest((row, col) for row in parts if row not in secret and col not in hidden[row] and rows[row].get(col, 0) > 0)
            if pick:
                hidden[pick[0]].add(col)
            else:
                hidden[total_row].add(col)
            changed = True
    return hidden


def categories(cells: Mapping[str, int], hidden: set[str], *, limit: int = TOP_CATEGORIES, extra: Mapping[str, Mapping[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Lista publica de uma categoria: visiveis em ordem e o resto (escondidos e cauda) em "Outros"."""
    visible = sorted(((name, n) for name, n in cells.items() if n > 0 and name not in hidden), key=lambda item: (-item[1], item[0]))
    shown = visible[:limit]
    rest = sum(n for name, n in cells.items() if n > 0 and name not in dict(shown))
    out = [{"name": name, "count": n, **((extra or {}).get(name) or {})} for name, n in shown]
    if rest:
        out.append({"name": OTHER, "count": rest, "other": True})
    return out


def series(cells: Mapping[str, int], hidden: set[str], keys: Sequence[str]) -> list[int | None]:
    return [None if key in hidden else int(cells.get(key, 0)) for key in keys]


# --- agregados por periodo --------------------------------------------------------------------


def _decade(year: object) -> str | None:
    text = str(year or "")[:4]
    if not text.isdigit() or not 1870 <= int(text) <= 2100:
        return None
    return f"{int(text) // 10 * 10}s"


def _day(iso: str) -> int:
    return date.fromisoformat(iso).toordinal()


def _run(sorted_days: Sequence[int], step: int) -> dict[str, Any] | None:
    if not sorted_days:
        return None
    best = (1, sorted_days[0], sorted_days[0])
    start = 0
    for i in range(1, len(sorted_days)):
        if sorted_days[i] - sorted_days[i - 1] != step:
            start = i
        length = i - start + 1
        if length > best[0]:
            best = (length, sorted_days[start], sorted_days[i])
    return {"length": best[0], "from": date.fromordinal(best[1]).isoformat(), "to": date.fromordinal(best[2]).isoformat()}


def rhythm(per_day: Mapping[str, int]) -> dict[str, Any]:
    """
    Mesmas regras de lib/timeline.js (sequencias de dias e semanas ISO, maior pausa), tudo
    derivavel da presenca por dia que o heatmap ja mostra. Sem "dias com 2+ filmes": somado as
    classes do heatmap, esse numero fixaria a contagem exata de dias da classe "1–2".
    """
    days = sorted(_day(iso) for iso, n in per_day.items() if n > 0)
    weeks = sorted({d - date.fromordinal(d).weekday() for d in days})
    gap: dict[str, Any] | None = None
    widest = -1
    for a, b in zip(days, days[1:], strict=False):
        if b - a - 1 > widest:
            widest = b - a - 1
            gap = {"days": widest, "from": date.fromordinal(a).isoformat(), "to": date.fromordinal(b).isoformat()}
    return {
        "active_days": len(days),
        "day_streak": _run(days, 1),
        "week_streak": _run(weeks, 7),
        "gap": gap,
    }


def _weekday(iso: str) -> str:
    return str((date.fromisoformat(iso).weekday() + 1) % 7)  # 0 = domingo, como o JS


def _period_cells(rows: Sequence[Mapping[str, Any]], directors: Sequence[str], languages: Mapping[str, str]) -> dict[str, dict[str, int]]:
    """Contagens brutas de um periodo (antes das regras), por dimensao."""
    unique = unique_rows(rows)
    cells: dict[str, Counter[str]] = defaultdict(Counter)
    cells["viewings"]["n"] = len(rows)
    cells["rewatches"]["n"] = sum(1 for r in rows if r.get("w") == 1)
    # totais escalares que tambem sao denominadores publicos (cobertura de cada secao)
    cells["films"]["n"] = len(unique)
    cells["rated"]["n"] = sum(1 for r in unique if isinstance(r.get("r"), int | float))
    cells["cov_tmdb"]["n"] = sum(1 for r in unique if r.get("g") or r.get("m") or r.get("l"))
    cells["cov_runtime"]["n"] = sum(1 for r in unique if isinstance(r.get("m"), int | float))
    for r in rows:
        iso = str(r["d"])
        cells["months"][str(int(iso[5:7]))] += 1
        cells["weekdays"][_weekday(iso)] += 1
    for r in unique:
        if decade := _decade(r.get("y")):
            cells["decades"][decade] += 1
        for genre in r.get("g") or []:
            cells["genres"][str(genre)] += 1
        if lang := r.get("l"):
            cells["languages"][languages.get(str(lang), str(lang))] += 1
        for index in r.get("D") or []:
            if isinstance(index, int) and 0 <= index < len(directors):
                cells["directors"][directors[index]] += 1
        rating = r.get("r")
        if isinstance(rating, int | float):
            cells["ratings"][f"{float(rating):.1f}"] += 1
    cells["runtime"] = Counter(runtime_classes(rows))
    return {key: dict(value) for key, value in cells.items()}


def _rating_extra(rows: Sequence[Mapping[str, Any]], field: str, directors: Sequence[str], global_mean: float | None) -> dict[str, dict[str, Any]]:
    """Medias por grupo (genero ou diretor) so com 3+ notas; menos que isso, sem media."""
    groups: dict[str, list[float]] = defaultdict(list)
    for r in unique_rows(rows):
        rating = r.get("r")
        if not isinstance(rating, int | float):
            continue
        names = r.get("g") or [] if field == "g" else [directors[i] for i in r.get("D") or [] if isinstance(i, int) and 0 <= i < len(directors)]
        for name in names:
            groups[str(name)].append(float(rating))
    out = {}
    for name, ratings in groups.items():
        if len(ratings) >= K:
            avg = mean_or_none(ratings)
            out[name] = {
                "rated": len(ratings),
                "avg_rating": round(avg, 2) if avg is not None else None,
                "bayes_rating": round(b, 2) if (b := bayesian_average(avg, len(ratings), global_mean, BAYES_M)) is not None else None,
            }
    return out


def build_years(
    rows: Sequence[Mapping[str, Any]],
    *,
    directors: Sequence[str],
    languages: Mapping[str, str],
    suspected: set[str],
    global_mean: float | None,
) -> dict[str, dict[str, Any]]:
    """Agregados publicos por ano e do historico ("all"), sem os dias de importacao suspeita."""
    clean = [r for r in rows if r.get("d") and r["d"] not in suspected]
    by_period: dict[str, list[Mapping[str, Any]]] = defaultdict(list)
    for r in clean:
        by_period[str(r["d"])[:4]].append(r)
    by_period[ALL] = clean

    # anos com poucas visualizacoes nao viram filtro (o bloco do ano revelaria o total)
    viewings = {p: {"n": len(rs)} for p, rs in by_period.items()}
    hidden_years = suppress_table(viewings, total_row=ALL)
    periods = [ALL] + sorted(p for p in by_period if p != ALL and "n" not in hidden_years[p] and len(by_period[p]) >= YEAR_MIN_VIEWINGS)

    raw = {p: _period_cells(by_period[p], directors, languages) for p in periods}
    # anos sem filtro continuam somados no "all": a coluna deles entra como uma linha agregada
    rest = [r for p, rs in by_period.items() if p != ALL and p not in periods for r in rs]
    if rest:
        raw["_resto"] = _period_cells(rest, directors, languages)

    dims_series = {"months": [str(m) for m in range(1, 13)], "weekdays": [str(d) for d in range(7)], "ratings": list(RATING_STEPS), "runtime": [label for label, _, _ in RUNTIME_CLASSES]}
    dims_categories = ("decades", "genres", "languages")
    hidden: dict[str, dict[str, set[str]]] = {}
    secret = ("_resto",) if rest else ()
    for dim in [*dims_series, *dims_categories, *SCALARS]:
        # series com todas as chaves: um zero visivel tambem serve de complemento
        keys = dims_series.get(dim)
        table = {p: ({k: raw[p].get(dim, {}).get(k, 0) for k in keys} if keys else raw[p].get(dim, {})) for p in raw}
        hidden[dim] = suppress_table(table, total_row=ALL, complement_zero=dim in dims_series, secret_rows=secret)
    # pessoas: so 3+ filmes, sem "Outros" e sem soma publica; a regra de coluna evita que o total
    # revele o ano escondido
    hidden["directors"] = suppress_table({p: raw[p].get("directors", {}) for p in raw}, total_row=ALL, by_row=False, secret_rows=secret)

    out: dict[str, dict[str, Any]] = {}
    for p in periods:
        rs = by_period[p]
        cells = raw[p]
        unique = unique_rows(rs)
        rated = [float(r["r"]) for r in unique if isinstance(r.get("r"), int | float)]

        def scalar(dim: str, cells: Mapping[str, Mapping[str, int]] = cells, period: str = p) -> int | None:
            return None if "n" in hidden[dim][period] else int(cells.get(dim, {}).get("n", 0))

        per_day = Counter(str(r["d"]) for r in rs)
        top_iso, top_count = max(per_day.items(), key=lambda item: (item[1], item[0])) if per_day else ("", 0)
        hr = high_ratings(rs, HIGH_RATING)
        genre_extra = _rating_extra(rs, "g", directors, global_mean)
        director_extra = _rating_extra(rs, "D", directors, global_mean)
        people = sorted(
            ((name, n) for name, n in cells.get("directors", {}).items() if n >= K and name not in hidden["directors"][p]),
            key=lambda item: (-item[1], item[0]),
        )[:TOP_PEOPLE]
        out[p] = {
            "viewings": len(rs),
            "films": scalar("films"),
            "rated": scalar("rated"),
            "avg_rating": round(sum(rated) / len(rated), 2) if len(rated) >= K and scalar("rated") is not None else None,
            "rewatches": scalar("rewatches"),
            "months": series(cells.get("months", {}), hidden["months"][p], dims_series["months"]),
            "weekdays": series(cells.get("weekdays", {}), hidden["weekdays"][p], dims_series["weekdays"]),
            "ratings": series(cells.get("ratings", {}), hidden["ratings"][p], dims_series["ratings"]),
            "runtime": series(cells.get("runtime", {}), hidden["runtime"][p], dims_series["runtime"]),
            "decades": categories(cells.get("decades", {}), hidden["decades"][p], limit=20),
            "genres": categories(cells.get("genres", {}), hidden["genres"][p], extra=genre_extra),
            "languages": categories(cells.get("languages", {}), hidden["languages"][p]),
            "directors": [{"name": name, "count": n, **director_extra.get(name, {})} for name, n in people],
            # o n das notas altas e o total de notas do ano: some junto com ele
            "high_ratings": hr if hr and hr["n"] >= K and scalar("rated") is not None else None,
            "rhythm": rhythm(per_day),
            "top_day": {"iso": top_iso, "count": top_count} if top_count >= K else None,
            "coverage": {
                "viewings": len(rs),
                "films": scalar("films"),
                "rated": scalar("rated"),
                "tmdb": scalar("cov_tmdb"),
                "runtime": scalar("cov_runtime"),
            },
        }
    return out


# --- stats.json publico ---------------------------------------------------------------------------


def _people(items: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for item in items:
        if not isinstance(item.get("count"), int) or item["count"] < K:
            continue
        entry = {"name": item["name"], "count": item["count"]}
        if isinstance(item.get("rated"), int) and item["rated"] >= K:
            entry.update({key: item.get(key) for key in ("avg_rating", "bayes_rating", "rated")})
        out.append(entry)
    return out


def _best(items: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    return [dict(item) for item in items if isinstance(item.get("rated"), int) and item["rated"] >= K and (item.get("count") or K) >= K]


def _category_list(items: Iterable[Mapping[str, Any]], *, keep: Sequence[str] = ()) -> list[dict[str, Any]]:
    """Lista ja agregada do stats completo: abaixo de k vai para "Outros" (sem complemento: o total
    de uma lista multirrotulo nao e publicado)."""
    items = list(items)
    out, rest = [], 0
    for item in items:
        count = item.get("count")
        if not isinstance(count, int) or count <= 0:
            continue
        if count < K:
            rest += count
            continue
        entry = {"name": item["name"], "count": count}
        for key in keep:
            if key in item:
                entry[key] = item[key]
        if isinstance(item.get("rated"), int) and item["rated"] < K:
            for key in ("avg_rating", "bayes_rating"):
                entry[key] = None
        out.append(entry)
    if rest:
        out.append({"name": OTHER, "count": rest, "other": True})
    return out


def _public_series(cells: Mapping[str, int], *, keys: Sequence[str] | None = None) -> dict[str, int | None]:
    keys = list(keys) if keys is not None else sorted(cells)
    hidden = suppress_table({ALL: {k: int(cells.get(k, 0)) for k in keys}}, total_row=None, complement_zero=True)[ALL]
    return {k: (None if k in hidden else int(cells.get(k, 0))) for k in keys}


def _ratings(ratings: Mapping[str, Any] | None, optin: frozenset[str]) -> dict[str, Any] | None:
    if not ratings:
        return None
    counts = {str(y): int(n) for y, n in (ratings.get("avaliacoes_por_ano") or {}).items()}
    dist = {f"{float(k):.1f}": int(v) for k, v in (ratings.get("distribuicao") or {}).items()}
    return {
        "total_avaliados": ratings.get("total_avaliados"),
        "media_geral": ratings.get("media_geral"),
        "distribuicao": _public_series(dist, keys=RATING_STEPS),
        "media_por_ano": {y: v for y, v in (ratings.get("media_por_ano") or {}).items() if counts.get(str(y), 0) >= K},
        "avaliacoes_por_ano": _public_series(counts),
        "nota_maxima": list(ratings.get("nota_maxima") or []) if "nota_maxima" in optin else [],
        "melhores_decadas": _best(ratings.get("melhores_decadas") or []),
    }


def _tmdb(tmdb: Mapping[str, Any] | None, optin: frozenset[str]) -> dict[str, Any] | None:
    if not tmdb:
        return None
    vs = tmdb.get("rating_vs_tmdb")
    public_vs = None
    if vs:
        public_vs = {key: vs.get(key) for key in ("compared", "avg_diff", "your_avg", "tmdb_avg", "min_votes", "skipped_low_votes")}
        lists = "notas_vs_tmdb" in optin
        public_vs["more_generous"] = list(vs.get("more_generous") or []) if lists else []
        public_vs["harsher"] = list(vs.get("harsher") or []) if lists else []
    runtime = tmdb.get("runtime")
    return {
        "coverage": tmdb.get("coverage"),
        "rating_reference": tmdb.get("rating_reference"),
        "genres": _category_list(tmdb.get("genres") or [], keep=("share", "avg_rating", "bayes_rating", "rated")),
        "directors": _people(tmdb.get("directors") or []),
        "actors": _people(tmdb.get("actors") or []),
        "best_directors": _best(tmdb.get("best_directors") or []),
        "best_actors": _best(tmdb.get("best_actors") or []),
        "languages": _category_list(tmdb.get("languages") or [], keep=("code",)),
        "countries": _category_list(tmdb.get("countries") or []),
        # duracao: agregados e os dois extremos (dado publico da TMDB, sem data nem nota)
        "runtime": dict(runtime) if runtime else None,
        "rating_vs_tmdb": public_vs,
    }


def _metrics(metrics: Mapping[str, Any] | None, years: Mapping[str, Any]) -> dict[str, Any]:
    metrics = metrics or {}
    bias = metrics.get("popularity_bias")
    if bias:
        bands = []
        for band in bias.get("bands") or []:
            ok = isinstance(band.get("n"), int) and band["n"] >= K
            bands.append({**band, **({} if ok else {"n": None, "your_avg": None, "tmdb_avg": None, "diff": None, "lo": None, "hi": None})})
        bias = {**bias, "bands": bands}
    lag = metrics.get("logging_lag")
    if lag:
        lag = {**lag, "classes": _public_series(lag.get("classes") or {}, keys=[label for label, _, _ in LAG_CLASSES])}
    hr = metrics.get("high_ratings") or {}
    by_year = {y: v for y, v in (hr.get("by_year") or {}).items() if isinstance(v, Mapping) and v.get("n", 0) >= K and y in years}
    return {
        "popularity_bias": bias,
        "logging_lag": lag,
        "terra_incognita": metrics.get("terra_incognita"),
        "high_ratings": {"threshold": hr.get("threshold", HIGH_RATING), "overall": hr.get("overall"), "by_year": by_year},
        "runtime_classes": _public_series(metrics.get("runtime_classes") or {}, keys=[label for label, _, _ in RUNTIME_CLASSES]),
    }


def _year_edges(edges: Mapping[str, Any], years: Mapping[str, Any]) -> dict[str, Any]:
    """So titulo e ano de lancamento, so em anos que viraram filtro publico, sem as importacoes."""
    out = {}
    for year, value in edges.items():
        if year not in years:
            continue
        first, last = value.get("first"), value.get("last")
        if first and last:
            out[year] = {"first": {"name": first["name"], "year": first.get("year", "")}, "last": {"name": last["name"], "year": last.get("year", "")}}
    return out


def build_public_stats(stats: Mapping[str, Any], optin: Iterable[str] = ()) -> dict[str, Any]:
    """O stats.json publico, por lista de permissao. Nao altera `stats`."""
    optin = frozenset(optin) & OPTIN_KEYS
    rows: list[Mapping[str, Any]] = list(stats.get("films") or [])
    meta = stats.get("film_meta") or {}
    bulk = stats.get("bulk_detection") or {}
    suspected = {d["iso"] for d in bulk.get("candidates") or [] if d.get("suspected")}
    global_mean = ((stats.get("tmdb") or {}).get("rating_reference") or {}).get("global_mean")
    if global_mean is None:
        global_mean = (stats.get("ratings") or {}).get("media_geral")
    years = build_years(rows, directors=list(meta.get("directors") or []), languages=dict(meta.get("languages") or {}), suspected=suspected, global_mean=global_mean)

    heatmap: Mapping[str, int] = stats.get("heatmap") or {}
    top_day = stats.get("top_day") or {}
    rewatches = stats.get("rewatches") or 0

    public: dict[str, Any] = {
        "schema_version": stats.get("schema_version"),
        "gerado_em": stats.get("gerado_em"),
        "public": True,
        "privacy": {
            "k": K,
            "optin": sorted(optin),
            "heat_classes": [{"label": label, "min": low, "max": high} for label, low, high in HEAT_CLASSES],
        },
        "total": stats.get("total"),
        "active_years": stats.get("active_years"),
        "avg_per_year": stats.get("avg_per_year"),
        "date_source": stats.get("date_source"),
        "viewings": stats.get("viewings"),
        "rewatches": rewatches if not is_small(rewatches) else None,
        "top_day": dict(top_day) if isinstance(top_day.get("count"), int) and top_day["count"] >= K else None,
        # anos so dos agregados limpos: com as importacoes (publicas) somadas, o ano pequeno sairia por diferenca
        "by_year": {y: years[y]["viewings"] for y in years if y != ALL},
        "by_decade": {item["name"]: item["count"] for item in years[ALL]["decades"] if not item.get("other")} if ALL in years else {},
        # so os anos que viraram filtro publico: num ano escondido, a presenca por dia ja daria o total aproximado
        "heat": {iso: heat_class(n) for iso, n in sorted(heatmap.items()) if n > 0 and iso[:4] in years},
        "bulk_days": list(stats.get("bulk_days") or []),
        "bulk_detection": {**bulk, "candidates": [c for c in bulk.get("candidates") or [] if isinstance(c.get("count"), int) and c["count"] >= K]} if bulk else None,
        "source_files": stats.get("source_files"),
        "year_edges": _year_edges(stats.get("year_edges") or {}, years),
        "ratings": _ratings(stats.get("ratings"), optin),
        "tmdb": _tmdb(stats.get("tmdb"), optin),
        "metrics": _metrics(stats.get("metrics"), years),
        "coverage": stats.get("coverage") or {},
        "years": years,
    }
    public["verdicts"] = build_verdicts(public)
    return public


def heat_label(index: int) -> str:
    return HEAT_CLASSES[index - 1][0] if 1 <= index <= len(HEAT_CLASSES) else "0"

