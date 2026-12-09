from unittest.mock import patch

import pytest
import requests

from letterboxd.tmdb import TMDBTemporaryError, _escolher_resultado, _get, buscar_detalhes, buscar_paises, buscar_por_id


def test_escolher_resultado_ano_correto():
    resultados = [
        {"id": 1, "release_date": "1972-03-24"},
        {"id": 2, "release_date": "2001-05-10"},
    ]
    assert _escolher_resultado(resultados, "The Godfather", "1972") == 1


def test_escolher_resultado_tolerancia_um_ano():
    resultados = [{"id": 1, "release_date": "1973-01-01"}]
    assert _escolher_resultado(resultados, "Filme X", "1972") == 1


def test_escolher_resultado_ano_incompativel_nao_adivinha():
    # antes caia no primeiro resultado (filme errado no cache); agora e "nao encontrado"
    resultados = [
        {"id": 99, "release_date": "2010-01-01"},
        {"id": 2, "release_date": "2015-01-01"},
    ]
    assert _escolher_resultado(resultados, "Filme Y", "1972") is None


def test_escolher_resultado_prefere_ano_exato_a_vizinho():
    resultados = [
        {"id": 7, "release_date": "1973-01-01"},  # mais relevante, mas um ano de diferenca
        {"id": 8, "release_date": "1972-06-01"},
    ]
    assert _escolher_resultado(resultados, "Solaris", "1972") == 8


def test_escolher_resultado_lista_vazia():
    assert _escolher_resultado([], "Nada", "2000") is None


def test_escolher_resultado_sem_ano():
    resultados = [{"id": 42, "release_date": "2000-01-01"}]
    assert _escolher_resultado(resultados, "Qualquer", "") == 42


def test_escolher_resultado_sem_release_date():
    resultados = [
        {"id": 1, "release_date": ""},
        {"id": 2, "release_date": "1988-07-16"},
    ]
    assert _escolher_resultado(resultados, "Akira", "1988") == 2


@patch("letterboxd.tmdb._get")
def test_buscar_paises_retorna_lista_de_paises(mock_get):
    mock_get.side_effect = [
        {"results": [{"id": 10, "release_date": "1999-10-15"}]},
        {"production_countries": [{"name": "United States of America"}]},
    ]
    assert buscar_paises("Fight Club", "1999", "fake-key") == ["United States of America"]


@patch("letterboxd.tmdb.time.sleep")
@patch("letterboxd.tmdb.requests.get")
def test_get_lanca_erro_temporario_apos_retries(mock_get, mock_sleep):
    mock_get.side_effect = requests.exceptions.Timeout("timeout")

    with pytest.raises(TMDBTemporaryError):
        _get("https://example.com", {})

    assert mock_get.call_count == 3
    assert mock_sleep.call_count == 2


@patch("letterboxd.tmdb._get")
def test_buscar_detalhes_extrai_creditos_e_metadados(mock_get):
    mock_get.side_effect = [
        {"results": [{"id": 149, "release_date": "1988-07-16"}]},
        {
            "production_countries": [{"name": "Japan"}],
            "genres": [{"name": "Animation"}, {"name": "Science Fiction"}],
            "runtime": 124,
            "original_language": "ja",
            "poster_path": "/akira.jpg",
            "vote_average": 7.95,
            "vote_count": 4000,
            "credits": {
                "crew": [
                    {"job": "Director", "name": "Katsuhiro Otomo"},
                    {"job": "Director", "name": "Katsuhiro Otomo"},
                    {"job": "Producer", "name": "Outra Pessoa"},
                ],
                "cast": [{"name": f"Ator {i}", "order": 6 - i} for i in range(7)],
            },
        },
    ]

    detalhes = buscar_detalhes("Akira", "1988", "fake-key")

    assert detalhes is not None
    assert detalhes.tmdb_id == 149
    assert detalhes.directors == ["Katsuhiro Otomo"]
    assert detalhes.genres == ["Animation", "Science Fiction"]
    assert detalhes.cast == ["Ator 6", "Ator 5", "Ator 4", "Ator 3", "Ator 2"]
    assert detalhes.runtime == 124
    assert detalhes.vote_average == 7.95
    assert detalhes.vote_count == 4000
    assert mock_get.call_args_list[1].args[1]["append_to_response"] == "credits"


@patch("letterboxd.tmdb._get")
def test_buscar_detalhes_sem_resultado(mock_get):
    mock_get.return_value = {"results": []}
    assert buscar_detalhes("Inexistente", "2000", "fake-key") is None


@patch("letterboxd.tmdb._get")
def test_buscar_detalhes_ignora_nota_sem_votos(mock_get):
    mock_get.side_effect = [{"results": [{"id": 1}]}, {"vote_average": 0, "vote_count": 0, "runtime": 0}]
    detalhes = buscar_detalhes("X", "", "k")
    assert detalhes is not None
    assert detalhes.vote_average is None
    assert detalhes.runtime is None


@patch("letterboxd.tmdb._get")
def test_buscar_por_id_faz_uma_chamada_sem_busca(mock_get):
    mock_get.return_value = {"production_countries": [{"name": "Japan"}], "credits": {}}
    details = buscar_por_id("976893", "k")
    assert details is not None and details.tmdb_id == 976893 and details.countries == ["Japan"]
    assert mock_get.call_count == 1
    assert "/movie/976893" in mock_get.call_args.args[0]
    assert buscar_por_id(0, "k") is None
