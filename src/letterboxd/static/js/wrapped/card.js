// @ts-check
// Desenha um slide do Wrapped (story 1080x1920) num <canvas>, sem bibliotecas.
//
// O mesmo vocabulario de blocos de slides.js vale aqui e no HTML: o PNG exportado e
// o que a pessoa viu na tela, com a mesma hierarquia.
//
// Identidade: quadro de 35mm. Barras de letterbox em cima e embaixo, perfuracoes nas
// laterais, numero do rolo em monoespacada. Nada de gradiente nem de confete.

import { fmtNum } from "../lib/format.js";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

export const ACCENTS = [
  { id: "menta", label: "Menta", color: "#7FE3AE", ink: "#101519" },
  { id: "verde", label: "Verde", color: "#00E054", ink: "#08170D" },
  { id: "laranja", label: "Laranja", color: "#FF8A3D", ink: "#1E0F04" },
  { id: "azul", label: "Azul", color: "#40BCF4", ink: "#041722" },
  { id: "amarelo", label: "Amarelo", color: "#F2C14E", ink: "#1D1505" },
];

const C = {
  bg: "#101519",
  surface: "#192126",
  line: "#435159",
  text: "#F4EEDF",
  text2: "#E0E5E6",
  text3: "#C3CDD4",
  muted: "#ADB8C1",
  dim: "#8EA5B7",
  warm: "#FF8A3D",
  warn: "#FFBC78",
};

const FONT = {
  display: '"Space Grotesk", "Inter", system-ui, sans-serif',
  body: '"Inter", system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
};

/** Barra preta de letterbox em cima e embaixo. */
const BAR = 96;
const PAD = 112;
const INNER = CARD_WIDTH - PAD * 2;
/** Onde a pilha de blocos pode comecar e terminar. */
const BODY_TOP = 452;
const BODY_BOTTOM = CARD_HEIGHT - BAR - 150;

/** @typedef {import("./slides.js").Slide} Slide */
/** @typedef {import("./slides.js").Block} Block */

/** Garante que as fontes da web estejam prontas antes de desenhar. */
export async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.allSettled([
    document.fonts.load(`700 200px ${FONT.display}`),
    document.fonts.load(`400 36px ${FONT.body}`),
    document.fonts.load(`600 36px ${FONT.body}`),
    document.fonts.load(`500 24px ${FONT.mono}`),
  ]);
}

/* ------------------------------------------------------------- utilidades */

/**
 * Quebra texto em linhas que cabem em maxWidth (com reticencias na ultima, se precisar).
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} maxWidth @param {number} maxLines
 */
function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  /** @type {string[]} */
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

/**
 * Maior corpo em que o texto cabe em `maxLines` linhas de `maxWidth`.
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} maxWidth
 * @param {(size: number) => string} fontFor @param {number} max @param {number} min @param {number} maxLines
 */
function fitText(ctx, text, maxWidth, fontFor, max, min, maxLines = 1) {
  for (let size = max; size > min; size -= 4) {
    ctx.font = fontFor(size);
    const lines = wrapLines(ctx, text, maxWidth, maxLines + 1);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
      return { size, lines };
    }
  }
  ctx.font = fontFor(min);
  return { size: min, lines: wrapLines(ctx, text, maxWidth, maxLines) };
}

/**
 * Como fitText, mas tambem respeitando uma altura: o texto encolhe ate caber na caixa.
 * @param {CanvasRenderingContext2D} ctx @param {string} text
 * @param {number} maxWidth @param {number} maxHeight
 * @param {(size: number) => string} fontFor @param {number} max @param {number} min
 * @param {number} lineRatio altura da linha em relacao ao corpo
 */
function fitBox(ctx, text, maxWidth, maxHeight, fontFor, max, min, lineRatio = 1.1) {
  for (let size = max; size > min; size -= 4) {
    ctx.font = fontFor(size);
    const maxLines = Math.max(1, Math.floor(maxHeight / (size * lineRatio)));
    const lines = wrapLines(ctx, text, maxWidth, maxLines + 1);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
      return { size, lines };
    }
  }
  ctx.font = fontFor(min);
  return { size: min, lines: wrapLines(ctx, text, maxWidth, Math.max(1, Math.floor(maxHeight / (min * lineRatio)))) };
}

