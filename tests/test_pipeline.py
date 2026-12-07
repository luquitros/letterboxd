import importlib
from unittest.mock import patch

import pandas as pd
import pytest

from letterboxd.main import enrich_movies_with_countries, load_watched_csv, parse_args, run_pipeline
from letterboxd.models import CacheEntry
from letterboxd.pipeline import DataArtifacts, ExecutionSummary, PipelineOptions, generate_data_artifacts
from letterboxd.pipeline import enrich_movies_with_countries as pipeline_enrich
from letterboxd.tmdb import MovieDetails, TMDBTemporaryError


def test_parse_args_no_open():
    args = parse_args(["--no-open"])
    assert args.no_open is True
    assert args.stats_only is False
    assert args.map_only is False



def test_parse_args_stats_only():
    args = parse_args(["--stats-only"])
    assert args.stats_only is True
    assert args.map_only is False



def test_parse_args_map_only():
    args = parse_args(["--map-only"])
    assert args.map_only is True
    assert args.stats_only is False



def test_parse_args_refresh_cache():
    args = parse_args(["--refresh-cache"])
    assert args.refresh_cache is True



def test_parse_args_clear_cache():
    args = parse_args(["--clear-cache"])
    assert args.clear_cache is True



def test_parse_args_rejeita_modos_conflitantes():
    with pytest.raises(SystemExit):
        parse_args(["--stats-only", "--map-only"])



def test_load_watched_csv_valida_colunas(workspace_tmp_path):
    csv_path = workspace_tmp_path / "watched.csv"
    csv_path.write_text("Name\nAkira\n", encoding="utf-8")

    with pytest.raises(ValueError):
        load_watched_csv(csv_path)


@patch("letterboxd.main.time.sleep")
@patch("letterboxd.main.buscar_detalhes", side_effect=TMDBTemporaryError("timeout"))
def test_enrich_movies_nao_cacheia_falha_temporaria(mock_buscar, mock_sleep, workspace_tmp_path, make_config):
    df = pd.DataFrame([{"Name": "Akira", "Year": "1988"}])
    cache = {}
    config = make_config(workspace_tmp_path)

    novos_registros, filmes_por_pais, paises_distintos, summary = enrich_movies_with_countries(df, cache, config=config)

    assert novos_registros == []
    assert filmes_por_pais == {}
    assert paises_distintos == set()
    assert summary.temporary_failures == 1
    assert summary.api_requests == 1
    assert cache == {}
    mock_sleep.assert_not_called()



def test_generate_data_artifacts_separa_dados_da_renderizacao(monkeypatch, workspace_tmp_path, make_config):
    df = pd.DataFrame([{"Name": "Akira", "Year": "1988"}])
    cache_df = pd.DataFrame(columns=["Name", "Year", "Countries", "FetchedAt"])  # formato antigo continua aceito
    summary = ExecutionSummary(cache_hits=1)
    calls: list[str] = []
    config = make_config(workspace_tmp_path)

    monkeypatch.setattr("letterboxd.pipeline.validate_runtime_config", lambda _config: calls.append("validate"))
    monkeypatch.setattr("letterboxd.pipeline.ensure_output_dirs", lambda _config: calls.append("dirs"))
    monkeypatch.setattr("letterboxd.pipeline.load_watched_csv", lambda _path: df)
    monkeypatch.setattr("letterboxd.pipeline.load_cache_state", lambda _options, _config, _logger: (cache_df, {}))
    monkeypatch.setattr(
        "letterboxd.pipeline.enrich_movies_with_countries",
        lambda *_args, **_kwargs: ([], {"Japan": ["Akira"]}, {"Japan"}, summary),
    )
    monkeypatch.setattr("letterboxd.pipeline.salvar_cache", lambda *_args, **_kwargs: calls.append("save_cache"))
    monkeypatch.setattr("letterboxd.pipeline.generate_map_artifact", lambda *_args, **_kwargs: calls.append("map"))
    monkeypatch.setattr("letterboxd.pipeline.generate_stats_artifact", lambda *_args, **_kwargs: calls.append("stats"))

    logger = type("LoggerStub", (), {"info": lambda *args, **kwargs: None})()

    artifacts = generate_data_artifacts(PipelineOptions(), logger=logger, sleep_fn=lambda _seconds: None, config=config)

    assert artifacts == DataArtifacts(
        summary=summary,
        total_movies=1,
        distinct_countries=1,
        stats_generated=True,
        map_generated=True,
    )
    assert calls == ["dirs", "validate", "save_cache", "map", "stats"]



