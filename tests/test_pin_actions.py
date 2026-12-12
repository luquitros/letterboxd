import importlib.util
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("pin_actions", ROOT / "scripts" / "pin_actions.py")
assert spec and spec.loader
pin_actions = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pin_actions)

SHA_A = "a" * 40
SHA_B = "b" * 40
SHA_C = "c" * 40
SHA_FORK = "f" * 40

WORKFLOW = """jobs:
  build:
    steps:
      - name: checkout
        uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/setup-python@v5
      - uses: github/codeql-action/init@v3
      - uses: actions/checkout@v4
      - uses: actions/cache@""" + SHA_B + """ # v1.0.0
      - run: echo uses: nao/e@uma-action
"""

TAGS = {
    "actions/checkout": {"v4": SHA_A, "v4.2.0": SHA_C, "v4.3.1": SHA_A, "v4.3.0": SHA_C},
    "actions/setup-python": {"v5": SHA_A, "v5.6.0": SHA_A},
    "github/codeql-action": {"v3": SHA_A},
    "actions/cache": {"v1.0.0": SHA_B},
}


def lister(calls):
    def list_tags(repo):
        calls.append(repo)
        return TAGS[repo]

    return list_tags


def test_fixa_por_sha_com_a_versao_completa_no_comentario():
    calls = []
    out = pin_actions.pin_text(WORKFLOW, pin_actions.make_resolver(lister(calls)))
    # a tag "v4" aponta para o mesmo commit que v4.3.1: o comentario leva a versao completa
    assert f"        uses: actions/checkout@{SHA_A} # v4.3.1\n" in out
    assert f"      - uses: actions/setup-python@{SHA_A} # v5.6.0\n" in out
    # sem versao completa para o mesmo commit, fica a tag original
    assert f"      - uses: github/codeql-action/init@{SHA_A} # v3\n" in out
    assert f"actions/cache@{SHA_B} # v1.0.0" in out
    assert "run: echo uses: nao/e@uma-action" in out
    # as tags de cada repositorio sao listadas uma vez so; o ja fixado nao e consultado
    assert calls.count("actions/checkout") == 1
    assert "actions/cache" not in calls


def test_check_lista_o_que_falta_fixar():
    missing = pin_actions.unpinned(WORKFLOW.splitlines())
    assert [(repo, ref) for _, repo, ref in missing] == [
        ("actions/checkout", "v4"),
        ("actions/setup-python", "v5"),
        ("github/codeql-action", "v3"),
        ("actions/checkout", "v4"),
    ]


def test_idempotente():
    resolve = pin_actions.make_resolver(lister([]))
    once = pin_actions.pin_text(WORKFLOW, resolve)
    assert pin_actions.pin_text(once, resolve) == once
    assert pin_actions.check_problems(once.splitlines()) == []


def test_branch_nao_e_fixado():
    with pytest.raises(ValueError, match="nao e uma tag"):
        pin_actions.pin_text("      - uses: actions/checkout@main\n", pin_actions.make_resolver(lister([])))


def test_dono_nao_confiavel_e_recusado_ao_fixar_e_na_conferencia():
    text = "      - uses: estranho/action@v1\n"
    with pytest.raises(ValueError, match="TRUSTED_OWNERS"):
        pin_actions.pin_text(text, pin_actions.make_resolver(lister([])))
    pinned = f"      - uses: estranho/action@{SHA_A} # v1.0.0\n"
    assert any("TRUSTED_OWNERS" in msg for _, msg in pin_actions.check_problems(pinned.splitlines()))


def test_sha_sem_comentario_de_versao_falha_na_conferencia():
    lines = [f"      - uses: actions/checkout@{SHA_A}"]
    assert [msg for _, msg in pin_actions.check_problems(lines)] == [
        "actions/checkout@aaaaaaa: falta o comentario com a versao (# v1.2.3)"
    ]


def test_verify_rejeita_commit_que_nao_e_ponta_de_tag():
    # "impostor commit": o SHA existe (num fork), mas nenhuma tag do repositorio aponta para ele
    lines = [f"      - uses: actions/checkout@{SHA_A} # v4.3.1", f"      - uses: actions/checkout@{SHA_FORK} # v4.3.1"]
    problems = pin_actions.verify_problems(lines, lister([]))
    assert [n for n, _ in problems] == [2]
    assert "nao e ponta de nenhuma tag" in problems[0][1]


def test_list_tags_usa_o_commit_da_tag_anotada(monkeypatch):
    output = "\n".join(
        [
            f"{SHA_C}\trefs/tags/v1.0.0",  # objeto da tag anotada
            f"{SHA_A}\trefs/tags/v1.0.0^{{}}",  # commit apontado
            f"{SHA_B}\trefs/tags/v1",  # tag leve
            "lixo",
        ]
    )

    def fake_run(cmd, **kwargs):
        assert cmd[:3] == ["git", "ls-remote", "--tags"]
        assert cmd[3] == "https://github.com/actions/checkout.git"
        return subprocess.CompletedProcess(cmd, 0, stdout=output, stderr="")

    monkeypatch.setattr(pin_actions.subprocess, "run", fake_run)
    assert pin_actions.list_tags("actions/checkout") == {"v1.0.0": SHA_A, "v1": SHA_B}


def test_todos_os_workflows_do_repositorio_estao_fixados_e_confiaveis():
    files = pin_actions.workflow_files(ROOT / d for d in pin_actions.DEFAULT_DIRS)
    assert any(f.name == "rss.yml" for f in files), "o modelo do repositorio privado tambem e conferido"
    for file in files:
        assert pin_actions.check_problems(file.read_text(encoding="utf-8").splitlines()) == [], file.name
