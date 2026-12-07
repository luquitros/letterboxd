// @ts-check
// Graficos sem dependencia: barras e colunas em HTML/CSS, linha em SVG, heatmap em grid.

import { fmtDate, fmtNum, parseIsoDate, toIsoDate } from "./format.js";
import { html, raw } from "./html.js";

/** Logo do site: duas bobinas (verde e laranja). @param {number} [size] */
export function logo(size = 28) {
  return html`<svg class="logo" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true"><circle cx="8" cy="14" r="6" fill="var(--accent)"></circle><circle cx="20" cy="14" r="6" fill="none" stroke="var(--warm)" stroke-width="2"></circle></svg>`;
}

/**
 * @typedef {{ label: string, value: number, display?: string, title?: string, key?: string }} Datum
 */

/** @param {Datum[]} items */
function maxOf(items) {
  return items.reduce((max, item) => Math.max(max, item.value), 0);
}

/**
 * Barras horizontais. O maior valor fica em destaque.
 * @param {Datum[]} items
 * Com `filter`, cada linha vira um botao que liga/desliga esse filtro (`item.key` e o valor);
 * `selected` e o valor ativo, destacado enquanto as outras linhas esmaecem.
 * @param {{ labelWidth?: number, valueWidth?: number, mono?: boolean, color?: string, highlight?: boolean, filter?: string, selected?: string | number | null }} [opts]
 */
export function barList(items, opts = {}) {
  const { labelWidth = 44, valueWidth = 48, mono = false, color, highlight = true, filter, selected = null } = opts;
  const max = maxOf(items);
  const style = `--label-w:${labelWidth}px;--value-w:${valueWidth}px${color ? `;--bar-color:${color}` : ""}`;
  return html`<ul class="bars${mono ? " bars--mono" : ""}${selected !== null ? " has-selection" : ""}" style="${style}">
    ${items.map((item) => {
      const pct = max ? Math.max(1, Math.round((item.value / max) * 100)) : 0;
      const peak = highlight && max > 0 && item.value === max && selected === null;
      const cells = html`<span class="bar-label">${item.label}</span>
        <span class="bar-track"><span class="bar-fill" style="--w:${pct}%"></span></span>
        <span class="bar-value">${item.display ?? fmtNum(item.value)}</span>`;
      if (!filter) return html`<li class="bar-row${peak ? " is-peak" : ""}" title="${item.title ?? ""}">${cells}</li>`;
      const on = selected !== null && String(selected) === item.key;
      return html`<li><button type="button" class="bar-row bar-row--filter${peak ? " is-peak" : ""}${on ? " is-selected" : ""}" data-filter="${filter}" data-value="${item.key ?? item.label}" aria-pressed="${String(on)}" title="${item.title ?? ""}">${cells}</button></li>`;
    })}
  </ul>`;
}

/**
 * Colunas verticais (ex.: filmes por ano).
 * @param {Datum[]} items
 * Com `filter`, cada coluna e um botao de filtro (ver barList).
 * @param {{ height?: number, gap?: number, showValues?: boolean, filter?: string, selected?: string | number | null }} [opts]
 */
export function columns(items, opts = {}) {
  const { height = 220, gap = 12, showValues = true, filter, selected = null } = opts;
  const max = maxOf(items);
  return html`<div class="columns${selected !== null ? " has-selection" : ""}" style="--chart-h:${height}px;--col-gap:${gap}px" role="list">
    ${items.map((item) => {
      const pct = max ? Math.max(1, Math.round((item.value / max) * 82)) : 1;
      const peak = max > 0 && item.value === max && selected === null;
      const title = item.title ?? `${item.label}: ${fmtNum(item.value)}`;
      const inner = html`${showValues ? html`<span class="col-value">${item.display ?? fmtNum(item.value)}</span>` : ""}
        <span class="col-bar" style="--h:${pct}%"></span>
        <span class="col-label">${item.label}</span>`;
      if (!filter) return html`<div class="col${peak ? " is-peak" : ""}" role="listitem" title="${title}">${inner}</div>`;
      const on = selected !== null && String(selected) === (item.key ?? item.label);
      return html`<button type="button" class="col col--filter${peak ? " is-peak" : ""}${on ? " is-selected" : ""}" role="listitem" data-filter="${filter}" data-value="${item.key ?? item.label}" aria-pressed="${String(on)}" title="${title}">${inner}</button>`;
    })}
  </div>`;
}

/**
 * Linha (com area opcional) em SVG que se estica na largura do painel.
 * @param {Datum[]} points
 * @param {{ height?: number, min?: number, max?: number, area?: boolean, label: string, color?: string }} opts
 */
