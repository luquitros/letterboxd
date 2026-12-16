// Series no tempo com valores protegidos (D03) e unidades das contagens (D02).
// Um valor omitido no site publico continua desconhecido do JSON ao grafico: nao vira 0, nao entra
// nos extremos e nao e recalculado por diferenca entre totais. Contagens no tempo sao sessoes (com
// diario) ou registros (so watched.csv); titulos unicos sao outra conta.
import assert from "node:assert/strict";
import { test } from "node:test";

import { barList, describeSeries, heatmapClasses, heatmapYear, lineChart, OMITTED, visibleRuns } from "../../src/letterboxd/static/js/lib/charts.js";
import { billboard } from "../../src/letterboxd/static/js/lib/billboard.js";
import { publicView, scopeOfAgg, seriesItems } from "../../src/letterboxd/static/js/lib/public.js";
import { continuousMonths, monthRange, timeUnit } from "../../src/letterboxd/static/js/lib/stats.js";
import { buildSlides } from "../../src/letterboxd/static/js/wrapped/slides.js";
import { sourceFromStats, summarize } from "../../src/letterboxd/static/js/wrapped/model.js";

const LABELS = ["jan", "fev", "mar", "abr", "mai", "jun"];
/** @param {(number | null)[]} values */
const points = (values) => values.map((value, i) => ({ label: LABELS[i], value }));
const OPTS = { label: "Sessões por mês", height: 100, header: /** @type {[string, string]} */ (["Mês", "Sessões"]) };

/** Atributo `d` de um path pela classe (null quando o path nao foi desenhado). @param {string} svg @param {string} cls */
function pathD(svg, cls) {
  return svg.match(new RegExp(`<path class="${cls}" d="([^"]*)"`))?.[1] ?? null;
}
/** Subcaminhos (um por "M") com as coordenadas [x, y] de cada um. @param {string | null} d */
function subpaths(d) {
  if (!d) return [];
  return d
    .split(/(?=M)/)
    .map((part) => [...part.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]));
}
/** x de todas as coordenadas desenhadas (linha, area e marcadores). @param {string} svg */
function drawnXs(svg) {
  return ["chart-line", "chart-area", "chart-dot"].flatMap((cls) => subpaths(pathD(svg, cls)).flat().map(([x]) => x));
}
/** Linhas da tabela "Ver em tabela": [rotulo, valor]. @param {string} svg */
function tableRows(svg) {
  return [...svg.matchAll(/<tr><th scope="row">([^<]*)<\/th><td>([^<]*)<\/td><\/tr>/g)].map((m) => [m[1], m[2]]);
}
/** @param {string} svg */
const descOf = (svg) => svg.match(/<desc id="[^"]+">([^<]*)<\/desc>/)?.[1] ?? "";

test("trechos visiveis: cada valor protegido quebra a serie; zero divulgado e valor", () => {
  assert.deepEqual(visibleRuns([1, null, 2, 3, null, null, 4]), [[0], [2, 3], [6]]);
  assert.deepEqual(visibleRuns([0, 0]), [[0, 1]]);
  assert.deepEqual(visibleRuns([null, null]), []);
  assert.deepEqual(visibleRuns([]), []);
});

