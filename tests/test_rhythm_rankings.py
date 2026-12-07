"""Dados da terceira etapa: reassistidos por dia, primeiro/ultimo do ano, duplicatas e rankings por nota."""

import json

import pytest

from letterboxd.bayes import BAYES_M
from letterboxd.insights import MIN_RATED_FOR_BEST, FilmInfo, _best_people, rank_by_rating
from letterboxd.models import CacheEntry
from letterboxd.stats import gerar_stats

DIARY = """Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2023-01-03,Segundo do dia,2001,https://boxd.it/d2,4,,,2023-01-02
2023-01-02,Primeiro do dia,2000,https://boxd.it/d1,4,,,2023-01-02
2023-01-02,Primeiro do dia,2000,https://boxd.it/d1,4,,,2023-01-02
2023-02-01,Sem data assistida,1990,https://boxd.it/d0,3,,,
2023-06-10,Reassistido,1985,https://boxd.it/d3,5,Yes,,2023-06-10
2023-12-31,Ultimo,1999,https://boxd.it/d4,3,Yes,,2023-12-30
2024-03-01,So em 2024,2010,https://boxd.it/d5,4,,,2024-03-01
"""

WATCHED = """Date,Name,Year,Letterboxd URI
2023-01-02,Primeiro do dia,2000,https://boxd.it/w1
2023-01-02,Primeiro do dia,2000,https://boxd.it/w1
2023-01-03,Segundo do dia,2001,https://boxd.it/w2
2023-02-01,Sem data assistida,1990,https://boxd.it/w0
2023-06-10,Reassistido,1985,https://boxd.it/w3
2023-12-31,Ultimo,1999,https://boxd.it/w4
2024-03-01,So em 2024,2010,https://boxd.it/w5
"""


@pytest.fixture
def payload(workspace_tmp_path):
    watched = workspace_tmp_path / "watched.csv"
    diary = workspace_tmp_path / "diary.csv"
    watched.write_text(WATCHED, encoding="utf-8")
    diary.write_text(DIARY, encoding="utf-8")
    return gerar_stats(watched, workspace_tmp_path / "stats.json", diary_path=diary)


def test_linhas_duplicadas_contam_uma_vez(payload):
    assert payload.total == 6  # watched.csv com uma linha repetida
    assert payload.viewings == 5  # diario: duplicata fora e registro sem data assistida fora
    assert payload.heatmap["2023-01-02"] == 2


def test_registro_sem_data_assistida_nao_vira_visualizacao(payload):
    assert "2023-02-01" not in payload.heatmap  # nao usa o dia do registro no lugar
    assert payload.by_year == {"2023": 4, "2024": 1}


def test_reassistidos_por_dia(payload):
    assert payload.rewatches == 2
    assert payload.rewatch_days == {"2023-06-10": 1, "2023-12-30": 1}


def test_primeiro_e_ultimo_do_ano(payload):
    edges = payload.year_edges["2023"]
    # mesmo dia: vale a ordem de registro (coluna Date do diario), nao a ordem do CSV
    assert edges.first is not None and edges.first.name == "Primeiro do dia"
    assert edges.first.same_day == 1
    assert edges.last is not None and edges.last.name == "Ultimo"
    assert edges.last.iso == "2023-12-30"  # data assistida, nao a de registro
    assert payload.year_edges["2024"].first.name == "So em 2024"


def test_primeiro_do_ano_ignora_importacao_por_padrao(workspace_tmp_path):
    rows = ["Date,Name,Year,Letterboxd URI"]
    rows += [f"2023-01-05,Importado {i},2000,x{i}" for i in range(40)]
    rows += [f"2023-{m:02d}-15,Normal {m},2001,y{m}" for m in range(2, 13)]
    rows += [f"2024-02-02,So importacao {i},1990,z{i}" for i in range(40)]
    watched = workspace_tmp_path / "watched.csv"
    watched.write_text("\n".join(rows) + "\n", encoding="utf-8")
    payload = gerar_stats(watched, workspace_tmp_path / "stats.json")

    assert {day.iso for day in payload.bulk_days} >= {"2023-01-05", "2024-02-02"}
    edges = payload.year_edges["2023"]
    assert edges.first.name == "Normal 2"
    assert edges.first_with_bulk.name == "Importado 0"
    assert edges.first_with_bulk.same_day == 39
    so_importacao = payload.year_edges["2024"]
    assert so_importacao.first is None and so_importacao.last is None
    assert so_importacao.first_with_bulk.name == "So importacao 0"


def test_sem_diario_nao_ha_reassistidos_por_dia(watched_csv, workspace_tmp_path):
    payload = gerar_stats(watched_csv, workspace_tmp_path / "stats.json")
    assert payload.rewatches == 0
    assert payload.rewatch_days == {}
    assert payload.year_edges["2024"].last.name == "Alien"


