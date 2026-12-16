// @ts-check
// Uma composição para a capa, a prévia do rolo anual e o PNG.
// O modelo existente escolhe o período e faz os recortes.
import { uniqueFilms } from "./filters.js";
import { fmtNum, MONTHS, MONTHS_LONG, plural } from "./format.js";
import { html } from "./html.js";
import { publicAgg } from "./public.js";
import { isPublicSource } from "../wrapped/model.js";

/** @param {number[]} peaks @param {number} max @param {boolean} diary @param {boolean} partial */
function annotation(peaks, max, diary, partial) {
  if (!peaks.length) return null;
  const names = peaks.map((i) => MONTHS_LONG[i]);
  const first = names[0][0].toUpperCase() + names[0].slice(1);
  const value = diary ? plural(max, "sessão", "sessões") : plural(max, "registro", "registros");
  let title = `${first} liderou.`;
  let detail = `${value} no mês.`;
  if (peaks.length > 1) {
    title = peaks.length === 2 ? `${first} e ${names[1]} empataram.` : `${peaks.length} meses empataram.`;
    detail = `${value} em cada mês.`;
  }
  if (partial) detail += " Só entram na comparação os meses divulgados.";
  const index = peaks.length <= 2 ? peaks.map((i) => String(i + 1).padStart(2, "0")).join(" + ") : "";
  return { title, detail, index };
}

/**
 * @param {import("../wrapped/model.js").Source} source
 * @param {import("../wrapped/model.js").Summary} summary
 * @param {import("./filters.js").Film[]} films
 */
export function billboard(source, summary, films) {
  if (summary.kind !== "year" || !summary.films) return null;
  // É essencial preservar null (protegido) e o zero divulgado como marcas distintas.
  const published = isPublicSource(source) ? publicAgg(source.stats, summary.title) : null;
  const titles = published ? published.films : films.length ? uniqueFilms(films).length : null;
  const months = published ? published.months : summary.series.map((point) => point.value);
  const diary = summary.dateSource === "diary";
  const count = diary ? plural(summary.films, "sessão", "sessões") : plural(summary.films, "registro", "registros");
  const distinct = diary && titles != null && titles !== summary.films;
  const first = distinct ? plural(titles, "título", "títulos") : count;
  const second = distinct ? count : `Em ${plural(summary.activeDays, "dia", "dias")}`;
  const visible = months.filter((n) => n !== null);
  const max = Math.max(0, ...visible);
  const peaks = months.flatMap((n, i) => n === max && max > 0 && visible.length > 1 ? [i] : []);
  const partial = visible.length < months.length;
  const bars = months.length === 12 && visible.length ? months.map((n, i) => ({
    name: MONTHS_LONG[i],
    label: MONTHS[i],
    value: n === null ? "—" : fmtNum(n),
    state: n === null ? "protected" : n === 0 ? "zero" : peaks.includes(i) ? "peak" : "",
    share: n && max ? n / max : 0,
  })) : [];
  const key = [diary ? "Diário do Letterboxd" : "Letterboxd · data do registro"];
  if (partial) key.push("— valor protegido");
  if (months.includes(0)) key.push("0 sem registros");
  return {
    first: `${first}.`,
    second: `${second}.`,
    source: diary ? "Diário de cinema" : "Registros no Letterboxd",
    caption: `${diary ? "Sessões" : "Registros"} por mês · ${summary.title}`,
    key: key.join(" · "),
    bars,
    note: bars.length ? annotation(peaks, max, diary, partial) : null,
  };
}

/** @typedef {NonNullable<ReturnType<typeof billboard>>} Billboard */

/** @param {Billboard["bars"]} bars */
export function strip(bars) {
  return bars.map((bar, index) => html`<li class="${bar.state}" style="--i:${index}">
    <span class="visually-hidden">${bar.name} · ${bar.state === "protected" ? "valor protegido" : bar.value}</span>
    <span class="measure" aria-hidden="true">
      <span class="mark" style="--height: ${100 * bar.share}%"><span>${bar.value}</span></span>
    </span>
    <span class="month" aria-hidden="true">${bar.label}</span>
  </li>`);
}