test("serie parcial: mes protegido abre lacuna na linha e na area, sem coordenada e sem zero", () => {
  const svg = String(lineChart(points([4, null, 0, 6, null, 6]), OPTS));
  // 6 pontos em 1000 de largura: x = 0, 200, 400, 600, 800, 1000; fev (200) e mai (800) sao protegidos
  assert.ok(!drawnXs(svg).some((x) => x === 200 || x === 800), "mes protegido nao pode virar coordenada");
  const line = subpaths(pathD(svg, "chart-line"));
  assert.deepEqual(line.map((run) => run.map(([x]) => x)), [[400, 600]], "so mar-abr formam linha");
  // zero divulgado fica na base (altura 100 - margem 6), na sua posicao
  assert.deepEqual(line[0][0], [400, 94]);
  const area = subpaths(pathD(svg, "chart-area"));
  assert.equal(area.length, 1, "a area tambem para na lacuna");
  assert.deepEqual([...new Set(area[0].map(([x]) => x))], [400, 600]);
  // jan e jun ficaram sozinhos entre lacunas: viram marcadores, nao linha
  assert.deepEqual(subpaths(pathD(svg, "chart-dot")).map((run) => run[0][0]), [0, 1000]);
  // a posicao no tempo continua: 6 alvos de hover, os protegidos marcados no lugar certo
  const rects = [...svg.matchAll(/<rect x="([^"]+)"[^>]*?( data-omitted="true")?><title>([^<]*)<\/title>/g)];
  assert.equal(rects.length, 6);
  assert.deepEqual(rects.filter((r) => r[2]).map((r) => Number(r[1])), [100, 700]);
  assert.match(rects[1][3], /fev: omitido/);
  assert.deepEqual(tableRows(svg), [["jan", "4"], ["fev", OMITTED], ["mar", "0"], ["abr", "6"], ["mai", OMITTED], ["jun", "6"]]);
  assert.equal(descOf(svg), "6 pontos, de jan (4) a jun (6). Máximo em abr e jun (6 cada), mínimo em mar (0). 2 pontos omitidos.");
  assert.doesNotMatch(svg, /NaN/);
});

test("extremos so com valores divulgados: o protegido nao vira minimo nem maximo", () => {
  const desc = describeSeries(points([5, null, 7, 9]));
  assert.equal(desc, "4 pontos, de jan (5) a abr (9). Máximo em abr (9), mínimo em jan (5). 1 ponto omitido.");
  assert.doesNotMatch(desc, /fev/);
  assert.equal(describeSeries(points([null, 3, 5])), "3 pontos, de jan (omitido) a mar (5). Máximo em mar (5), mínimo em fev (3). 1 ponto omitido.");
  // a escala tambem ignora o protegido: o maior divulgado chega ao topo (margem 6)
  const svg = String(lineChart(points([5, null, 7, 9]), OPTS));
  assert.ok(subpaths(pathD(svg, "chart-line")).flat().some(([, y]) => y === 6));
});

test("ausencia total: nada desenhado, todos os pontos na tabela como omitidos", () => {
  const svg = String(lineChart(points([null, null, null]), OPTS));
  assert.equal(pathD(svg, "chart-line"), null);
  assert.equal(pathD(svg, "chart-area"), null);
  assert.equal(pathD(svg, "chart-dot"), null);
  assert.equal((svg.match(/data-omitted="true"/g) || []).length, 3);
  assert.deepEqual(tableRows(svg), [["jan", OMITTED], ["fev", OMITTED], ["mar", OMITTED]]);
  assert.equal(descOf(svg), "3 pontos, de jan a mar, todos omitidos.");
  assert.doesNotMatch(svg, /NaN|Infinity/);
  const single = String(lineChart(points([null]), OPTS));
  assert.equal(descOf(single), "jan: omitido.");
  assert.doesNotMatch(single, /NaN|Infinity|chart-(line|area|dot)/);
});

test("empate: o resumo cita todos os pontos empatados", () => {
  assert.equal(
    describeSeries(points([3, 7, 7, null, 3])),
    "5 pontos, de jan (3) a mai (3). Máximo em fev e mar (7 cada), mínimo em jan e mai (3 cada). 1 ponto omitido.",
  );
  assert.equal(describeSeries(points([4, null, 4])), "3 pontos, de jan (4) a mar (4). Todos os valores divulgados são iguais: jan e mar (4 cada). 1 ponto omitido.");
  assert.equal(describeSeries(points([2, 2, 2, 2, 2, 1])), "6 pontos, de jan (2) a jun (1). Máximo em jan, fev, mar e mais 2 (2 cada), mínimo em jun (1).");
});

test("ponto isolado: vira marcador no lugar dele, sem linha nem area", () => {
  const svg = String(lineChart(points([null, 5, null]), OPTS));
  assert.equal(pathD(svg, "chart-line"), null);
  assert.equal(pathD(svg, "chart-area"), null);
  // segmento de comprimento zero com ponta redonda: continua um ponto com preserveAspectRatio="none"
  assert.deepEqual(subpaths(pathD(svg, "chart-dot")), [[[500, 6], [500, 6]]]);
  assert.match(svg, /class="chart-dot"[^>]*stroke-linecap="round"/);
  assert.equal(descOf(svg), "3 pontos, de jan (omitido) a mar (omitido). Único valor divulgado: fev (5). 2 pontos omitidos.");
  const one = String(lineChart(points([5]), OPTS));
  assert.deepEqual(subpaths(pathD(one, "chart-dot")), [[[500, 6], [500, 6]]], "serie de um ponto fica no meio");
  assert.equal(descOf(one), "jan: 5.");
});

