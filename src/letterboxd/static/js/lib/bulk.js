// @ts-check
// Dias com registros em massa (provavel importacao). Mesma regra de src/letterboxd/bulk.py:
// mantenha as duas em sincronia. Aqui so entra duracao quando ela vier pronta (stats.json);
// para o export lido no navegador vale apenas a comparacao com o padrao da pessoa.

/** Dias com MAIS deste numero de registros viram candidatos. */
export const BULK_DAY_LIMIT = 8;
export const OUTLIER_FACTOR = 3;
const TYPICAL_PERCENTILE = 0.95;

/**
 * @typedef {{
 *   iso: string,
 *   date?: string,
 *   count: number,
 *   suspected: boolean,
 *   reasons: string[],
 *   runtime_minutes?: number | null,
 *   runtime_coverage?: number,
 * }} BulkDay
 * @typedef {{
 *   limit: number,
 *   typical_day: number,
 *   outlier_threshold: number,
 *   excluded_days?: number,
 *   excluded_records?: number,
 *   candidates: BulkDay[],
 * }} BulkReport
 * @typedef {{ report: BulkReport, suspected: Set<string>, records: number }} BulkInfo
 */

/** Percentil 95 (por posicao) dos dias ativos que nao sao candidatos. Minimo 1. @param {number[]} counts */
export function typicalDay(counts, limit = BULK_DAY_LIMIT) {
  const normal = counts.filter((c) => c > 0 && c <= limit).sort((a, b) => a - b);
  if (!normal.length) return 1;
  const index = Math.max(Math.ceil(TYPICAL_PERCENTILE * normal.length) - 1, 0);
  return Math.max(normal[index], 1);
}

/**
 * Classifica os dias com mais de `limit` registros (sem dados de duracao).
 * @param {Record<string, number>} days "AAAA-MM-DD" -> registros
 * @returns {BulkReport}
 */
export function detectBulkDays(days, limit = BULK_DAY_LIMIT) {
  const typical = typicalDay(Object.values(days), limit);
  const threshold = Math.max(limit + 1, Math.ceil(OUTLIER_FACTOR * typical));
  const candidates = Object.entries(days)
    .filter(([, count]) => count > limit)
    .map(([iso, count]) => {
      const outlier = count >= threshold;
      return { iso, count, suspected: outlier, reasons: [outlier ? "fora_do_padrao" : "dentro_do_padrao"] };
    })
    .sort((a, b) => b.count - a.count || (a.iso < b.iso ? -1 : 1));
  return { limit, typical_day: typical, outlier_threshold: threshold, candidates };
}

/** @param {BulkReport} report @returns {BulkInfo} */
export function bulkInfo(report) {
  const suspectedDays = report.candidates.filter((d) => d.suspected);
  return {
    report,
    suspected: new Set(suspectedDays.map((d) => d.iso)),
    records: suspectedDays.reduce((sum, d) => sum + d.count, 0),
  };
}

/**
 * Copia de `days` sem os dias suspeitos (a menos que `include`). Nao altera o original.
 * @param {Record<string, number>} days
 * @param {Set<string>} suspected
 * @param {boolean} include
 */
export function withoutBulk(days, suspected, include) {
  if (include || !suspected.size) return { ...days };
  return Object.fromEntries(Object.entries(days).filter(([iso]) => !suspected.has(iso)));
}

/** Texto curto para os motivos. @param {string[]} reasons */
export function describeReasons(reasons) {
  const labels = {
    duracao_impossivel: "as durações somam mais de 24h",
    fora_do_padrao: "muito acima do seu dia típico",
    dentro_do_padrao: "dentro do seu padrão",
    duracao_plausivel: "as durações cabem numa maratona",
  };
  return reasons.map((r) => labels[/** @type {keyof typeof labels} */ (r)] || r).join("; ");
}
