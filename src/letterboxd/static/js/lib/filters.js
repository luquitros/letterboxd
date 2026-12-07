// @ts-check
// Filtros do dashboard (ano, mes, dia da semana, decada, genero, nota): estado, URL e aplicacao.
// So logica pura, sem DOM. Os filtros se combinam com E; um grafico pode ignorar o proprio
// filtro (`omit`) para continuar mostrando as alternativas, com a selecao destacada.

import { MONTHS_LONG, WEEKDAYS_PLURAL, fmtStars } from "./format.js";
import { dayNumber, isoFromDay } from "./timeline.js";

/** Votos minimos da TMDB para comparar notas (mesma regra de insights.py). */
export const MIN_TMDB_VOTES = 50;

export const FILTER_KEYS = /** @type {const} */ (["year", "month", "weekday", "decade", "genre", "rating"]);

/** Nomes dos parametros na URL. */
const PARAMS = { year: "ano", month: "mes", weekday: "dia", decade: "decada", genre: "genero", rating: "nota" };
const BULK_PARAM = "massa";

/**
 * @typedef {typeof FILTER_KEYS[number]} FilterKey
 * @typedef {{
 *   year: string | null, month: number | null, weekday: number | null,
 *   decade: string | null, genre: string | null, rating: number | null,
 * }} Filters
 *
 * Uma visualizacao datada, ja com os campos derivados (calculados uma vez so).
 * @typedef {{
 *   key: string, name: string, year: string, iso: string,
 *   wy: string, month: number, weekday: number,
 *   rating: number | null, rewatch: boolean,
 *   tmdb: number | null, votes: number | null, genres: string[], decade: string | null,
 *   runtime: number | null, directors: string[], language: string | null, languageName: string | null,
 * }} Film
 *
 * Linha do stats.json (chaves curtas; ver src/letterboxd/filmlog.py).
 * @typedef {{
 *   n: string, d: string, y?: string, r?: number, w?: number,
 *   t?: number, v?: number, g?: string[], m?: number, l?: string, D?: number[],
 * }} FilmRow
 *
 * Tabelas compartilhadas pelas linhas (stats.film_meta).
 * @typedef {{ directors?: string[], languages?: Record<string, string> }} FilmMeta
 */

/** @returns {Filters} */
export function emptyFilters() {
  return { year: null, month: null, weekday: null, decade: null, genre: null, rating: null };
}

/** @param {string} year */
function decadeOf(year) {
  const y = Number(String(year || "").slice(0, 4));
  return y >= 1870 && y <= 2100 ? `${Math.floor(y / 10) * 10}s` : null;
}

/**
 * Linhas do stats.json -> filmes com campos derivados. Linhas sem data valida sao ignoradas.
 * Duracao, diretores e idioma so existem quando o cache da TMDB cobriu o filme.
 * @param {FilmRow[] | undefined} rows
 * @param {FilmMeta} [meta] tabelas de `stats.film_meta`
 * @returns {Film[]}
 */
export function prepareFilms(rows, meta = {}) {
  const directorNames = Array.isArray(meta.directors) ? meta.directors : [];
  const languageNames = meta.languages || {};
  /** @type {Film[]} */
  const films = [];
  for (const row of rows || []) {
    if (!row || typeof row.n !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.d)) continue;
    const year = row.y || "";
    const language = typeof row.l === "string" && row.l ? row.l : null;
    films.push({
      key: `${row.n}|${year}`,
      name: row.n,
      year,
      iso: row.d,
      wy: row.d.slice(0, 4),
      month: Number(row.d.slice(5, 7)),
      weekday: new Date(dayNumber(row.d) * 86400000).getUTCDay(),
      rating: typeof row.r === "number" && row.r > 0 ? row.r : null,
      rewatch: row.w === 1,
      tmdb: typeof row.t === "number" && row.t > 0 ? row.t : null,
      votes: typeof row.v === "number" ? row.v : null,
      genres: Array.isArray(row.g) ? row.g : [],
      decade: decadeOf(year),
      runtime: typeof row.m === "number" && row.m > 0 ? row.m : null,
      directors: Array.isArray(row.D) ? row.D.map((i) => directorNames[i]).filter(Boolean) : [],
      language,
      languageName: language ? languageNames[language] || language : null,
    });
  }
  return films;
}

