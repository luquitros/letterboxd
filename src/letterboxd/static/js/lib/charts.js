// @ts-check
// Graficos sem dependencia: barras e colunas em HTML/CSS, linha em SVG, heatmap em grid.

import { fmtDate, fmtNum, parseIsoDate, toIsoDate } from "./format.js";
import { escapeHtml, html, raw } from "./html.js";

/** Logo do site: duas bobinas (verde e laranja). @param {number} [size] */
export function logo(size = 28) {
  return html`<svg class="logo" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true"><circle cx="8" cy="14" r="6" fill="var(--accent)"></circle><circle cx="20" cy="14" r="6" fill="none" stroke="var(--warm)" stroke-width="2"></circle></svg>`;
}

/**
 * `omitted` marca um valor protegido no site publico (`value` 0 so para ordenar, `display` "—"):
 * fica sem barra, fora da escala e do destaque, para nao parecer um zero.
 * @typedef {{ label: string, value: number, display?: string, title?: string, key?: string, omitted?: boolean }} Datum
 */

/** Unidade padrao das contagens por dia nos heatmaps (o dashboard passa sessao ou registro). */
const FILM_UNIT = /** @type {[string, string]} */ (["filme", "filmes"]);

let idCounter = 0;
/** Id unico na pagina, para ligar <title>/<desc> ao SVG (aria-labelledby). @param {string} prefix */
export function uid(prefix) {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

/**
 * Tabela com os mesmos dados de um grafico, fechada num <details> ("Ver em tabela").
 * E a alternativa em texto do grafico: leitores de tela, teclado e quem prefere numeros.
 * A primeira coluna de cada linha vira o cabecalho da linha.
 * @param {string} caption
 * @param {string[]} headers
 * @param {(string | number)[][]} rows
 */
export function dataTable(caption, headers, rows) {
  if (!rows.length) return "";
  return html`<details class="data-table">
    <summary>Ver em tabela<span class="visually-hidden">: ${caption}</span></summary>
    <div class="data-table-scroll" role="region" aria-label="${caption}" tabindex="0">
      <table>
        <caption>${caption}</caption>
        <thead><tr>${headers.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
        <tbody>${rows.map(([first, ...rest]) => html`<tr><th scope="row">${first}</th>${rest.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</tbody>
      </table>
    </div>
  </details>`;
}

/** @param {Datum[]} items */
function maxOf(items) {
  return items.reduce((max, item) => (item.omitted ? max : Math.max(max, item.value)), 0);
}

/** A largura minima so vale para contagens positivas. @param {Datum} item @param {number} max @param {number} scale */
function barPercent(item, max, scale) {
  return !item.omitted && item.value > 0 && max > 0 ? Math.max(1, Math.round((item.value / max) * scale)) : 0;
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
    ${items.map((item, index) => {
      const pct = barPercent(item, max, 100);
      const peak = highlight && !item.omitted && max > 0 && item.value === max && selected === null;
      const omitted = item.omitted ? raw(' data-omitted="true"') : "";
      const cells = html`<span class="bar-label">${item.label}</span>
        <span class="bar-track"><span class="bar-fill" style="--w:${pct}%"></span></span>
        <span class="bar-value">${item.display ?? fmtNum(item.value)}</span>`;
      if (!filter) return html`<li class="bar-row${peak ? " is-peak" : ""}"${omitted} title="${item.title ?? ""}" style="--i:${index}">${cells}</li>`;
      const on = selected !== null && String(selected) === item.key;
      return html`<li style="--i:${index}"><button type="button" class="bar-row bar-row--filter${peak ? " is-peak" : ""}${on ? " is-selected" : ""}"${omitted} data-filter="${filter}" data-value="${item.key ?? item.label}" aria-pressed="${String(on)}" title="${item.title ?? ""}">${cells}</button></li>`;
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
  // filtravel: cada coluna e um botao de verdade (role="listitem" apagaria o papel de botao e o aria-pressed)
  return html`<div class="columns${selected !== null ? " has-selection" : ""}" style="--chart-h:${height}px;--col-gap:${gap}px" role="${filter ? "group" : "list"}">
    ${items.map((item, index) => {
      const pct = barPercent(item, max, 82);
      const peak = !item.omitted && max > 0 && item.value === max && selected === null;
      const title = item.title ?? `${item.label}: ${fmtNum(item.value)}`;
      const inner = html`${showValues ? html`<span class="col-value">${item.display ?? fmtNum(item.value)}</span>` : ""}
        <span class="col-bar" style="--h:${pct}%"></span>
        <span class="col-label">${item.label}</span>`;
      if (!filter) return html`<div class="col${peak ? " is-peak" : ""}" style="--i:${index}" role="listitem" title="${title}">${inner}</div>`;
      const on = selected !== null && String(selected) === (item.key ?? item.label);
      return html`<button type="button" style="--i:${index}" class="col col--filter${peak ? " is-peak" : ""}${on ? " is-selected" : ""}" data-filter="${filter}" data-value="${item.key ?? item.label}" aria-pressed="${String(on)}" title="${title}">${inner}</button>`;
    })}
  </div>`;
}

/**
 * Ponto de uma linha no tempo. `value: null` e um valor protegido (omitido no site publico):
 * ocupa a sua posicao no eixo, interrompe a linha e a area e nunca vira coordenada, extremo
 * nem zero. Um zero divulgado (`value: 0`) e um valor como outro qualquer. `display` formata
 * so valores divulgados.
 * @typedef {{ label: string, value: number | null, display?: string, title?: string }} LinePoint
 */

/** Como um valor protegido aparece na tabela e na descricao dos graficos. */
export const OMITTED = "omitido";

/**
 * Trechos continuos de valores divulgados (indices dos pontos), quebrados em cada valor protegido.
 * @param {(number | null)[]} values
 * @returns {number[][]}
 */
export function visibleRuns(values) {
  /** @type {number[][]} */
  const runs = [];
  /** @type {number[]} */
  let run = [];
  values.forEach((value, i) => {
    if (value !== null) {
      run.push(i);
      return;
    }
    if (run.length) runs.push(run);
    run = [];
  });
  if (run.length) runs.push(run);
  return runs;
}

/** "a", "a e b", "a, b e c", "a, b, c e mais 2". @param {string[]} labels */
function listLabels(labels, limit = 3) {
  if (labels.length <= 1) return labels.join("");
  if (labels.length > limit) return `${labels.slice(0, limit).join(", ")} e mais ${fmtNum(labels.length - limit)}`;
  return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
}

/**
 * Descricao em texto de uma serie no tempo (o <desc> do grafico): periodo, extremos e omitidos.
 * Os extremos saem so dos valores divulgados e citam todos os pontos empatados; um valor
 * protegido nunca entra como zero nem e estimado (nem por diferenca de totais).
 * @param {LinePoint[]} points
 */
export function describeSeries(points) {
  if (!points.length) return "";
  const shown = (/** @type {LinePoint} */ p) => (p.value === null ? OMITTED : (p.display ?? fmtNum(p.value)));
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length === 1) return `${first.label}: ${shown(first)}.`;
  const visible = points.filter((p) => p.value !== null);
  const omitted = points.length - visible.length;
  if (!visible.length) return `${fmtNum(points.length)} pontos, de ${first.label} a ${last.label}, todos ${OMITTED}s.`;
  const parts = [`${fmtNum(points.length)} pontos, de ${first.label} (${shown(first)}) a ${last.label} (${shown(last)}).`];
  const values = visible.map((p) => /** @type {number} */ (p.value));
  const max = Math.max(...values);
  const min = Math.min(...values);
  /** @param {number} value */
  const at = (value) => {
    const tied = visible.filter((p) => p.value === value);
    return `${listLabels(tied.map((p) => p.label))} (${shown(tied[0])}${tied.length > 1 ? " cada" : ""})`;
  };
  if (visible.length === 1) parts.push(`Único valor divulgado: ${at(max)}.`);
  else if (max === min) parts.push(`Todos os valores divulgados são iguais: ${at(max)}.`);
  else parts.push(`Máximo em ${at(max)}, mínimo em ${at(min)}.`);
  if (omitted) parts.push(`${omitted === 1 ? `1 ponto ${OMITTED}` : `${fmtNum(omitted)} pontos ${OMITTED}s`}.`);
  return parts.join(" ");
}

/**
 * Linha (com area opcional) em SVG que se estica na largura do painel.
 * O SVG tem <title> (o rotulo) e <desc> (resumo: periodo, maximo, minimo e omitidos), ligados por
 * aria-labelledby/aria-describedby, e vem seguido da tabela com todos os pontos.
 * Valores protegidos (`value: null`) mantem a posicao no eixo do tempo e abrem uma lacuna na
 * linha e na area; um ponto divulgado entre lacunas vira um marcador (sozinho, nao ha linha).
 * Na tabela eles aparecem como "omitido".
 * @param {LinePoint[]} points
 * @param {{ height?: number, min?: number, max?: number, area?: boolean, label: string, color?: string, header?: [string, string] }} opts
 */
export function lineChart(points, opts) {
  const { height = 160, area = true, label, color = "var(--accent)", header = ["Período", "Valor"] } = opts;
  if (!points.length) return "";
  const width = 1000;
  const values = points.map((p) => p.value);
  const known = /** @type {number[]} */ (values.filter((v) => v !== null));
  // a escala vem so dos valores divulgados: um protegido nao puxa o eixo para o zero
  const min = opts.min ?? Math.min(0, ...known);
  const max = opts.max ?? (known.length ? Math.max(...known) : min + 1);
  const span = max - min || 1;
  const pad = 6;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const x = (/** @type {number} */ i) => (points.length > 1 ? i * step : width / 2);
  const y = (/** @type {number} */ i) => (pad + (1 - (Number(values[i]) - min) / span) * (height - pad * 2)).toFixed(1);
  const xy = (/** @type {number} */ i) => `${x(i).toFixed(1)},${y(i)}`;
  const runs = visibleRuns(values);
  const lines = runs.filter((run) => run.length > 1);
  const linePath = lines.map((run) => `M${run.map(xy).join(" L")}`).join(" ");
  const areaPath = lines.map((run) => `M${x(run[0]).toFixed(1)},${height} L${run.map(xy).join(" L")} L${x(run[run.length - 1]).toFixed(1)},${height} Z`).join(" ");
  // ponto isolado: segmento de comprimento zero com ponta redonda (um circulo nao sobreviveria ao
  // preserveAspectRatio="none", que estica o SVG so na horizontal)
  const dotPath = runs
    .filter((run) => run.length === 1)
    .map(([i]) => `M${xy(i)} L${xy(i)}`)
    .join(" ");
  const slot = points.length > 1 ? step : width;
  const cell = (/** @type {LinePoint} */ p) => (p.value === null ? OMITTED : (p.display ?? fmtNum(p.value)));
  const first = points[0];
  const last = points[points.length - 1];
  const titleId = uid("chart-title");
  const descId = uid("chart-desc");

  return html`<svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" style="height:${height}px" role="img" aria-labelledby="${titleId}" aria-describedby="${descId}">
    <title id="${titleId}">${label}</title>
    <desc id="${descId}">${describeSeries(points)}</desc>
    ${area && areaPath ? html`<path class="chart-area" d="${areaPath}" fill="${color}" fill-opacity="0.1"></path>` : ""}
    ${linePath ? html`<path class="chart-line" d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path>` : ""}
    ${dotPath ? html`<path class="chart-dot" d="${dotPath}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>` : ""}
    ${points.map(
      (p, i) =>
        html`<rect x="${Math.max(0, x(i) - slot / 2)}" y="0" width="${slot}" height="${height}" fill="transparent"${p.value === null ? raw(' data-omitted="true"') : html` data-y="${y(i)}"`}><title>${p.title ?? `${p.label}: ${cell(p)}`}</title></rect>`,
    )}
  </svg>
  <div class="chart-axis" aria-hidden="true">
    <span>${first.label}</span>
    ${points.length > 2 ? html`<span>${points[Math.floor(points.length / 2)].label}</span>` : ""}
    <span>${last.label}</span>
  </div>
  ${dataTable(label, header, points.map((p) => [p.label, cell(p)]))}`;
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
 * `unit` nomeia a contagem do dia (["sessão", "sessões"] com diario, ["registro", "registros"] sem).
 * @param {Record<string, number>} heatmap dados brutos (todos os dias)
 * @param {number} year
 * @param {{ bulk?: Set<string>, includeBulk?: boolean, interactive?: boolean, unit?: [string, string] }} [opts]
 */
export function heatmapYear(heatmap, year, opts = {}) {
  const [one, many] = opts.unit || FILM_UNIT;
  const bulk = opts.bulk || new Set();
  const include = Boolean(opts.includeBulk);
  const interactive = Boolean(opts.interactive);
  const first = new Date(year, 0, 1);
  const last = new Date(year, 11, 31);
  const counts = Object.entries(heatmap).filter(([iso]) => iso.startsWith(`${year}-`));
  // a escala vem so dos dias normais: o pico de uma importacao nao achata o resto
  const breaks = quantileBreaks(counts.filter(([iso]) => !bulk.has(iso)).map(([, c]) => c));
  const hasBulk = counts.some(([iso]) => bulk.has(iso));

  // Interativo: os dias com filme viram botoes num "roving tabindex" (so um entra no Tab;
  // as setas andam entre eles; Enter/Espaco abre o detalhe). Sem isso o grafico e uma imagem.
  let tabStop = !interactive;
  const dayAttrs = (/** @type {string} */ iso, /** @type {string} */ title) => {
    if (!interactive) return raw(`data-day="${iso}"`);
    const tabindex = tabStop ? "-1" : "0";
    tabStop = true;
    return raw(`data-day="${iso}" role="button" tabindex="${tabindex}" aria-label="${escapeHtml(title)}"`);
  };

  /** @type {number[]} */
  const perMonth = new Array(12).fill(0);
  /** @type {number[]} */
  const daysPerMonth = new Array(12).fill(0);
  /** @type {unknown[]} */
  const cells = [];
  for (let i = 0; i < first.getDay(); i++) cells.push(html`<span class="heat is-empty" aria-hidden="true"></span>`);
  for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
    const iso = toIsoDate(d);
    const count = heatmap[iso] || 0;
    if (bulk.has(iso)) {
      const state = include ? "incluída nas estatísticas" : "fora das estatísticas";
      const title = `${fmtDate(iso)}: ${fmtNum(count)} registros · importação suspeita (${state})`;
      if (include) {
        perMonth[d.getMonth()] += count;
        daysPerMonth[d.getMonth()] += 1;
      }
      cells.push(html`<span class="heat is-bulk" data-level="${include ? 4 : 0}" data-bulk="true" ${dayAttrs(iso, title)} title="${title}"></span>`);
      continue;
    }
    if (count) {
      perMonth[d.getMonth()] += count;
      daysPerMonth[d.getMonth()] += 1;
    }
    const title = count ? `${fmtDate(iso)}: ${fmtNum(count)} ${count === 1 ? one : many}` : fmtDate(iso);
    cells.push(html`<span class="heat" data-level="${quantileLevel(count, breaks)}" ${count ? dayAttrs(iso, title) : raw('aria-hidden="true"')} title="${title}"></span>`);
  }

  const label = hasBulk ? `Dias com ${many} em ${year}, com dias de importação suspeita destacados` : `Dias com ${many} em ${year}`;
  const role = interactive ? raw(`role="group" aria-label="${escapeHtml(`${label}. Use as setas para andar entre os dias e Enter para ver os filmes.`)}"`) : raw(`role="img" aria-label="${escapeHtml(label)}"`);
  const table = dataTable(
    `${capitalize(many)} por mês em ${year}`,
    ["Mês", capitalize(many), `Dias com ${one}`],
    MONTH_NAMES.map((name, i) => [name, fmtNum(perMonth[i]), fmtNum(daysPerMonth[i])]),
  );
  return html`<div class="heatmap" ${role}>${cells}</div>
    <div class="heat-legend" aria-hidden="true">menos
      ${[0, 1, 2, 3, 4].map((l) => html`<span class="heat" data-level="${l}"></span>`)} mais
      ${hasBulk ? html`<span class="heat-legend-gap"></span><span class="heat is-bulk"></span> importação suspeita` : ""}
    </div>
    ${table}`;
}

const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "sessões" -> "Sessões". @param {string} word */
const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** Nivel visual (data-level 0..4) de cada classe publica: as tres classes ficam bem separadas. */
const CLASS_LEVEL = [0, 1, 3, 4];

/**
 * Heatmap do site publico: cada dia mostra so a classe ("1–2", "3–5", "6+"), nunca a contagem.
 * Nao e interativo (nao ha lista de filmes por dia no publico). A tabela traz a contagem por mes
 * (agregado, com "omitido" nos meses protegidos, nunca 0) e os dias com registro.
 * @param {Record<string, number>} classes {iso: indice da classe, 1..3}
 * @param {number} year
 * @param {{ labels: string[], months: (number | null)[], bulk?: Set<string>, hiddenText?: string, unit?: [string, string] }} opts
 */
export function heatmapClasses(classes, year, opts) {
  const [one, many] = opts.unit || FILM_UNIT;
  const bulk = opts.bulk || new Set();
  const labels = opts.labels;
  const first = new Date(year, 0, 1);
  const last = new Date(year, 11, 31);
  /** @type {number[]} */
  const daysPerMonth = new Array(12).fill(0);
  /** @type {unknown[]} */
  const cells = [];
  let hasBulk = false;
  for (let i = 0; i < first.getDay(); i++) cells.push(html`<span class="heat is-empty" aria-hidden="true"></span>`);
  for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
    const iso = toIsoDate(d);
    const cls = classes[iso] || 0;
    if (bulk.has(iso)) {
      hasBulk = true;
      cells.push(html`<span class="heat is-bulk" data-level="0" data-bulk="true" title="${fmtDate(iso)}: importação suspeita (fora das estatísticas)"></span>`);
      continue;
    }
    if (cls) daysPerMonth[d.getMonth()] += 1;
    const title = cls ? `${fmtDate(iso)}: ${labels[cls - 1] ?? ""} ${many}` : fmtDate(iso);
    cells.push(html`<span class="heat" data-level="${CLASS_LEVEL[cls] ?? 0}" aria-hidden="true" title="${title}"></span>`);
  }
  const label = `Dias com ${many} em ${year}, por faixa de quantidade (${labels.join(", ")} ${many})`;
  const table = dataTable(
    `${capitalize(many)} por mês em ${year}`,
    ["Mês", capitalize(many), `Dias com ${one}`],
    MONTH_NAMES.map((name, i) => [name, opts.months[i] === null ? (opts.hiddenText ?? OMITTED) : fmtNum(opts.months[i] ?? 0), fmtNum(daysPerMonth[i])]),
  );
  return html`<div class="heatmap" role="img" aria-label="${label}">${cells}</div>
    <div class="heat-legend" aria-hidden="true">${many} no dia:
      ${labels.map((l, i) => html`<span class="heat" data-level="${CLASS_LEVEL[i + 1]}"></span> ${l}`)}
      ${hasBulk ? html`<span class="heat-legend-gap"></span><span class="heat is-bulk"></span> importação suspeita` : ""}
    </div>
    ${table}`;
}

/**
 * Teclado no heatmap interativo: setas andam entre os dias com filme (esquerda/direita = dia
 * anterior/seguinte, cima/baixo = uma semana), Home/End vao ao primeiro/ultimo, Enter/Espaco abre.
 * @param {KeyboardEvent} event
 * @returns {boolean} true se a tecla foi tratada
 */
export function heatmapKeydown(event) {
  const cell = /** @type {HTMLElement} */ (event.target);
  if (!(cell instanceof HTMLElement) || !cell.matches(".heatmap [data-day][role=button]")) return false;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    cell.click();
    return true;
  }
  const grid = cell.closest(".heatmap");
  if (!grid) return false;
  const days = /** @type {HTMLElement[]} */ ([...grid.querySelectorAll("[data-day][role=button]")]);
  const index = days.indexOf(cell);
  /** @type {HTMLElement | undefined} */
  let next;
  if (event.key === "ArrowRight") next = days[index + 1];
  else if (event.key === "ArrowLeft") next = days[index - 1];
  else if (event.key === "Home") next = days[0];
  else if (event.key === "End") next = days[days.length - 1];
  else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    // proximo dia com filme a 7+ dias de distancia na direcao pedida
    const target = parseIsoDate(cell.dataset.day ?? "");
    target.setDate(target.getDate() + (event.key === "ArrowDown" ? 7 : -7));
    const iso = toIsoDate(target);
    next = event.key === "ArrowDown" ? days.find((d) => (d.dataset.day ?? "") >= iso) : [...days].reverse().find((d) => (d.dataset.day ?? "") <= iso);
  } else return false;
  event.preventDefault();
  if (!next) return true;
  cell.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
  return true;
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
