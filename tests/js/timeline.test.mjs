// Metricas de ritmo (sequencias, dias com 2+ filmes, maior pausa) e dados por ano do stats.json.
import assert from "node:assert/strict";
import { test } from "node:test";

import { rewatchesOn, yearEdges } from "../../src/letterboxd/static/js/lib/stats.js";
import {
  activeDays,
  daysInYear,
  longestDayStreak,
  longestGap,
  longestWeekStreak,
  multiFilmDays,
  rhythm,
  weekStart,
} from "../../src/letterboxd/static/js/lib/timeline.js";
import { sourceFromExport, sourceFromStats, summarize } from "../../src/letterboxd/static/js/wrapped/model.js";

test("maior sequencia de dias, com inicio e fim", () => {
  const days = { "2023-01-01": 1, "2023-01-02": 2, "2023-01-03": 1, "2023-01-05": 1, "2023-01-06": 1 };
  assert.deepEqual(longestDayStreak(days), { length: 3, from: "2023-01-01", to: "2023-01-03" });
  assert.equal(longestDayStreak({}), null);
  assert.deepEqual(longestDayStreak({ "2023-05-01": 4 }), { length: 1, from: "2023-05-01", to: "2023-05-01" });
});

test("sequencia de dias atravessa virada de mes, de ano e 29 de fevereiro", () => {
  const days = { "2023-12-31": 1, "2024-01-01": 1, "2024-02-28": 1, "2024-02-29": 1, "2024-03-01": 1 };
  assert.equal(longestDayStreak(days)?.length, 3);
  assert.equal(longestDayStreak(daysInYear(days, "2023"))?.length, 1);
});

test("semana ISO comeca na segunda", () => {
  assert.equal(weekStart("2024-01-01"), "2024-01-01"); // segunda
  assert.equal(weekStart("2024-01-07"), "2024-01-01"); // domingo
  assert.equal(weekStart("2024-01-08"), "2024-01-08");
  assert.equal(weekStart("2023-01-01"), "2022-12-26"); // domingo volta para o ano anterior
});

test("maior sequencia de semanas conta semanas, nao dias", () => {
  const days = {
    "2024-01-01": 1, // semana 1
    "2024-01-07": 3, // mesma semana: nao soma
    "2024-01-10": 1, // semana 2
    "2024-01-21": 1, // semana 3 (domingo)
    "2024-02-05": 1, // semana 6: quebra
  };
  assert.deepEqual(longestWeekStreak(days), { length: 3, from: "2024-01-01", to: "2024-01-15" });
  assert.equal(longestWeekStreak({}), null);
});

test("dias com dois ou mais filmes", () => {
  const days = { "2023-01-01": 1, "2023-01-02": 2, "2023-01-03": 5, "2023-01-04": 0 };
  assert.equal(multiFilmDays(days), 2);
  assert.equal(multiFilmDays(days, 5), 1);
  assert.equal(multiFilmDays({}), 0);
});

test("maior pausa e o intervalo entre dois dias com filme", () => {
  const days = { "2023-01-01": 1, "2023-01-02": 1, "2023-01-10": 1, "2023-03-01": 2, "2023-03-05": 1 };
  // 10 jan -> 1 mar: 49 dias sem filme no meio
  assert.deepEqual(longestGap(days), { days: 49, from: "2023-01-10", to: "2023-03-01" });
  assert.equal(longestGap({ "2023-01-01": 1 }), null); // nao inventa pausa ate hoje
  assert.deepEqual(longestGap({ "2023-01-01": 1, "2023-01-02": 1 }), { days: 0, from: "2023-01-01", to: "2023-01-02" });
});

test("datas invalidas e dias zerados nao entram", () => {
  const days = { "": 3, "2023-1-5": 2, "sem data": 1, "2023-01-05": 0, "2023-01-06": 1 };
  assert.deepEqual(activeDays(days), ["2023-01-06"]);
  assert.equal(rhythm(days).records, 1);
});

test("filtro de ano isola o periodo", () => {
  const days = { "2022-12-30": 2, "2022-12-31": 1, "2023-01-01": 1, "2023-01-02": 2 };
  const r2023 = rhythm(daysInYear(days, "2023"));
  assert.equal(r2023.activeDays, 2);
  assert.equal(r2023.records, 3);
  assert.equal(r2023.multiFilmDays, 1);
  assert.equal(r2023.dayStreak?.length, 2);
  assert.equal(rhythm(daysInYear(days, "all")).dayStreak?.length, 4);
});

