// @ts-check
// Leitura do stats.json gerado pelo Python (src/letterboxd/stats.py).

/**
 * @typedef {{ date: string, count: number, iso?: string }} TopDay
 * @typedef {{ name: string, year: string, poster?: string }} RatedMovie
 * @typedef {{
 *   total_avaliados: number,
 *   media_geral: number,
 *   distribuicao: Record<string, number>,
 *   media_por_ano: Record<string, number>,
 *   nota_maxima: RatedMovie[],
 * }} Ratings
 * @typedef {{ name: string, count: number, avg_rating?: number | null, share?: number, code?: string }} Ranked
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
 *   rating_vs_tmdb: null | {
 *     compared: number, avg_diff: number, your_avg: number, tmdb_avg: number,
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
 *   tmdb?: TmdbSummary | null,
 * }} Stats
 */

/** Limite (igual ao do Python) a partir do qual um dia parece importacao em massa. */
export const BULK_DAY_THRESHOLD = 20;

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
 * Dias com muitos registros (provavel importacao). Usa bulk_days se existir,
 * senao deriva do heatmap (stats.json antigos).
 * @param {Stats} stats
 * @returns {TopDay[]}
 */
export function bulkDays(stats) {
  if (stats.date_source === "diary") return [];
  if (stats.bulk_days) return stats.bulk_days;
  return Object.entries(stats.heatmap || {})
    .filter(([, count]) => count >= BULK_DAY_THRESHOLD)
    .sort((a, b) => b[1] - a[1])
    .map(([iso, count]) => ({ iso, count, date: iso }));
}
