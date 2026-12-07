// Filtros globais, filtros cruzados, URL, drill-down e graficos por filme.
import assert from "node:assert/strict";
import { test } from "node:test";

import { barList, columns, heatmapYear, pills } from "../../src/letterboxd/static/js/lib/charts.js";
import {
  activeFilters,
  emptyFilters,
  filmsBetween,
  filterFilms,
  filterLabel,
  filtersToSearch,
  heatmapOf,
  isFiltered,
  parseFilters,
  prepareFilms,
  rhythmDrills,
  summarizeFilms,
  toggleFilter,
  uniqueFilms,
} from "../../src/letterboxd/static/js/lib/filters.js";
import { dotLayout, dotPlot, jitter, ratingGroups, releaseChart, scatterChart, scatterData } from "../../src/letterboxd/static/js/lib/plots.js";
import { timelineView, viewFromHeatmap } from "../../src/letterboxd/static/js/lib/stats.js";
import { rhythm } from "../../src/letterboxd/static/js/lib/timeline.js";

// 2023-01-02 e segunda, 2023-01-03 terca, 2023-01-07 sabado, 2023-07-04 terca, 2024-01-02 terca
const ROWS = [
  { n: "A", d: "2023-01-02", y: "1994", r: 4, t: 3.8, v: 900, g: ["Drama"] },
  { n: "B", d: "2023-01-03", y: "1999", r: 4, t: 4.4, v: 40, g: ["Drama", "Crime"] }, // poucos votos
  { n: "C", d: "2023-01-03", y: "2005", r: 5, t: 3.1, v: 5000, g: ["Crime"] },
  { n: "D", d: "2023-01-07", y: "1994", r: 3.5, g: ["Drama"] }, // sem TMDB
  { n: "A", d: "2023-07-04", y: "1994", r: 4, w: 1, t: 3.8, v: 900, g: ["Drama"] }, // reassistido
  { n: "E", d: "2024-01-02", y: "2021", g: [] }, // sem nota
  { n: "X", d: "data invalida", y: "2000" }, // ignorado
];
const films = prepareFilms(ROWS);

test("prepareFilms deriva campos uma vez e ignora linhas sem data valida", () => {
  assert.equal(films.length, 6);
  const a2 = films[4];
  assert.deepEqual([a2.wy, a2.month, a2.weekday, a2.decade, a2.rewatch, a2.rating], ["2023", 7, 2, "1990s", true, 4]);
  assert.equal(films[5].rating, null); // sem nota nao vira 0
  assert.equal(films[3].tmdb, null);
});

test("filtros se combinam com E", () => {
  const f = { ...emptyFilters(), year: "2023", weekday: 2 };
  assert.deepEqual(filterFilms(films, f).map((x) => x.name), ["B", "C", "A"]);
  assert.deepEqual(filterFilms(films, { ...f, genre: "Crime" }).map((x) => x.name), ["B", "C"]);
  assert.deepEqual(filterFilms(films, { ...f, genre: "Crime", rating: 5 }).map((x) => x.name), ["C"]);
  assert.deepEqual(filterFilms(films, { ...emptyFilters(), decade: "1990s", month: 1 }).map((x) => x.name), ["A", "B", "D"]);
  assert.equal(filterFilms(films, { ...f, genre: "Terror" }).length, 0);
});

test("omit ignora so o proprio filtro (grafico mostra as alternativas)", () => {
  const f = { ...emptyFilters(), year: "2023", weekday: 2 };
  assert.equal(filterFilms(films, f, { omit: "weekday" }).length, 5); // todo 2023
  assert.equal(filterFilms(films, f, { omit: "year" }).length, 4); // tercas de qualquer ano
  assert.equal(isFiltered(f, "weekday"), true);
  assert.equal(isFiltered({ ...emptyFilters(), weekday: 2 }, "weekday"), false);
});

test("importacao suspeita fica fora, a menos que incluida", () => {
  const suspected = new Set(["2023-01-03"]);
  assert.deepEqual(filterFilms(films, emptyFilters(), { suspected }).map((x) => x.name), ["A", "D", "A", "E"]);
  assert.equal(filterFilms(films, emptyFilters(), { suspected, includeBulk: true }).length, 6);
});

test("toggleFilter liga, troca e desliga; valores vazios limpam", () => {
  let f = toggleFilter(emptyFilters(), "weekday", "2");
  assert.equal(f.weekday, 2);
  f = toggleFilter(f, "weekday", "3");
  assert.equal(f.weekday, 3);
  f = toggleFilter(f, "weekday", "3");
  assert.equal(f.weekday, null);
  assert.equal(toggleFilter(emptyFilters(), "rating", "4.5").rating, 4.5);
  assert.equal(toggleFilter({ ...emptyFilters(), year: "2023" }, "year", "").year, null); // "Todos"
  assert.equal(toggleFilter(emptyFilters(), "month", "abc").month, null);
});