const edges = {
  2023: {
    first: { name: "Depois da importacao", year: "2001", iso: "2023-01-09", same_day: 0 },
    last: { name: "Ultimo", year: "1999", iso: "2023-12-30", same_day: 1 },
    first_with_bulk: { name: "Importado", year: "1980", iso: "2023-01-02", same_day: 29 },
    last_with_bulk: { name: "Ultimo", year: "1999", iso: "2023-12-30", same_day: 1 },
  },
  2024: {
    first: null,
    last: null,
    first_with_bulk: { name: "So importacao", year: "1990", iso: "2024-02-02", same_day: 9 },
    last_with_bulk: { name: "So importacao 2", year: "1991", iso: "2024-02-02", same_day: 9 },
  },
};

test("primeiro e ultimo do ano respeitam a escolha sobre importacao", () => {
  const stats = /** @type {any} */ ({ year_edges: edges });
  assert.equal(yearEdges(stats, "2023", false)?.first.name, "Depois da importacao");
  assert.equal(yearEdges(stats, "2023", true)?.first.name, "Importado");
  assert.equal(yearEdges(stats, "2024", false), null); // ano so com importacao
  assert.equal(yearEdges(stats, "2024", true)?.last.name, "So importacao 2");
  assert.equal(yearEdges(stats, "2019", false), null);
  assert.equal(yearEdges(/** @type {any} */ ({}), "2023", false), null); // stats.json antigo
});

test("reassistidos so com diario e so nos dias visiveis", () => {
  const stats = /** @type {any} */ ({ date_source: "diary", rewatch_days: { "2023-01-02": 2, "2023-05-05": 1, "2024-01-01": 1 } });
  assert.equal(rewatchesOn(stats, { "2023-01-02": 4, "2023-05-05": 1 }), 3);
  assert.equal(rewatchesOn(stats, { "2023-05-05": 1 }), 1); // dia de importacao fora
  assert.equal(rewatchesOn({ ...stats, date_source: "watched" }, { "2023-01-02": 1 }), null);
  assert.equal(rewatchesOn({ date_source: "diary" }, { "2023-01-02": 1 }), null); // sem dado, sem numero
});

test("wrapped do site usa year_edges, rewatch_days e as novas metricas", () => {
  const heatmap = { "2023-01-09": 1, "2023-01-10": 2, "2023-12-30": 2 };
  const stats = /** @type {any} */ ({
    gerado_em: "2026-01-01",
    total: 5,
    date_source: "diary",
    heatmap,
    by_decade: {},
    ratings: null,
    year_edges: edges,
    rewatch_days: { "2023-01-10": 1 },
  });
  const s = summarize(sourceFromStats(stats, "eu"), "2023");
  assert.equal(s.first?.name, "Depois da importacao");
  assert.equal(s.last?.name, "Ultimo");
  assert.equal(s.rewatches, 1);
  assert.equal(s.streak, 2);
  assert.equal(s.weekStreak, 1);
  assert.equal(s.multiFilmDays, 2);
  assert.deepEqual(s.gap, { days: 353, from: "2023-01-10", to: "2023-12-30" });
  assert.equal(summarize(sourceFromStats(stats, "eu"), "all").first, null);
});

test("export: diario sem data assistida nao vira visualizacao datada e linhas repetidas contam uma vez", () => {
  const row = (date, watched, name, rewatch = "") => ({ Date: date, Name: name, Year: "2000", Rating: "", Rewatch: rewatch, "Watched Date": watched });
  const source = sourceFromExport(
    {
      files: ["diary.csv"],
      diary: [
        row("2023-01-02", "2023-01-01", "A"),
        row("2023-01-02", "2023-01-01", "A"), // duplicada
        row("2023-01-03", "", "Sem data"), // registro sem data assistida
        row("2023-01-04", "2023-01-02", "B", "Yes"),
        row("2023-01-05", "2023-01-02", "C"),
      ],
      watched: [],
      ratings: [],
      profile: [],
    },
    "eu",
  );
  assert.deepEqual(source.days, { "2023-01-01": 1, "2023-01-02": 2 });
  const s = summarize(source, "2023");
  assert.equal(s.films, 3);
  assert.equal(s.rewatches, 1);
  assert.equal(s.first?.name, "A");
  assert.equal(s.last?.name, "C"); // mesmo dia: vale a ordem de registro
  assert.equal(s.multiFilmDays, 1);
});