/** Filmes unicos (um filme visto duas vezes conta uma). @param {Film[]} films */
export function uniqueFilms(films) {
  const seen = new Set();
  return films.filter((f) => (seen.has(f.key) ? false : seen.add(f.key)));
}

/**
 * Filmes que passam pelos filtros e pela escolha sobre importacao em massa.
 * @param {Film[]} films
 * @param {Filters} filters
 * @param {{ omit?: FilterKey | null, suspected?: Set<string>, includeBulk?: boolean }} [opts]
 */
export function filterFilms(films, filters, opts = {}) {
  const { omit = null, suspected, includeBulk = false } = opts;
  const on = (/** @type {FilterKey} */ key) => key !== omit && filters[key] !== null;
  /** @type {((f: Film) => boolean)[]} */
  const checks = [];
  if (on("year")) checks.push((/** @type {Film} */ f) => f.wy === filters.year);
  if (on("month")) checks.push((/** @type {Film} */ f) => f.month === filters.month);
  if (on("weekday")) checks.push((/** @type {Film} */ f) => f.weekday === filters.weekday);
  if (on("decade")) checks.push((/** @type {Film} */ f) => f.decade === filters.decade);
  if (on("genre")) checks.push((/** @type {Film} */ f) => f.genres.includes(/** @type {string} */ (filters.genre)));
  if (on("rating")) checks.push((/** @type {Film} */ f) => f.rating === filters.rating);
  const skipBulk = !includeBulk && suspected && suspected.size > 0;
  return films.filter((f) => !(skipBulk && suspected.has(f.iso)) && checks.every((check) => check(f)));
}

/** Algum filtro ativo (ignorando `omit`)? @param {Filters} filters @param {FilterKey | null} [omit] */
export function isFiltered(filters, omit = null) {
  return FILTER_KEYS.some((key) => key !== omit && filters[key] !== null);
}

/** Liga/desliga um valor: clicar de novo no valor ativo remove o filtro. @param {Filters} filters @param {FilterKey} key @param {string | number | null} value */
export function toggleFilter(filters, key, value) {
  const next = { ...filters };
  const parsed = coerce(key, value);
  next[key] = /** @type {never} */ (parsed === null || parsed === filters[key] ? null : parsed);
  return next;
}

/** Converte o valor cru (de um atributo data-*) para o tipo do filtro. @param {FilterKey} key @param {string | number | null} value */
function coerce(key, value) {
  if (value === null || value === "") return null;
  if (key === "month" || key === "weekday") {
    const n = Number(value);
    return Number.isInteger(n) ? n : null;
  }
  if (key === "rating") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return String(value);
}

/** Filtros ativos, na ordem de FILTER_KEYS. @param {Filters} filters */
export function activeFilters(filters) {
  return FILTER_KEYS.filter((key) => filters[key] !== null).map((key) => ({ key, value: /** @type {string | number} */ (filters[key]) }));
}

/** Texto curto de um filtro (chips e leitores de tela). @param {FilterKey} key @param {string | number} value */
export function filterLabel(key, value) {
  switch (key) {
    case "year":
      return `Ano ${value}`;
    case "month":
      return `Mês: ${MONTHS_LONG[Number(value) - 1] ?? value}`;
    case "weekday":
      return `Dia: ${WEEKDAYS_PLURAL[Number(value)] ?? value}`;
    case "decade":
      return `Década: ${value}`;
    case "genre":
      return `Gênero: ${value}`;
    default:
      return `Nota: ${fmtStars(Number(value))}`;
  }
}

/**
 * Filtros e escolha de importacao a partir da query string. Valores que nao existem nos
 * dados (ou mal formados) sao ignorados: um link antigo nunca deixa o painel vazio sem aviso.
 * @param {string} search
 * @param {Film[]} films
 * @returns {{ filters: Filters, includeBulk: boolean }}
 */
