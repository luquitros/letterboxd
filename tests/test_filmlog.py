"""Registro por visualizacao (films) do stats.json: base dos filtros e graficos por filme."""

import json

from letterboxd.filmlog import build_film_log
from letterboxd.stats import STATS_SCHEMA_VERSION, gerar_stats

CACHE = """Name,Year,Countries,FetchedAt,TmdbId,Genres,Directors,Cast,Runtime,Language,Poster,VoteAverage,DetailsVersion,VoteCount
Akira,1988,Japan,,149,Animation|Science Fiction,Katsuhiro Otomo,Mitsuo Iwata,124,ja,/a.jpg,8.0,2,4000
Obscuro,2001,Brazil,,5,Drama,Alguem,Alguem,90,pt,,9.0,2,12
Antigo,1990,France,,6,Drama,Alguem,Alguem,90,fr,,7.0,2,
Sem Detalhes,2000,France
"""

WATCHED = """Date,Name,Year,Letterboxd URI
2023-03-15,Akira,1988,x
2023-05-01,Obscuro,2001,x
2023-05-02,Antigo,1990,x
2023-06-01,Sem Detalhes,2000,x
2023-06-02,Sem Nota,1999,x
"""

RATINGS = """Date,Name,Year,Letterboxd URI,Rating
2023-03-15,Akira,1988,x,4.5
2023-05-01,Obscuro,2001,x,5
2023-05-02,Antigo,1990,x,3
2023-06-01,Sem Detalhes,2000,x,2
"""

DIARY = """Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2023-03-16,Akira,1988,x,4.5,,,2023-03-15
2024-01-10,Akira,1988,x,4.5,Yes,,2024-01-09
2023-06-03,Sem Nota,1999,x,,,,2023-06-02
"""


def _files(tmp, *, diary=True, ratings=True, cache=True):
    paths = {"watched": tmp / "watched.csv"}
    paths["watched"].write_text(WATCHED, encoding="utf-8")
    kwargs = {}
    if ratings:
        (tmp / "ratings.csv").write_text(RATINGS, encoding="utf-8")
        kwargs["ratings_path"] = tmp / "ratings.csv"
    if diary:
        (tmp / "diary.csv").write_text(DIARY, encoding="utf-8")
        kwargs["diary_path"] = tmp / "diary.csv"
    if cache:
        (tmp / "cache.csv").write_text(CACHE, encoding="utf-8")
        kwargs["cache_path"] = tmp / "cache.csv"
    return paths["watched"], kwargs


def test_registro_traz_so_o_que_existe(workspace_tmp_path):
    watched, kwargs = _files(workspace_tmp_path, diary=False)
    payload = gerar_stats(watched, workspace_tmp_path / "stats.json", **kwargs)
    por_nome = {f["n"]: f for f in payload.films}

    assert len(payload.films) == 5
    assert por_nome["Akira"] == {
        "n": "Akira", "d": "2023-03-15", "y": "1988", "r": 4.5, "t": 4.0, "v": 4000,
        "g": ["Animação", "Ficção científica"], "m": 124, "l": "ja", "D": [0],
    }
    assert payload.film_meta.directors[0] == "Katsuhiro Otomo"
    assert payload.film_meta.languages["ja"] == "Japonês"
    assert "v" not in por_nome["Antigo"]  # cache antigo sem VoteCount: nao inventa votos
    assert por_nome["Antigo"]["t"] == 3.5
    assert por_nome["Obscuro"]["v"] == 12  # poucos votos: o corte de 50 e aplicado na exibicao
    assert set(por_nome["Sem Detalhes"]) == {"n", "d", "y", "r"}  # sem detalhes na TMDB: sem t, m, l, D nem g
    assert set(por_nome["Sem Nota"]) == {"n", "d", "y"}  # sem nota e sem cache: so o essencial
    assert all("w" not in f for f in payload.films)  # sem diario nao ha reassistidos


def test_sem_cache_nao_ha_dados_da_tmdb(workspace_tmp_path):
    watched, kwargs = _files(workspace_tmp_path, diary=False, cache=False)
    payload = gerar_stats(watched, workspace_tmp_path / "stats.json", **kwargs)
    assert all(not ({"t", "v", "g", "m", "l", "D"} & set(f)) for f in payload.films)
    assert payload.film_meta.directors == [] and payload.film_meta.languages == {}


def test_diretores_ficam_numa_tabela_sem_repetir_nomes(workspace_tmp_path):
    watched, kwargs = _files(workspace_tmp_path, diary=False)
    payload = gerar_stats(watched, workspace_tmp_path / "stats.json", **kwargs)
    diretores = payload.film_meta.directors
    assert len(diretores) == len(set(diretores))  # cada nome aparece uma vez na tabela
    # "Alguem" dirige Obscuro e Antigo: as duas linhas apontam para o mesmo indice
    indices = {f["n"]: f["D"] for f in payload.films if "D" in f}
    assert indices["Obscuro"] == indices["Antigo"]
    assert diretores[indices["Obscuro"][0]] == "Alguem"


def test_diario_define_datas_reassistidos_e_notas(workspace_tmp_path):
    watched, kwargs = _files(workspace_tmp_path)
    payload = gerar_stats(watched, workspace_tmp_path / "stats.json", **kwargs)
    akira = [f for f in payload.films if f["n"] == "Akira"]

    assert [f["d"] for f in akira] == ["2023-03-15", "2024-01-09"]  # data assistida, nao a de registro
    assert [f.get("w") for f in akira] == [None, 1]
    assert [f["d"] for f in payload.films] == sorted(f["d"] for f in payload.films)
    assert payload.viewings == len(payload.films)  # uma linha por visualizacao datada
    assert sum(f.get("w", 0) for f in payload.films) == payload.rewatches


def test_nota_do_diario_so_quando_nao_ha_ratings_csv(workspace_tmp_path):
    watched, kwargs = _files(workspace_tmp_path, ratings=False)
    payload = gerar_stats(watched, workspace_tmp_path / "stats.json", **kwargs)
    por_nome = {f["n"]: f for f in payload.films if "w" not in f}
    assert por_nome["Akira"]["r"] == 4.5  # vem do diario
    assert "r" not in por_nome["Sem Nota"]  # Rating vazio no diario: sem nota


def test_registro_vai_para_o_json_e_cabe_no_schema(workspace_tmp_path):
    watched, kwargs = _files(workspace_tmp_path)
    out = workspace_tmp_path / "stats.json"
    payload = gerar_stats(watched, out, **kwargs)
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["schema_version"] == STATS_SCHEMA_VERSION >= 6
    assert data["films"] == payload.films
    assert data["film_meta"] == payload.film_meta.to_dict()
    # contagem por dia do registro == heatmap: os filtros do site concordam com os dados brutos
    por_dia: dict[str, int] = {}
    for film in data["films"]:
        por_dia[film["d"]] = por_dia.get(film["d"], 0) + 1
    assert por_dia == data["heatmap"]


def test_timeline_vazia_gera_lista_vazia():
    import pandas as pd

    registros, meta = build_film_log(pd.DataFrame(columns=["Name", "Year", "Date"]), {}, {})
    assert registros == []
    assert meta.to_dict() == {"directors": [], "languages": {}}
