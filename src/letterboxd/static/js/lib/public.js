// @ts-check
// Site publico: o stats.json nao traz uma linha por visualizacao, so agregados por ano ja com as
// regras de divulgacao (k = 3, "Outros", supressao complementar; ver disclosure.py). Estas funcoes
// transformam esses agregados nas mesmas formas que o dashboard local usa (View, recorte, ritmo).
// Um valor omitido continua `null` (ou "—" na tela) do JSON ao grafico: nunca vira 0 e nunca e
// recalculado por diferenca entre totais.

import { monthRange } from "./stats.js";

/** Valor omitido no site publico (null no JSON). */
export const HIDDEN = "—";

/**
 * Contagem com plural, ou "—" quando omitida no site publico.
 * @param {number | null | undefined} n @param {string} one @param {string} many
 */
export function countText(n, one, many) {
  if (n == null) return `${HIDDEN} ${many}`;
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
}
export const HIDDEN_TITLE = "omitido no site público: contagem abaixo de 3, ou para que outro valor omitido não seja recalculado";

/**
 * @typedef {{ name: string, count: number, other?: boolean, rated?: number, avg_rating?: number | null, bayes_rating?: number | null }} PublicItem
 * @typedef {{ length: number, from: string, to: string }} Run
 * @typedef {{
 *   viewings: number, films: number, rated: number, avg_rating: number | null, rewatches: number | null,
 *   months: (number | null)[], weekdays: (number | null)[], ratings: (number | null)[], runtime: (number | null)[],
 *   decades: PublicItem[], genres: PublicItem[], languages: PublicItem[], directors: PublicItem[],
 *   high_ratings: { n: number, k: number, p: number | null, lo: number | null, hi: number | null } | null,
 *   rhythm: { active_days: number, day_streak: Run | null, week_streak: Run | null, gap: { days: number, from: string, to: string } | null },
 *   top_day: { iso: string, count: number } | null,
 *   coverage: { viewings: number, films: number, rated: number, tmdb: number, runtime: number },
 * }} PublicAgg
 */

/** O stats.json e a versao publica (agregados por ano)? @param {any} stats */
export const isPublicStats = (stats) => stats?.public === true && Boolean(stats.years?.all);

/** Anos com filtro publico, em ordem. @param {any} stats @returns {string[]} */
export function publicYears(stats) {
  return Object.keys(stats.years || {})
    .filter((key) => key !== "all")
    .sort();
}

/** Agregado de um ano (ou do historico, com `year` nulo). @param {any} stats @param {string | null} year @returns {PublicAgg} */
export const publicAgg = (stats, year) => stats.years[year && stats.years[year] ? year : "all"];

/** Ano escolhido na URL (?ano=2024), se for um ano publico. @param {string} search @param {string[]} years */
export function yearFromSearch(search, years) {
  const value = new URLSearchParams(search).get("ano");
  return value && years.includes(value) ? value : null;
}

/** Lista {nome, contagem} -> objeto, sem "Outros" (que nao e uma decada/genero). @param {PublicItem[]} items */
export function countsOf(items) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const item of items || []) if (!item.other) out[item.name] = item.count;
  return out;
}

/**
 * Mesmo formato do resumo de recorte do local (summarizeFilms), a partir do agregado.
 * `viewings` sao entradas (sessoes ou registros) e `films` sao titulos unicos; `films` e
 * `rewatches` omitidos ficam `null`, sem estimativa (revisitas nao saem de viewings - films).
 * @param {PublicAgg} agg
 */
export function scopeOfAgg(agg) {
  return {
    viewings: agg.viewings,
    films: agg.films,
    rated: agg.rated,
    avgRating: agg.avg_rating,
    rewatches: agg.rewatches,
    decades: countsOf(agg.decades),
  };
}

