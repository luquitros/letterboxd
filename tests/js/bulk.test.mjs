// Testes da deteccao de importacao em massa no navegador (node --test).
import assert from "node:assert/strict";
import test from "node:test";

import { BULK_DAY_LIMIT, bulkInfo, detectBulkDays, typicalDay, withoutBulk } from "../../src/letterboxd/static/js/lib/bulk.js";
import { heatmapYear, quantileBreaks, quantileLevel } from "../../src/letterboxd/static/js/lib/charts.js";
import { statsBulk, timelineView } from "../../src/letterboxd/static/js/lib/stats.js";
import { buildSlides } from "../../src/letterboxd/static/js/wrapped/slides.js";
import { sourceFromExport, summarize } from "../../src/letterboxd/static/js/wrapped/model.js";

/** Um mes de dias normais (1 a 2 filmes). */
function normalDays() {
  /** @type {Record<string, number>} */
  const days = {};
  for (let d = 1; d <= 28; d++) days[`2023-03-${String(d).padStart(2, "0")}`] = 1 + (d % 2);
  return days;
}

test("candidato so com mais de 8 registros", () => {
  const report = detectBulkDays({ ...normalDays(), "2023-07-01": 8, "2023-07-02": 9 });
  assert.equal(BULK_DAY_LIMIT, 8);
  assert.deepEqual(report.candidates.map((d) => d.iso), ["2023-07-02"]);
  assert.equal(report.candidates[0].suspected, true);
  assert.deepEqual(report.candidates[0].reasons, ["fora_do_padrao"]);
});

test("dia cheio dentro do padrao da pessoa nao vira importacao", () => {
  /** @type {Record<string, number>} */
  const heavy = {};
  for (let d = 1; d <= 28; d++) heavy[`2023-05-${String(d).padStart(2, "0")}`] = 6 + (d % 3);
  heavy["2023-06-01"] = 10;
  const report = detectBulkDays(heavy);
  assert.equal(report.typical_day, 8);
  assert.equal(report.outlier_threshold, 24);
  assert.equal(report.candidates[0].suspected, false);
  assert.deepEqual(report.candidates[0].reasons, ["dentro_do_padrao"]);
});

test("dia tipico ignora candidatos", () => {
  assert.equal(typicalDay([1, 1, 2, 30]), 2);
  assert.equal(typicalDay([]), 1);
});

test("withoutBulk nao altera o original", () => {
  const days = { "2023-01-01": 1, "2023-07-23": 40 };
  const filtered = withoutBulk(days, new Set(["2023-07-23"]), false);
  assert.deepEqual(filtered, { "2023-01-01": 1 });
  assert.equal(days["2023-07-23"], 40);
  assert.deepEqual(withoutBulk(days, new Set(["2023-07-23"]), true), days);
});

test("timelineView usa o relatorio do Python e respeita a opcao de incluir", () => {
  const stats = /** @type {any} */ ({
    total: 50,
    heatmap: { "2022-12-31": 2, "2023-01-02": 1, "2023-07-23": 30 },
    bulk_detection: {
      limit: 8,
      typical_day: 2,
      outlier_threshold: 9,
      candidates: [{ iso: "2023-07-23", count: 30, suspected: true, reasons: ["duracao_impossivel", "fora_do_padrao"] }],
    },
  });
  const v = timelineView(stats);
  assert.deepEqual(v.byYear, { 2022: 2, 2023: 1 });
  assert.deepEqual(v.monthly, { "2022-12": 2, "2023-01": 1 });
  assert.equal(v.viewings, 3);
  assert.equal(v.excludedRecords, 30);
  assert.equal(stats.heatmap["2023-07-23"], 30);

  const all = timelineView(stats, { includeBulk: true });
  assert.equal(all.viewings, 33);
  assert.equal(all.byYear["2023"], 31);
  assert.equal(all.excludedRecords, 0);
});

test("stats.json antigo (sem bulk_detection) e classificado pelo heatmap", () => {
  const stats = /** @type {any} */ ({ heatmap: { ...normalDays(), "2023-07-23": 328 } });
  const bulk = statsBulk(stats);
  assert.deepEqual([...bulk.suspected], ["2023-07-23"]);
  assert.equal(bulk.records, 328);
});