test("zero divulgado continua zero e na sua posicao, entre lacunas", () => {
  const svg = String(lineChart(points([2, 0, null, 0, 2]), OPTS));
  const line = subpaths(pathD(svg, "chart-line"));
  assert.deepEqual(line.map((run) => run.map(([x]) => x)), [[0, 250], [750, 1000]]);
  assert.deepEqual([line[0][1], line[1][0]], [[250, 94], [750, 94]]);
  assert.ok(!drawnXs(svg).includes(500));
  assert.deepEqual(tableRows(svg).map(([, v]) => v), ["2", "0", OMITTED, "0", "2"]);
});

test("serie mensal continua: mes sem registro e 0 no local; protegido continua null", () => {
  assert.deepEqual(monthRange("2023-11", "2024-02"), ["2023-11", "2023-12", "2024-01", "2024-02"]);
  assert.deepEqual(continuousMonths({ "2023-01": 2, "2023-03": 1 }).map((p) => p.value), [2, 0, 1]);
  assert.deepEqual(continuousMonths({ "2023-01": 2, "2023-02": null, "2023-03": 1 }).map((p) => p.value), [2, null, 1]);
  assert.deepEqual(continuousMonths({}), []);
});

/** @param {(number | null)[]} head */
const months12 = (head) => [...head, ...new Array(12 - head.length).fill(0)];
/** @param {Record<string, any>} over */
const yearAgg = (over) => ({
  viewings: 12,
  films: 10,
  rated: 9,
  avg_rating: 3.5,
  rewatches: 2,
  months: months12([]),
  weekdays: [2, 2, 2, 2, 2, 1, 1],
  ratings: new Array(10).fill(0),
  runtime: [3, 3, 3, 3],
  decades: [{ name: "1990s", count: 6 }],
  genres: [],
  languages: [],
  directors: [],
  high_ratings: null,
  rhythm: { active_days: 8, day_streak: null, week_streak: null, gap: null },
  top_day: null,
  coverage: { viewings: 12, films: 10, rated: 9, tmdb: 10, runtime: 10 },
  ...over,
});

// 2022 nao e publico (poucas visualizacoes): fica fora de `years`, mas os meses existem
const STATS = {
  public: true,
  total: 30,
  date_source: "diary",
  gerado_em: "2026-12-11",
  heat: {},
  privacy: { k: 3, optin: [], heat_classes: [] },
  bulk_days: [],
  year_edges: {},
  years: {
    all: yearAgg({ viewings: 23, films: 20, months: months12([4, 0, 3, 0, 8, 6, 0, 0, 0, 0, 0, 2]) }),
    2021: yearAgg({ viewings: 9, films: 8, months: months12([0, 0, 3, null, null, 6]) }),
    2023: yearAgg({ viewings: 12, films: 10, rewatches: null, months: months12([4, 0, null, null, 8]) }),
  },
};

test("view publica: protegido fica null, ano sem bloco publico vira lacuna, zeros de dentro ficam", () => {
  const v = publicView(STATS, null);
  const keys = Object.keys(v.monthly).sort();
  assert.equal(keys[0], "2021-03", "zeros divulgados antes do primeiro registro saem");
  assert.equal(keys[keys.length - 1], "2023-05", "e os do fim tambem");
  assert.equal(v.monthly["2021-04"], null);
  assert.equal(v.monthly["2021-05"], null);
  // 2021 tem 9 visualizacoes e 3 + 6 divulgadas: a diferenca (0) nao e atribuida aos protegidos
  assert.notEqual(v.monthly["2021-04"], 0);
  assert.equal(v.monthly["2021-07"], 0, "zero divulgado dentro da serie continua 0");
  assert.equal(v.monthly["2023-02"], 0);
  for (const key of monthRange("2022-01", "2022-12")) {
    assert.equal(v.monthly[key], null, `${key}: ano fora do site publico e desconhecido, nao 0`);
    assert.ok(v.hidden.has(key));
  }
  assert.equal(v.hidden.size, 2 + 12 + 2);
  assert.deepEqual(v.byYear, { 2021: 9, 2023: 12 });
  assert.equal(v.viewings, 21);
  const series = continuousMonths(v.monthly);
  assert.equal(series.length, 27);
  assert.equal(series.filter((p) => p.value === null).length, 16);

  const y = publicView(STATS, "2023");
  assert.deepEqual(Object.keys(y.monthly).sort(), ["2023-01", "2023-02", "2023-03", "2023-04", "2023-05"]);
  assert.deepEqual(Object.values(y.monthly), [4, 0, null, null, 8]);
  assert.deepEqual([...y.hidden].sort(), ["2023-03", "2023-04"]);
});

