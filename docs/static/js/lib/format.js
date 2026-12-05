// @ts-check
// Formatacao em pt-BR.

export const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const MONTHS_LONG = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
export const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const WEEKDAYS_PLURAL = ["domingos", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"];

/** @param {number} value @param {number} [decimals] */
export function fmtNum(value, decimals = 0) {
  return Number(value).toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** @param {number} n @param {string} one @param {string} many */
export function plural(n, one, many) {
  return `${fmtNum(n)} ${n === 1 ? one : many}`;
}

/** @param {number} minutes */
export function fmtDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m}min`;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** @param {number} rating */
export function fmtStars(rating) {
  return `★${fmtNum(rating, 1)}`;
}

/** @param {number} value */
export function fmtSigned(value, decimals = 1) {
  const text = fmtNum(Math.abs(value), decimals);
  if (value > 0) return `+${text}`;
  if (value < 0) return `−${text}`;
  return text;
}

/** "2023-07-23" -> Date local (sem deslocamento de fuso). @param {string} iso */
export function parseIsoDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Date -> "2023-07-23". @param {Date} date */
export function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** "2023-07-23" -> "23 jul 2023". @param {string} iso */
export function fmtDate(iso) {
  const date = parseIsoDate(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
