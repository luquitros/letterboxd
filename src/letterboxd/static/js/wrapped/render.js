// @ts-check
// Renderiza os slides em HTML. Mesmo vocabulario de blocos do canvas (card.js), entao
// o que esta na tela e o que sai no PNG: o palco tem a mesma proporcao 9:16 do story.

import { html } from "../lib/html.js";
import { footerText } from "./card.js";

/** @typedef {import("./slides.js").Slide} Slide */
/** @typedef {import("./slides.js").Block} Block */

/** @param {number} share */
const width = (share) => `${Math.max(2, Math.min(100, Math.round(share * 100)))}%`;

/** @param {Block} block @param {number} index @param {Block[]} blocks */
function renderBlock(block, index, blocks) {
  switch (block.type) {
    case "big": {
      // a maior palavra decide o corpo maximo, para "2021-24" nao quebrar no meio
      const longest = Math.max(...block.value.split(/\s+/).map((word) => word.length), 1);
      return html`<p class="b-big">
        <span class="b-big-value" style="--big-len: ${longest}">${block.value}</span>${
          block.unit ? html`<span class="b-big-unit">${block.unit}</span>` : ""
        }
      </p>`;
    }
    case "lead":
      if (blocks[index - 1]?.type === "columns") {
        const [number, ...rest] = block.text.split(" ");
        return html`<p class="b-lead insight"><span>${number}</span> ${rest.join(" ")}</p>`;
      }
      return html`<p class="b-lead">${block.text}</p>`;
    case "note":
      return html`<p class="b-note">${block.text}</p>`;
    case "film":
      return html`<div class="b-film">
        <strong>${block.name}</strong>
        <span>${[block.year, block.meta].filter(Boolean).join(" · ")}</span>
      </div>`;
    case "items":
      return html`<ul class="b-items">
        ${block.items.map(
          (item) => html`<li>
            <span class="b-label">${item.label}</span>
            <strong>${item.value}</strong>
            ${item.meta ? html`<span class="b-meta">${item.meta}</span>` : ""}
          </li>`,
        )}
      </ul>`;
    case "columns":
      return html`<ul class="b-columns" style="--digits: ${Math.max(3, ...block.items.map((item) => item.value.length))}">
        ${block.items.map(
          (item) => html`<li class="${item.on ? "is-on" : ""}">
            <span>${item.label}</span>
            <i aria-hidden="true" style="height: ${Math.min(1, Math.max(0, item.share)) * 80}%"></i>
            <b>${item.value}</b>
          </li>`,
        )}
      </ul>`;
    case "bars":
      return html`<ul class="b-bars">
        ${block.items.map(
          (item) => html`<li class="${item.on ? "is-on" : ""}">
            <span class="b-bar-head"><span>${item.label}</span><b>${item.value}</b></span>
            <span class="bar"><span class="bar-fill" style="width: ${width(item.share)}"></span></span>
          </li>`,
        )}
      </ul>`;
    default:
      return html`<ul class="b-grid">
        ${block.items.map((item) => html`<li><strong>${item.value}</strong><span>${item.label}</span></li>`)}
      </ul>`;
  }
}

/**
 * Um slide. `index` e `count` alimentam o rodape ("03 / 12").
 * @param {Slide} slide
 * @param {{ index: number, count: number, user?: string, name?: string, current?: boolean }} opts
 */
export function renderSlide(slide, opts) {
  const footer = footerText(opts);
  return html`<article
    class="slide"
    id="slide-${slide.id}"
    data-id="${slide.id}"
    data-index="${opts.index}"
    role="tabpanel"
    aria-roledescription="slide"
    aria-label="${opts.index} de ${opts.count}: ${slide.title}"
    ${opts.current ? "" : "inert"}
    ${opts.current ? "" : "hidden"}
  >
    <div class="slide-head">
      <span class="slide-reel">${slide.kicker.split(" · ")[0]}</span>
      <span class="slide-mark" aria-hidden="true">W R A P P E D</span>
    </div>
    <h2 class="slide-title">${slide.title}</h2>
    <div class="slide-body">${slide.blocks.map(renderBlock)}</div>
    <div class="slide-foot">
      <span>${footer}</span>
      <span class="slide-count">${String(opts.index).padStart(2, "0")} / ${String(opts.count).padStart(2, "0")}</span>
    </div>
  </article>`;
}

/**
 * Todos os slides do carrossel.
 * @param {Slide[]} slides
 * @param {number} current indice de 0 a n-1
 * @param {{ user?: string, name?: string }} [opts]
 */
export function renderDeck(slides, current, opts = {}) {
  return slides.map((slide, i) =>
    renderSlide(slide, { index: i + 1, count: slides.length, current: i === current, ...opts }),
  );
}

/**
 * Indice de slides.
 * @param {Slide[]} slides
 * @param {number} current
 */
export function renderDots(slides, current) {
  return slides.map(
    (slide, i) => html`<button
      type="button"
      class="dot ${i === current ? "is-on" : ""}"
      data-go="${i}"
      role="tab"
      aria-selected="${String(i === current)}"
      tabindex="${i === current ? "0" : "-1"}"
      aria-controls="slide-${slide.id}"
    >
      <span>${String(i + 1).padStart(2, "0")}</span> ${slide.title}
    </button>`,
  );
}