/** Uma linha so, cortada com reticencias. @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} maxWidth */
function clip(ctx, text, maxWidth) {
  return wrapLines(ctx, text, maxWidth, 1)[0] || "";
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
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

/* ---------------------------------------------------------------- blocos */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import("../lib/billboard.js").Billboard} poster
 * @param {string} accent
 */
function posterLayout(ctx, poster, accent) {
  const { first, second, bars, note } = poster;
  const size = Math.min(124, 1480 / Math.max(first.length, second.length));
  return {
    height: bars.length ? (note ? 900 : 680) : 280,
    draw: (/** @type {number} */ y) => {
      ctx.save();
      ctx.font = `600 ${size}px ${FONT.display}`;
      ctx.fillStyle = C.text;
      ctx.fillText(first, PAD, y + size, INNER);
      ctx.fillStyle = accent;
      ctx.fillText(second, PAD, y + size * 2.05, INNER);
      if (bars.length) {
        ctx.font = `500 27px ${FONT.mono}`;
        ctx.fillStyle = C.muted;
        ctx.fillText(poster.caption.toUpperCase(), PAD, y + 332);
        const baseline = y + 607;
        const slot = INNER / bars.length;
        ctx.textAlign = "center";
        bars.forEach((bar, i) => {
          const x = PAD + i * slot;
          const w = slot - 8;
          const h = bar.state === "zero" ? 3 : bar.share * 211;
          const peak = bar.state === "peak";
          ctx.fillStyle = peak ? accent : C.dim;
          ctx.fillRect(x, baseline - h, w, h);
          if (peak) {
            ctx.fillStyle = C.warn;
            ctx.fillRect(x, baseline - h - 10, w, 4);
          }
          if (bar.state === "protected") {
            for (let dx = 0; dx < w - 6; dx += 10) ctx.fillRect(x + dx, baseline - 5, 5, 5);
          }
          ctx.fillStyle = peak ? accent : C.text2;
          ctx.fillText(bar.value, x + w / 2, baseline - h - 22, w);
          ctx.fillText(bar.label.toUpperCase(), x + w / 2, baseline + 38, w);
        });
        ctx.textAlign = "left";
        ctx.font = `400 22px ${FONT.mono}`;
        ctx.fillStyle = C.muted;
        ctx.fillText(poster.key, PAD, y + 694, INNER);
      }
      if (note) {
        ctx.fillStyle = C.warn;
        ctx.fillRect(PAD, y + 748, 5, 144);
        ctx.font = `600 42px ${FONT.display}`;
        ctx.fillStyle = C.text;
        ctx.fillText(note.title, PAD + 24, y + 792, INNER - 24);
        ctx.font = `400 30px ${FONT.body}`;
        ctx.fillStyle = C.text2;
        wrapLines(ctx, note.detail, INNER - 24, 2).forEach((line, i) => ctx.fillText(line, PAD + 24, y + 840 + i * 39));
      }
      ctx.restore();
    },
  };
}

/**
 * Mede um bloco e devolve como desenha-lo. Medir e desenhar usam as mesmas linhas,
 * entao a pilha nunca "pula" entre o calculo e a tela.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Block} block
 * @param {string} accent
 * @returns {{ height: number, draw: (y: number) => void }}
 */
