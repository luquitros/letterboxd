// @ts-check
// Graficos por filme em SVG, sem biblioteca: dispersao (minha nota x TMDB), ano de lancamento
// x data assistida e dot plot das notas. Cada um recebe a largura real do painel em pixels,
// entao textos e pontos mantem o tamanho fisico em qualquer tela.

import { MIN_TMDB_VOTES, uniqueFilms } from "./filters.js";
import { fmtDate, fmtNum, fmtStars, MONTHS } from "./format.js";
import { dataTable, uid } from "./charts.js";
import { html } from "./html.js";
import { dayNumber } from "./timeline.js";

/** @typedef {import("./filters.js").Film} Film */

export const RATING_BINS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
const RATING_LABELS = ["½", "1", "1½", "2", "2½", "3", "3½", "4", "4½", "5"];

/** Diferenca com sinal e uma casa: "+1,5", "−0,5", "0". @param {number} value */
const signed = (value) => (value > 0 ? `+${fmtNum(value, 1)}` : value < 0 ? `−${fmtNum(-value, 1)}` : "0");

/** @param {number} value @param {number} min @param {number} max */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Deslocamento estavel em [-1, 1] a partir do nome: afasta pontos empilhados (as notas sao
 * discretas) sem mudar de lugar a cada desenho.
 * @param {string} key
 */
export function jitter(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 2001) / 1000 - 1;
}

/**
 * Filmes com nota sua e nota publica da TMDB. Filmes com menos de MIN_TMDB_VOTES votos ficam
 * de fora (a media publica e instavel); sem o numero de votos no cache, o filme entra.
 * @param {Film[]} films visualizacoes do recorte
 */
export function scatterData(films) {
  const both = uniqueFilms(films).filter((f) => f.rating !== null && f.tmdb !== null);
  const points = both.filter((f) => f.votes === null || f.votes >= MIN_TMDB_VOTES);
  return { points, skipped: both.length - points.length };
}

/**
 * Dispersao: x = sua nota, y = nota da TMDB (0-5), com a diagonal "voce e o publico concordam".
 * @param {Film[]} points
 * @param {{ width: number }} opts
 */
