// Site publico: agregados por ano -> mesmas formas do dashboard local, e o Wrapped sem linhas por filme.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HIDDEN,
  argmaxVisible,
  countText,
  heatClassesOf,
  heatLabels,
  isPublicStats,
  publicView,
  publicYears,
  rhythmOfAgg,
  scopeOfAgg,
  seriesItems,
  yearFromSearch,
} from "../../src/letterboxd/static/js/lib/public.js";
import { availableYears, defaultYear, sourceFromStats, summarize, yearTotals } from "../../src/letterboxd/static/js/wrapped/model.js";
import { buildSlides } from "../../src/letterboxd/static/js/wrapped/slides.js";

const months = (values) => [...values, ...new Array(12 - values.length).fill(0)];

/** @param {Partial<Record<string, any>>} over */
function agg(over) {
  return {
    viewings: 20,
    films: 18,
    rated: 15,
    avg_rating: 3.6,
    rewatches: 3,
    months: months([5, 5, 10]),
    weekdays: [3, 3, 3, 3, 3, 3, 2],
    ratings: [0, 0, 0, 0, 3, 4, 4, 4, 0, 0],
    runtime: [4, 6, 5, 3],
    decades: [
      { name: "1990s", count: 9 },
      { name: "1980s", count: 7 },
      { name: "Outros", count: 2, other: true },
    ],
    genres: [{ name: "Drama", count: 8 }],
    languages: [{ name: "Inglês", count: 10 }],
    directors: [],
    high_ratings: null,
    rhythm: { active_days: 15, day_streak: { length: 3, from: "2023-01-01", to: "2023-01-03" }, week_streak: null, gap: { days: 9, from: "2023-02-01", to: "2023-02-11" } },
    top_day: { iso: "2023-03-04", count: 4 },
    coverage: { viewings: 20, films: 18, rated: 15, tmdb: 17, runtime: 18 },
    ...over,
  };
}

const PUBLIC = {
  public: true,
  total: 40,
  date_source: "diary",
  gerado_em: "2026-12-11",
  by_year: { 2023: 20, 2024: 24 },
  heat: { "2023-01-01": 1, "2023-01-02": 2, "2024-05-05": 3 },
  privacy: { k: 3, optin: [], heat_classes: [{ label: "1–2" }, { label: "3–5" }, { label: "6+" }] },
  ratings: { media_geral: 3.6, media_por_ano: {}, distribuicao: {} },
  year_edges: { 2023: { first: { name: "Abertura", year: "1990" }, last: { name: "Fecho", year: "1985" } } },
  bulk_days: [],
  years: {
    all: agg({ viewings: 44, films: 38 }),
    2023: agg({ months: months([5, null, null, 10]) }),
    2024: agg({ viewings: 24, months: months([0, 0, 0, 0, 24]) }),
  },
};

test("reconhece o stats publico e lista os anos com filtro", () => {
  assert.equal(isPublicStats(PUBLIC), true);
  assert.equal(isPublicStats({ public: true }), false);
  assert.deepEqual(publicYears(PUBLIC), ["2023", "2024"]);
  assert.equal(yearFromSearch("?ano=2024", ["2023", "2024"]), "2024");
  assert.equal(yearFromSearch("?ano=2019", ["2023", "2024"]), null);
});

test("view publica: meses omitidos ficam null e marcados, nunca 0; serie aparada nas pontas", () => {
  const v = publicView(PUBLIC, "2023");
  assert.deepEqual(Object.keys(v.byYear), ["2023"]);
  assert.equal(v.monthly["2023-02"], null, "mes protegido nao vira zero");
  assert.equal(v.monthly["2023-03"], null);
  assert.equal(v.monthly["2023-01"], 5);
  assert.ok(v.hidden.has("2023-02") && v.hidden.has("2023-03"));
  assert.ok(!("2023-05" in v.monthly), "meses vazios depois do ultimo registro saem da serie");
  const all = publicView(PUBLIC, null);
  assert.equal(all.viewings, 44);
  assert.equal(all.activeYears, 2);
  assert.deepEqual(Object.keys(all.heatmap), [], "o heatmap exato nao existe no publico");
});

test("recorte e ritmo no formato do local, sem 'dias com 2+'", () => {
  const scope = scopeOfAgg(PUBLIC.years["2023"]);
  assert.deepEqual(scope.decades, { "1990s": 9, "1980s": 7 }, "'Outros' nao e uma decada");
  const r = rhythmOfAgg(PUBLIC.years["2023"]);
  assert.equal(r.multiFilmDays, null);
  assert.equal(r.dayStreak.length, 3);
});

test("series com omitidos: '—' e explicacao, nunca um zero falso", () => {
  const items = seriesItems([4, null, 0], ["a", "b", "c"]);
  assert.equal(items[1].display, HIDDEN);
  assert.match(items[1].title, /omitido/);
  assert.equal(items[2].display, undefined);
  assert.equal(argmaxVisible([2, null, 7, 7]), 2);
  assert.equal(argmaxVisible([null, 0]), null);
  assert.equal(countText(null, "filme", "filmes"), "— filmes");
  assert.equal(countText(1, "filme", "filmes"), "1 filme");
});

test("heatmap publico: so classes do ano pedido", () => {
  assert.deepEqual(heatClassesOf(PUBLIC, "2023"), { "2023-01-01": 1, "2023-01-02": 2 });
  assert.deepEqual(heatLabels(PUBLIC), ["1–2", "3–5", "6+"]);
});

test("wrapped publico: anos, resumo e slides a partir dos agregados", () => {
  const source = sourceFromStats(/** @type {any} */ (PUBLIC), "");
  assert.equal(source.detailed, false);
  assert.deepEqual(availableYears(source), ["2024", "2023"]);
  assert.equal(defaultYear(source), "2024");
  assert.deepEqual(yearTotals(source, false), { 2023: 20, 2024: 24 });

  const s = summarize(source, "2023");
  assert.equal(s.films, 20);
  assert.equal(s.peak?.value, 10, "o pico ignora meses omitidos");
  assert.equal(s.multiFilmDays, 0);
  assert.deepEqual(s.first, { name: "Abertura", iso: "" });
  assert.equal(s.topDecade?.decade, "1990s");

  const slides = buildSlides(source, s, "2023");
  const text = JSON.stringify(slides);
  assert.ok(slides.some((sl) => sl.id === "pontas"), "primeiro e ultimo continuam, sem data");
  assert.ok(!/Dias com 2\+ filmes/.test(text));
  assert.ok(!/\d{1,2} (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez) 20\d\d/.test(JSON.stringify(slides.find((sl) => sl.id === "pontas"))));
  const comparacao = slides.find((sl) => sl.id === "comparacao");
  assert.ok(comparacao && /24/.test(JSON.stringify(comparacao)), "comparacao usa os totais por ano");

  const all = summarize(source, "all");
  assert.equal(all.films, 40);
  assert.equal(all.series.length, 2);
});