function layout(ctx, block, accent) {
  switch (block.type) {
    case "poster": return posterLayout(ctx, block.poster, accent);
    case "big": {
      const unitWidth = block.unit ? 260 : 0;
      const fit = fitText(ctx, block.value, INNER - unitWidth, (z) => `700 ${z}px ${FONT.display}`, 230, 56, 3);
      const lineHeight = fit.size * 1.02;
      const height = fit.lines.length * lineHeight;
      return {
        height,
        draw: (y) => {
          ctx.font = `700 ${fit.size}px ${FONT.display}`;
          ctx.fillStyle = accent;
          fit.lines.forEach((line, i) => ctx.fillText(line, PAD - fit.size * 0.03, y + (i + 1) * lineHeight - fit.size * 0.22));
          if (block.unit) {
            ctx.font = `700 ${fit.size}px ${FONT.display}`;
            const last = fit.lines[fit.lines.length - 1];
            const x = PAD - fit.size * 0.03 + ctx.measureText(last).width + 26;
            ctx.font = `400 40px ${FONT.body}`;
            ctx.fillStyle = C.text2;
            ctx.fillText(clip(ctx, block.unit, CARD_WIDTH - PAD - x), x, y + height - fit.size * 0.22);
          }
        },
      };
    }
    case "lead": {
      ctx.font = `400 38px ${FONT.body}`;
      const lines = wrapLines(ctx, block.text, INNER, 3);
      return {
        height: lines.length * 52,
        draw: (y) => {
          ctx.font = `400 38px ${FONT.body}`;
          ctx.fillStyle = C.text2;
          lines.forEach((line, i) => ctx.fillText(line, PAD, y + 38 + i * 52));
        },
      };
    }
    case "note": {
      ctx.font = `500 23px ${FONT.mono}`;
      const lines = wrapLines(ctx, block.text, INNER, 3);
      return {
        height: lines.length * 34,
        draw: (y) => {
          ctx.font = `500 23px ${FONT.mono}`;
          ctx.fillStyle = C.muted;
          lines.forEach((line, i) => ctx.fillText(line, PAD, y + 24 + i * 34));
        },
      };
    }
    case "film": {
      const fit = fitText(ctx, block.name, INNER - 96, (z) => `700 ${z}px ${FONT.display}`, 92, 40, 3);
      const height = 64 + fit.lines.length * fit.size * 1.14 + 60;
      return {
        height,
        draw: (y) => {
          ctx.fillStyle = C.surface;
          roundRect(ctx, PAD, y, INNER, height, 28);
          ctx.fill();
          ctx.fillStyle = accent;
          ctx.fillRect(PAD, y, 8, height);
          ctx.font = `700 ${fit.size}px ${FONT.display}`;
          ctx.fillStyle = C.text;
          fit.lines.forEach((line, i) => ctx.fillText(line, PAD + 48, y + 48 + (i + 1) * fit.size * 1.14 - fit.size * 0.26));
          ctx.font = `500 28px ${FONT.mono}`;
          ctx.fillStyle = C.muted;
          const tail = [block.year, block.meta].filter(Boolean).join("   ·   ");
          ctx.fillText(clip(ctx, tail, INNER - 96), PAD + 48, y + height - 36);
        },
      };
    }
    case "items": {
      const rows = block.items.map((item) => {
        ctx.font = `700 46px ${FONT.display}`;
        const fit = fitText(ctx, item.value, INNER - 72, (z) => `700 ${z}px ${FONT.display}`, 46, 28, 2);
        return { item, fit, height: 34 + fit.lines.length * fit.size * 1.16 + (item.meta ? 34 : 0) + 30 };
      });
      const height = rows.reduce((sum, r) => sum + r.height, 0) + (rows.length - 1) * 14;
      return {
        height,
        draw: (y) => {
          let cursor = y;
          for (const row of rows) {
            ctx.fillStyle = C.surface;
            roundRect(ctx, PAD, cursor, INNER, row.height, 20);
            ctx.fill();
            ctx.font = `500 22px ${FONT.mono}`;
            ctx.fillStyle = accent;
            ctx.fillText(row.item.label.toUpperCase(), PAD + 32, cursor + 36);
            ctx.font = `700 ${row.fit.size}px ${FONT.display}`;
            ctx.fillStyle = C.text;
            row.fit.lines.forEach((line, i) =>
              ctx.fillText(line, PAD + 32, cursor + 44 + (i + 1) * row.fit.size * 1.16 - row.fit.size * 0.26),
            );
            if (row.item.meta) {
              ctx.font = `400 28px ${FONT.body}`;
              ctx.fillStyle = C.text3;
              ctx.fillText(clip(ctx, row.item.meta, INNER - 64), PAD + 32, cursor + row.height - 24);
            }
            cursor += row.height + 14;
          }
        },
      };
    }
    case "bars": {
      const rowH = 86;
      const height = block.items.length * rowH;
      return {
        height,
        draw: (y) => {
          ctx.font = `500 26px ${FONT.mono}`;
          const valueWidth = Math.max(...block.items.map((i) => ctx.measureText(i.value).width)) + 24;
          block.items.forEach((item, i) => {
            const top = y + i * rowH;
            ctx.font = `${item.on ? 600 : 400} 30px ${FONT.body}`;
            ctx.fillStyle = item.on ? C.text : C.text3;
            ctx.fillText(clip(ctx, item.label, INNER - valueWidth), PAD, top + 30);
            ctx.font = `500 26px ${FONT.mono}`;
            ctx.fillStyle = item.on ? accent : C.muted;
            ctx.textAlign = "right";
            ctx.fillText(item.value, CARD_WIDTH - PAD, top + 30);
            ctx.textAlign = "left";
            ctx.fillStyle = C.line;
            roundRect(ctx, PAD, top + 48, INNER, 14, 7);
            ctx.fill();
            const w = Math.max(14, Math.min(1, Math.max(0, item.share)) * INNER);
            ctx.fillStyle = item.on ? accent : C.dim;
            roundRect(ctx, PAD, top + 48, w, 14, 7);
            ctx.fill();
          });
        },
      };
    }
    default: {
      const items = block.items;
      const cols = 2;
      const gap = 22;
      const cellW = (INNER - gap) / cols;
      const cellH = 164;
      const rows = Math.ceil(items.length / cols);
      return {
        height: rows * cellH + (rows - 1) * gap,
        draw: (y) => {
          items.forEach((item, i) => {
            const full = items.length % 2 === 1 && i === items.length - 1;
            const x = PAD + (full ? 0 : (i % cols) * (cellW + gap));
            const top = y + Math.floor(i / cols) * (cellH + gap);
            const w = full ? INNER : cellW;
            ctx.fillStyle = C.surface;
            roundRect(ctx, x, top, w, cellH, 24);
            ctx.fill();
            ctx.strokeStyle = C.line;
            ctx.lineWidth = 2;
            ctx.stroke();
            // o valor nunca pode invadir o rotulo: cabe na caixa entre o topo e ele
            const valueBox = cellH - 40 - 46;
            const fit = fitBox(ctx, item.value, w - 64, valueBox, (z) => `700 ${z}px ${FONT.display}`, 58, 22);
            ctx.font = `700 ${fit.size}px ${FONT.display}`;
            ctx.fillStyle = C.text;
            fit.lines.forEach((line, li) => ctx.fillText(line, x + 32, top + 40 + (li + 1) * fit.size * 1.1 - fit.size * 0.24));
            ctx.font = `500 22px ${FONT.mono}`;
            ctx.fillStyle = C.muted;
            ctx.fillText(clip(ctx, item.label.toUpperCase(), w - 64), x + 32, top + cellH - 28);
          });
        },
      };
    }
  }
}