export function scatterChart(points, { width }) {
  const height = Math.round(clamp(width * 0.82, 260, 440));
  const m = { left: 38, right: 12, top: 12, bottom: 38 };
  const max = 5.25;
  const x = (/** @type {number} */ v) => m.left + (v / max) * (width - m.left - m.right);
  const y = (/** @type {number} */ v) => height - m.bottom - (v / max) * (height - m.top - m.bottom);
  const ticks = [1, 2, 3, 4, 5];
  const label = `Dispersão entre a sua nota e a nota da TMDB em ${points.length} filmes`;
  const above = points.filter((f) => (f.rating ?? 0) > (f.tmdb ?? 0)).length;
  const below = points.filter((f) => (f.rating ?? 0) < (f.tmdb ?? 0)).length;
  const summary = `Em ${above} filmes a sua nota é maior que a da TMDB, em ${below} é menor e em ${points.length - above - below} é igual.`;
  const titleId = uid("plot-title");
  const descId = uid("plot-desc");
  const table = dataTable(
    label,
    ["Filme", "Sua nota", "TMDB", "Diferença"],
    [...points]
      .sort((a, b) => (b.rating ?? 0) - (b.tmdb ?? 0) - ((a.rating ?? 0) - (a.tmdb ?? 0)))
      .map((f) => [`${f.name}${f.year ? ` (${f.year})` : ""}`, fmtStars(f.rating ?? 0), fmtStars(f.tmdb ?? 0), signed((f.rating ?? 0) - (f.tmdb ?? 0))]),
  );

  return html`<svg class="plot" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="${titleId}" aria-describedby="${descId}">
    <title id="${titleId}">${label}</title>
    <desc id="${descId}">${summary}</desc>
    ${ticks.map(
      (t) => html`<line class="plot-grid" x1="${x(0)}" x2="${x(max)}" y1="${y(t)}" y2="${y(t)}"></line>
        <line class="plot-grid" x1="${x(t)}" x2="${x(t)}" y1="${y(0)}" y2="${y(max)}"></line>
        <text class="plot-tick" x="${m.left - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>
        <text class="plot-tick" x="${x(t)}" y="${height - m.bottom + 16}" text-anchor="middle">${t}</text>`,
    )}
    <line class="plot-axis" x1="${x(0)}" x2="${x(max)}" y1="${y(0)}" y2="${y(0)}"></line>
    <line class="plot-axis" x1="${x(0)}" x2="${x(0)}" y1="${y(0)}" y2="${y(max)}"></line>
    <line class="plot-diagonal" x1="${x(0)}" y1="${y(0)}" x2="${x(max)}" y2="${y(max)}"></line>
    <text class="plot-note" x="${x(max) - 4}" y="${y(0) - 8}" text-anchor="end">você deu mais ↘</text>
    <text class="plot-note" x="${x(0) + 8}" y="${y(max) + 14}">↖ o público deu mais</text>
    <text class="plot-title" x="${(x(0) + x(max)) / 2}" y="${height - 6}" text-anchor="middle">sua nota</text>
    <text class="plot-title" transform="translate(12 ${(y(0) + y(max)) / 2}) rotate(-90)" text-anchor="middle">nota da TMDB</text>
    ${points.map((f) => {
      const px = x(clamp((f.rating ?? 0) + jitter(f.key) * 0.16, 0.1, max));
      const py = y(f.tmdb ?? 0);
      const diff = (f.rating ?? 0) - (f.tmdb ?? 0);
      const tone = diff > 0 ? "is-up" : diff < 0 ? "is-down" : "is-even";
      return html`<circle class="plot-dot ${tone}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4"><title>${f.name}${f.year ? ` (${f.year})` : ""}: você ${fmtStars(f.rating ?? 0)} · TMDB ${fmtStars(f.tmdb ?? 0)}</title></circle>`;
    })}
  </svg>
  ${table}`;
}

/** Ano (com fracao) de um dia ISO, para a diagonal. @param {number} year */
const startOfYear = (year) => dayNumber(`${year}-01-01`);

/**
 * Ano de lancamento x data em que foi assistido. A diagonal e "lancado no ano em que voce viu":
 * quanto mais abaixo dela, mais velho o filme na hora de assistir.
 * @param {Film[]} films visualizacoes do recorte (nao deduplicadas: cada uma e um ponto)
 * @param {{ width: number }} opts
 */