test("URL: ida e volta preserva filtros e importacao", () => {
  const f = { year: "2023", month: 7, weekday: 2, decade: "1990s", genre: "Crime", rating: 4.5 };
  const search = filtersToSearch(f, true);
  assert.equal(search, "?ano=2023&mes=7&dia=2&decada=1990s&genero=Crime&nota=4.5&massa=1");
  const parsed = parseFilters(search, films);
  assert.deepEqual(parsed.filters, f);
  assert.equal(parsed.includeBulk, true);
  assert.equal(filtersToSearch(emptyFilters(), false), "");
});

test("URL: valores invalidos ou inexistentes sao ignorados", () => {
  const { filters, includeBulk } = parseFilters("?ano=1900&mes=13&dia=9&nota=7&genero=Nada&decada=abc&massa=0", films);
  assert.deepEqual(filters, emptyFilters());
  assert.equal(includeBulk, false);
  assert.equal(parseFilters("?nota=0.7", films).filters.rating, null); // fora do passo de meia estrela
  assert.equal(parseFilters("?mes=", films).filters.month, null);
  assert.equal(parseFilters("?ano=2024&dia=0", films).filters.weekday, 0); // domingo e valido
  assert.equal(parseFilters("?nota=4", films).filters.rating, 4);
});

test("rotulos e lista de filtros ativos", () => {
  const f = { ...emptyFilters(), month: 7, weekday: 2, rating: 4.5 };
  assert.deepEqual(activeFilters(f).map((a) => a.key), ["month", "weekday", "rating"]);
  assert.equal(filterLabel("month", 7), "Mês: julho");
  assert.equal(filterLabel("weekday", 2), "Dia: terças");
  assert.equal(filterLabel("rating", 4.5), "Nota: ★4,5");
  assert.equal(filterLabel("year", "2023"), "Ano 2023");
});

test("dados exibidos batem com o recorte: heatmap, visao e resumo concordam", () => {
  for (const f of [emptyFilters(), { ...emptyFilters(), year: "2023" }, { ...emptyFilters(), genre: "Drama", weekday: 2 }]) {
    const scoped = filterFilms(films, f);
    const heat = heatmapOf(scoped);
    const view = viewFromHeatmap(heat);
    assert.equal(view.viewings, scoped.length);
    assert.equal(Object.values(heat).reduce((a, b) => a + b, 0), scoped.length);
    assert.equal(summarizeFilms(scoped).viewings, scoped.length);
    assert.equal(summarizeFilms(scoped).films, uniqueFilms(scoped).length);
  }
});

test("viewFromHeatmap e timelineView dao os mesmos numeros", () => {
  const heatmap = { "2023-01-02": 2, "2023-02-01": 1, "2024-05-05": 3 };
  const stats = /** @type {any} */ ({ heatmap, bulk_detection: { limit: 8, typical_day: 1, outlier_threshold: 3, candidates: [] } });
  const a = timelineView(stats);
  const b = viewFromHeatmap(heatmap);
  for (const key of ["heatmap", "monthly", "byYear", "viewings", "activeYears", "avgPerYear"]) assert.deepEqual(a[key], b[key]);
});

test("resumo do recorte: unicos, notas e reassistidos", () => {
  const s = summarizeFilms(filterFilms(films, { ...emptyFilters(), year: "2023" }));
  assert.equal(s.viewings, 5);
  assert.equal(s.films, 4); // A foi vista duas vezes
  assert.equal(s.rated, 4);
  assert.equal(s.rewatches, 1);
  assert.equal(s.avgRating, (4 + 4 + 5 + 3.5) / 4);
  assert.deepEqual(s.decades, { "1990s": 3, "2000s": 1 });
  assert.equal(summarizeFilms([]).avgRating, null);
});

test("drill-down: filmes por tras de sequencias, dias duplos e reassistidos", () => {
  const scoped = filterFilms(films, { ...emptyFilters(), year: "2023" });
  const r = rhythm(heatmapOf(scoped));
  const d = rhythmDrills(r, scoped);
  assert.deepEqual(d.dayStreak.map((f) => f.name), ["A", "B", "C"]); // 2 e 3 de janeiro
  assert.deepEqual(d.multiFilmDays.map((f) => f.name), ["B", "C"]);
  assert.deepEqual(d.rewatches.map((f) => f.iso), ["2023-07-04"]);
  assert.deepEqual(filmsBetween(films, "2023-01-07", "2023-07-04").map((f) => f.name), ["D", "A"]);
  // semana: de segunda 2023-01-02 ate o domingo 2023-01-08 inclui o sabado dia 7
  assert.deepEqual(d.weekStreak.map((f) => f.name), ["A", "B", "C", "D"]);
});

