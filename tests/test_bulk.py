import json

from letterboxd.bulk import (
    BULK_DAY_LIMIT,
    REASON_IMPOSSIBLE_RUNTIME,
    REASON_OUTLIER,
    REASON_PLAUSIBLE_RUNTIME,
    REASON_WITHIN_PATTERN,
    detect_bulk_days,
    typical_day,
)
from letterboxd.stats import STATS_SCHEMA_VERSION, gerar_stats

# um mes de dias "normais" (1 a 2 filmes)
NORMAL_DAYS = {f"2023-03-{d:02d}": 1 + (d % 2) for d in range(1, 29)}


def _days(**extra: int) -> dict[str, int]:
    days = dict(NORMAL_DAYS)
    for key, count in extra.items():
        days[key.replace("_", "-").removeprefix("d")] = count
    return days


def test_limite_e_mais_de_oito_registros():
    report = detect_bulk_days(_days(d2023_07_01=8, d2023_07_02=9))
    assert [day.iso for day in report.candidates] == ["2023-07-02"]
    assert report.limit == BULK_DAY_LIMIT == 8


def test_dia_fora_do_padrao_vira_suspeito():
    report = detect_bulk_days(_days(d2023_07_23=40))
    day = report.candidates[0]
    assert day.suspected is True
    assert REASON_OUTLIER in day.reasons
    assert report.suspected_isos == {"2023-07-23"}
    assert report.excluded_records == 40


def test_quem_ve_muito_todo_dia_nao_tem_dia_cheio_marcado_automaticamente():
    # dias de 6 a 8 filmes sao o normal desta pessoa: um dia de 10 esta dentro do padrao
    heavy = {f"2023-05-{d:02d}": 6 + d % 3 for d in range(1, 29)}
    heavy["2023-06-01"] = 10
    report = detect_bulk_days(heavy)
    day = report.candidates[0]
    assert report.typical_day == 8
    assert report.outlier_threshold == 24
    assert day.suspected is False
    assert REASON_WITHIN_PATTERN in day.reasons


def test_duracao_plausivel_libera_maratona_de_curtas():
    days = _days(d2023_08_10=10)
    runtimes = {"2023-08-10": [20] * 10}  # 200 minutos no total
    day = detect_bulk_days(days, runtimes).candidates[0]
    assert day.suspected is False
    assert REASON_PLAUSIBLE_RUNTIME in day.reasons
    assert day.runtime_minutes == 200
    assert day.runtime_coverage == 1.0


def test_duracao_impossivel_confirma_mesmo_dentro_do_padrao():
    heavy = {f"2023-05-{d:02d}": 6 + d % 3 for d in range(1, 29)}
    heavy["2023-06-01"] = 12
    runtimes = {"2023-06-01": [130] * 10 + [None, None]}  # ~26h estimadas
    day = detect_bulk_days(heavy, runtimes).candidates[0]
    assert day.suspected is True
    assert day.reasons[0] == REASON_IMPOSSIBLE_RUNTIME
    assert REASON_WITHIN_PATTERN in day.reasons


def test_pouca_duracao_conhecida_nao_vira_evidencia():
    heavy = {f"2023-05-{d:02d}": 6 + d % 3 for d in range(1, 29)}
    heavy["2023-06-01"] = 12
    runtimes = {"2023-06-01": [900, None, None, None, None, None, None, None, None, None, None, None]}
    day = detect_bulk_days(heavy, runtimes).candidates[0]
    assert day.suspected is False
    assert day.runtime_coverage < 0.5


def test_dia_tipico_ignora_candidatos():
    assert typical_day([1, 1, 2, 30]) == 2
    assert typical_day([]) == 1


def _watched_with_import(tmp, extra_rows: list[str]) -> str:
    linhas = ["Date,Name,Year,Letterboxd URI"]
    linhas += [f"2023-03-{d:02d},Normal {d},2001,x" for d in range(1, 21)]
    linhas += extra_rows
    return "\n".join(linhas) + "\n"


def test_stats_preserva_dados_e_descreve_importacao(workspace_tmp_path):
    csv = workspace_tmp_path / "watched.csv"
    original = _watched_with_import(workspace_tmp_path, [f"2023-07-23,Importado {i},1990,x" for i in range(30)])
    csv.write_text(original, encoding="utf-8")
    out = workspace_tmp_path / "stats.json"

    payload = gerar_stats(csv, out)

    assert csv.read_text(encoding="utf-8") == original  # CSV intacto
    assert payload.heatmap["2023-07-23"] == 30  # dado bruto preservado, data inalterada
    assert payload.by_year == {"2023": 50}
    assert payload.total == 50
    assert [day.iso for day in payload.bulk_days] == ["2023-07-23"]

    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["schema_version"] == STATS_SCHEMA_VERSION
    detection = data["bulk_detection"]
    assert detection["limit"] == 8
    assert detection["excluded_days"] == 1
    assert detection["excluded_records"] == 30
    assert detection["candidates"][0]["suspected"] is True
    assert detection["candidates"][0]["date"] == "23 jul 2023"


def test_stats_usa_duracao_do_cache_para_liberar_dia_real(workspace_tmp_path):
    csv = workspace_tmp_path / "watched.csv"
    shorts = [f"2023-07-23,Curta {i},2020,x" for i in range(9)]
    csv.write_text(_watched_with_import(workspace_tmp_path, shorts), encoding="utf-8")
    cache = workspace_tmp_path / "tmdb_cache.csv"
    rows = ["Name,Year,Countries,FetchedAt,TmdbId,Genres,Directors,Cast,Runtime,Language,Poster,VoteAverage,DetailsVersion"]
    rows += [f"Curta {i},2020,France,,{i + 1},Animation,,,15,fr,,,2" for i in range(9)]
    cache.write_text("\n".join(rows) + "\n", encoding="utf-8")

    payload = gerar_stats(csv, workspace_tmp_path / "stats.json", cache_path=cache)

    detection = payload.bulk_detection
    assert detection is not None
    day = detection.candidates[0]
    assert day.iso == "2023-07-23"
    assert day.runtime_minutes == 135
    assert day.suspected is False
    assert payload.bulk_days == []


def test_diario_tambem_e_verificado(workspace_tmp_path):
    watched = workspace_tmp_path / "watched.csv"
    watched.write_text("Date,Name,Year\n2023-01-01,A,2000\n", encoding="utf-8")
    diary = workspace_tmp_path / "diary.csv"
    linhas = ["Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date"]
    linhas += [f"2023-02-{d:02d},Normal {d},2001,x,,,,2023-02-{d:02d}" for d in range(1, 21)]
    # importado depois, mas com Watched Date todo no mesmo dia
    linhas += [f"2024-01-05,Antigo {i},1980,x,,,,2023-06-01" for i in range(15)]
    diary.write_text("\n".join(linhas) + "\n", encoding="utf-8")

    payload = gerar_stats(watched, workspace_tmp_path / "stats.json", diary_path=diary)

    assert payload.date_source == "diary"
    assert payload.heatmap["2023-06-01"] == 15  # usa Watched Date, sem alterar
    assert [day.iso for day in payload.bulk_days] == ["2023-06-01"]
