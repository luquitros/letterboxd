from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any

import requests

from .privacy import redact

_MAX_RETRIES = 3
_RETRY_DELAY = 2.0
# teto para o Retry-After do 429: espera maior que isso vira erro temporario (o filme fica para depois)
_MAX_RETRY_AFTER = 60.0
_SEARCH_URL = "https://api.themoviedb.org/3/search/movie"
_MOVIE_URL = "https://api.themoviedb.org/3/movie/{movie_id}"
_TOP_CAST = 5
logger = logging.getLogger(__name__)


class TMDBTemporaryError(Exception):
    """Erro temporario ao consultar a TMDB."""


class TMDBAuthError(Exception):
    """Chave recusada (401): nao adianta tentar de novo nem seguir para o proximo filme."""


class RateLimiter:
    """Intervalo minimo entre requisicoes (todas as chamadas a TMDB passam por aqui).

    A TMDB documenta um teto "somewhere in the 40 requests per second range" e pede respeito ao
    429 (developer.themoviedb.org/docs/rate-limiting); o padrao fica na metade disso.
    """

    def __init__(self, per_second: float = 20.0, *, clock: Any = time.monotonic, sleep: Any = time.sleep) -> None:
        self.clock, self.sleep = clock, sleep
        self.set_rate(per_second)
        self._next = 0.0

    def set_rate(self, per_second: float) -> None:
        if per_second <= 0:
            raise ValueError("a taxa precisa ser positiva")
        self.interval = 1.0 / per_second

    def wait(self) -> None:
        now = self.clock()
        if now < self._next:
            self.sleep(self._next - now)
            now = self._next
        self._next = now + self.interval


RATE_LIMITER = RateLimiter()


def _retry_after(response: requests.Response, attempt: int) -> float:
    """Segundos a esperar depois de um 429: o Retry-After do servidor, senao backoff exponencial."""
    header = (response.headers.get("Retry-After") or "").strip()
    if header.isdigit():
        return float(header)
    return float(_RETRY_DELAY * 2**attempt)


@dataclass(frozen=True, slots=True)
class MovieDetails:
    tmdb_id: int
    countries: list[str] = field(default_factory=list)
    genres: list[str] = field(default_factory=list)
    directors: list[str] = field(default_factory=list)
    cast: list[str] = field(default_factory=list)
    runtime: int | None = None
    original_language: str = ""
    poster_path: str = ""
    vote_average: float | None = None
    vote_count: int | None = None


def _get(url: str, params: dict[str, Any]) -> dict[str, Any] | None:
    """GET com retry automatico em caso de 429 ou erros de rede."""
    last_error: requests.exceptions.RequestException | None = None

    for attempt in range(_MAX_RETRIES):
        try:
            RATE_LIMITER.wait()
            response = requests.get(url, params=params, timeout=10)
            if response.status_code == 429:
                wait = _retry_after(response, attempt)
                if wait > _MAX_RETRY_AFTER:
                    raise TMDBTemporaryError(f"TMDB pediu para esperar {wait:.0f}s (429); o filme fica para a proxima execucao.")
                logger.warning("    Rate limit atingido (429). Aguardando %.0fs...", wait)
                time.sleep(wait)
                continue

            if response.status_code == 404:
                return None
            if response.status_code == 401:
                raise TMDBAuthError("a TMDB recusou a chave (401): confira o secret TMDB_API_KEY (chave v3 da API).")

            response.raise_for_status()
            data: dict[str, Any] = response.json()
            return data
        except requests.exceptions.RequestException as exc:
            last_error = exc
            if attempt < _MAX_RETRIES - 1:
                time.sleep(_RETRY_DELAY)
                continue
            # a mensagem do requests traz a URL com ?api_key=...: so vai adiante mascarada, e sem
            # encadear a excecao original (um traceback a imprimiria inteira)
            raise TMDBTemporaryError(_safe_message(exc, params)) from None

    raise TMDBTemporaryError(_safe_message(last_error, params) if last_error else "Limite de tentativas excedido ao consultar TMDB.")


def _safe_message(exc: BaseException, params: dict[str, Any]) -> str:
    return redact(str(exc), [str(params.get("api_key") or "")])


