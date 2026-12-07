import math

import pytest

from letterboxd.bayes import BAYES_M, bayesian_average, bayesian_from_ratings, mean_or_none
from letterboxd.insights import MIN_TMDB_VOTES, FilmInfo, _genres, _ranked_people, _rating_vs_tmdb, rating_fields
from letterboxd.models import CacheEntry

C = 3.5  # media geral de referencia nos testes


def test_m_fica_entre_3_e_5():
    assert 3 <= BAYES_M <= 5


def test_formula_confere_com_a_definicao():
    v, r, m = 3, 4.5, 4.0
    esperado = (v / (v + m)) * r + (m / (v + m)) * C
    assert bayesian_average(r, v, C, m) == pytest.approx(esperado)


def test_amostra_pequena_puxa_para_a_media_geral():
    # um unico 5 nao deve valer como 5: fica bem mais perto de C
    w = bayesian_average(5.0, 1, C)
    assert w == pytest.approx((1 * 5.0 + BAYES_M * C) / (1 + BAYES_M))
    assert C < w < 4.0


def test_amostra_grande_fica_perto_da_media_do_grupo():
    w = bayesian_average(4.6, 200, C)
    assert w == pytest.approx((200 * 4.6 + BAYES_M * C) / (200 + BAYES_M))
    assert abs(w - 4.6) < 0.03


def test_amostra_grande_supera_amostra_pequena_com_media_maior():
    # 20 notas com media 4.4 devem ficar a frente de 1 nota 5.0
    assert bayesian_average(4.4, 20, C) > bayesian_average(5.0, 1, C)


def test_amostra_vazia_nao_divide_por_zero():
    assert bayesian_average(None, 0, C) == C
    assert bayesian_from_ratings([], C) == C
    assert bayesian_from_ratings([], None) is None
    assert mean_or_none([]) is None


def test_notas_iguais_ao_c_nao_mudam_e_notas_iguais_entre_si_ficam_entre_r_e_c():
    assert bayesian_from_ratings([3.5, 3.5, 3.5], C) == pytest.approx(C)
    w = bayesian_from_ratings([4.0] * 6, C)
    assert w == pytest.approx((6 * 4.0 + BAYES_M * C) / (6 + BAYES_M))
    assert C < w < 4.0


def test_todas_as_notas_iguais_tornam_c_igual_a_r():
    # usuario que so da 4: C = 4 e qualquer grupo fica em 4, sem importar o tamanho
    for n in (1, 5, 100):
        assert bayesian_from_ratings([4.0] * n, 4.0) == pytest.approx(4.0)


@pytest.mark.parametrize(
    ("group_mean", "count", "global_mean", "m", "esperado"),
    [
        (4.0, 0, C, BAYES_M, C),  # contagem zero
        (4.0, -2, C, BAYES_M, C),  # contagem negativa
        (float("nan"), 3, C, BAYES_M, C),  # media do grupo invalida
        (4.0, 3, None, BAYES_M, 4.0),  # sem referencia: media simples
        (4.0, 3, float("inf"), BAYES_M, 4.0),  # referencia invalida
        (4.0, 3, C, 0.0, 4.0),  # m = 0: sem regularizacao
        (4.0, 3, C, -1.0, 4.0),  # m negativo
        (4.0, 3, C, float("nan"), 4.0),  # m invalido
        (None, 0, None, BAYES_M, None),  # nada valido
    ],
)
def test_entradas_invalidas_nunca_geram_nan(group_mean, count, global_mean, m, esperado):
    resultado = bayesian_average(group_mean, count, global_mean, m)
    if esperado is None:
        assert resultado is None
    else:
        assert resultado == pytest.approx(esperado)
        assert math.isfinite(resultado)


def test_from_ratings_ignora_valores_invalidos():
    assert bayesian_from_ratings([5.0, float("nan"), float("inf")], C) == pytest.approx(bayesian_average(5.0, 1, C))