/**
 * Mesmo formato do View do local (timelineView): serie mensal continua, totais por ano.
 * Um mes omitido fica `null` (nunca 0) e listado em `hidden` ("2024-03"); um zero divulgado
 * continua 0 e na sua posicao. Entre dois anos publicos, os meses de um ano sem bloco publico
 * (poucas visualizacoes, ou escondido para proteger outro) tambem ficam `null`: a contagem
 * existe, so nao e divulgada. A serie vai do primeiro ao ultimo mes com registro ou omitido.
 * O heatmap fica vazio: no publico, os dias vem em classes (ver heatClassesOf).
 * @param {any} stats @param {string | null} year
 */
export function publicView(stats, year) {
  /** @type {Record<string, number | null>} */
  const published = {};
  /** @type {Record<string, number>} */
  const byYear = {};
  const years = publicYears(stats).filter((y) => !year || y === year);
  for (const y of years) {
    const agg = stats.years[y];
    byYear[y] = agg.viewings;
    agg.months.forEach((/** @type {number | null | undefined} */ n, /** @type {number} */ i) => {
      published[`${y}-${String(i + 1).padStart(2, "0")}`] = n ?? null;
    });
  }
  // a serie vai do primeiro ao ultimo mes com registro ou omitido (como no local, que so tem
  // meses com filme): zeros divulgados nas pontas saem, os de dentro ficam
  const filled = Object.keys(published)
    .sort()
    .filter((key) => published[key] !== 0);
  /** @type {Record<string, number | null>} */
  const monthly = {};
  /** @type {Set<string>} */
  const hidden = new Set();
  if (filled.length) {
    for (const key of monthRange(filled[0], filled[filled.length - 1])) {
      const n = key in published ? published[key] : null;
      monthly[key] = n;
      if (n === null) hidden.add(key);
    }
  }
  const viewings = Object.values(byYear).reduce((a, b) => a + b, 0);
  const activeYears = Object.keys(byYear).length;
  const bulk = stats.bulk_detection || {};
  return {
    heatmap: /** @type {Record<string, number>} */ ({}),
    monthly,
    byYear,
    viewings,
    activeYears,
    avgPerYear: activeYears ? Math.round(viewings / activeYears) : 0,
    excludedDays: bulk.excluded_days ?? 0,
    excludedRecords: bulk.excluded_records ?? 0,
    hidden,
  };
}

/** Ritmo do agregado no formato de lib/timeline.js (sem "dias com 2+": nao e publicado). @param {PublicAgg} agg */
export function rhythmOfAgg(agg) {
  const r = agg.rhythm;
  return {
    activeDays: r.active_days,
    dayStreak: r.day_streak,
    weekStreak: r.week_streak,
    multiFilmDays: null,
    gap: r.gap,
  };
}

/**
 * Classes do heatmap de um ano: {iso: indice da classe}. `labels` vem do proprio stats.json.
 * @param {any} stats @param {string} year
 */
export function heatClassesOf(stats, year) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [iso, cls] of Object.entries(stats.heat || {})) if (iso.startsWith(`${year}-`)) out[iso] = Number(cls);
  return out;
}

/** Rotulos das classes do heatmap ("1–2", "3–5", "6+"). @param {any} stats @returns {string[]} */
export const heatLabels = (stats) => (stats.privacy?.heat_classes || []).map((/** @type {{ label: string }} */ c) => c.label);

/**
 * Itens de barra para uma serie com valores omitidos (null -> "—" com explicacao no title e
 * `omitted`, que tira a barra: o valor fica fora da escala e nao aparece como zero).
 * @param {(number | null)[]} values @param {string[]} labels @param {string[]} [keys]
 */
export function seriesItems(values, labels, keys) {
  return values.map((value, i) => ({
    label: labels[i],
    value: value ?? 0,
    key: keys?.[i],
    ...(value === null ? { display: HIDDEN, title: `${labels[i]}: ${HIDDEN_TITLE}`, omitted: true } : {}),
  }));
}

/**
 * Indice do maior valor visivel (null quando nao ha nenhum).
 * @param {(number | null)[]} values
 */
export function argmaxVisible(values) {
  let best = -1;
  values.forEach((v, i) => {
    if (v !== null && v > 0 && (best < 0 || v > /** @type {number} */ (values[best]))) best = i;
  });
  return best < 0 ? null : best;
}