/* ----------------------------------------------------------------- moldura */

/** @param {CanvasRenderingContext2D} ctx @param {string} accent */
function drawFrame(ctx, accent) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // perfuracoes de 35mm nas laterais
  ctx.fillStyle = "#070A0E";
  ctx.fillRect(0, 0, 78, CARD_HEIGHT);
  ctx.fillRect(CARD_WIDTH - 78, 0, 78, CARD_HEIGHT);
  ctx.fillStyle = C.bg;
  for (let y = BAR + 48; y < CARD_HEIGHT - BAR - 48; y += 108) {
    roundRect(ctx, 21, y, 36, 54, 10);
    ctx.fill();
    roundRect(ctx, CARD_WIDTH - 57, y, 36, 54, 10);
    ctx.fill();
  }

  // barras de letterbox
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, CARD_WIDTH, BAR);
  ctx.fillRect(0, CARD_HEIGHT - BAR, CARD_WIDTH, BAR);
  ctx.fillStyle = accent;
  ctx.fillRect(0, BAR, CARD_WIDTH, 3);
}

/**
 * Linha de assinatura do rodape. Por padrao vale o usuario do Letterboxd; se a pessoa
 * trocar o nome por outro, e esse nome que aparece.
 * @param {{ name?: string, user?: string }} opts
 */
