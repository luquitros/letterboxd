// @ts-check
// Metricas de ritmo a partir de um mapa {dia ISO: registros}. Usadas pelo dashboard e pelo Wrapped.
// Entram so dias com data valida e pelo menos um registro; quem chama decide o periodo
// (ano) e se os dias de importacao suspeita ficam de fora.

const DAY = 86400000;

/** "2023-07-23" -> numero do dia (UTC, sem horario de verao). @param {string} iso */
export function dayNumber(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

/** Numero do dia -> "2023-07-23". @param {number} n */
export function isoFromDay(n) {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

/** Segunda-feira da semana do dia (semana ISO). @param {string} iso */
export function weekStart(iso) {
  const n = dayNumber(iso);
  const weekday = (new Date(n * DAY).getUTCDay() + 6) % 7; // 0 = segunda
  return isoFromDay(n - weekday);
}

/** Dias com pelo menos um registro e data valida, em ordem. @param {Record<string, number>} days */
export function activeDays(days) {
  return Object.entries(days || {})
    .filter(([iso, count]) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && count > 0)
    .map(([iso]) => iso)
    .sort();
}

/**
 * Maior sequencia de unidades consecutivas (dias ou semanas) numa lista ordenada.
 * @param {string[]} sorted ISO em ordem crescente, sem repeticao
 * @param {number} step distancia, em dias, entre unidades consecutivas
 * @returns {{ length: number, from: string, to: string } | null}
 */
function longestRun(sorted, step) {
  if (!sorted.length) return null;
  let best = { length: 1, from: sorted[0], to: sorted[0] };
  let start = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (dayNumber(sorted[i]) - dayNumber(sorted[i - 1]) !== step) start = i;
    const length = i - start + 1;
    if (length > best.length) best = { length, from: sorted[start], to: sorted[i] };
  }
  return best;
}

/** Maior sequencia de dias seguidos com filme. @param {Record<string, number>} days */
export function longestDayStreak(days) {
  return longestRun(activeDays(days), 1);
}

/**
 * Maior sequencia de semanas seguidas (segunda a domingo) com pelo menos um filme.
 * `from`/`to` sao as segundas-feiras da primeira e da ultima semana.
 * @param {Record<string, number>} days
 */
export function longestWeekStreak(days) {
  const weeks = [...new Set(activeDays(days).map(weekStart))].sort();
  return longestRun(weeks, 7);
}

/** Quantos dias tiveram pelo menos `min` registros. @param {Record<string, number>} days @param {number} [min] */
export function multiFilmDays(days, min = 2) {
  return activeDays(days).filter((iso) => days[iso] >= min).length;
}

/**
 * Maior intervalo sem filmes entre dois dias com filme. Nao conta o tempo depois do
 * ultimo registro (o export nao diz se a pessoa parou ou so nao registrou ainda).
 * `days` e quantos dias inteiros ficaram sem registro; `from` e `to` sao os dias com filme
 * que cercam o intervalo. Null com menos de dois dias ativos.
 * @param {Record<string, number>} days
 * @returns {{ days: number, from: string, to: string } | null}
 */
export function longestGap(days) {
  const sorted = activeDays(days);
  if (sorted.length < 2) return null;
  let best = { days: -1, from: "", to: "" };
  for (let i = 1; i < sorted.length; i++) {
    const gap = dayNumber(sorted[i]) - dayNumber(sorted[i - 1]) - 1;
    if (gap > best.days) best = { days: gap, from: sorted[i - 1], to: sorted[i] };
  }
  return best;
}

/** Filtra o mapa de dias por ano ("all" mantem tudo). @param {Record<string, number>} days @param {string} year */
export function daysInYear(days, year) {
  if (year === "all") return days;
  return Object.fromEntries(Object.entries(days || {}).filter(([iso]) => iso.startsWith(`${year}-`)));
}

/**
 * Todas as metricas de ritmo de um periodo.
 * @param {Record<string, number>} days
 */
export function rhythm(days) {
  const sorted = activeDays(days);
  return {
    activeDays: sorted.length,
    records: sorted.reduce((sum, iso) => sum + days[iso], 0),
    dayStreak: longestDayStreak(days),
    weekStreak: longestWeekStreak(days),
    multiFilmDays: multiFilmDays(days),
    gap: longestGap(days),
  };
}

