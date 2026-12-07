// @ts-check
// Exportacao dos slides: PNG avulso, ZIP com todos e Web Share quando o navegador aceita.
//
// Tudo acontece no proprio navegador: o canvas e desenhado aqui, o ZIP e montado aqui
// (fflate, que ja vinha junto) e os arquivos vao direto para o disco ou para a folha de
// compartilhamento do sistema. Nenhum byte do histórico sai da maquina.

import { strToU8, zipSync } from "../../vendor/fflate.js";
import { CARD_HEIGHT, CARD_WIDTH, drawSlide, ensureFonts, slideFileName } from "./card.js";

/** @typedef {import("./slides.js").Slide} Slide */
/** @typedef {{ accent?: string, name?: string, user?: string }} CardOpts */

/**
 * Desenha um slide num canvas novo em 1080x1920.
 * @param {Slide} slide
 * @param {CardOpts & { index?: number, count?: number }} opts
 */
export async function slideCanvas(slide, opts = {}) {
  await ensureFonts();
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador não permite desenhar no canvas.");
  drawSlide(ctx, slide, opts);
  return canvas;
}

/** @param {HTMLCanvasElement} canvas @returns {Promise<Blob>} */
export function canvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Falha ao gerar o PNG."))), "image/png");
  });
}

/** Baixa um blob com o nome dado. @param {Blob} blob @param {string} name */
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * PNG de um slide.
 * @param {Slide} slide @param {number} index 1..n @param {number} count
 * @param {CardOpts & { title?: string }} opts
 */
export async function slidePng(slide, index, count, opts = {}) {
  const canvas = await slideCanvas(slide, { ...opts, index, count });
  return { blob: await canvasBlob(canvas), name: slideFileName(slide, index, opts.title || "cinema") };
}

/**
 * ZIP com todos os slides em PNG, mais um README com a origem dos dados.
 * `onProgress` recebe quantos slides ja foram desenhados (para a barra da pagina).
 * @param {Slide[]} slides
 * @param {CardOpts & { title?: string }} opts
 * @param {(done: number, total: number) => void} [onProgress]
 */
export async function slidesZip(slides, opts = {}, onProgress) {
  /** @type {Record<string, Uint8Array>} */
  const files = {};
  for (const [i, slide] of slides.entries()) {
    const { blob, name } = await slidePng(slide, i + 1, slides.length, opts);
    files[name] = new Uint8Array(await blob.arrayBuffer());
    onProgress?.(i + 1, slides.length);
  }
  files["LEIA-ME.txt"] = strToU8(
    [
      `Wrapped ${opts.title || ""}`.trim(),
      "",
      `${slides.length} slides, 1080x1920, gerados no navegador a partir do seu export do Letterboxd.`,
      "Nenhum dado foi enviado para servidor nenhum.",
      "",
      ...slides.map((slide, i) => `${String(i + 1).padStart(2, "0")}. ${slide.title}`),
    ].join("\n"),
    false,
  );
  // PNG ja vem comprimido: recomprimir so gastaria tempo
  return new Blob([zipSync(files, { level: 0 })], { type: "application/zip" });
}

/** O navegador aceita compartilhar arquivos? */
export function canShareFiles() {
  try {
    const probe = new File([new Uint8Array(1)], "probe.png", { type: "image/png" });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Abre a folha de compartilhamento do sistema. Devolve false se a pessoa cancelou.
 * @param {Blob} blob @param {string} name @param {string} title
 */
export async function shareFile(blob, name, title) {
  const file = new File([blob], name, { type: blob.type || "image/png" });
  try {
    await navigator.share({ files: [file], title });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    throw error;
  }
}
