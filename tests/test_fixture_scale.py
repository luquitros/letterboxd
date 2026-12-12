"""A fixture do Lighthouse precisa ter a escala de um historico real e passar na revisao publica."""

from __future__ import annotations

import json
from pathlib import Path

from letterboxd.privacy import check_public_dir
from tests.e2e.fixture_site import REAL_SCALE_FILMS, build_site


def test_fixture_publica_em_escala_real(tmp_path: Path):
    site = build_site(tmp_path / "site", posters=False, public=True, n_films=REAL_SCALE_FILMS)
    stats = json.loads((site / "stats.json").read_text(encoding="utf-8"))
    assert "films" not in stats and "film_meta" not in stats
    assert check_public_dir(site) == []
    data = tmp_path / "site-data"
    watched = (data / "watched.csv").read_text(encoding="utf-8").count("\n") - 1
    diary = (data / "diary.csv").read_text(encoding="utf-8").count("\n") - 1
    assert watched >= 1200 and diary >= 3500
    mapa = (site / "mapa_cinema.html").read_text(encoding="utf-8")
    # os 45 paises da fixture viram codigo ISO e aparecem no mapa (inclusive "Turkey", da TMDB)
    assert mapa.count('class="has') == 45
    assert 'id="TUR" class="has' in mapa
