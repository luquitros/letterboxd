// @ts-check
// Desenha o card do Wrapped (story 1080x1920) num <canvas>, sem bibliotecas.

import { fmtDate, fmtNum, plural } from "../lib/format.js";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

export const ACCENTS = [
  { id: "verde", label: "Verde", color: "#00E054", ink: "#08170D" },
  { id: "laranja", label: "Laranja", color: "#FF8A3D", ink: "#1E0F04" },
  { id: "azul", label: "Azul", color: "#40BCF4", ink: "#041722" },
  { id: "amarelo", label: "Amarelo", color: "#F2C14E", ink: "#1D1505" },
];

const C = {
  bg: "#0E1116",
  surface: "#13171D",
  line: "#262C35",
  text: "#F2EEE6",
  text2: "#D5DAE0",
  text3: "#B8C0C9",
  muted: "#9AA3AE",
  dim: "#3A4452",
  warm: "#FF8A3D",
  cool: "#5AA9FF",
  warn: "#FFB45E",
};

const FONT = {
  display: '"Space Grotesk", "Inter", system-ui, sans-serif',
  body: '"Inter", system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
};

const PAD = 88;
const INNER = CARD_WIDTH - PAD * 2;

/** Garante que as fontes da web estejam prontas antes de desenhar. */
export async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.allSettled([
    document.fonts.load(`700 200px ${FONT.display}`),
    document.fonts.load(`400 34px ${FONT.body}`),
    document.fonts.load(`600 34px ${FONT.body}`),
    document.fonts.load(`500 24px ${FONT.mono}`),
  ]);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {(size: number) => string} fontFor
 * @param {number} size tamanho inicial
 * @param {number} [min]
 */
function fitFont(ctx, text, maxWidth, fontFor, size, min = 24) {
  let current = size;
  ctx.font = fontFor(current);
  while (current > min && ctx.measureText(text).width > maxWidth) {
    current -= 4;
    ctx.font = fontFor(current);
  }
  return current;
}

/**
 * Quebra texto em linhas que cabem em maxWidth (com reticencias na ultima, se precisar).
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} maxLines
 */
function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = text.split(/\s+/).filter(Boolean);
  /** @type {string[]} */
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r
 */
function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** @param {string} s */
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Escolhe ate 4 numeros para os cartoes do rodape, na ordem de interesse.
 * @param {import("./model.js").Summary} s
 * @returns {{ value: string, label: string, color?: string }[]}
 */
export function pickStats(s) {
  /** @type {{ value: string, label: string, color?: string }[]} */
  const stats = [];
  if (s.kind === "all" && s.activeYears) stats.push({ value: fmtNum(s.activeYears), label: s.activeYears === 1 ? "ano registrando filmes" : "anos registrando filmes" });
  if (s.kind === "year" && s.share !== null && s.share >= 0.01) stats.push({ value: `${Math.round(s.share * 100)}%`, label: "do seu histórico cabe neste ano" });
  if (s.avgRating !== null) stats.push({ value: `★${fmtNum(s.avgRating, 2)}`, label: s.kind === "year" ? `nota média em ${s.title}` : "nota média", color: C.cool });
  if (s.streak > 1) stats.push({ value: plural(s.streak, "dia", "dias"), label: "seguidos com pelo menos um filme" });
  if (s.rewatches) stats.push({ value: fmtNum(s.rewatches), label: s.rewatches === 1 ? "filme reassistido" : "filmes reassistidos" });
  if (s.topDecade) stats.push({ value: s.topDecade.decade, label: `década mais vista (${Math.round(s.topDecade.share * 100)}% dos filmes)` });
  if (s.activeDays) stats.push({ value: fmtNum(s.activeDays), label: s.activeDays === 1 ? "dia com filme" : "dias com filme" });
  if (s.first) stats.push({ value: s.first.name, label: `primeiro filme do ano, em ${fmtDate(s.first.iso)}` });
  return stats.slice(0, 4);
}

