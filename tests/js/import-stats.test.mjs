import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeDate, statsFromExport } from "../../src/letterboxd/static/js/lib/import-stats.js";
import { footerText } from "../../src/letterboxd/static/js/wrapped/card.js";
import { sourceFromStats, summarize } from "../../src/letterboxd/static/js/wrapped/model.js";

test("diário sem lista conta títulos distintos, sessões por data e revisitas explícitas", () => {
  const first = { Name: "Alfa", Year: "1997", "Watched Date": "2023-12-31", Date: "2024-01-01", Rating: "4" };
  const stats = statsFromExport({
    files: [],
    diary: [first, first, { ...first, "Watched Date": "2024-01-10", Rewatch: "Yes" }, { ...first, "Watched Date": "2024-04-10" }],
  });
  assert.equal(stats.total, 1);
  assert.deepEqual(stats.by_decade, { "1990s": 1 });
  assert.deepEqual(stats.by_year, { 2023: 1, 2024: 2 });
  assert.equal(stats.viewings, 3);
  assert.equal(stats.rewatches, 1);
  assert.equal(stats.ratings.total_avaliados, 1);
  const source = sourceFromStats(stats, "");
  assert.equal(summarize(source, "all").films, 1);
  assert.equal(summarize(source, "2024").films, 2);
});

test("catálogo mantém títulos sem diário e evita confundir a data da nota com a da sessão", () => {
  const film = { Name: "Alfa", Year: "1997" };
  const stats = statsFromExport({
    files: [],
    watched: [{ ...film, Date: "2021-08-24" }, { ...film, Date: "2021-08-24", Year: "2014" }],
    diary: [{ ...film, "Watched Date": "2019-03-01" }],
    ratings: [{ ...film, Date: "2025-03-02", Rating: "5" }],
  });
  assert.equal(stats.total, 2);
  assert.deepEqual(stats.by_year, { 2019: 1 });
  assert.deepEqual(stats.ratings.media_por_ano, { 2025: 5 });
  assert.equal(stats.films[0].r, 5);
  assert.deepEqual(stats.ratings.distribuicao, { "5.0": 1 });
  assert.deepEqual(stats.ratings.nota_maxima, [{ name: "Alfa", year: "1997" }]);
});

test("só watched usa registro, notas válidas e ignora dados pessoais supérfluos", () => {
  const film = { Name: "Alfa", Year: "2001", Date: "2024-02-29", Tags: "nao guardar" };
  const stats = statsFromExport({
    files: [], watched: [film, { ...film, Name: "Beta" }], profile: [{ Username: "nao guardar" }],
    ratings: [{ ...film, Rating: "3.5" }, { ...film, Name: "Beta", Rating: "21" }],
  });
  assert.equal(stats.date_source, "watched");
  assert.equal(stats.rewatches, undefined);
  assert.equal(stats.ratings.media_geral, 3.5);
  assert.equal(stats.films[0].r, 3.5);
  assert.equal(stats.films[1].r, undefined);
  assert.doesNotMatch(JSON.stringify(stats), /nao guardar/);
});

test("datas inexistentes não são corrigidas para o mês seguinte", () => {
  for (const invalid of ["2001-02-29", "2024-04-31", "2018-99-01", "0000-01-01", "2024-00-17", "2024-04-22abc"]) {
    assert.equal(normalizeDate(invalid), null);
  }
  assert.equal(normalizeDate("2024-02-29 12:30:00"), "2024-02-29");
  assert.throws(() => statsFromExport({ files: [], diary: [{ Date: "2024-01-01", Name: "Filme", "Watched Date": "" }] }), /datas válidas/);
});

test("apagar o nome do Wrapped remove o link do perfil da prévia e da imagem", () => {
  assert.equal(footerText({ name: "  ", user: "perfil" }), "meu · cinema");
  assert.equal(footerText({ name: "Cine", user: "perfil" }), "Cine · cinema");
});