export function footerText(opts) {
  const name = (opts.name || "").trim();
  const user = (opts.user || "").trim();
  if (opts.name !== undefined && !name) return "";
  if (user && (!name || name === user)) return `letterboxd.com/${user}`;
  return `${name || user || "meu"} · cinema`;
}

/**
 * Desenha um slide inteiro.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Slide} slide
 * @param {{ accent?: string, name?: string, user?: string, index?: number, count?: number }} [opts]
 */
export function drawSlide(ctx, slide, opts = {}) {
  const accent = opts.accent || ACCENTS[0].color;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  drawFrame(ctx, accent);

  // cabecalho: rolo a esquerda, marca a direita
  ctx.font = `500 26px ${FONT.mono}`;
  ctx.fillStyle = accent;
  ctx.fillText(clip(ctx, slide.kicker, INNER - 260), PAD, 190);
  ctx.fillStyle = C.muted;
  ctx.textAlign = "right";
  ctx.fillText("W R A P P E D", CARD_WIDTH - PAD, 190);
  ctx.textAlign = "left";

  // titulo do slide
  const title = fitText(ctx, slide.title, INNER, (z) => `700 ${z}px ${FONT.display}`, 68, 34, 2);
  ctx.font = `700 ${title.size}px ${FONT.display}`;
  ctx.fillStyle = C.text;
  title.lines.forEach((line, i) => ctx.fillText(line, PAD, 300 + i * title.size * 1.12));
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, 356 + (title.lines.length - 1) * title.size * 1.12, INNER, 2);

  // pilha de blocos, centralizada no corpo; o que nao couber fica de fora
  const gap = 34;
  const top = BODY_TOP + (title.lines.length - 1) * title.size * 1.12;
  const available = BODY_BOTTOM - top;
  const all = slide.blocks.map((block) => layout(ctx, block, accent));
  const kept = [];
  let used = 0;
  for (const item of all) {
    const next = used + (kept.length ? gap : 0) + item.height;
    if (next > available && kept.length) break;
    kept.push(item);
    used = next;
  }
  let y = top + Math.max(0, (available - used) / 2);
  for (const item of kept) {
    item.draw(y);
    y += item.height + gap;
  }

  // rodape, logo acima da barra de letterbox
  const footerY = CARD_HEIGHT - BAR - 46;
  ctx.font = `500 22px ${FONT.mono}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(footerText(opts), PAD, footerY);
  if (opts.index && opts.count) {
    ctx.textAlign = "right";
    ctx.fillText(`${fmtNum(opts.index)} / ${fmtNum(opts.count)}`, CARD_WIDTH - PAD, footerY);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

/**
 * Texto alternativo de um slide, para leitores de tela e para o alt do PNG.
 * @param {Slide} slide
 */
export function describeSlide(slide) {
  const parts = [`${slide.title}.`];
  for (const block of slide.blocks) {
    if (block.type === "poster") {
      const { first, second, bars, caption, note } = block.poster;
      parts.push(first, second);
      if (bars.length) parts.push(caption, ...bars.map((bar) => `${bar.name}: ${bar.state === "protected" ? "valor protegido" : bar.value}.`));
      if (note) parts.push(note.title, note.detail);
    } else if (block.type === "big") parts.push(`${block.value}${block.unit ? ` ${block.unit}` : ""}.`);
    else if (block.type === "lead" || block.type === "note") parts.push(block.text);
    else if (block.type === "film") parts.push(`${block.name} (${block.year})${block.meta ? `, ${block.meta}` : ""}.`);
    else if (block.type === "items") for (const i of block.items) parts.push(`${i.label}: ${i.value}${i.meta ? ` (${i.meta})` : ""}.`);
    else if (block.type === "bars") for (const i of block.items) parts.push(`${i.label}: ${i.value}.`);
    else for (const i of block.items) parts.push(`${i.label}: ${i.value}.`);
  }
  return parts.join(" ");
}

/** Nome de arquivo seguro para um slide. @param {Slide} slide @param {number} index @param {string} title */
export function slideFileName(slide, index, title) {
  const clean = (/** @type {string} */ text) =>
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();
  return `wrapped-${clean(title)}-${String(index).padStart(2, "0")}-${clean(slide.id)}.png`;
}
