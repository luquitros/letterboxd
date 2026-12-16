// @ts-check
// O mesmo conjunto de dados alimenta a capa, o Dashboard e o Wrapped.
// Só os campos necessários às visualizações saem do leitor do export.
import { viewFromHeatmap } from "./stats.js";

/** @typedef {Record<string, string>} Row */
/** @typedef {import("./filters.js").FilmRow} FilmRow */
/** @typedef {import("./stats.js").Ratings} Ratings */

/** @param {string | undefined} value */
export function normalizeDate(value) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|[ T]\d\d:\d\d)/.exec((value || "").trim());
  if (!match || match[1] < "1870-01-01" || match[1] > "2100-12-31") return null;
  const time = Date.parse(match[1]);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === match[1] ? match[1] : null;
}

/** Só linhas integralmente idênticas são duplicadas no diário. @param {Row[]} rows */
export function uniqueRows(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = JSON.stringify(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Mesma identidade usada nos filtros. @param {FilmRow} film */
const key = (film) => film.n + "|" + film.y;

/** @param {Row[]} rows @param {boolean} diary @returns {FilmRow[]} */
function readRows(rows, diary = false) {
  const column = diary && rows.some((row) => "Watched Date" in row) ? "Watched Date" : "Date";
  /** @type {FilmRow[]} */
  const films = [];
  for (const row of uniqueRows(rows)) {
    const d = normalizeDate(row[column]);
    const n = row.Name?.trim();
    if (!d || !n) continue;
    const y = /^\d{4}$/.test(row.Year) ? row.Year : "";
    const r = Number(row.Rating);
    const rated = r >= 0.5 && r <= 5 && Number.isInteger(2 * r);
    const rewatch = diary && row.Rewatch?.toLowerCase() === "yes";
    films.push({ d, n, y, ...(rated ? { r } : {}), ...(rewatch ? { w: 1 } : {}) });
  }
  return films.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
}

/** Última nota por título. A série anual usa a data da nota ou a do diário na ausência de ratings.csv.
 * @param {FilmRow[]} films @returns {Ratings | null} */
function ratingsOf(films) {
  /** @type {Ratings} */
  const result = { total_avaliados: 0, media_geral: 0, distribuicao: {}, media_por_ano: {}, avaliacoes_por_ano: {}, nota_maxima: [] };
  /** @type {Record<string, number>} */
  const counts = {};
  let sum = 0;
  for (const { n, y, r, d } of films) {
    if (!r) continue;
    const year = d.slice(0, 4);
    sum += r;
    result.total_avaliados++;
    const bin = r.toFixed(1);
    result.distribuicao[bin] = (result.distribuicao[bin] || 0) + 1;
    result.media_por_ano[year] = (result.media_por_ano[year] || 0) + r;
    counts[year] = (counts[year] || 0) + 1;
    if (r === 5) result.nota_maxima.push({ name: n, year: y || "" });
  }
  if (!result.total_avaliados) return null;
  result.media_geral = Math.round(100 * sum / result.total_avaliados) / 100;
  result.avaliacoes_por_ano = counts;
  for (const year of Object.keys(counts)) result.media_por_ano[year] = Math.round(100 * result.media_por_ano[year] / counts[year]) / 100;
  return result;
}

/** @param {import("../wrapped/export.js").ExportData} data @returns {import("./stats.js").Stats} */
export function statsFromExport(data) {
  const diary = readRows(data.diary || [], true);
  const watched = readRows(data.watched || []);
  const catalog = new Map([...watched, ...diary].map((f) => [key(f), f]));
  const films = diary.length ? diary : [...catalog.values()];
  if (!films.length) throw new Error("Escolha o ZIP do Letterboxd ou um watched.csv ou diary.csv com títulos e datas válidas.");

  const ratings = readRows(data.ratings || []).filter((f) => f.r);
  const latest = new Map((ratings.length ? ratings : films.filter((f) => f.r)).map((f) => [key(f), f]));
  /** @type {Record<string, number>} */
  const heatmap = {};
  /** @type {Record<string, number>} */
  const decades = {};
  /** @type {Record<string, number>} */
  const rewatchDays = {};
  let rewatches = 0;
  for (const film of films) {
    heatmap[film.d] = (heatmap[film.d] || 0) + 1;
    if (film.w) {
      rewatches++;
      rewatchDays[film.d] = (rewatchDays[film.d] || 0) + 1;
    }
    if (!film.r && ratings.length) film.r = latest.get(key(film))?.r;
  }
  for (const film of catalog.values()) {
    const year = Number(film.y);
    if (year < 1870 || year > 2100) continue;
    const decade = Math.floor(year / 10) * 10 + "s";
    decades[decade] = (decades[decade] || 0) + 1;
  }
  const v = viewFromHeatmap(heatmap);
  const [iso, count] = Object.entries(heatmap).reduce((a, b) => b[1] > a[1] ? b : a);
  return {
    gerado_em: new Date().toISOString().slice(0, 10),
    total: catalog.size, date_source: diary.length ? "diary" : "watched",
    films, heatmap, viewings: v.viewings, active_years: v.activeYears, avg_per_year: v.avgPerYear,
    by_year: v.byYear, by_decade: decades, monthly: v.monthly, top_day: { iso, date: iso, count },
    ...(diary.length ? { rewatches, rewatch_days: rewatchDays } : {}),
    ratings: ratingsOf([...latest.values()]),
  };
}
