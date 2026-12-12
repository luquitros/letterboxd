// @ts-check
// Modelo do Wrapped: normaliza os dados (do site ou do export) e resume um ano.

import { bulkInfo, detectBulkDays, withoutBulk } from "../lib/bulk.js";
import { prepareFilms, uniqueFilms } from "../lib/filters.js";
import { MONTHS, MONTHS_LONG } from "../lib/format.js";
import { rewatchesOn, statsBulk, yearEdges } from "../lib/stats.js";
import { argmaxVisible, isPublicStats, publicAgg, publicYears } from "../lib/public.js";
import { rhythm } from "../lib/timeline.js";

/**
 * @typedef {{ name: string, iso: string }} FilmDay
 * @typedef {import("../lib/filters.js").Film} Film
 * @typedef {{
 *   origin: "site" | "export",
 *   public: boolean,
 *   user: string,
 *   dateSource: "diary" | "watched",
 *   days: Record<string, number>,
 *   totalFilms: number,
 *   ratingByYear: Record<string, number>,
 *   overallRating: number | null,
 *   films: Film[],
 *   detailed: boolean,
 *   allDecades: Record<string, number>,
 *   bulk: import("../lib/bulk.js").BulkInfo,
 *   stats: import("../lib/stats.js").Stats | null,
 * }} Source
 *
 * As duas origens (site e export) desembocam no mesmo `Film[]` de lib/filters.js.
 * `detailed` e falso num stats.json antigo, sem o registro por visualizacao: ai valem
 * os agregados (`ratingByYear`, `year_edges`). `days` e `films` guardam os dados brutos;
 * a exclusao dos dias de importacao suspeita acontece so em `summarize`.
 *
 * @typedef {{ label: string, value: number }} Point
 * @typedef {{
 *   kind: "year" | "all",
 *   title: string,
 *   films: number,
 *   series: Point[],
 *   peak: { label: string, long: string, value: number } | null,
 *   share: number | null,
 *   activeYears: number,
 *   activeDays: number,
 *   streak: number,
 *   weekStreak: number,
 *   multiFilmDays: number,
 *   gap: { days: number, from: string, to: string } | null,
 *   avgRating: number | null,
 *   rewatches: number | null,
 *   topDecade: { decade: string, share: number } | null,
 *   topDay: { iso: string, count: number, bulk: boolean } | null,
 *   first: FilmDay | null,
 *   last: FilmDay | null,
 *   dateSource: "diary" | "watched",
 *   bulk: { days: number, records: number, first: { iso: string, count: number } | null, included: boolean },
 * }} Summary
 */

