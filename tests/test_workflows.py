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


def test_fluxo_antigo_desliga_quando_o_novo_publica():
    pages = _load("pages.yml")["jobs"]["build"]["if"]
    weekly = _load("update_dashboard.yml")["jobs"]["atualizar"]["if"]
    assert "vars.LETTERBOXD_PUBLISH_ENABLED != 'true'" in pages
    assert weekly == "vars.LETTERBOXD_PUBLISH_ENABLED != 'true'"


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
    # nenhum PAT: so o GITHUB_TOKEN; o unico secret e a chave da TMDB, so no passo que a usa
    steps = RSS_TEMPLATE["jobs"]["rss"]["steps"]
    users = [step["name"] for step in steps if "secrets." in yaml.safe_dump(step)]
    assert users == ["atualizar o cache da TMDB"]
    assert next(s for s in steps if s["name"] == users[0])["env"] == {"TMDB_API_KEY": "${{ secrets.TMDB_API_KEY }}"}


@pytest.mark.parametrize("name", ["publish.yml", "pages.yml", "update_dashboard.yml", "ci.yml"])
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