def test_rating_fields_preserva_media_simples_e_conta_notas():
    campos = rating_fields([5.0, 4.0], C)
    assert campos["avg_rating"] == 4.5
    assert campos["rated"] == 2
    assert campos["bayes_rating"] == round((2 * 4.5 + BAYES_M * C) / (2 + BAYES_M), 2)
    assert rating_fields([], C) == {"avg_rating": None, "bayes_rating": None, "rated": 0}


def _film(name, rating, *, directors="", genres="", vote="", votes=""):
    entry = CacheEntry(
        name=name, year="2000", countries="Brazil", directors=directors, genres=genres, vote_average=vote, vote_count=votes
    )
    return FilmInfo(name=name, year="2000", entry=entry, rating=rating)


def test_ranking_de_diretores_desempata_pela_media_bayesiana():
    films = [
        # A: 2 filmes, um so avaliado com 5 -> media simples 5, bayesiana perto de C
        _film("a1", 5.0, directors="A"),
        _film("a2", None, directors="A"),
        # B: 2 filmes avaliados com 4.5 -> media simples menor, mas com mais notas
        _film("b1", 4.5, directors="B"),
        _film("b2", 4.5, directors="B"),
    ]
    ranking = _ranked_people(films, "directors", 10, C)
    assert [p["name"] for p in ranking] == ["B", "A"]
    a = ranking[1]
    assert a["count"] == 2  # filmes vistos continuam contando
    assert a["rated"] == 1  # mas so um tem nota
    assert a["avg_rating"] == 5.0  # media simples preservada
    assert a["bayes_rating"] < ranking[0]["bayes_rating"]


def test_ranking_sem_notas_fica_no_fim_do_empate():
    films = [_film("x", None, directors="Sem Nota"), _film("y", 2.0, directors="Com Nota")]
    ranking = _ranked_people(films, "directors", 10, C)
    assert [p["name"] for p in ranking] == ["Com Nota", "Sem Nota"]
    assert ranking[1]["bayes_rating"] is None and ranking[1]["rated"] == 0


def test_generos_trazem_media_bayesiana_e_quantidade():
    films = [_film("a", 5.0, genres="Drama"), _film("b", 3.0, genres="Drama"), _film("c", None, genres="Drama")]
    drama = _genres(films, C)[0]
    assert drama["count"] == 3
    assert drama["rated"] == 2
    assert drama["avg_rating"] == 4.0
    assert drama["bayes_rating"] == round((2 * 4.0 + BAYES_M * C) / (2 + BAYES_M), 2)


def test_notas_individuais_nao_sao_alteradas():
    films = [_film("a", 5.0, directors="A")]
    _ranked_people(films, "directors", 10, C)
    assert films[0].rating == 5.0


def test_comparacao_tmdb_ignora_filmes_com_poucos_votos():
    films = [
        _film("popular", 5.0, vote="8.0", votes="1200"),
        _film("limite", 4.0, vote="6.0", votes=str(MIN_TMDB_VOTES)),  # 50 votos entra
        _film("obscuro", 1.0, vote="9.0", votes=str(MIN_TMDB_VOTES - 1)),  # 49 votos sai
        _film("cache antigo", 3.0, vote="7.0", votes=""),  # sem vote_count: entra
    ]
    vs = _rating_vs_tmdb(films)
    assert vs is not None
    assert vs["compared"] == 3
    assert vs["skipped_low_votes"] == 1
    assert vs["min_votes"] == MIN_TMDB_VOTES
    nomes = {f["name"] for f in vs["more_generous"] + vs["harsher"]}
    assert "obscuro" not in nomes
    assert "cache antigo" in nomes


def test_comparacao_tmdb_so_com_poucos_votos_vira_none():
    assert _rating_vs_tmdb([_film("obscuro", 4.0, vote="9.0", votes="3")]) is None
