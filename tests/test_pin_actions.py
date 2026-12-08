import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("pin_actions", ROOT / "scripts" / "pin_actions.py")
assert spec and spec.loader
pin_actions = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pin_actions)

SHA_A = "a" * 40
SHA_B = "b" * 40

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
      - uses: owner/already@""" + SHA_B + """ # v1
      - run: echo uses: nao/e@uma-action
"""


def fake_resolver(calls):
    def resolve(repo, ref):
        calls.append((repo, ref))
        return SHA_A

    return resolve


def test_fixa_por_sha_com_a_tag_no_comentario():
    calls = []
    out = pin_actions.pin_text(WORKFLOW, fake_resolver(calls))
    assert f"        uses: actions/checkout@{SHA_A} # v4\n" in out
    assert f"      - uses: actions/setup-python@{SHA_A} # v5\n" in out
    assert f"      - uses: github/codeql-action/init@{SHA_A} # v3\n" in out
    assert f"owner/already@{SHA_B} # v1" in out
    assert "run: echo uses: nao/e@uma-action" in out
    # cada action/tag e resolvida uma vez so
    assert calls.count(("actions/checkout", "v4")) == 1
    assert ("owner/already", SHA_B) not in calls


def test_check_lista_o_que_falta_fixar():
    missing = pin_actions.unpinned(WORKFLOW.splitlines())
    assert [(repo, ref) for _, repo, ref in missing] == [
        ("actions/checkout", "v4"),
        ("actions/setup-python", "v5"),
        ("github/codeql-action", "v3"),
        ("actions/checkout", "v4"),
    ]


def test_idempotente():
    once = pin_actions.pin_text(WORKFLOW, fake_resolver([]))
    assert pin_actions.pin_text(once, fake_resolver([])) == once
    assert pin_actions.unpinned(once.splitlines()) == []