def _parse_details(movie_id: int, detalhes: dict[str, Any]) -> MovieDetails:
    credits = detalhes.get("credits") or {}
    crew = credits.get("crew") or []
    cast = sorted(credits.get("cast") or [], key=lambda person: person.get("order", 999))

    directors: list[str] = []
    for person in crew:
        name = person.get("name")
        if person.get("job") == "Director" and name and name not in directors:
            directors.append(name)

    runtime = detalhes.get("runtime")
    vote_average = detalhes.get("vote_average")
    vote_count = detalhes.get("vote_count") or 0

    return MovieDetails(
        tmdb_id=movie_id,
        countries=[pais["name"] for pais in detalhes.get("production_countries", []) if pais.get("name")],
        genres=[genero["name"] for genero in detalhes.get("genres", []) if genero.get("name")],
        directors=directors,
        cast=[person["name"] for person in cast[:_TOP_CAST] if person.get("name")],
        runtime=int(runtime) if isinstance(runtime, int | float) and runtime > 0 else None,
        original_language=str(detalhes.get("original_language") or ""),
        poster_path=str(detalhes.get("poster_path") or ""),
        vote_average=float(vote_average) if isinstance(vote_average, int | float) and vote_count > 0 else None,
        vote_count=int(vote_count) if isinstance(vote_count, int | float) else None,
    )


def buscar_detalhes(titulo: str, ano: str, api_key: str) -> MovieDetails | None:
    """
    Busca um filme na TMDB e retorna seus detalhes (paises, generos, diretores,
    elenco principal, duracao, idioma original, poster e nota media).

    Faz duas chamadas: a busca e os detalhes com `append_to_response=credits`,
    entao creditos vem junto sem custo extra de requisicoes.
    """
    params_busca: dict[str, Any] = {"api_key": api_key, "query": titulo, "language": "pt-BR"}
    if ano:
        params_busca["year"] = ano

    data = _get(_SEARCH_URL, params_busca)
    if not data:
        return None

    resultados = data.get("results", [])
    if not resultados:
        return None

    movie_id = _escolher_resultado(resultados, titulo, ano)
    if movie_id is None:
        return None

    detalhes = _get(_MOVIE_URL.format(movie_id=movie_id), {"api_key": api_key, "append_to_response": "credits"})
    if not detalhes:
        return None

    return _parse_details(movie_id, detalhes)


def buscar_por_id(movie_id: int | str, api_key: str) -> MovieDetails | None:
    """Detalhes direto pelo ID (vindo do RSS ou do overrides.csv): uma chamada, sem busca."""
    movie_id = int(movie_id)
    if movie_id <= 0:
        return None
    detalhes = _get(_MOVIE_URL.format(movie_id=movie_id), {"api_key": api_key, "append_to_response": "credits"})
    return _parse_details(movie_id, detalhes) if detalhes else None


def buscar_paises(titulo: str, ano: str, api_key: str) -> list[str]:
    """Atalho compativel: retorna apenas os paises de producao."""
    detalhes = buscar_detalhes(titulo, ano, api_key)
    return detalhes.countries if detalhes else []


def _escolher_resultado(resultados: list[dict[str, Any]], titulo: str, ano: str) -> int | None:
    """
    ID do resultado cujo ano de lancamento bate com o esperado (+/-1; a data no Letterboxd e na
    TMDB as vezes difere por festival ou estreia local). Com ano conhecido e nenhum resultado
    compativel, devolve None: melhor "nao encontrado" (que o overrides.csv corrige) do que um
    filme errado no cache. Sem ano, fica com o primeiro resultado.
    """
    if not resultados:
        return None
    try:
        ano_int = int(ano)
    except ValueError:
        return int(resultados[0]["id"])

    candidatos: list[tuple[int, int]] = []
    for ordem, res in enumerate(resultados):
        release = str(res.get("release_date") or "")
        if len(release) >= 4 and release[:4].isdigit() and abs(int(release[:4]) - ano_int) <= 1:
            # ano exato primeiro; empate fica com a ordem de relevancia da TMDB
            candidatos.append((abs(int(release[:4]) - ano_int) * 1000 + ordem, int(res["id"])))
    return min(candidatos)[1] if candidatos else None