test("dia que o Python liberou (duracao plausivel) continua na conta", () => {
  const stats = /** @type {any} */ ({
    heatmap: { "2023-07-23": 9, "2023-07-24": 1 },
    bulk_detection: {
      limit: 8,
      typical_day: 1,
      outlier_threshold: 9,
      candidates: [{ iso: "2023-07-23", count: 9, suspected: false, reasons: ["fora_do_padrao", "duracao_plausivel"] }],
    },
  });
  assert.equal(timelineView(stats).viewings, 10);
  assert.equal(bulkInfo(stats.bulk_detection).suspected.size, 0);
});

test("escala por quantil: um pico nao achata os outros dias", () => {
  const breaks = quantileBreaks([1, 1, 1, 2, 2, 3, 4, 5]);
  assert.deepEqual(breaks, [1, 2, 3]);
  assert.equal(quantileLevel(0, breaks), 0);
  assert.equal(quantileLevel(1, breaks), 1);
  assert.equal(quantileLevel(2, breaks), 2);
  assert.equal(quantileLevel(5, breaks), 4);
  // valores todos iguais: tudo no nivel 1
  assert.deepEqual(quantileBreaks([1, 1, 1]), []);
  assert.equal(quantileLevel(1, []), 1);
});

test("heatmap marca os dias suspeitos e tira o pico da escala", () => {
  const heatmap = { "2023-01-02": 1, "2023-01-03": 2, "2023-07-23": 40 };
  const excluded = String(heatmapYear(heatmap, 2023, { bulk: new Set(["2023-07-23"]) }));
  assert.match(excluded, /class="heat is-bulk" data-level="0" data-bulk="true" data-day="2023-07-23" title="23 jul 2023: 40 registros · importação suspeita \(fora das estatísticas\)"/);
  // sem o pico na escala, o dia de 2 filmes fica no nivel mais alto disponivel
  assert.match(excluded, /data-level="2" data-day="2023-01-03" title="3 jan 2023: 2 filmes"/);
  assert.match(excluded, /importação suspeita/);

  const included = String(heatmapYear(heatmap, 2023, { bulk: new Set(["2023-07-23"]), includeBulk: true }));
  assert.match(included, /data-level="4" data-bulk="true" data-day="2023-07-23" title="23 jul 2023: 40 registros · importação suspeita \(incluída nas estatísticas\)"/);

  const plain = String(heatmapYear({ "2023-01-02": 1 }, 2023));
  assert.doesNotMatch(plain, /is-bulk/);
});

test("export com diario: importacao fica fora de reassistidos, notas, decadas e primeiro filme", () => {
  const diary = [
    { "Watched Date": "2023-01-10", Name: "Primeiro real", Year: "1999", Rating: "4", Rewatch: "" },
    { "Watched Date": "2023-02-10", Name: "Segundo", Year: "2001", Rating: "5", Rewatch: "Yes" },
    ...Array.from({ length: 20 }, (_, i) => ({ "Watched Date": "2023-01-01", Name: `Import ${i}`, Year: "1970", Rating: "1", Rewatch: "Yes" })),
  ];
  const source = sourceFromExport({ diary, files: [] }, "eu");
  const s = summarize(source, "2023");
  assert.equal(s.films, 2);
  assert.equal(s.rewatches, 1);
  assert.equal(s.avgRating, 4.5);
  assert.equal(s.first?.name, "Primeiro real");
  assert.equal(s.topDecade?.decade, "1990s");
  // o aviso aparece no primeiro slide, para a pessoa saber o que ficou de fora
  const aberturaSem = buildSlides(source, s, "2023").find((slide) => slide.id === "abertura");
  assert.match(
    aberturaSem.blocks.find((b) => b.type === "note").text,
    /1 dia de importação em massa ficou de fora/,
  );

  const inc = summarize(source, "2023", { includeBulk: true });
  assert.equal(inc.films, 22);
  assert.equal(inc.rewatches, 21);
  assert.equal(inc.first?.name, "Import 0");
  const aberturaCom = buildSlides(source, inc, "2023", { includeBulk: true }).find((slide) => slide.id === "abertura");
  assert.match(
    aberturaCom.blocks.find((b) => b.type === "note").text,
    /Inclui 20 registros de importação em massa/,
  );
});