test("view publica: ano todo protegido fica inteiro como lacuna; ano todo zero nao desenha nada", () => {
  const hidden = { ...STATS, years: { all: STATS.years.all, 2024: yearAgg({ months: new Array(12).fill(null) }) } };
  const v = publicView(hidden, "2024");
  assert.equal(Object.keys(v.monthly).length, 12);
  assert.ok(Object.values(v.monthly).every((n) => n === null));
  const empty = { ...STATS, years: { all: STATS.years.all, 2024: yearAgg({ months: new Array(12).fill(0) }) } };
  assert.deepEqual(publicView(empty, "2024").monthly, {});
});

test("recorte publico: titulos e revisitas omitidos ficam null, nunca viewings - films", () => {
  const scope = scopeOfAgg(STATS.years["2023"]);
  assert.equal(scope.viewings, 12);
  assert.equal(scope.films, 10);
  assert.equal(scope.rewatches, null);
  assert.equal(scopeOfAgg(yearAgg({ films: null, rewatches: null })).films, null);
});

test("barras: valor protegido sem barra, fora da escala e do destaque; zero divulgado continua", () => {
  const items = seriesItems([4, null, 0], ["a", "b", "c"]);
  assert.equal(items[1].omitted, true);
  assert.equal(items[2].omitted, undefined);
  const out = String(barList(items));
  const rows = [...out.matchAll(/<li class="bar-row([^"]*)"( data-omitted="true")?[^>]*>.*?--w:(\d+)%.*?<span class="bar-value">([^<]*)</gs)];
  assert.deepEqual(
    rows.map((m) => [m[1].trim(), Boolean(m[2]), Number(m[3]), m[4]]),
    [
      ["is-peak", false, 100, "4"],
      ["", true, 0, "—"],
      ["", false, 1, "0"],
    ],
  );
  // so omitidos: nenhum destaque, nenhuma barra
  const none = String(barList(seriesItems([null, null], ["a", "b"])));
  assert.doesNotMatch(none, /is-peak/);
  assert.equal((none.match(/--w:0%/g) || []).length, 2);
  // como filtro, a linha omitida continua clicavel e marcada
  assert.match(String(barList(seriesItems([null, 2], ["seg", "ter"], ["1", "2"]), { filter: "weekday" })), /data-omitted="true" data-filter="weekday" data-value="1"/);
});

test("unidade das contagens no tempo: sessao com diario, registro so com watched.csv", () => {
  assert.deepEqual(timeUnit("diary"), { one: "sessão", many: "sessões", Many: "Sessões", basis: "pela data da sessão, do diário" });
  const watched = timeUnit("watched");
  assert.deepEqual([watched.one, watched.many, watched.Many], ["registro", "registros", "Registros"]);
  assert.match(watched.basis, /data de registro/);
  assert.match(watched.basis, /não pela data da sessão/);
  assert.deepEqual(timeUnit(undefined), watched, "stats.json antigo, sem date_source, vem do watched.csv");
});

