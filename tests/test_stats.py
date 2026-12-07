import json

import pytest

from letterboxd.stats import STATS_SCHEMA_VERSION, StatsPayload, gerar_stats


def test_gerar_stats_basico(watched_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    payload = gerar_stats(watched_csv, out)
    assert isinstance(payload, StatsPayload)
    assert out.exists()
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["schema_version"] == STATS_SCHEMA_VERSION
    assert data["total"] == 5
    assert data["active_years"] == 2
    assert data["source_files"]["watched_csv"] == "watched.csv"
    assert data["source_files"]["ratings_included"] is False
    assert "by_year" in data
    assert "by_decade" in data
    assert "monthly" in data
    assert "heatmap" in data
    assert data["ratings"] is None



def test_gerar_stats_com_ratings(watched_csv, ratings_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    payload = gerar_stats(watched_csv, out, ratings_csv)
    data = json.loads(out.read_text(encoding="utf-8"))
    assert payload.ratings is not None
    assert data["source_files"]["ratings_csv"] == "ratings.csv"
    assert data["source_files"]["ratings_included"] is True
    assert data["ratings"] is not None
    assert data["ratings"]["total_avaliados"] == 4
    assert data["ratings"]["media_geral"] == round((5 + 4.5 + 5 + 3.5) / 4, 2)
    # quantas notas entram em cada media anual (exibida ao lado da media)
    assert sum(data["ratings"]["avaliacoes_por_ano"].values()) == 4
    assert data["ratings"]["avaliacoes_por_ano"].keys() == data["ratings"]["media_por_ano"].keys()



def test_heatmap_tem_datas_corretas(watched_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    gerar_stats(watched_csv, out)
    data = json.loads(out.read_text(encoding="utf-8"))
    assert "2023-01-10" in data["heatmap"]
    assert data["heatmap"]["2023-01-10"] == 1



def test_by_year_correto(watched_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    gerar_stats(watched_csv, out)
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["by_year"]["2023"] == 3
    assert data["by_year"]["2024"] == 2



def test_top_day_correto(watched_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    gerar_stats(watched_csv, out)
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["top_day"]["count"] == 1



def test_ratings_distribuicao(watched_csv, ratings_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    gerar_stats(watched_csv, out, ratings_csv)
    data = json.loads(out.read_text(encoding="utf-8"))
    dist = data["ratings"]["distribuicao"]
    assert dist["5.0"] == 2
    assert dist["4.5"] == 1
    assert dist["3.5"] == 1



def test_nota_maxima_lista(watched_csv, ratings_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    gerar_stats(watched_csv, out, ratings_csv)
    data = json.loads(out.read_text(encoding="utf-8"))
    nomes = [filme["name"] for filme in data["ratings"]["nota_maxima"]]
    assert "The Godfather" in nomes
    assert "Perfect Blue" in nomes
    assert "Akira" not in nomes


def test_diary_define_datas_reais_e_reassistidos(watched_csv, diary_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    payload = gerar_stats(watched_csv, out, diary_path=diary_csv)

    assert payload.date_source == "diary"
    assert payload.total == 5  # catalogo continua vindo do watched.csv
    assert payload.viewings == 5
    assert payload.rewatches == 1
    assert "2023-07-20" in payload.heatmap  # data real, nao a de registro (2023-07-23)
    assert "2023-07-23" not in payload.heatmap
    assert payload.by_year == {"2023": 3, "2024": 2}
    assert payload.source_files.diary_included is True


def test_sem_diary_usa_watched(watched_csv, workspace_tmp_path):
    payload = gerar_stats(watched_csv, workspace_tmp_path / "stats.json", diary_path=workspace_tmp_path / "nao.csv")
    assert payload.date_source == "watched"
    assert payload.rewatches == 0


def test_detecta_importacao_em_massa(workspace_tmp_path):
    csv = workspace_tmp_path / "watched.csv"
    linhas = ["Date,Name,Year"] + [f"2023-07-23,Filme {i},2000" for i in range(25)] + ["2023-08-01,Outro,2001"]
    csv.write_text("\n".join(linhas) + "\n", encoding="utf-8")

    payload = gerar_stats(csv, workspace_tmp_path / "stats.json")

    assert [day.iso for day in payload.bulk_days] == ["2023-07-23"]
    assert payload.bulk_days[0].count == 25


def test_decadas_ignoram_ano_vazio_ou_invalido(workspace_tmp_path):
    csv = workspace_tmp_path / "watched.csv"
    csv.write_text("Date,Name,Year\n2023-01-01,A,1999\n2023-01-02,B,\n2023-01-03,C,abc\n", encoding="utf-8")

    payload = gerar_stats(csv, workspace_tmp_path / "stats.json")

    assert payload.by_decade == {"1990s": 1}


def test_csv_sem_datas_validas_nao_quebra(workspace_tmp_path):
    csv = workspace_tmp_path / "watched.csv"
    csv.write_text("Date,Name,Year\n,A,1999\n", encoding="utf-8")

    payload = gerar_stats(csv, workspace_tmp_path / "stats.json")

    assert payload.total == 1
    assert payload.top_day.count == 0
    assert payload.heatmap == {}


def test_secao_tmdb_a_partir_do_cache(watched_csv, ratings_csv, detailed_cache_csv, workspace_tmp_path):
    out = workspace_tmp_path / "stats.json"
    payload = gerar_stats(watched_csv, out, ratings_csv, cache_path=detailed_cache_csv)
    tmdb = payload.tmdb
    assert tmdb is not None

    assert tmdb["coverage"] == {"matched": 4, "total": 5}  # Alien e um "nao encontrado"
    generos = {g["name"]: g for g in tmdb["genres"]}
    assert generos["Animação"]["count"] == 2
    assert generos["Ficção científica"]["count"] == 2
    assert generos["Animação"]["avg_rating"] == 4.75  # media simples preservada
    assert generos["Animação"]["rated"] == 2
    referencia = tmdb["rating_reference"]
    assert referencia["global_mean"] == round((5 + 4.5 + 5 + 3.5) / 4, 2)
    c, m = referencia["global_mean"], referencia["m"]
    assert generos["Animação"]["bayes_rating"] == pytest.approx((2 * 4.75 + m * c) / (2 + m), abs=0.01)
    assert [lang["name"] for lang in tmdb["languages"]] == ["Inglês", "Japonês"]
    assert tmdb["runtime"]["total_minutes"] == 175 + 124 + 81 + 155
    assert tmdb["runtime"]["longest"]["name"] == "The Godfather"
    assert tmdb["runtime"]["shortest"]["name"] == "Perfect Blue"
    assert {d["name"] for d in tmdb["directors"]} == {"Francis Ford Coppola", "Katsuhiro Otomo", "Satoshi Kon", "Denis Villeneuve"}
    assert tmdb["countries"][0] == {"name": "United States of America", "count": 2}

    comparacao = tmdb["rating_vs_tmdb"]
    assert comparacao["compared"] == 4
    assert comparacao["more_generous"][0]["name"] == "Perfect Blue"  # 5 vs 4.1
    assert comparacao["harsher"][0]["name"] == "Dune"  # 3.5 vs 3.9

    assert payload.ratings is not None
    posters = {f.name: f.poster for f in payload.ratings.nota_maxima}
    assert posters["The Godfather"].endswith("/god.jpg")
    assert json.loads(out.read_text(encoding="utf-8"))["source_files"]["tmdb_cache_included"] is True


def test_sem_cache_tmdb_e_none(watched_csv, workspace_tmp_path):
    payload = gerar_stats(watched_csv, workspace_tmp_path / "stats.json")
    assert payload.tmdb is None