def test_json_traz_os_novos_campos(payload, workspace_tmp_path):
    data = json.loads((workspace_tmp_path / "stats.json").read_text(encoding="utf-8"))
    assert data["rewatch_days"] == {"2023-06-10": 1, "2023-12-30": 1}
    assert data["year_edges"]["2023"]["first"]["name"] == "Primeiro do dia"


def test_nota_repetida_do_mesmo_filme_vale_a_mais_recente(watched_csv, workspace_tmp_path):
    ratings = workspace_tmp_path / "ratings.csv"
    ratings.write_text(
        "Date,Name,Year,Letterboxd URI,Rating\n"
        "2023-01-10,The Godfather,1972,x,3\n"
        "2024-01-10,The Godfather,1972,x,5\n"
        "2023-03-15,Akira,1988,y,4\n",
        encoding="utf-8",
    )
    payload = gerar_stats(watched_csv, workspace_tmp_path / "stats.json", ratings)
    assert payload.ratings is not None
    assert payload.ratings.total_avaliados == 2
    assert payload.ratings.media_geral == 4.5


def test_melhores_decadas_pela_media_bayesiana(workspace_tmp_path, watched_csv):
    ratings = workspace_tmp_path / "ratings.csv"
    linhas = ["Date,Name,Year,Letterboxd URI,Rating"]
    linhas += [f"2023-01-0{i},Setenta {i},197{i},a{i},4.5" for i in range(1, 9)]  # 8 notas 4.5
    linhas += ["2023-02-01,Noventa 1,1991,b1,5", "2023-02-02,Noventa 2,1992,b2,5"]  # 2 notas 5
    linhas += ["2023-03-01,Oitenta,1985,c1,5"]  # 1 nota: fica fora
    linhas += [f"2023-04-0{i},Sem ano {i},,d{i},1" for i in range(1, 5)]  # sem decada: so na media geral
    ratings.write_text("\n".join(linhas) + "\n", encoding="utf-8")
    payload = gerar_stats(watched_csv, workspace_tmp_path / "stats.json", ratings)
    assert payload.ratings is not None

    decadas = payload.ratings.melhores_decadas
    assert [d["name"] for d in decadas] == ["1970s", "1990s"]
    c = (8 * 4.5 + 2 * 5 + 5 + 4 * 1) / 15
    assert decadas[0]["bayes_rating"] == round((8 * 4.5 + BAYES_M * c) / (8 + BAYES_M), 2)
    assert decadas[1]["avg_rating"] == 5.0  # media simples maior, mas com so 2 notas
    assert decadas[1]["bayes_rating"] < decadas[0]["bayes_rating"]
    assert decadas[0]["rated"] == 8 and decadas[0]["count"] == 8


def _film(name, rating, directors):
    entry = CacheEntry(name=name, year="2000", countries="Brazil", directors=directors, details_version="2")
    return FilmInfo(name=name, year="2000", entry=entry, rating=rating)


def test_melhores_diretores_pela_media_bayesiana():
    films = [
        _film("a1", 5.0, "Uma Nota"),  # so 1 nota: fora
        _film("b1", 5.0, "Dois Cinco"),
        _film("b2", 5.0, "Dois Cinco"),
        _film("c1", 4.5, "Muitos"),
        _film("c2", 4.5, "Muitos"),
        _film("c3", 4.5, "Muitos"),
        _film("c4", 4.5, "Muitos"),
        _film("c5", 4.5, "Muitos"),
        _film("c6", 4.5, "Muitos"),
        _film("c7", 4.5, "Muitos"),
        _film("c8", 4.5, "Muitos"),
        _film("c9", None, "Muitos"),  # visto, sem nota: conta em count, nao em rated
    ]
    best = _best_people(films, "directors", 3.0)
    assert [p["name"] for p in best] == ["Muitos", "Dois Cinco"]  # 8 x 4.5 supera 2 x 5
    assert best[0]["count"] == 9 and best[0]["rated"] == 8
    assert best[0]["avg_rating"] == 4.5


def test_rank_by_rating_casos_limite():
    assert rank_by_rating({}, 3.5) == []
    assert rank_by_rating({"So uma": [5.0]}, 3.5) == []
    assert MIN_RATED_FOR_BEST == 2
    # notas iguais: empata na nota, desempata por mais notas e depois pelo nome
    ranking = rank_by_rating({"B": [4.0, 4.0], "A": [4.0, 4.0], "C": [4.0, 4.0, 4.0]}, 4.0)
    assert [r["name"] for r in ranking] == ["C", "A", "B"]
    # sem referencia valida: cai na media simples, sem NaN
    assert rank_by_rating({"X": [3.0, 5.0]}, None)[0]["bayes_rating"] == 4.0