export function lineChart(points, opts) {
  const { height = 160, area = true, label, color = "var(--accent)" } = opts;
  if (!points.length) return "";
  const width = 1000;
  const values = points.map((p) => p.value);
  const min = opts.min ?? Math.min(0, ...values);
  const max = opts.max ?? Math.max(...values);
  const span = max - min || 1;
  const pad = 6;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const xy = points.map((p, i) => [i * step, pad + (1 - (p.value - min) / span) * (height - pad * 2)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const areaPath = `M0,${height} L${line.replaceAll(" ", " L")} L${width},${height} Z`;
  const slot = points.length > 1 ? step : width;

  return html`<svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" style="height:${height}px" role="img" aria-label="${label}">
    ${area ? html`<path d="${areaPath}" fill="${color}" fill-opacity="0.1"></path>` : ""}
    <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"></polyline>
    ${points.map(
      (p, i) =>
        html`<rect x="${Math.max(0, i * step - slot / 2)}" y="0" width="${slot}" height="${height}" fill="transparent"><title>${p.title ?? `${p.label}: ${p.display ?? fmtNum(p.value)}`}</title></rect>`,
    )}
  </svg>
  <div class="chart-axis" aria-hidden="true">
    <span>${points[0].label}</span>
    ${points.length > 2 ? html`<span>${points[Math.floor(points.length / 2)].label}</span>` : ""}
    <span>${points[points.length - 1].label}</span>
  </div>`;
}

/**
 * Limites de uma escala por quantil: cada nivel cobre uma faixa da distribuicao dos
 * dias, entao um pico isolado nao apaga os demais (como faria uma escala linear).
 * Retorna os limites superiores dos niveis 1..levels-1, sem repeticoes.
 * @param {number[]} values contagens (> 0)
 * @param {number} [levels]
 */
export function quantileBreaks(values, levels = 4) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [];
  /** @type {number[]} */
  const breaks = [];
  for (let i = 1; i < levels; i++) {
    const value = sorted[Math.min(sorted.length - 1, Math.ceil((i / levels) * sorted.length) - 1)];
    if (!breaks.includes(value) && value < sorted[sorted.length - 1]) breaks.push(value);
  }
  return breaks;
}

/** Nivel (1..4) de uma contagem pelos limites do quantil. @param {number} count @param {number[]} breaks */
export function quantileLevel(count, breaks) {
  if (!count) return 0;
  let level = 1;
  for (const limit of breaks) if (count > limit) level += 1;
  return Math.min(level, 4);
}

/**
 * Heatmap de um ano (colunas = semanas, linhas = dias da semana, domingo no topo).
 * Dias de importacao suspeita aparecem hachurados em laranja; ficam fora da escala
 * (e da contagem) quando `includeBulk` e falso.
 * @param {Record<string, number>} heatmap dados brutos (todos os dias)
 * @param {number} year
 * @param {{ bulk?: Set<string>, includeBulk?: boolean }} [opts]
 */
export function heatmapYear(heatmap, year, opts = {}) {
  const bulk = opts.bulk || new Set();
  const include = Boolean(opts.includeBulk);
  const first = new Date(year, 0, 1);
  const last = new Date(year, 11, 31);
  const counts = Object.entries(heatmap).filter(([iso]) => iso.startsWith(`${year}-`));
  // a escala vem so dos dias normais: o pico de uma importacao nao achata o resto
  const breaks = quantileBreaks(counts.filter(([iso]) => !bulk.has(iso)).map(([, c]) => c));
  const hasBulk = counts.some(([iso]) => bulk.has(iso));

  /** @type {unknown[]} */
  const cells = [];
  for (let i = 0; i < first.getDay(); i++) cells.push(html`<span class="heat is-empty"></span>`);
  for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
    const iso = toIsoDate(d);
    const count = heatmap[iso] || 0;
    if (bulk.has(iso)) {
      const state = include ? "incluída nas estatísticas" : "fora das estatísticas";
      const title = `${fmtDate(iso)}: ${fmtNum(count)} registros · importação suspeita (${state})`;
      cells.push(html`<span class="heat is-bulk" data-level="${include ? 4 : 0}" data-bulk="true" data-day="${iso}" title="${title}"></span>`);
      continue;
    }
    const title = count ? `${fmtDate(iso)}: ${fmtNum(count)} ${count === 1 ? "filme" : "filmes"}` : fmtDate(iso);
    cells.push(html`<span class="heat" data-level="${quantileLevel(count, breaks)}" ${count ? raw(`data-day="${iso}"`) : ""} title="${title}"></span>`);
  }

  const label = hasBulk ? `Dias com filmes em ${year}, com dias de importação suspeita destacados` : `Dias com filmes em ${year}`;
  return html`<div class="heatmap" role="img" aria-label="${label}">${cells}</div>
    <div class="heat-legend" aria-hidden="true">menos
      ${[0, 1, 2, 3, 4].map((l) => html`<span class="heat" data-level="${l}"></span>`)} mais
      ${hasBulk ? html`<span class="heat-legend-gap"></span><span class="heat is-bulk"></span> importação suspeita` : ""}
    </div>`;
}

/**
 * Pilulas de selecao (ex.: anos).
 * @param {{ value: string, label: string }[]} options
 * @param {string} selected
 * @param {string} name usado no aria-label do grupo
 * @param {string} [filter] quando dado, cada pilula tambem liga/desliga esse filtro
 */
export function pills(options, selected, name, filter) {
  return html`<div class="pills" role="group" aria-label="${name}">
    ${options.map(
      (o) => html`<button type="button" class="pill" data-value="${o.value}" ${filter ? raw(`data-filter="${filter}"`) : ""} aria-pressed="${String(o.value === selected)}">${o.label}</button>`,
    )}
  </div>`;
}

/** Icone de aviso (triangulo). */
export function warnIcon() {
  return raw(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path></svg>',
  );
}

/** Icone de confirmacao. */
export function checkIcon() {
  return raw(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12.5 10 17 19 7"></path></svg>',
  );
}

export { parseIsoDate };
