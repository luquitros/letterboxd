// Posteres da TMDB: variantes de tamanho para srcset, sem inventar URL para o que nao e da TMDB.
import assert from "node:assert/strict";
import test from "node:test";

import { POSTER_WIDTHS, posterAt, posterSrcset } from "../../src/letterboxd/static/js/lib/poster.js";

const URL185 = "https://image.tmdb.org/t/p/w185/abc123.jpg";

test("posterAt troca so a largura", () => {
  assert.equal(posterAt(URL185, 92), "https://image.tmdb.org/t/p/w92/abc123.jpg");
  assert.equal(posterAt(URL185, 342), "https://image.tmdb.org/t/p/w342/abc123.jpg");
});

test("posterSrcset lista todas as larguras da TMDB em ordem crescente", () => {
  const parts = posterSrcset(URL185).split(", ");
  assert.equal(parts.length, POSTER_WIDTHS.length);
  assert.deepEqual(
    parts.map((p) => Number(p.split(" ")[1].slice(0, -1))),
    [...POSTER_WIDTHS].sort((a, b) => a - b),
  );
  assert.ok(parts[0].startsWith("https://image.tmdb.org/t/p/w92/abc123.jpg 92w"));
});

test("posterSrcset aceita um subconjunto de larguras", () => {
  assert.equal(
    posterSrcset(URL185, [92, 154]),
    "https://image.tmdb.org/t/p/w92/abc123.jpg 92w, https://image.tmdb.org/t/p/w154/abc123.jpg 154w",
  );
});

test("URLs que nao sao da TMDB ficam como estao e sem srcset", () => {
  for (const url of ["", "https://exemplo.com/p/w185/a.jpg", "http://image.tmdb.org/t/p/w185/a.jpg", "poster.jpg"]) {
    assert.equal(posterSrcset(url), "", url);
    assert.equal(posterAt(url, 342), url, url);
  }
});
