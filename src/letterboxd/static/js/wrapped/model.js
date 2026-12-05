// @ts-check
// Modelo do Wrapped: normaliza os dados (do site ou do export) e resume um ano.

import { MONTHS, MONTHS_LONG, parseIsoDate } from "../lib/format.js";

export const BULK_DAY_THRESHOLD = 20;

/**
 * @typedef {{ name: string, iso: string }} FilmDay
 * @typedef {{
 *   origin: "site" | "export",
 *   user: string,
 *   dateSource: "diary" | "watched",
 *   days: Record<string, number>,
 *   totalFilms: number,
 *   ratingByYear: Record<string, number>,
 *   overallRating: number | null,
 *   rewatchesByYear: Record<string, number> | null,
 *   decadesByYear: Record<string, Record<string, number>> | null,
 *   allDecades: Record<string, number>,
 *   firstLastByYear: Record<string, { first: FilmDay, last: FilmDay }> | null,
 * }} Source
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
 *   avgRating: number | null,
 *   rewatches: number | null,
 *   topDecade: { decade: string, share: number } | null,
 *   topDay: { iso: string, count: number, bulk: boolean } | null,
 *   first: FilmDay | null,
 *   last: FilmDay | null,
 *   dateSource: "diary" | "watched",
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

/**
 * Fonte a partir do stats.json do site.
 * @param {import("../lib/stats.js").Stats} stats
 * @param {string} user
 * @returns {Source}
 */
export function sourceFromStats(stats, user) {
  return {
    origin: "site",
    user,
    dateSource: stats.date_source === "diary" ? "diary" : "watched",
    days: stats.heatmap || {},
    totalFilms: stats.total,
    ratingByYear: stats.ratings?.media_por_ano || {},
    overallRating: stats.ratings?.media_geral ?? null,
    rewatchesByYear: null,
    decadesByYear: null,
    allDecades: stats.by_decade || {},
    firstLastByYear: null,
  };
}

/**
 * Fonte a partir dos CSVs do export.
 * @param {import("./export.js").ExportData} data
 * @param {string} fallbackUser
 * @returns {Source}
 */