/** Frase principal sobre o pico (mes ou ano). @param {import("./model.js").Summary} s */
export function headline(s) {
  if (!s.peak) return "Nenhum filme registrado neste período.";
  if (s.kind === "all") return `${s.peak.label} foi o ano mais intenso: ${plural(s.peak.value, "filme", "filmes")}.`;
  const half = s.films && s.peak.value / s.films >= 0.5 ? " Mais da metade do ano." : "";
  return `${capitalize(s.peak.long)} foi o mês do cinema: ${plural(s.peak.value, "filme", "filmes")}.${half}`;
}

/**
 * Linha de aviso sobre importacao em massa no periodo (vazia se nao houver).
 * @param {import("./model.js").Summary} s
 */
export function bulkNote(s) {
  const b = s.bulk;
  if (!b?.records || !b.first) return "";
  const where = b.days === 1 ? `em ${fmtDate(b.first.iso)}` : `em ${b.days} dias`;
  return b.included
    ? `inclui importação em massa: ${fmtNum(b.records)} registros ${where}`
    : `sem ${fmtNum(b.records)} registros de importação em massa (${where})`;
}

/**
 * Desenha o card completo.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import("./model.js").Summary} s
 * @param {{ accent?: string, name?: string, user?: string }} [opts]
 */
export function drawCard(ctx, s, opts = {}) {
  const accent = opts.accent || ACCENTS[0].color;
  const name = (opts.name || "").trim();
  const user = (opts.user || "").trim();
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // fundo
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // cabecalho: logo + nome / WRAPPED
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(PAD + 16, 120, 16, 0, Math.PI * 2);
  ctx.fill();
  // o anel e laranja; se o destaque ja for laranja, usa o verde para os dois nao se fundirem
  ctx.strokeStyle = accent.toUpperCase() === C.warm ? ACCENTS[0].color : C.warm;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(PAD + 50, 120, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = C.text;
  fitFont(ctx, `${name || "meu"} · cinema`, INNER - 300, (z) => `700 ${z}px ${FONT.display}`, 30, 20);
  ctx.fillText(`${name || "meu"} · cinema`, PAD + 84, 131);
  ctx.font = `500 24px ${FONT.mono}`;
  ctx.fillStyle = C.muted;
  ctx.textAlign = "right";
  ctx.fillText("W R A P P E D", CARD_WIDTH - PAD, 130);
  ctx.textAlign = "left";

  // titulo
  ctx.font = `500 28px ${FONT.mono}`;
  ctx.fillStyle = accent;
  ctx.fillText(s.kind === "year" ? "SEU ANO NO CINEMA" : "SEU HISTÓRICO NO CINEMA", PAD, 280);
  ctx.fillStyle = C.text;
  fitFont(ctx, s.title, INNER, (z) => `700 ${z}px ${FONT.display}`, 240, 120);
  ctx.fillText(s.title, PAD - 8, 492);

  // divisoria
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, 556, INNER, 2);

  // numero principal
  const big = fmtNum(s.films);
  ctx.fillStyle = accent;
  const bigSize = fitFont(ctx, big, INNER - 300, (z) => `700 ${z}px ${FONT.display}`, 200, 96);
  ctx.fillText(big, PAD - 6, 600 + bigSize * 0.78);
  const bigWidth = ctx.measureText(big).width;
  const unit =
    s.kind === "all" ? ["filmes", "no total"] : s.dateSource === "diary" ? ["filmes", "assistidos"] : ["filmes", "registrados"];
  ctx.font = `400 40px ${FONT.body}`;
  ctx.fillStyle = C.text2;
  ctx.fillText(unit[0], PAD + bigWidth + 24, 600 + bigSize * 0.78 - 52);
  ctx.fillText(unit[1], PAD + bigWidth + 24, 600 + bigSize * 0.78);

  // frase + grafico
  let y = 600 + bigSize * 0.78 + 96;
  ctx.font = `400 34px ${FONT.body}`;
  ctx.fillStyle = C.text2;
  for (const line of wrapLines(ctx, headline(s), INNER, 2)) {
    ctx.fillText(line, PAD, y);
    y += 46;
  }
  const note = bulkNote(s);
  if (note) {
    ctx.font = `500 22px ${FONT.mono}`;
    ctx.fillStyle = C.warn;
    ctx.fillText(wrapLines(ctx, note, INNER, 1)[0], PAD, y + 4);
    y += 40;
  }

  const chartTop = y + 24;
  const chartHeight = 230;
  const labelY = chartTop + chartHeight + 40;
  const n = Math.max(s.series.length, 1);
  const gap = n > 12 ? 8 : 14;
  const colW = (INNER - gap * (n - 1)) / n;
  const max = Math.max(1, ...s.series.map((p) => p.value));
  s.series.forEach((p, i) => {
    const x = PAD + i * (colW + gap);
    const h = p.value ? Math.max(6, (p.value / max) * chartHeight) : 4;
    ctx.fillStyle = p.value === max && p.value > 0 ? accent : C.dim;
    roundRect(ctx, x, chartTop + chartHeight - h, colW, h, Math.min(8, colW / 3));
    ctx.fill();
    ctx.font = `500 ${n > 12 ? 18 : 22}px ${FONT.mono}`;
    ctx.fillStyle = C.muted;
    ctx.textAlign = "center";
    const label = s.kind === "all" && n > 6 ? `’${p.label.slice(2)}` : p.label;
    ctx.fillText(label, x + colW / 2, labelY);
    ctx.textAlign = "left";
  });

  // cartoes
  const stats = pickStats(s);
  const cardTop = labelY + 56;
  const cardGap = 24;
  const cardW = (INNER - cardGap) / 2;
  const cardH = 200;
  stats.forEach((stat, i) => {
    const full = stats.length % 2 === 1 && i === stats.length - 1;
    const x = PAD + (full ? 0 : (i % 2) * (cardW + cardGap));
    const cy = cardTop + Math.floor(i / 2) * (cardH + cardGap);
    const w = full ? INNER : cardW;
    ctx.fillStyle = C.surface;
    roundRect(ctx, x, cy, w, cardH, 28);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = stat.color || C.text;
    const valueSize = fitFont(ctx, stat.value, w - 72, (z) => `700 ${z}px ${FONT.display}`, 80, 36);
    let value = stat.value;
    while (value.length > 1 && ctx.measureText(value).width > w - 72) value = `${value.slice(0, -2)}…`;
    ctx.fillText(value, x + 36, cy + 36 + valueSize * 0.8);
    ctx.font = `400 26px ${FONT.body}`;
    ctx.fillStyle = C.text3;
    wrapLines(ctx, stat.label, w - 72, 2).forEach((line, li) => {
      ctx.fillText(line, x + 36, cy + 36 + valueSize * 0.8 + 44 + li * 34);
    });
  });

  // rodape
  ctx.font = `500 22px ${FONT.mono}`;
  ctx.fillStyle = C.muted;
  if (user) ctx.fillText(`letterboxd.com/${user}`, PAD, CARD_HEIGHT - 90);
  ctx.textAlign = "right";
  ctx.fillText("dados do export do Letterboxd", CARD_WIDTH - PAD, CARD_HEIGHT - 90);
  ctx.restore();
}

/**
 * Texto alternativo do card (para leitores de tela).
 * @param {import("./model.js").Summary} s
 */
export function describeCard(s) {
  const parts = [`Wrapped ${s.title}: ${plural(s.films, "filme", "filmes")}.`, headline(s)];
  const note = bulkNote(s);
  if (note) parts.push(`${note.charAt(0).toUpperCase()}${note.slice(1)}.`);
  for (const stat of pickStats(s)) parts.push(`${stat.value} ${stat.label}.`);
  return parts.join(" ");
}