def test_generate_data_artifacts_limpa_cache_quando_pedido(monkeypatch, workspace_tmp_path, make_config):
    config = make_config(workspace_tmp_path)
    logger = type("LoggerStub", (), {"info": lambda *args, **kwargs: None})()
    calls: list[str] = []

    monkeypatch.setattr("letterboxd.pipeline.ensure_output_dirs", lambda _config: None)
    monkeypatch.setattr("letterboxd.pipeline.validate_runtime_config", lambda _config: None)
    monkeypatch.setattr("letterboxd.pipeline.load_watched_csv", lambda _path: pd.DataFrame([{"Name": "Akira", "Year": "1988"}]))
    monkeypatch.setattr(
        "letterboxd.pipeline.load_cache_state",
        lambda options, _config, _logger: (calls.append("clear") or pd.DataFrame(columns=["Name", "Year", "Countries", "FetchedAt"]), {}),
    )
    monkeypatch.setattr(
        "letterboxd.pipeline.enrich_movies_with_countries",
        lambda *_args, **_kwargs: ([], {}, set(), ExecutionSummary()),
    )
    monkeypatch.setattr("letterboxd.pipeline.salvar_cache", lambda *_args, **_kwargs: None)
    monkeypatch.setattr("letterboxd.pipeline.generate_map_artifact", lambda *_args, **_kwargs: None)
    monkeypatch.setattr("letterboxd.pipeline.generate_stats_artifact", lambda *_args, **_kwargs: None)

    generate_data_artifacts(PipelineOptions(clear_cache=True), logger=logger, sleep_fn=lambda _seconds: None, config=config)

    assert calls == ["clear"]



def test_run_pipeline_renderiza_site_so_quando_stats_existe(monkeypatch):
    calls: list[str] = []
    artifacts = DataArtifacts(
        summary=ExecutionSummary(),
        total_movies=1,
        distinct_countries=1,
        stats_generated=False,
        map_generated=True,
    )
    main_module = importlib.import_module("letterboxd.main")

    monkeypatch.setattr(main_module.pipeline, "generate_data_artifacts", lambda *_args, **_kwargs: artifacts)
    monkeypatch.setattr(main_module, "render_site", lambda **_kwargs: calls.append("render"))
    monkeypatch.setattr(main_module, "open_dashboard", lambda **_kwargs: calls.append("open"))
    monkeypatch.setattr(main_module, "log_summary", lambda *_args, **_kwargs: calls.append("summary"))

    run_pipeline(PipelineOptions(map_only=True))

    assert calls == ["summary"]



class _LoggerStub:
    def __init__(self) -> None:
        self.messages: list[str] = []

    def info(self, msg: str, *args: object) -> None:
        self.messages.append(msg % args if args else msg)

    def warning(self, msg: str, *args: object) -> None:
        self.messages.append(msg % args if args else msg)


def test_stats_only_nao_usa_tmdb_nem_exige_chave(monkeypatch, workspace_tmp_path, make_config):
    config = make_config(workspace_tmp_path, tmdb_api_key="")
    config.data_dir.mkdir(parents=True)
    config.csv_path.write_text("Date,Name,Year\n2023-01-10,Akira,1988\n", encoding="utf-8")

    def falhar(*_args, **_kwargs):
        raise AssertionError("TMDB nao deveria ser consultada em --stats-only")

    monkeypatch.setattr("letterboxd.pipeline.enrich_movies_with_countries", falhar)

    artifacts = generate_data_artifacts(
        PipelineOptions(stats_only=True), logger=_LoggerStub(), sleep_fn=lambda _s: None, config=config
    )

    assert artifacts.stats_generated is True
    assert artifacts.map_generated is False
    assert config.stats_json.exists()


def test_enrich_grava_detalhes_e_atualiza_entradas_antigas():
    df = pd.DataFrame([{"Name": "Akira", "Year": "1988"}, {"Name": "Alien", "Year": "1979"}])
    cache = {
        ("Akira", "1988"): CacheEntry(name="Akira", year="1988", countries="Japan"),  # cache antigo, sem detalhes
        ("Alien", "1979"): CacheEntry(name="Alien", year="1979", countries="__NOT_FOUND__"),
    }
    calls: list[str] = []

    def fake_detalhes(name: str, year: str, _key: str) -> MovieDetails:
        calls.append(name)
        return MovieDetails(tmdb_id=149, countries=["Japan"], genres=["Animation"], directors=["Katsuhiro Otomo"], runtime=124, vote_count=4000)

    novos, por_pais, paises, summary = pipeline_enrich(
        df, cache, tmdb_api_key="k", logger=_LoggerStub(), sleep_fn=lambda _s: None, buscar_detalhes_fn=fake_detalhes
    )

    assert calls == ["Akira"]  # "nao encontrado" conhecido nao e consultado de novo
    assert summary.upgraded_entries == 1
    assert summary.cache_hits == 1
    assert novos[0]["Directors"] == "Katsuhiro Otomo"
    assert novos[0]["DetailsVersion"] == "2"
    assert novos[0]["VoteCount"] == "4000"
    assert cache[("Akira", "1988")].has_details is True
    assert por_pais == {"Japan": ["Akira"]}
    assert paises == {"Japan"}


def test_enrich_mantem_paises_antigos_quando_tmdb_falha_no_upgrade():
    df = pd.DataFrame([{"Name": "Akira", "Year": "1988"}])
    cache = {("Akira", "1988"): CacheEntry(name="Akira", year="1988", countries="Japan")}

    def falha(*_args):
        raise TMDBTemporaryError("timeout")

    novos, por_pais, _paises, summary = pipeline_enrich(
        df, cache, tmdb_api_key="k", logger=_LoggerStub(), sleep_fn=lambda _s: None, buscar_detalhes_fn=falha
    )

    assert novos == []
    assert por_pais == {"Japan": ["Akira"]}
    assert summary.temporary_failures == 1