export function sourceFromExport(data, fallbackUser) {
  const diary = (data.diary || [])
    .map((row) => ({ row, iso: normalizeDate(row["Watched Date"] || row.Date) }))
    .filter((e) => e.iso);
  const watched = (data.watched || []).map((row) => ({ row, iso: normalizeDate(row.Date) })).filter((e) => e.iso);
  const useDiary = diary.length > 0;
  const timeline = /** @type {{ row: Record<string, string>, iso: string }[]} */ (useDiary ? diary : watched);
  if (!timeline.length) {
    throw new Error("Não encontrei o watched.csv nem o diary.csv no que foi enviado.");
  }

  /** @type {Record<string, number>} */
  const days = {};
  /** @type {Record<string, Record<string, number>>} */
  const decadesByYear = {};
  /** @type {Record<string, number>} */
  const allDecades = {};
  /** @type {Record<string, number>} */
  const rewatchesByYear = {};
  /** @type {Record<string, { first: FilmDay, last: FilmDay }>} */
  const firstLastByYear = {};
  /** @type {Record<string, number[]>} */
  const diaryRatings = {};

  for (const { row, iso } of timeline) {
    const year = iso.slice(0, 4);
    bump(days, iso);
    const decade = decadeOf(row.Year);
    if (decade) {
      decadesByYear[year] ||= {};
      bump(decadesByYear[year], decade);
    }
    if (useDiary && (row.Rewatch || "").toLowerCase() === "yes") bump(rewatchesByYear, year);
    const rating = Number.parseFloat(row.Rating);
    if (useDiary && Number.isFinite(rating) && rating > 0) (diaryRatings[year] ||= []).push(rating);
    const film = { name: row.Name || "", iso };
    const current = firstLastByYear[year];
    if (!current) firstLastByYear[year] = { first: film, last: film };
    else {
      if (iso < current.first.iso) current.first = film;
      if (iso >= current.last.iso) current.last = film;
    }
  }

  // decadas do catalogo inteiro (filmes unicos do watched.csv quando existir)
  for (const { row } of watched.length ? watched : timeline) {
    const decade = decadeOf(row.Year);
    if (decade) bump(allDecades, decade);
  }

  // nota media por ano: notas do diario no ano assistido; sem diario, ratings.csv pela data da nota
  /** @type {Record<string, number>} */
  const ratingByYear = {};
  const ratingSource = Object.keys(diaryRatings).length ? diaryRatings : groupRatingsByYear(data.ratings || []);
  /** @param {number[]} values */
  const mean = (values) => Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
  for (const [year, values] of Object.entries(ratingSource)) ratingByYear[year] = mean(values);
  const allRatings = Object.values(ratingSource).flat();

  const username = (data.profile?.[0]?.Username || "").trim();
  return {
    origin: "export",
    user: username || fallbackUser,
    dateSource: useDiary ? "diary" : "watched",
    days,
    totalFilms: watched.length || timeline.length,
    ratingByYear,
    overallRating: allRatings.length ? mean(allRatings) : null,
    rewatchesByYear: useDiary ? rewatchesByYear : null,
    decadesByYear,
    allDecades,
    firstLastByYear,
  };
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

/** Anos com registros, do mais recente para o mais antigo. @param {Source} source */
export function availableYears(source) {
  return [...new Set(Object.keys(source.days).map((d) => d.slice(0, 4)))].sort().reverse();
}

/** Ano padrao: o mais recente com pelo menos 10 filmes (ou o mais recente). @param {Source} source */
export function defaultYear(source) {
  const years = availableYears(source);
  return years.find((y) => yearTotal(source, y) >= 10) || years[0] || "all";
}

/** @param {Source} source @param {string} year */
function yearTotal(source, year) {
  return Object.entries(source.days).reduce((sum, [d, c]) => (d.startsWith(year) ? sum + c : sum), 0);
}

/** @param {string[]} isoDays ordenados */
function longestStreak(isoDays) {
  let best = isoDays.length ? 1 : 0;
  let current = best;
  for (let i = 1; i < isoDays.length; i++) {
    const diff = Math.round((parseIsoDate(isoDays[i]).getTime() - parseIsoDate(isoDays[i - 1]).getTime()) / 86400000);
    current = diff === 1 ? current + 1 : 1;
    best = Math.max(best, current);
  }
  return best;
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
 * Resume um ano ("2023") ou o historico todo ("all").
 * @param {Source} source
 * @param {string} year
 * @returns {Summary}
 */
export function summarize(source, year) {
  const all = year === "all";
  const dayEntries = Object.entries(source.days)
    .filter(([d]) => all || d.startsWith(`${year}-`))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const films = dayEntries.reduce((sum, [, c]) => sum + c, 0);
  const totalViewings = Object.values(source.days).reduce((sum, c) => sum + c, 0);
  const years = availableYears(source).slice().reverse();

  /** @type {Point[]} */
  let series;
  /** @type {Summary["peak"]} */
  let peak = null;
  if (all) {
    series = years.map((y) => ({ label: y, value: yearTotal(source, y) }));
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

  const top = dayEntries.reduce((b, cur) => (cur[1] > b[1] ? cur : b), ["", 0]);
  const avgRating = all ? source.overallRating : (source.ratingByYear[year] ?? null);

  let rewatches = null;
  if (source.rewatchesByYear) {
    rewatches = all
      ? Object.values(source.rewatchesByYear).reduce((a, b) => a + b, 0)
      : source.rewatchesByYear[year] || 0;
  }

  const decades = all ? source.allDecades : source.decadesByYear?.[year];
  const firstLast = !all ? source.firstLastByYear?.[year] : null;

  return {
    kind: all ? "all" : "year",
    title: all ? (years.length > 1 ? `${years[0]}–${years[years.length - 1].slice(2)}` : years[0] || "") : year,
    films: all ? source.totalFilms : films,
    series,
    peak,
    share: all || !totalViewings ? null : films / totalViewings,
    activeYears: years.length,
    activeDays: dayEntries.length,
    streak: longestStreak(dayEntries.map(([d]) => d)),
    avgRating,
    rewatches,
    topDecade: decades ? topDecade(decades) : null,
    topDay: top[1] ? { iso: top[0], count: top[1], bulk: source.dateSource !== "diary" && top[1] >= BULK_DAY_THRESHOLD } : null,
    first: firstLast?.first ?? null,
    last: firstLast?.last ?? null,
    dateSource: source.dateSource,
  };
}