export function parseFilters(search, films) {
  const params = new URLSearchParams(search);
  const filters = emptyFilters();
  const years = new Set(films.map((f) => f.wy));
  const decades = new Set(films.flatMap((f) => (f.decade ? [f.decade] : [])));
  const genres = new Set(films.flatMap((f) => f.genres));

  const year = params.get(PARAMS.year);
  if (year && years.has(year)) filters.year = year;
  const month = Number(params.get(PARAMS.month));
  if (Number.isInteger(month) && month >= 1 && month <= 12 && params.get(PARAMS.month)) filters.month = month;
  const weekday = Number(params.get(PARAMS.weekday));
  if (Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 && params.get(PARAMS.weekday)) filters.weekday = weekday;
  const decade = params.get(PARAMS.decade);
  if (decade && decades.has(decade)) filters.decade = decade;
  const genre = params.get(PARAMS.genre);
  if (genre && genres.has(genre)) filters.genre = genre;
  const rating = Number(params.get(PARAMS.rating));
  if (params.get(PARAMS.rating) && rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2)) filters.rating = rating;

  return { filters, includeBulk: params.get(BULK_PARAM) === "1" };
}

/** Query string ("?ano=2023&..." ou ""). @param {Filters} filters @param {boolean} [includeBulk] */
export function filtersToSearch(filters, includeBulk = false) {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) if (filters[key] !== null) params.set(PARAMS[key], String(filters[key]));
  if (includeBulk) params.set(BULK_PARAM, "1");
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Contagem por dia ({iso: n}), o mesmo formato do heatmap do stats.json. @param {Film[]} films */
export function heatmapOf(films) {
  /** @type {Record<string, number>} */
  const heatmap = {};
  for (const f of films) heatmap[f.iso] = (heatmap[f.iso] || 0) + 1;
  return heatmap;
}

/** Visualizacoes (em ordem cronologica) dos dias dados. @param {Film[]} films @param {Set<string>} days */
export function filmsOnDays(films, days) {
  return films.filter((f) => days.has(f.iso));
}

/** Visualizacoes entre dois dias, inclusive. @param {Film[]} films @param {string} from @param {string} to */
export function filmsBetween(films, from, to) {
  return films.filter((f) => f.iso >= from && f.iso <= to);
}

/**
 * Filmes por tras de cada numero de ritmo (para o drill-down).
 * @param {ReturnType<typeof import("./timeline.js").rhythm>} r
 * @param {Film[]} films visualizacoes do recorte atual
 */
export function rhythmDrills(r, films) {
  const heatmap = heatmapOf(films);
  const multi = new Set(Object.keys(heatmap).filter((iso) => heatmap[iso] >= 2));
  return {
    dayStreak: r.dayStreak ? filmsBetween(films, r.dayStreak.from, r.dayStreak.to) : [],
    // `to` e a segunda-feira da ultima semana: a semana vai ate o domingo seguinte
    weekStreak: r.weekStreak ? filmsBetween(films, r.weekStreak.from, isoFromDay(dayNumber(r.weekStreak.to) + 6)) : [],
    multiFilmDays: filmsOnDays(films, multi),
    rewatches: films.filter((f) => f.rewatch),
  };
}

/** Resumo do recorte: visualizacoes, filmes unicos, notas e reassistidos. @param {Film[]} films */
export function summarizeFilms(films) {
  const unique = uniqueFilms(films);
  const rated = unique.flatMap((f) => (f.rating === null ? [] : [f.rating]));
  /** @type {Record<string, number>} */
  const decades = {};
  for (const f of unique) if (f.decade) decades[f.decade] = (decades[f.decade] || 0) + 1;
  return {
    viewings: films.length,
    films: unique.length,
    rated: rated.length,
    avgRating: rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null,
    rewatches: films.filter((f) => f.rewatch).length,
    decades,
  };
}