/** Normaliza datas do export ("2023-07-23" ou "2023-07-23 12:00"). @param {string | undefined} value */
export function normalizeDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((value || "").trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

/** @param {string | undefined} year */
function decadeOf(year) {
  const y = Number(String(year || "").slice(0, 4));
  return y >= 1870 && y <= 2100 ? `${Math.floor(y / 10) * 10}s` : null;
}

/** @param {Record<string, number>} target @param {string} key @param {number} [by] */
function bump(target, key, by = 1) {
  target[key] = (target[key] || 0) + by;
}

/** @param {number[]} values */
const mean = (values) => Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;

/**
 * Fonte a partir do stats.json do site.
 * @param {import("../lib/stats.js").Stats} stats
 * @param {string} user
 * @returns {Source}
 */
export function sourceFromStats(stats, user) {
  const films = prepareFilms(stats.films, stats.film_meta);
  return {
    origin: "site",
    // versao publicada: o historico por filme fica de fora de proposito (privacidade)
    public: /** @type {{ public?: boolean }} */ (stats).public === true,
    user,
    dateSource: stats.date_source === "diary" ? "diary" : "watched",
    days: stats.heatmap || {},
    totalFilms: stats.total,
    ratingByYear: stats.ratings?.media_por_ano || {},
    overallRating: stats.ratings?.media_geral ?? null,
    films,
    detailed: films.length > 0,
    allDecades: stats.by_decade || {},
    bulk: statsBulk(stats),
    stats,
  };
}

/**
 * Fonte a partir dos CSVs do export.
 * @param {import("./export.js").ExportData} data
 * @param {string} fallbackUser
 * @returns {Source}
 */
export function sourceFromExport(data, fallbackUser) {
  const diaryRows = uniqueRows(data.diary || []);
  // com a coluna "Watched Date", so ela vale: o dia do registro nao vira data de visualizacao
  const hasWatchedDate = diaryRows.some((row) => "Watched Date" in row);
  const diary = diaryRows
    .map((row) => ({ row, iso: normalizeDate(hasWatchedDate ? row["Watched Date"] : row.Date) }))
    .filter((e) => e.iso);
  const watched = uniqueRows(data.watched || [])
    .map((row) => ({ row, iso: normalizeDate(row.Date) }))
    .filter((e) => e.iso);
  const useDiary = diary.length > 0;
  const timeline = /** @type {{ row: Record<string, string>, iso: string }[]} */ (useDiary ? diary : watched);
  if (!timeline.length) {
    throw new Error("Não encontrei o watched.csv nem o diary.csv no que foi enviado.");
  }

  // mesmas linhas curtas do stats.json, para passar pelo mesmo `prepareFilms`.
  // O export nao traz duracao, diretor nem idioma: esses campos ficam vazios.
  /** @type {Record<string, number>} */
  const days = {};
  /** @type {import("../lib/filters.js").FilmRow[]} */
  const rows = [];
  for (const { row, iso } of timeline) {
    bump(days, iso);
    const rating = Number.parseFloat(row.Rating);
    /** @type {import("../lib/filters.js").FilmRow} */
    const record = { n: row.Name || "", d: iso, y: (row.Year || "").trim() };
    // notas do diario contam no ano assistido; sem diario, vem do ratings.csv (abaixo)
    if (useDiary && Number.isFinite(rating) && rating > 0) record.r = rating;
    if (useDiary && (row.Rewatch || "").toLowerCase() === "yes") record.w = 1;
    rows.push(record);
  }
  const films = prepareFilms(rows);

  // decadas do catalogo inteiro (filmes unicos do watched.csv quando existir)
  /** @type {Record<string, number>} */
  const allDecades = {};
  for (const { row } of watched.length ? watched : timeline) {
    const decade = decadeOf(row.Year);
    if (decade) bump(allDecades, decade);
  }

  // sem notas no diario: ratings.csv agrupado pela data da nota
  /** @type {Record<string, number>} */
  const ratingByYear = {};
  const fromRatings = groupRatingsByYear(data.ratings || []);
  for (const [year, values] of Object.entries(fromRatings)) ratingByYear[year] = mean(values);
  const diaryRatings = films.flatMap((f) => (f.rating === null ? [] : [f.rating]));
  const allRatings = diaryRatings.length ? diaryRatings : Object.values(fromRatings).flat();

  const username = (data.profile?.[0]?.Username || "").trim();
  return {
    origin: "export",
    public: false,
    user: username || fallbackUser,
    dateSource: useDiary ? "diary" : "watched",
    days,
    totalFilms: watched.length || timeline.length,
    ratingByYear,
    overallRating: allRatings.length ? mean(allRatings) : null,
    films,
    detailed: films.length > 0,
    allDecades,
    bulk: bulkInfo(detectBulkDays(days)),
    stats: null,
  };
}

/** Remove linhas identicas (export duplicado), mantendo a ordem. @param {Record<string, string>[]} rows */
export function uniqueRows(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = JSON.stringify(Object.entries(row));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** @param {Record<string, string>[]} rows */
function groupRatingsByYear(rows) {
  /** @type {Record<string, number[]>} */
  const out = {};
  for (const row of rows) {
    const iso = normalizeDate(row.Date);
    const rating = Number.parseFloat(row.Rating);
    if (!iso || !Number.isFinite(rating) || rating <= 0) continue;
    (out[iso.slice(0, 4)] ||= []).push(rating);
  }
  return out;
}

/** Anos com registros (dados brutos), do mais recente para o mais antigo. @param {Source} source */
export function availableYears(source) {
  if (isPublicSource(source)) return publicYears(source.stats).reverse();
  return [...new Set(Object.keys(source.days).map((d) => d.slice(0, 4)))].sort().reverse();
}

/** Dias exibidos: sem os de importacao suspeita, a menos que `includeBulk`. @param {Source} source @param {boolean} includeBulk */
export function visibleDays(source, includeBulk) {
  return withoutBulk(source.days, source.bulk.suspected, includeBulk);
}

/**
 * Ano padrao: o mais recente com pelo menos 10 filmes (sem importacoes), ou o mais recente.
 * @param {Source} source
 * @param {boolean} [includeBulk]
 */
export function defaultYear(source, includeBulk = false) {
  if (isPublicSource(source)) {
    const stats = /** @type {any} */ (source.stats);
    const years = availableYears(source);
    return years.find((y) => stats.years[y].viewings >= 10) || years[0] || "all";
  }
  const days = visibleDays(source, includeBulk);
  const years = availableYears(source);
  return years.find((y) => yearTotal(days, y) >= 10) || years[0] || "all";
}

/** Site publico: so agregados por ano, sem linha por visualizacao nem contagem por dia. @param {Source} source */
export function isPublicSource(source) {
  return source.public && isPublicStats(source.stats);
}

/**
 * Visualizacoes por ano (sem importacoes, a menos que `includeBulk`). No publico, dos agregados.
 * @param {Source} source @param {boolean} includeBulk
 * @returns {Record<string, number>}
 */
export function yearTotals(source, includeBulk) {
  if (isPublicSource(source)) {
    const stats = /** @type {any} */ (source.stats);
    return Object.fromEntries(publicYears(stats).map((y) => [y, stats.years[y].viewings]));
  }
  /** @type {Record<string, number>} */
  const out = {};
  for (const [iso, count] of Object.entries(visibleDays(source, includeBulk))) out[iso.slice(0, 4)] = (out[iso.slice(0, 4)] || 0) + count;
  return out;
}

/**
 * Resumo do site publico, a partir dos agregados por ano (ja sem as importacoes suspeitas).
 * Sem datas das pontas do ano, sem contagem de "dias com 2+ filmes".
 * @param {Source} source @param {string} year
 * @returns {Summary}
 */
function summarizePublic(source, year) {
  const stats = /** @type {any} */ (source.stats);
  const all = year === "all";
  const a = publicAgg(stats, all ? null : year);
  const years = publicYears(stats);
  /** @type {Point[]} */
  let series;
  /** @type {Summary["peak"]} */
  let peak = null;
  if (all) {
    series = years.map((y) => ({ label: y, value: stats.years[y].viewings }));
    const best = series.reduce((b, p) => (p.value > b.value ? p : b), { label: "", value: 0 });
    if (best.value) peak = { label: best.label, long: best.label, value: best.value };
  } else {
    series = a.months.map((value, i) => ({ label: MONTHS[i].charAt(0).toUpperCase(), value: value ?? 0 }));
    const i = argmaxVisible(a.months);
    if (i !== null) peak = { label: MONTHS[i], long: MONTHS_LONG[i], value: /** @type {number} */ (a.months[i]) };
  }
  const decadeTotal = a.decades.reduce((sum, d) => sum + d.count, 0);
  const topDec = a.decades.find((d) => !d.other);
  const edges = all ? null : stats.year_edges?.[year];
  const bulkDays = (stats.bulk_days || []).filter((/** @type {{ iso?: string }} */ d) => all || String(d.iso || "").startsWith(`${year}-`));
  return {
    kind: all ? "all" : "year",
    title: all ? (years.length > 1 ? `${years[0]}–${years[years.length - 1].slice(2)}` : years[0] || "") : year,
    films: all ? source.totalFilms : a.viewings,
    series,
    peak,
    share: all || !stats.years.all.viewings ? null : a.viewings / stats.years.all.viewings,
    activeYears: years.length,
    activeDays: a.rhythm.active_days,
    streak: a.rhythm.day_streak?.length ?? 0,
    weekStreak: a.rhythm.week_streak?.length ?? 0,
    multiFilmDays: 0,
    gap: a.rhythm.gap,
    avgRating: all ? source.overallRating : a.avg_rating,
    rewatches: source.dateSource === "diary" ? a.rewatches : null,
    topDecade: topDec && decadeTotal ? { decade: topDec.name, share: topDec.count / decadeTotal } : null,
    topDay: a.top_day ? { iso: a.top_day.iso, count: a.top_day.count, bulk: false } : null,
    first: edges?.first ? { name: edges.first.name, iso: "" } : null,
    last: edges?.last ? { name: edges.last.name, iso: "" } : null,
    dateSource: source.dateSource,
    bulk: {
      days: bulkDays.length,
      records: bulkDays.reduce((/** @type {number} */ sum, /** @type {{ count: number }} */ d) => sum + d.count, 0),
      first: bulkDays.length ? { iso: bulkDays[0].iso, count: bulkDays[0].count } : null,
      included: false,
    },
  };
}

/** @param {Record<string, number>} days @param {string} year */
function yearTotal(days, year) {
  return Object.entries(days).reduce((sum, [d, c]) => (d.startsWith(year) ? sum + c : sum), 0);
}

/** @param {Record<string, number>} counts */
function topDecade(counts) {
  const entries = Object.entries(counts);
  if (!entries.length) return null;
  const total = entries.reduce((sum, [, c]) => sum + c, 0);
  const [decade, count] = entries.reduce((best, cur) => (cur[1] > best[1] ? cur : best));
  return { decade, share: count / total };
}

/**
 * Visualizacoes do periodo, em ordem cronologica, ja sem os dias de importacao suspeita
 * (a menos que `includeBulk`). Vazio num stats.json antigo, sem registro por visualizacao.
 * @param {Source} source
 * @param {string} year ano ("2023") ou "all"
 * @param {boolean} [includeBulk]
 * @returns {Film[]}
 */
export function filmsIn(source, year, includeBulk = false) {
  const days = visibleDays(source, includeBulk);
  const all = year === "all";
  return source.films
    .filter((f) => (all || f.wy === year) && f.iso in days)
    .sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0));
}

