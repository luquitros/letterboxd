"""Regras de seguranca dos workflows, conferidas no proprio YAML."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

from letterboxd.publish import PRIVATE_ALLOWLIST

WORKFLOWS = Path(__file__).resolve().parent.parent / ".github" / "workflows"


def _load(name: str) -> dict:
    data = yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))
    data["on"] = data.pop(True, data.get("on"))  # o YAML le a chave `on:` como True
    return data


PUBLISH = _load("publish.yml")
BUILD_STEPS = PUBLISH["jobs"]["build"]["steps"]


def _step(name: str) -> dict:
    return next(step for step in BUILD_STEPS if step.get("name") == name)


@pytest.mark.parametrize("name", sorted(p.name for p in WORKFLOWS.glob("*.yml")))
def test_todo_workflow_comeca_sem_permissao(name):
    assert _load(name)["permissions"] == {}


def test_token_privado_aparece_so_no_checkout_dos_dados():
    # valor do secret: so no `with.token` do checkout dos dados
    users = [step.get("name") for step in BUILD_STEPS if "secrets.LETTERBOXD_DATA_TOKEN }}" in yaml.safe_dump(step)]
    assert users == ["checkout dos dados privados (somente leitura)"]
    assert _step("checkout dos dados privados (somente leitura)")["with"]["token"] == "${{ secrets.LETTERBOXD_DATA_TOKEN }}"
    assert "secrets." not in yaml.safe_dump(PUBLISH["jobs"]["deploy"])
    # no passo de decisao so entra se o secret existe (booleano), nunca o valor
    assert _step("decidir o modo")["env"]["HAS_TOKEN"] == "${{ secrets.LETTERBOXD_DATA_TOKEN != '' }}"


def test_checkouts_nao_guardam_credencial_e_dados_sao_parciais():
    for step in BUILD_STEPS:
        if str(step.get("uses", "")).startswith("actions/checkout"):
            assert step["with"]["persist-credentials"] is False, step["name"]
    private = _step("checkout dos dados privados (somente leitura)")["with"]
    assert private["sparse-checkout-cone-mode"] is False
    assert private["sparse-checkout"].split() == [f"/{name}" for name in PRIVATE_ALLOWLIST]


def test_permissoes_minimas_por_job():
    assert PUBLISH["jobs"]["build"]["permissions"] == {"contents": "read", "pages": "read"}
    assert PUBLISH["jobs"]["deploy"]["permissions"] == {"pages": "write", "id-token": "write"}
    assert PUBLISH["jobs"]["deploy"]["if"] == "needs.build.outputs.publish == 'true'"


def test_upload_so_depois_da_revisao_e_so_publicando():
    names = [step.get("name") for step in BUILD_STEPS]
    assert names.index("conferir que nada privado vai ser publicado") < names.index("enviar o site")
    assert names.index("apagar a copia dos dados privados do runner") < names.index("enviar o site")
    assert _step("enviar o site")["if"] == "steps.mode.outputs.publish == 'true'"
    assert _step("apagar a copia dos dados privados do runner")["if"].startswith("always()")


def test_so_o_publish_publica_no_pages():
    # o fluxo antigo (pages.yml publicando docs/ e o commit semanal de docs/) saiu na etapa D
    for path in WORKFLOWS.glob("*.yml"):
        if path.name == "publish.yml":
            continue
        text = path.read_text(encoding="utf-8")
        assert "deploy-pages" not in text and "upload-pages-artifact" not in text, path.name
        assert "pages: write" not in text, path.name


def test_dry_run_e_o_padrao_manual():
    dry_run = PUBLISH["on"]["workflow_dispatch"]["inputs"]["dry_run"]
    assert dry_run["default"] is True and dry_run["type"] == "boolean"


@pytest.mark.skipif(not shutil.which("bash"), reason="precisa de bash")
@pytest.mark.parametrize(
    ("env", "configured", "publish"),
    [
        ({"EVENT": "schedule", "ENABLED": "", "DATA_REPO": "", "HAS_TOKEN": "false"}, "false", "false"),
        ({"EVENT": "schedule", "ENABLED": "true", "DATA_REPO": "u/d", "HAS_TOKEN": "false"}, "false", "false"),
        ({"EVENT": "schedule", "ENABLED": "", "DATA_REPO": "u/d", "HAS_TOKEN": "true"}, "true", "false"),
        ({"EVENT": "workflow_dispatch", "DRY_RUN_INPUT": "true", "ENABLED": "true", "DATA_REPO": "u/d", "HAS_TOKEN": "true"}, "true", "false"),
        ({"EVENT": "workflow_dispatch", "DRY_RUN_INPUT": "false", "ENABLED": "", "DATA_REPO": "u/d", "HAS_TOKEN": "true"}, "true", "false"),
        ({"EVENT": "workflow_dispatch", "DRY_RUN_INPUT": "false", "ENABLED": "true", "DATA_REPO": "u/d", "HAS_TOKEN": "true"}, "true", "true"),
        ({"EVENT": "schedule", "ENABLED": "true", "DATA_REPO": "u/d", "HAS_TOKEN": "true"}, "true", "true"),
    ],
)
def test_decisao_do_modo(tmp_path, env, configured, publish):
    output = tmp_path / "out"
    output.touch()
    full_env = {"PATH": os.environ["PATH"], "DRY_RUN_INPUT": "", **env, "GITHUB_OUTPUT": str(output)}
    subprocess.run(["bash", "-e", "-c", _step("decidir o modo")["run"]], env=full_env, check=True, capture_output=True)
    values = dict(line.split("=", 1) for line in output.read_text().split())
    assert (values["configured"], values["publish"]) == (configured, publish)


# --- modelo do workflow do repositorio privado (deploy/letterboxd-data/rss.yml) ---------

RSS_TEMPLATE = yaml.safe_load((WORKFLOWS.parent.parent / "deploy" / "letterboxd-data" / "rss.yml").read_text(encoding="utf-8"))


def test_modelo_rss_so_escreve_no_proprio_repositorio():
    assert RSS_TEMPLATE["permissions"] == {}
    assert RSS_TEMPLATE["jobs"]["rss"]["permissions"] == {"contents": "write"}
    # commit com o GITHUB_TOKEN; os dois secrets ficam cada um so no passo que o usa
    steps = RSS_TEMPLATE["jobs"]["rss"]["steps"]
    users = {step["name"]: step for step in steps if "secrets." in yaml.safe_dump(step)}
    assert set(users) == {"atualizar o cache da TMDB", "pedir a publicacao"}
    assert users["atualizar o cache da TMDB"]["env"] == {"TMDB_API_KEY": "${{ secrets.TMDB_API_KEY }}"}
    dispatch_env = users["pedir a publicacao"]["env"]
    assert dispatch_env["GH_TOKEN"] == "${{ secrets.PUBLISH_DISPATCH_PAT }}"
    assert [v for v in dispatch_env.values() if "secrets." in v] == [dispatch_env["GH_TOKEN"]]
    # o PAT nao vai para o checkout (o commit usa o GITHUB_TOKEN do proprio repositorio)
    checkout = next(s for s in steps if str(s.get("uses", "")).startswith("actions/checkout"))
    assert "token" not in checkout.get("with", {})


def _dispatch_step():
    return next(s for s in RSS_TEMPLATE["jobs"]["rss"]["steps"] if s["name"] == "pedir a publicacao")


def test_modelo_rss_dispara_o_publish_do_repositorio_publico():
    triggers = RSS_TEMPLATE[True]  # "on" vira True no YAML
    # export novo enviado dispara; os arquivos que o proprio workflow commita nao entram (sem laco)
    paths = triggers["push"]["paths"]
    assert {"watched.csv", "diary.csv", "ratings.csv", "overrides.csv"} <= set(paths)
    assert "rss_entries.csv" not in paths and "tmdb_cache.csv" not in paths
    step = _dispatch_step()
    assert step["if"] == "steps.commit.outputs.changed == 'true' || github.event_name == 'push'"
    assert "actions/workflows/publish.yml/dispatches" in step["run"]
    assert "inputs[dry_run]=false" in step["run"]
    # o publish.yml aceita esse disparo e tem a entrada dry_run
    publish_on = PUBLISH["on"]
    assert "dry_run" in publish_on["workflow_dispatch"]["inputs"]
    assert "schedule" in publish_on  # reserva


def _run_dispatch(tmp_path, token):
    bindir = tmp_path / "bin"
    bindir.mkdir()
    log = tmp_path / "gh.log"
    fake = bindir / "gh"
    fake.write_text(f'#!/bin/sh\nprintf "%s\\n" "$@" > "{log}"\necho "token=$GH_TOKEN" >> "{log}"\n')
    fake.chmod(0o755)
    env = {"PATH": f"{bindir}:/usr/bin:/bin", "GH_TOKEN": token, "CODE_REPO": "dono/publico"}
    out = subprocess.run(["bash", "-e", "-c", _dispatch_step()["run"]], env=env, capture_output=True, text=True, check=True)
    return out.stdout, (log.read_text() if log.exists() else None)


def test_disparo_sem_pat_nao_falha_e_nao_chama_a_api(tmp_path):
    stdout, log = _run_dispatch(tmp_path, "")
    assert log is None
    assert "agendamento diario" in stdout


def test_disparo_com_pat_chama_so_o_publish_e_nao_imprime_o_token(tmp_path):
    stdout, log = _run_dispatch(tmp_path, "pat-falso-123")
    args = log.splitlines()
    assert args[:3] == ["api", "--method", "POST"]
    assert "repos/dono/publico/actions/workflows/publish.yml/dispatches" in args
    assert "inputs[dry_run]=false" in args and "ref=main" in args
    assert "token=pat-falso-123" in args  # o gh recebe o token pelo ambiente
    assert "pat-falso-123" not in stdout


@pytest.mark.parametrize("name", sorted(p.name for p in WORKFLOWS.glob("*.yml")))
def test_nenhuma_expressao_dentro_de_comandos(name):
    # valores do GitHub entram por env, nunca colados no script (evita injecao de comando)
    for job in _load(name)["jobs"].values():
        for step in job.get("steps", []):
            assert "${{" not in str(step.get("run", "")), f"{name}: {step.get('name')}"


def test_modelo_rss_sem_expressao_nos_comandos_e_commit_so_do_acumulado():
    steps = RSS_TEMPLATE["jobs"]["rss"]["steps"]
    for step in steps:
        assert "${{" not in str(step.get("run", "")), step.get("name")
    commit = next(s for s in steps if s["name"] == "commit se houve novidade")["run"]
    assert "git add rss_entries.csv" in commit and "git add tmdb_cache.csv" in commit
    assert "git add -A" not in commit and "git add ." not in commit


# --- modelo de backfill do repositorio privado (deploy/letterboxd-data/backfill.yml) ----------

BACKFILL = yaml.safe_load((WORKFLOWS.parent.parent / "deploy" / "letterboxd-data" / "backfill.yml").read_text(encoding="utf-8"))
BACKFILL_STEPS = {s["name"]: s for s in BACKFILL["jobs"]["backfill"]["steps"]}


def test_backfill_so_manual_com_permissao_minima_e_sem_concorrer_com_o_rss():
    assert set(BACKFILL[True]) == {"workflow_dispatch"}
    assert BACKFILL["permissions"] == {}
    assert BACKFILL["jobs"]["backfill"]["permissions"] == {"contents": "write"}
    assert BACKFILL["concurrency"]["group"] == RSS_TEMPLATE["concurrency"]["group"]
    assert BACKFILL["jobs"]["backfill"]["timeout-minutes"] <= 360


def test_backfill_secrets_so_nos_passos_que_os_usam():
    users = {name for name, step in BACKFILL_STEPS.items() if "secrets." in yaml.safe_dump(step)}
    assert users == {"reconstruir o cache", "pedir a publicacao"}
    assert BACKFILL_STEPS["reconstruir o cache"]["env"] == {"TMDB_API_KEY": "${{ secrets.TMDB_API_KEY }}"}
    assert BACKFILL_STEPS["pedir a publicacao"]["env"]["GH_TOKEN"] == "${{ secrets.PUBLISH_DISPATCH_PAT }}"
    for step in BACKFILL_STEPS.values():
        assert "${{" not in str(step.get("run", "")), step["name"]


def test_backfill_retomavel_commita_o_progresso_mesmo_com_falha():
    run = BACKFILL_STEPS["reconstruir o cache"]["run"]
    assert "--backfill" in run and "--checkpoint-every" in run and "--min-coverage" in run and "--rate" in run
    commit = BACKFILL_STEPS["commitar o progresso"]
    assert commit["if"] == "always()"
    assert "git add tmdb_cache.csv" in commit["run"]
    assert "git add -A" not in commit["run"] and "git add ." not in commit["run"]
    # publica so depois de um backfill completo, com o mesmo comando do rss.yml
    assert BACKFILL_STEPS["pedir a publicacao"]["if"] == "success()"
    assert BACKFILL_STEPS["pedir a publicacao"]["run"] == _dispatch_step()["run"]


def test_publicacao_le_o_minimo_de_cobertura_da_variable():
    step = _step("gerar o site publico")
    assert step["env"]["LETTERBOXD_MIN_COVERAGE"] == "${{ vars.LETTERBOXD_MIN_COVERAGE }}"
    assert "--min-coverage" not in step["run"]  # o minimo vem do padrao do comando ou da variable


# --- seguranca das actions: checagens bloqueantes e cooldown ---------------------------------

DEPENDABOT = yaml.safe_load((WORKFLOWS.parent / "dependabot.yml").read_text(encoding="utf-8"))


def test_ci_nao_tem_checagem_de_seguranca_opcional():
    ci = _load("ci.yml")
    for job_name, job in ci["jobs"].items():
        assert "continue-on-error" not in job, job_name
        for step in job.get("steps", []):
            assert "continue-on-error" not in step, f"{job_name}: {step.get('name')}"


def test_ci_confere_sha_origem_e_audita_com_zizmor():
    steps = {s.get("name"): s for s in _load("ci.yml")["jobs"]["test"]["steps"]}
    assert steps["conferir actions fixadas por SHA"]["run"] == "python scripts/pin_actions.py --check"
    assert steps["conferir a origem dos SHAs das actions"]["run"] == "python scripts/pin_actions.py --verify"
    zizmor = steps["auditar os workflows (zizmor)"]
    assert zizmor["run"].startswith("zizmor ") and ".github/workflows" in zizmor["run"] and "deploy/letterboxd-data" in zizmor["run"]
    # so o token de leitura do proprio job, para as auditorias online
    assert zizmor["env"] == {"GH_TOKEN": "${{ secrets.GITHUB_TOKEN }}"}
    assert _load("ci.yml")["jobs"]["test"]["permissions"] == {"contents": "read"}
    assert "zizmor==" in (WORKFLOWS.parent.parent / "requirements-dev.txt").read_text(encoding="utf-8")


def test_dependabot_com_cooldown_de_sete_dias_em_todos_os_ecossistemas():
    ecosystems = {u["package-ecosystem"]: u for u in DEPENDABOT["updates"]}
    assert set(ecosystems) == {"github-actions", "pip", "npm"}
    for name, update in ecosystems.items():
        assert update["cooldown"]["default-days"] >= 7, name


def test_zizmor_sem_achados_nos_workflows_e_nos_modelos():
    import subprocess

    if shutil.which("zizmor") is None:
        pytest.skip("zizmor nao instalado")
    result = subprocess.run(
        ["zizmor", "--offline", "--no-progress", "--format", "plain", str(WORKFLOWS), str(WORKFLOWS.parent.parent / "deploy" / "letterboxd-data")],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


HEARTBEAT = yaml.safe_load((WORKFLOWS.parent.parent / "deploy" / "letterboxd-data" / "heartbeat.yml").read_text(encoding="utf-8"))


def test_heartbeat_do_privado_nao_tem_acesso_aos_dados_e_pede_publicacao_antes():
    assert HEARTBEAT["permissions"] == {}
    job = HEARTBEAT["jobs"]["heartbeat"]
    assert job["permissions"] == {}
    assert "schedule" in HEARTBEAT[True]  # yaml le "on" como True
    names = [step.get("name") for step in job["steps"]]
    assert names.index("pedir a publicacao diaria") < names.index("conferir o site publicado")
    # nenhum checkout: o workflow nao le os CSVs
    assert not any("actions/checkout" in str(step.get("uses", "")) for step in job["steps"])
    for step in job["steps"]:
        uses_secret = "secrets." in str(step.get("env", {}))
        assert uses_secret == (step.get("name") == "pedir a publicacao diaria")
    assert "letterboxd-heartbeat" in job["steps"][-1]["run"]


def test_publish_confere_o_site_no_ar_com_a_data_do_build():
    publish = _load("publish.yml")
    verify = publish["jobs"]["verify"]
    assert verify["needs"] == ["build", "deploy"]
    assert verify["permissions"] == {"contents": "read"}
    assert "generated" in publish["jobs"]["build"]["outputs"]
    assert "page_url" in publish["jobs"]["deploy"]["outputs"]
    run = verify["steps"][-1]["run"]
    assert "--expect-date" in run and "letterboxd-heartbeat" in run
    assert "secrets." not in str(verify)


def test_lighthouse_mede_a_versao_publica_em_escala_real_e_a_local():
    import json

    steps = _load("ci.yml")["jobs"]["lighthouse"]["steps"]
    runs = [str(step.get("run", "")) for step in steps]
    assert any("--public --films 1300" in r and "build/lighthouse-site" in r for r in runs)
    assert sum("@lhci/cli" in r and "autorun" in r for r in runs) == 2
    config = json.loads((WORKFLOWS.parent.parent / "lighthouserc.json").read_text(encoding="utf-8"))
    assert config["ci"]["collect"]["staticDistDir"] == "build/lighthouse-site"
    assertions = config["ci"]["assert"]["assertions"]
    # os limites nao podem afrouxar
    assert assertions["largest-contentful-paint"][1]["maxNumericValue"] <= 2500
    assert assertions["resource-summary:document:size"][1]["maxNumericValue"] <= 160000
    assert assertions["resource-summary:total:size"][1]["maxNumericValue"] <= 450000
    assert assertions["resource-summary:third-party:count"][1]["maxNumericValue"] == 0


@pytest.mark.parametrize("name", ["rss.yml", "backfill.yml", "heartbeat.yml"])
def test_modelos_privados_instalam_o_pacote_pelo_nome_do_pyproject_e_do_git(name):
    # com outro nome o pip recusa ("inconsistent name"); sem a URL do git ele baixaria
    # do PyPI um projeto homonimo de terceiros dentro de um job com acesso aos dados
    import re
    import tomllib

    root = WORKFLOWS.parent.parent
    package = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]["name"]
    template = yaml.safe_load((root / "deploy" / "letterboxd-data" / name).read_text(encoding="utf-8"))
    installs = [
        step["run"]
        for job in template["jobs"].values()
        for step in job["steps"]
        if "pip install" in str(step.get("run", "")) and "letterboxd" in str(step.get("run", ""))
    ]
    assert installs, name
    for run in installs:
        specs = re.findall(r'"([^"]*letterboxd[^"]*)"', run)
        assert specs, run
        for spec in specs:
            assert spec.startswith(f"{package} @ git+https://github.com/"), spec
