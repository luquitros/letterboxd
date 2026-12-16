// @ts-check
import { prefersReducedMotion } from "../lib/motion.js";

/** Apresentação apenas. O índice, a URL e a exportação usam sempre o slide ativo.
 * @param {HTMLElement} deck
 * @param {(delta: number, offset: number) => void} advance */
export function createReel(deck, advance) {
  /** @type {{id: number, x: number, y: number, width: number, index: number, offset: number} | null} */
  let drag = null;
  /** @type {HTMLElement | null} */
  let neighbor = null;
  /** @type {Animation[]} */
  let animations = [];
  const slide = (/** @type {number} */ i) => /** @type {HTMLElement} */ (deck.children[i]);
  const translate = (/** @type {number} */ x) => "translate3d(" + x * 100 + "%,0,0)";

  /** Mostra só a faixa adjacente. Ela continua inerte para foco e leitores de tela.
   * @param {HTMLElement | null} el */
  function preview(el) {
    if (neighbor === el) return;
    if (neighbor) {
      neighbor.removeAttribute("data-preview");
      neighbor.style.removeProperty("transform");
    }
    neighbor = el;
    neighbor?.setAttribute("data-preview", "");
  }

  function reset() {
    for (const animation of animations) animation.cancel();
    animations = [];
    preview(null);
    if (drag) {
      slide(drag.index)?.style.removeProperty("transform");
      if (deck.hasPointerCapture(drag.id)) deck.releasePointerCapture(drag.id);
      drag = null;
    }
    deck.classList.remove("dragging");
  }

  /** @param {number} index @param {number} other @param {number} offset @param {boolean} accepted */
  function settle(index, other, offset, accepted) {
    if (prefersReducedMotion() || !deck.animate) return;
    const direction = Math.sign(other - index);
    const end = accepted ? -direction : 0;
    const duration = accepted ? Math.max(130, 320 * (1 - Math.abs(offset))) : 190;
    const options = { duration, easing: "cubic-bezier(.2,.75,.22,1)", fill: /** @type {const} */ ("both") };
    const first = slide(index);
    const next = slide(other);
    preview(accepted ? first : next || null);
    animations.push(first.animate({ transform: [translate(offset), translate(end)] }, options));
    if (next) animations.push(next.animate({ transform: [translate(offset + direction), translate(end + direction)] }, options));
    const current = animations[0];
    current.onfinish = () => { if (animations[0] === current) reset(); };
  }

  deck.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || deck.children.length < 2) return;
    reset();
    const index = [...deck.children].findIndex((el) => !el.hasAttribute("hidden"));
    if (index < 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, width: deck.clientWidth, index, offset: 0 };
    deck.setPointerCapture(event.pointerId);
  });

  deck.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.offset) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
      if (Math.abs(dx) <= Math.abs(dy)) return reset();
    }
    const adjacent = dx ? slide(drag.index - Math.sign(dx)) : null;
    // Resistência nos limites da sequência.
    drag.offset = Math.max(-1, Math.min(1, dx / drag.width)) * (adjacent ? 1 : .12);
    if (prefersReducedMotion()) return;
    deck.classList.add("dragging");
    preview(adjacent || null);
    slide(drag.index).style.transform = translate(drag.offset);
    if (adjacent) adjacent.style.transform = translate(drag.offset - Math.sign(dx));
  });

  deck.addEventListener("pointerup", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const { index, offset, width } = drag;
    const step = -Math.sign(offset);
    reset();
    if (!step) return;
    if (slide(index + step) && Math.abs(offset * width) >= Math.min(width * .2, 62)) {
      advance(step, offset);
    } else {
      settle(index, index + step, offset, false);
    }
  });
  for (const type of ["lostpointercapture", "pointercancel"]) {
    deck.addEventListener(type, () => { if (drag) reset(); });
  }
  window.addEventListener("blur", reset);
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", reset);
  return { reset, settle };
}