export function releaseChart(films, { width }) {
  const points = films.filter((f) => /^\d{4}$/.test(f.year.slice(0, 4)) && f.year.length >= 4).map((f) => ({ f, release: Number(f.year.slice(0, 4)) }));
  if (!points.length) return "";
  const height = Math.round(clamp(width * 0.62, 250, 380));
  const m = { left: 42, right: 12, top: 12, bottom: 30 };

  const watchYears = points.map(({ f }) => Number(f.wy));
  const minWatch = Math.min(...watchYears);
  const maxWatch = Math.max(...watchYears);
  const x0 = startOfYear(minWatch);
  const x1 = startOfYear(maxWatch + 1);
  const releases = points.map((p) => p.release);
  const y0 = Math.floor(Math.min(...releases) / 10) * 10;
  const y1 = Math.max(maxWatch + 1, Math.max(...releases) + 1);

  const x = (/** @type {number} */ day) => m.left + ((day - x0) / (x1 - x0)) * (width - m.left - m.right);
  const y = (/** @type {number} */ year) => height - m.bottom - ((year - y0) / (y1 - y0 || 1)) * (height - m.top - m.bottom);

  const yStep = y1 - y0 > 90 ? 20 : 10;
  const yTicks = [];
  for (let v = Math.ceil(y0 / yStep) * yStep; v <= y1; v += yStep) yTicks.push(v);

  /** @type {{ day: number, label: string }[]} */
  const xTicks = [];
  const spanYears = maxWatch + 1 - minWatch;
  if (spanYears <= 1) {
    for (let mo = 0; mo < 12; mo += width < 420 ? 3 : 1) xTicks.push({ day: dayNumber(`${minWatch}-${String(mo + 1).padStart(2, "0")}-01`), label: MONTHS[mo] });
  } else {
    const step = Math.ceil(spanYears / (width < 420 ? 4 : 8));
    for (let yr = minWatch; yr <= maxWatch; yr += step) xTicks.push({ day: startOfYear(yr), label: String(yr) });
  }

  const clip = "release-clip";
  const label = `Ano de lançamento de ${points.length} visualizações em função da data em que foram assistidas`;
  // a tabela resume por ano assistido (uma linha por visualizacao seria longa demais para ler)
  /** @type {Map<number, number[]>} */
  const byWatch = new Map();
  for (const { f, release } of points) {
    const list = byWatch.get(Number(f.wy)) ?? [];
    list.push(release);
    byWatch.set(Number(f.wy), list);
  }
  const rows = [...byWatch.entries()]
    .sort(([a], [b]) => a - b)
    .map(([watch, years]) => {
      const sorted = [...years].sort((a, b) => a - b);
      const median = sorted[Math.floor((sorted.length - 1) / 2)];
      return [String(watch), String(years.length), String(median), String(sorted[0]), String(watch - median)];
    });
  const oldest = Math.min(...releases);
  const summary = `Lançamentos de ${oldest} a ${Math.max(...releases)}, assistidos entre ${minWatch} e ${maxWatch}. A tabela traz a mediana por ano assistido.`;
  const titleId = uid("plot-title");
  const descId = uid("plot-desc");
  const table = dataTable(label, ["Ano assistido", "Visualizações", "Lançamento mediano", "Mais antigo", "Idade mediana (anos)"], rows);
  return html`<svg class="plot" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="${titleId}" aria-describedby="${descId}">
    <title id="${titleId}">${label}</title>
    <desc id="${descId}">${summary}</desc>
    <defs><clipPath id="${clip}"><rect x="${m.left}" y="${m.top}" width="${width - m.left - m.right}" height="${height - m.top - m.bottom}"></rect></clipPath></defs>
    ${yTicks.map(
      (v) => html`<line class="plot-grid" x1="${m.left}" x2="${width - m.right}" y1="${y(v)}" y2="${y(v)}"></line>
        <text class="plot-tick" x="${m.left - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`,
    )}
    ${xTicks.map(
      (t) => html`<line class="plot-grid" x1="${x(t.day)}" x2="${x(t.day)}" y1="${m.top}" y2="${height - m.bottom}"></line>
        <text class="plot-tick" x="${x(t.day)}" y="${height - m.bottom + 16}" text-anchor="middle">${t.label}</text>`,
    )}
    <line class="plot-axis" x1="${m.left}" x2="${width - m.right}" y1="${height - m.bottom}" y2="${height - m.bottom}"></line>
    <line class="plot-diagonal" clip-path="url(#${clip})" x1="${x(x0)}" y1="${y(minWatch)}" x2="${x(x1)}" y2="${y(maxWatch + 1)}"></line>
    <g clip-path="url(#${clip})">
    ${points.map(({ f, release }) => {
      const day = dayNumber(f.iso);
      const tone = f.rewatch ? "is-rewatch" : "is-first";
      return html`<circle class="plot-dot ${tone}" cx="${x(day).toFixed(1)}" cy="${y(release).toFixed(1)}" r="2.6"><title>${f.name} (${release}) · assistido em ${fmtDate(f.iso)}${f.rewatch ? " · reassistido" : ""}</title></circle>`;
    })}
    </g>
  </svg>
  ${table}`;
}

/**
 * Tamanho dos pontos do dot plot: o maior raio em que a pilha mais alta cabe. Se nem o menor
 * cabe, as linhas se sobrepoem um pouco em vez de estourar a altura.
 * @param {number} maxCount filmes no maior grupo
 * @param {number} binWidth largura de uma coluna, em px
 * @param {number} height altura da area dos pontos, em px
 * @param {{ maxR?: number, minR?: number, gap?: number }} [opts]
 */
export function dotLayout(maxCount, binWidth, height, opts = {}) {
  const { maxR = 6, minR = 2, gap = 1 } = opts;
  const fit = (/** @type {number} */ r) => {
    const step = 2 * r + gap;
    const perRow = Math.max(1, Math.floor((binWidth - 2) / step));
    const rows = Math.max(1, Math.ceil(maxCount / perRow));
    return { r, step, perRow, rows, rowStep: Math.min(step, rows > 1 ? (height - 2 * r) / (rows - 1) : step) };
  };
  for (let r = maxR; r > minR; r -= 0.25) {
    const layout = fit(r);
    if (layout.rows * layout.step <= height) return layout;
  }
  return fit(minR);
}

/**
 * Filmes unicos com nota, por nota. @param {Film[]} films
 * @returns {Map<number, Film[]>}
 */
export function ratingGroups(films) {
  /** @type {Map<number, Film[]>} */
  const groups = new Map(RATING_BINS.map((bin) => [bin, []]));
  for (const f of uniqueFilms(films)) if (f.rating !== null) groups.get(f.rating)?.push(f);
  return groups;
}

/**
 * Dot plot das notas: um ponto por filme, empilhado na coluna da sua nota. Cada coluna e um
 * botao que liga/desliga o filtro de nota.
 * @param {Map<number, Film[]>} groups
 * @param {{ width: number, selected: number | null, height?: number }} opts
 */
export function dotPlot(groups, { width, selected, height: maxHeight = 190 }) {
  let height = maxHeight;
  const binWidth = Math.floor(width / RATING_BINS.length);
  const maxCount = Math.max(1, ...[...groups.values()].map((g) => g.length));
  const layout = dotLayout(maxCount, binWidth, maxHeight);
  // poucos filmes: a area encolhe para nao deixar um vazio no painel
  height = Math.min(height, Math.max(48, Math.ceil(layout.rows * layout.step) + 4));

  const columns = RATING_BINS.map((bin, index) => {
    const films = groups.get(bin) ?? [];
    const used = Math.min(films.length, layout.perRow) * layout.step;
    const left = (binWidth - used) / 2 + layout.r + 0.5;
    const pressed = selected === bin;
    const dots = films.map((f, i) => {
      const cx = left + (i % layout.perRow) * layout.step;
      const cy = height - layout.r - 1 - Math.floor(i / layout.perRow) * layout.rowStep;
      return html`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${layout.r}"><title>${f.name}${f.year ? ` (${f.year})` : ""}</title></circle>`;
    });
    const name = `Nota ${fmtNum(bin, bin % 1 ? 1 : 0)}: ${films.length === 1 ? "1 filme" : `${fmtNum(films.length)} filmes`}`;
    // o nome acessivel vem do texto escondido ("Nota 1,5: 3 filmes"); os rotulos visiveis (½, contagem)
    // ficam fora da arvore de acessibilidade para nao repetir. Sem aria-label: assim o nome sempre
    // contem o que esta escrito no botao (WCAG 2.5.3, "label in name").
    return html`<button type="button" class="dot-bin${pressed ? " is-selected" : ""}" data-filter="rating" data-value="${bin}" aria-pressed="${String(pressed)}">
      <svg width="${binWidth}" height="${height}" viewBox="0 0 ${binWidth} ${height}" aria-hidden="true">${dots}</svg>
      <span class="dot-label" aria-hidden="true">${RATING_LABELS[index]}</span>
      <span class="dot-count" aria-hidden="true">${fmtNum(films.length)}</span>
      <span class="visually-hidden">${name}</span>
    </button>`;
  });
  return html`<div class="dot-plot${selected !== null ? " has-selection" : ""}" style="--bin-w:${binWidth}px" role="group" aria-label="Notas dos filmes, um ponto por filme">${columns}</div>`;
}