test("dispersao: filmes com poucos votos ficam de fora; sem votos no cache entram", () => {
  const { points, skipped } = scatterData(films);
  assert.deepEqual(points.map((f) => f.name).sort(), ["A", "C"]);
  assert.equal(skipped, 1); // B tem 40 votos
  const cacheAntigo = prepareFilms([{ n: "Z", d: "2023-01-01", y: "2000", r: 3, t: 3.5 }]);
  assert.equal(scatterData(cacheAntigo).points.length, 1);
  assert.equal(scatterData(filterFilms(films, { ...emptyFilters(), year: "2024" })).points.length, 0);
});

test("dispersao desenha um ponto por filme e a diagonal; jitter e estavel", () => {
  const { points } = scatterData(films);
  const svg = String(scatterChart(points, { width: 500 }));
  assert.equal((svg.match(/class="plot-dot/g) || []).length, 2);
  assert.match(svg, /plot-diagonal/);
  assert.match(svg, /você deu mais/);
  assert.match(svg, /A \(1994\): você ★4,0 · TMDB ★3,8/);
  assert.equal(jitter("A|1994"), jitter("A|1994"));
  assert.ok(Math.abs(jitter("qualquer")) <= 1);
});

test("ano de lancamento x data: um ponto por visualizacao, reassistidos marcados", () => {
  const svg = String(releaseChart(films, { width: 600 }));
  assert.equal((svg.match(/class="plot-dot/g) || []).length, 6);
  assert.equal((svg.match(/is-rewatch/g) || []).length, 1);
  assert.match(svg, /plot-diagonal/);
  assert.equal(String(releaseChart([], { width: 600 })), "");
  // recorte de um ano so: eixo em meses
  assert.match(String(releaseChart(filterFilms(films, { ...emptyFilters(), year: "2024" }), { width: 600 })), />jan</);
});

test("dot plot: um ponto por filme unico avaliado, coluna selecionada marcada", () => {
  const groups = ratingGroups(films);
  assert.equal(groups.get(4)?.length, 2); // A (uma vez) e B
  assert.equal(groups.get(5)?.length, 1);
  assert.equal([...groups.values()].flat().length, 4); // E sem nota nao entra
  const html = String(dotPlot(groups, { width: 500, selected: 4 }));
  assert.equal((html.match(/<circle/g) || []).length, 4);
  assert.match(html, /data-filter="rating" data-value="4" aria-pressed="true"/);
  assert.match(html, /data-value="5" aria-pressed="false"/);
  assert.match(html, /has-selection/);
  assert.doesNotMatch(String(dotPlot(groups, { width: 500, selected: null })), /has-selection/);
});

test("dotLayout cabe na altura e encolhe os pontos quando a pilha cresce", () => {
  const few = dotLayout(3, 60, 190);
  const many = dotLayout(400, 60, 190);
  assert.ok(few.r > many.r);
  assert.ok(many.rows * many.step <= 190 + 1 || many.rowStep < many.step);
  assert.ok(many.perRow >= 1);
  assert.ok(dotLayout(1, 10, 100).perRow >= 1); // coluna estreita nunca da zero
});

test("barras, colunas e pilulas viram controles de filtro so quando pedido", () => {
  const items = [{ label: "ter", value: 3, key: "2" }, { label: "qua", value: 1, key: "3" }];
  assert.doesNotMatch(String(barList(items)), /data-filter/);
  const bars = String(barList(items, { filter: "weekday", selected: 2 }));
  assert.match(bars, /<button[^>]*class="bar-row bar-row--filter[^"]*is-selected"[^>]*data-filter="weekday" data-value="2" aria-pressed="true"/);
  assert.match(bars, /data-value="3" aria-pressed="false"/);
  assert.match(bars, /has-selection/);
  const cols = String(columns([{ label: "2023", value: 5 }], { filter: "year", selected: "2023" }));
  assert.match(cols, /data-filter="year" data-value="2023" aria-pressed="true"/);
  const p = String(pills([{ value: "", label: "Todos" }, { value: "2023", label: "2023" }], "2023", "Ano", "year"));
  assert.match(p, /data-value="" data-filter="year" aria-pressed="false"/);
  assert.match(p, /data-value="2023" data-filter="year" aria-pressed="true"/);
});

test("heatmap expoe o dia so quando ha filmes (para o drill-down)", () => {
  const svg = String(heatmapYear({ "2023-01-02": 2 }, 2023));
  assert.equal((svg.match(/data-day=/g) || []).length, 1);
  assert.match(svg, /data-day="2023-01-02"/);
});
