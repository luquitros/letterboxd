// @ts-check
// Leitura do stats.json gerado pelo Python (src/letterboxd/stats.py).

import { bulkInfo, detectBulkDays, withoutBulk } from "./bulk.js";

/**
 * @typedef {{ date: string, count: number, iso?: string }} TopDay
 * @typedef {{ name: string, year: string, poster?: string }} RatedMovie
 * @typedef {{
 *   total_avaliados: number,
 *   media_geral: number,
 *   distribuicao: Record<string, number>,
 *   media_por_ano: Record<string, number>,
 *   avaliacoes_por_ano?: Record<string, number>,
 *   nota_maxima: RatedMovie[],
 *   melhores_decadas?: Ranked[],
 * }} Ratings
 * @typedef {{
 *   name: string, count: number, share?: number, code?: string,
 *   avg_rating?: number | null, bayes_rating?: number | null, rated?: number,
 * }} Ranked
 * @typedef {{ name: string, year: string, poster: string, rating: number, tmdb: number, diff: number }} Comparison
 * @typedef {{
 *   coverage: { matched: number, total: number },
 *   genres: Ranked[],
 *   directors: Ranked[],
 *   actors: Ranked[],
 *   best_directors?: Ranked[],
 *   best_actors?: Ranked[],
 *   languages: Ranked[],
 *   countries: Ranked[],
 *   runtime: null | {
 *     films: number, total_minutes: number, total_hours: number, total_days: number, avg_minutes: number,
 *     longest: { name: string, year: string, minutes: number },
 *     shortest: { name: string, year: string, minutes: number },
 *   },
 *   rating_reference?: { global_mean: number | null, m: number, rated: number },
 *   rating_vs_tmdb: null | {
 *     compared: number, avg_diff: number, your_avg: number, tmdb_avg: number,
 *     min_votes?: number, skipped_low_votes?: number,
 *     more_generous: Comparison[], harsher: Comparison[],
 *   },
 * }} TmdbSummary
 * @typedef {{ name: string, year: string, iso: string, same_day: number }} DatedFilm
 * @typedef {{ first: DatedFilm | null, last: DatedFilm | null, first_with_bulk: DatedFilm, last_with_bulk: DatedFilm }} YearEdges
 * @typedef {{
 *   schema_version?: number,
 *   gerado_em: string,
 *   total: number,
 *   active_years: number,
 *   avg_per_year: number,
 *   top_day: TopDay,
 *   by_year: Record<string, number>,
 *   by_decade: Record<string, number>,
 *   monthly: Record<string, number>,
 *   heatmap: Record<string, number>,
 *   ratings: Ratings | null,
 *   date_source?: "diary" | "watched",
 *   viewings?: number,
 *   rewatches?: number,
 *   rewatch_days?: Record<string, number>,
 *   year_edges?: Record<string, YearEdges>,
 *   films?: import("./filters.js").FilmRow[],
 *   film_meta?: import("./filters.js").FilmMeta,
 *   bulk_days?: TopDay[],
 *   bulk_detection?: import("./bulk.js").BulkReport | null,
 *   tmdb?: TmdbSummary | null,
 * }} Stats
 */

/**
 * Le os dados incorporados na pagina; se nao houver, busca stats.json.
 * @returns {Promise<Stats | null>}
 */
