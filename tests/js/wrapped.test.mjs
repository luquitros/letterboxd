// Testes do Wrapped no navegador (rodar com: node --test tests/js/)
import assert from "node:assert/strict";
import { test } from "node:test";

import { strToU8, zipSync } from "../../src/letterboxd/static/vendor/fflate.js";
import { parseCsv } from "../../src/letterboxd/static/js/wrapped/csv.js";
import { pickExportPath, readExportZip } from "../../src/letterboxd/static/js/wrapped/export.js";
import {
  availableYears,
  defaultYear,
  normalizeDate,
  sourceFromExport,
  sourceFromStats,
  summarize,
} from "../../src/letterboxd/static/js/wrapped/model.js";

const WATCHED = `Date,Name,Year,Letterboxd URI
2023-07-23,"Crouching Tiger, Hidden Dragon",2000,x
2023-07-23,Akira,1988,x
2023-07-23,Perfect Blue,1997,x
`;

const DIARY = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2023-01-11,Akira,1988,x,4.5,,,2023-01-10
2023-01-12,Perfect Blue,1997,x,5,,,2023-01-11
2023-03-02,"Crouching Tiger, Hidden Dragon",2000,x,3,,,2023-03-01
2024-06-02,Akira,1988,x,5,Yes,,2024-06-01
`;

test("parseCsv lida com aspas, virgulas, BOM e CRLF", () => {
  const rows = parseCsv('﻿Name,Note\r\n"A, B","diz ""oi""\nem duas linhas"\r\nC,\r\n');
  assert.deepEqual(rows, [
    { Name: "A, B", Note: 'diz "oi"\nem duas linhas' },
    { Name: "C", Note: "" },
  ]);
});

test("pickExportPath ignora deleted/ e orphaned/ e prefere a raiz", () => {
  const paths = ["deleted/diary.csv", "orphaned/diary.csv", "export/diary.csv", "diary.csv"];
  assert.equal(pickExportPath(paths, "diary"), "diary.csv");
  assert.equal(pickExportPath(["deleted/watched.csv"], "watched"), undefined);
});

test("readExportZip le os CSVs do zip do Letterboxd", () => {
  const zip = zipSync({
    "watched.csv": strToU8(WATCHED),
    "diary.csv": strToU8(DIARY),
    "profile.csv": strToU8("Date Joined,Username\n2019-01-01,cinefila\n"),
    "deleted/diary.csv": strToU8("Date,Name\n"),
    "likes/films.csv": strToU8("Date,Name\n"),
  });
  const data = readExportZip(zip);
  assert.equal(data.watched?.length, 3);
  assert.equal(data.diary?.length, 4);
  assert.equal(data.profile?.[0].Username, "cinefila");
  assert.equal(data.ratings, undefined);
});

test("export com diary usa datas reais, reassistidos e usuario do perfil", () => {
  const source = sourceFromExport(
    { watched: parseCsv(WATCHED), diary: parseCsv(DIARY), profile: [{ Username: "cinefila" }], files: [] },
    "fallback",
  );
  assert.equal(source.user, "cinefila");
  assert.equal(source.dateSource, "diary");
  assert.deepEqual(availableYears(source), ["2024", "2023"]);

  const y2023 = summarize(source, "2023");
  assert.equal(y2023.films, 3);
  assert.equal(y2023.peak?.long, "janeiro");
  assert.equal(y2023.peak?.value, 2);
  assert.equal(y2023.streak, 2);
  assert.equal(y2023.avgRating, 4.17);
  assert.equal(y2023.rewatches, 0);
  assert.equal(y2023.first?.name, "Akira");
  assert.equal(y2023.last?.name, "Crouching Tiger, Hidden Dragon");
  assert.equal(y2023.share, 0.75);
  assert.equal(y2023.topDay?.bulk, false);

  const y2024 = summarize(source, "2024");
  assert.equal(y2024.rewatches, 1);

  const all = summarize(source, "all");
  assert.equal(all.kind, "all");
  assert.equal(all.films, 3); // filmes unicos do watched.csv
  assert.equal(all.title, "2023–24");
  assert.deepEqual(all.series.map((p) => p.value), [3, 1]);
});

test("export so com watched exclui importacao em massa por padrao e permite incluir", () => {
  const rows = [
    ...Array.from({ length: 25 }, (_, i) => ({ Date: "2023-07-23", Name: `F${i}`, Year: "2001" })),
    { Date: "2023-08-01", Name: "Normal", Year: "1999" },
    { Date: "2023-08-02", Name: "Outro", Year: "1985" },
  ];
  const source = sourceFromExport({ watched: rows, files: [] }, "eu");
  assert.equal(source.dateSource, "watched");
  assert.deepEqual([...source.bulk.suspected], ["2023-07-23"]);
  assert.equal(source.days["2023-07-23"], 25); // dado bruto preservado

  const summary = summarize(source, "2023");
  assert.equal(summary.films, 2);
  assert.equal(summary.topDay?.count, 1);
  assert.equal(summary.topDay?.bulk, false);
  assert.equal(summary.peak?.long, "agosto");
  assert.deepEqual(summary.bulk, { days: 1, records: 25, first: { iso: "2023-07-23", count: 25 }, included: false });
  assert.equal(summary.rewatches, null);

  const withBulk = summarize(source, "2023", { includeBulk: true });
  assert.equal(withBulk.films, 27);
  assert.equal(withBulk.topDay?.count, 25);
  assert.equal(withBulk.topDay?.bulk, true);
  assert.equal(withBulk.bulk.included, true);

  const all = summarize(source, "all");
  assert.equal(all.films, 27); // filmes unicos do catalogo nao mudam
});

test("export vazio gera erro claro", () => {
  assert.throws(() => sourceFromExport({ files: [] }, "eu"), /watched\.csv/);
});

test("fonte a partir do stats.json do site", () => {
  const stats = {
    gerado_em: "2026-04-10",
    total: 12,
    active_years: 2,
    avg_per_year: 6,
    top_day: { date: "", count: 0 },
    by_year: { 2023: 10, 2024: 2 },
    by_decade: { "1990s": 3, "2000s": 9 },
    monthly: {},
    heatmap: { "2023-03-01": 4, "2023-03-02": 6, "2024-01-05": 2 },
    ratings: { total_avaliados: 5, media_geral: 3.4, distribuicao: {}, media_por_ano: { 2023: 3.1 }, nota_maxima: [] },
  };
  const source = sourceFromStats(stats, "luquitros");
  assert.equal(defaultYear(source), "2023");
  const summary = summarize(source, "2023");
  assert.equal(summary.films, 10);
  assert.equal(summary.peak?.long, "março");
  assert.equal(summary.avgRating, 3.1);
  assert.equal(summary.rewatches, null);
  assert.equal(summarize(source, "all").avgRating, 3.4);
  assert.deepEqual(summarize(source, "all").topDecade, { decade: "2000s", share: 0.75 });
});

test("normalizeDate aceita data com hora e rejeita lixo", () => {
  assert.equal(normalizeDate("2023-07-23 10:00:00"), "2023-07-23");
  assert.equal(normalizeDate("23/07/2023"), null);
  assert.equal(normalizeDate(undefined), null);
});