test("heatmaps nomeiam a contagem do dia pela unidade e marcam mes protegido na tabela", () => {
  const plain = String(heatmapYear({ "2023-01-02": 2 }, 2023));
  assert.match(plain, /2 jan 2023: 2 filmes/, "sem unidade, o padrao antigo continua");
  const diary = String(heatmapYear({ "2023-01-02": 2, "2023-01-03": 1 }, 2023, { unit: ["sessão", "sessões"] }));
  assert.match(diary, /title="2 jan 2023: 2 sessões"/);
  assert.match(diary, /title="3 jan 2023: 1 sessão"/);
  assert.match(diary, /aria-label="Dias com sessões em 2023"/);
  assert.match(diary, /<caption>Sessões por mês em 2023<\/caption>/);
  assert.match(diary, /<th scope="col">Sessões<\/th><th scope="col">Dias com sessão<\/th>/);
  assert.doesNotMatch(diary, /filmes?\b/);

  const classes = String(
    heatmapClasses({ "2023-01-02": 1 }, 2023, { labels: ["1–2", "3–5", "6+"], months: months12([5, null, 0]), unit: ["registro", "registros"] }),
  );
  assert.match(classes, /title="2 jan 2023: 1–2 registros"/);
  assert.match(classes, /registros no dia:/);
  assert.match(classes, /<caption>Registros por mês em 2023<\/caption>/);
  assert.match(classes, /<th scope="row">fevereiro<\/th><td>omitido<\/td>/);
  assert.match(classes, /<th scope="row">março<\/th><td>0<\/td>/);
});

test("contrato Summary x PublicAgg: no ano, Summary.films sao entradas; titulos vem de PublicAgg.films", () => {
  const source = sourceFromStats(/** @type {any} */ (STATS), "");
  const s = summarize(source, "2023");
  assert.equal(s.films, STATS.years["2023"].viewings, "Summary.films do ano = entradas (sessoes), nao titulos unicos");
  assert.notEqual(s.films, STATS.years["2023"].films);
  assert.equal(s.rewatches, null, "revisita omitida continua omitida (nao e viewings - films)");
  assert.equal(s.peak?.value, 8, "o pico ignora meses protegidos");
  assert.equal(summarize(source, "all").films, STATS.total, "no historico, Summary.films = titulos do catalogo");

  const poster = billboard(source, s, []);
  assert.ok(poster);
  assert.equal(poster.first, "10 títulos.");
  assert.equal(poster.second, "12 sessões.");
  assert.equal(poster.caption, "Sessões por mês · 2023");
  assert.deepEqual(
    poster.bars.slice(0, 6).map((b) => [b.value, b.state]),
    [
      ["4", ""],
      ["0", "zero"],
      ["—", "protected"],
      ["—", "protected"],
      ["8", "peak"],
      ["0", "zero"],
    ],
  );
  assert.match(poster.key, /— valor protegido/);
  assert.match(poster.key, /0 sem registros/);
  assert.equal(poster.note?.title, "Maio liderou.");
  assert.match(poster.note?.detail || "", /^8 sessões no mês\. Só entram na comparação os meses divulgados\.$/);

  // titulos protegidos: o cartaz mostra so as sessoes, sem estimar titulos
  const hiddenTitles = sourceFromStats(/** @type {any} */ ({ ...STATS, years: { ...STATS.years, 2023: { ...STATS.years["2023"], films: null } } }), "");
  const masked = billboard(hiddenTitles, summarize(hiddenTitles, "2023"), []);
  assert.equal(masked?.first, "12 sessões.");
  assert.doesNotMatch(JSON.stringify(masked), /títulos/);

  // so watched.csv: registros, sem separar titulos de sessoes
  const watched = sourceFromStats(/** @type {any} */ ({ ...STATS, date_source: "watched" }), "");
  const registered = billboard(watched, summarize(watched, "2023"), []);
  assert.equal(registered?.first, "12 registros.");
  assert.equal(registered?.caption, "Registros por mês · 2023");
});

test("retrospectiva publica: revisitas so quando divulgadas, com o numero publicado", () => {
  const source = sourceFromStats(/** @type {any} */ (STATS), "");
  const hidden = JSON.stringify(buildSlides(source, summarize(source, "2023"), "2023"));
  assert.doesNotMatch(hidden, /revisita/i, "revisita omitida nao aparece nem estimada");
  const shown = JSON.stringify(buildSlides(source, summarize(source, "2021"), "2021"));
  const found = [...shown.matchAll(/(\d+) filmes? foram revisitas/g)].map((m) => Number(m[1]));
  assert.deepEqual(found, [STATS.years["2021"].rewatches]);
  assert.notEqual(found[0], STATS.years["2021"].viewings - STATS.years["2021"].films);
});