/**
 * Resume um ano ("2023") ou o historico todo ("all").
 * Por padrao os dias de importacao suspeita ficam fora de todos os numeros de tempo;
 * `includeBulk` os traz de volta. O total de filmes unicos ("all") nunca muda.
 * @param {Source} source
 * @param {string} year
 * @param {{ includeBulk?: boolean }} [opts]
 * @returns {Summary}
 */
export function summarize(source, year, opts = {}) {
  if (isPublicSource(source)) return summarizePublic(source, year);
  const include = Boolean(opts.includeBulk);
  const all = year === "all";
  const inPeriod = (/** @type {string} */ iso) => all || iso.startsWith(`${year}-`);
  const days = visibleDays(source, include);
  const dayEntries = Object.entries(days)
    .filter(([d]) => inPeriod(d))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const films = dayEntries.reduce((sum, [, c]) => sum + c, 0);
  const totalViewings = Object.values(days).reduce((sum, c) => sum + c, 0);
  const years = [...new Set(Object.keys(days).map((d) => d.slice(0, 4)))].sort();

  /** @type {Point[]} */
  let series;
  /** @type {Summary["peak"]} */
  let peak = null;
  if (all) {
    series = years.map((y) => ({ label: y, value: yearTotal(days, y) }));
    const best = series.reduce((b, p) => (p.value > b.value ? p : b), { label: "", value: 0 });
    if (best.value) peak = { label: best.label, long: best.label, value: best.value };
  } else {
    const months = new Array(12).fill(0);
    for (const [d, c] of dayEntries) months[Number(d.slice(5, 7)) - 1] += c;
    series = months.map((value, i) => ({ label: MONTHS[i].charAt(0).toUpperCase(), value }));
    const max = Math.max(...months);
    if (max) {
      const i = months.indexOf(max);
      peak = { label: MONTHS[i], long: MONTHS_LONG[i], value: max };
    }
  }

  const sorted = filmsIn(source, year, include);

  // nota media: do que foi assistido no periodo quando ha notas nas linhas; senao, dos agregados
  const hasFilmRatings = source.films.some((f) => f.rating !== null);
  const periodRatings = uniqueFilms(sorted).flatMap((f) => (f.rating === null ? [] : [f.rating]));
  let avgRating;
  if (hasFilmRatings) avgRating = periodRatings.length ? mean(periodRatings) : null;
  else avgRating = all ? source.overallRating : (source.ratingByYear[year] ?? null);

  const periodDays = Object.fromEntries(dayEntries);
  let rewatches = null;
  if (source.detailed && source.dateSource === "diary") rewatches = sorted.filter((f) => f.rewatch).length;
  else if (source.stats) rewatches = rewatchesOn(source.stats, periodDays);
  const r = rhythm(periodDays);

  // primeiro/ultimo do ano: do export (entradas) ou do stats.json (year_edges)
  /** @type {FilmDay | null} */
  let first = null;
  /** @type {FilmDay | null} */
  let last = null;
  if (!all && sorted.length) {
    first = { name: sorted[0].name, iso: sorted[0].iso };
    last = { name: sorted[sorted.length - 1].name, iso: sorted[sorted.length - 1].iso };
  } else if (!all && source.stats) {
    const edges = yearEdges(source.stats, year, include);
    if (edges) {
      first = { name: edges.first.name, iso: edges.first.iso };
      last = { name: edges.last.name, iso: edges.last.iso };
    }
  }

  /** @type {Record<string, number> | null} */
  let decades = null;
  if (all) decades = source.allDecades;
  else if (source.detailed) {
    decades = {};
    for (const f of sorted) if (f.decade) bump(decades, f.decade);
  }

  const bulkInPeriod = Object.entries(source.days)
    .filter(([d]) => inPeriod(d) && source.bulk.suspected.has(d))
    .sort((a, b) => b[1] - a[1]);
  const top = dayEntries.reduce((b, cur) => (cur[1] > b[1] ? cur : b), ["", 0]);

  return {
    kind: all ? "all" : "year",
    title: all ? (years.length > 1 ? `${years[0]}–${years[years.length - 1].slice(2)}` : years[0] || "") : year,
    films: all ? source.totalFilms : films,
    series,
    peak,
    share: all || !totalViewings ? null : films / totalViewings,
    activeYears: years.length,
    activeDays: dayEntries.length,
    streak: r.dayStreak?.length ?? 0,
    weekStreak: r.weekStreak?.length ?? 0,
    multiFilmDays: r.multiFilmDays,
    gap: r.gap,
    avgRating,
    rewatches,
    topDecade: decades ? topDecade(decades) : null,
    topDay: top[1] ? { iso: top[0], count: top[1], bulk: source.bulk.suspected.has(top[0]) } : null,
    first,
    last,
    dateSource: source.dateSource,
    bulk: {
      days: bulkInPeriod.length,
      records: bulkInPeriod.reduce((sum, [, c]) => sum + c, 0),
      first: bulkInPeriod.length ? { iso: bulkInPeriod[0][0], count: bulkInPeriod[0][1] } : null,
      included: include,
    },
  };
}