export async function loadStats() {
  const embedded = document.getElementById("embedded-stats")?.textContent?.trim();
  if (embedded && embedded.startsWith("{") && embedded !== "{}") {
    try {
      return JSON.parse(embedded);
    } catch {
      // segue para o fetch
    }
  }
  try {
    const response = await fetch("stats.json", { cache: "no-cache" });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Dias de importacao suspeita. Usa o relatorio do Python (que confere duracoes no cache
 * da TMDB); stats.json antigos sao classificados aqui so pelo padrao do heatmap.
 * @param {Stats} stats
 */
export function statsBulk(stats) {
  return bulkInfo(stats.bulk_detection || detectBulkDays(stats.heatmap || {}));
}

/**
 * Numeros de tempo (ano, mes) a partir de um mapa {dia: registros} ja filtrado.
 * @param {Record<string, number>} heatmap
 */
export function viewFromHeatmap(heatmap) {
  /** @type {Record<string, number>} */
  const monthly = {};
  /** @type {Record<string, number>} */
  const byYear = {};
  let viewings = 0;
  for (const [iso, count] of Object.entries(heatmap).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    monthly[iso.slice(0, 7)] = (monthly[iso.slice(0, 7)] || 0) + count;
    byYear[iso.slice(0, 4)] = (byYear[iso.slice(0, 4)] || 0) + count;
    viewings += count;
  }
  const activeYears = Object.keys(byYear).length;
  return {
    heatmap,
    monthly,
    byYear,
    viewings,
    activeYears,
    avgPerYear: activeYears ? Math.round(viewings / activeYears) : 0,
  };
}

/** Meses de `from` a `to` ("2023-11" ... "2024-02"), inclusive. @param {string} from @param {string} to */
export function monthRange(from, to) {
  /** @type {string[]} */
  const keys = [];
  let [y, m] = from.split("-").map(Number);
  const [endY, endM] = to.split("-").map(Number);
  while (y < endY || (y === endY && m <= endM)) {
    keys.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return keys;
}

/**
 * Serie mensal continua, do primeiro ao ultimo mes de `monthly`. Mes ausente vale 0 (no local so
 * entram meses com registro); `null` (mes protegido no site publico) continua `null`: a contagem
 * existe e nao foi divulgada, entao nunca vira 0.
 * @param {Record<string, number | null>} monthly
 * @returns {{ key: string, value: number | null }[]}
 */
export function continuousMonths(monthly) {
  const keys = Object.keys(monthly).sort();
  if (!keys.length) return [];
  return monthRange(keys[0], keys[keys.length - 1]).map((key) => ({ key, value: key in monthly ? monthly[key] : 0 }));
}

/**
 * Unidade das contagens no tempo (por dia, mes e ano), conforme a origem das datas. Com o
 * diary.csv cada linha e uma sessao, no dia em que o filme foi visto: um titulo visto duas vezes
 * conta duas sessoes. So com o watched.csv cada titulo entra uma vez, na data em que foi
 * registrado no Letterboxd, que nao e a da sessao. Nenhuma das duas e "filmes": titulos unicos
 * sao outra conta (`films`), e revisitas nunca saem da diferenca entre as duas.
 * @param {string | null | undefined} dateSource
 */
export function timeUnit(dateSource) {
  return dateSource === "diary"
    ? { one: "sessão", many: "sessões", Many: "Sessões", basis: "pela data da sessão, do diário" }
    : { one: "registro", many: "registros", Many: "Registros", basis: "pela data de registro no Letterboxd, não pela data da sessão" };
}

/**
 * Numeros de tempo (ano, mes, dia) derivados do heatmap, com ou sem os dias suspeitos.
 * O stats.json continua com os dados brutos; esta e so a visao exibida.
 * @param {Stats} stats
 * @param {{ includeBulk?: boolean, bulk?: import("./bulk.js").BulkInfo }} [opts]
 */
export function timelineView(stats, opts = {}) {
  const bulk = opts.bulk || statsBulk(stats);
  const include = Boolean(opts.includeBulk);
  return {
    ...viewFromHeatmap(withoutBulk(stats.heatmap || {}, bulk.suspected, include)),
    excludedDays: include ? 0 : bulk.suspected.size,
    excludedRecords: include ? 0 : bulk.records,
  };
}

/**
 * Primeiro e ultimo filme datado do ano, respeitando a escolha sobre importacoes suspeitas.
 * Null quando o stats.json nao traz essa informacao (versoes antigas) ou o ano nao tem registro.
 * @param {Stats} stats
 * @param {string} year
 * @param {boolean} includeBulk
 * @returns {{ first: DatedFilm, last: DatedFilm } | null}
 */
export function yearEdges(stats, year, includeBulk) {
  const edges = stats.year_edges?.[year];
  if (!edges) return null;
  const first = includeBulk ? edges.first_with_bulk : edges.first;
  const last = includeBulk ? edges.last_with_bulk : edges.last;
  return first && last ? { first, last } : null;
}

/**
 * Reassistidos nos dias visiveis (mesmo filtro de ano/importacao do heatmap).
 * Null quando nao da para saber: sem diario ou stats.json antigo sem `rewatch_days`.
 * @param {Stats} stats
 * @param {Record<string, number>} visibleDays
 */
export function rewatchesOn(stats, visibleDays) {
  if (stats.date_source !== "diary" || !stats.rewatch_days) return null;
  return Object.entries(stats.rewatch_days).reduce((sum, [iso, n]) => (iso in visibleDays ? sum + n : sum), 0);
}
