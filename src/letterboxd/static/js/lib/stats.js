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
 * Numeros de tempo (ano, mes, dia) derivados do heatmap, com ou sem os dias suspeitos.
 * O stats.json continua com os dados brutos; esta e so a visao exibida.
 * @param {Stats} stats
 * @param {{ includeBulk?: boolean, bulk?: import("./bulk.js").BulkInfo }} [opts]
 */
export function timelineView(stats, opts = {}) {
  const bulk = opts.bulk || statsBulk(stats);
  const include = Boolean(opts.includeBulk);
  const heatmap = withoutBulk(stats.heatmap || {}, bulk.suspected, include);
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
    excludedDays: include ? 0 : bulk.suspected.size,
    excludedRecords: include ? 0 : bulk.records,
  };
}
