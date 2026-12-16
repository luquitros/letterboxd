// @ts-check
// Animacoes discretas, desligadas quando o sistema pede menos movimento.

import { fmtNum } from "./format.js";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Trocar de recorte cancela uma contagem inicial ainda em curso.
const frames = new WeakMap();

/**
 * Conta de 0 ate o valor final.
 * @param {Element | null} el
 * @param {number | null} target
 * @param {{ decimals?: number, prefix?: string, suffix?: string, duration?: number }} [opts]
 */
export function countUp(el, target, opts = {}) {
  if (!el) return;
  const frame = frames.get(el);
  if (frame !== undefined) cancelAnimationFrame(frame);
  if (el.id === "heroTotal" && el.parentElement) {
    el.parentElement.dataset.total = target === null ? "—" : fmtNum(target);
  }
  if (target === null) {
    el.textContent = "—";
    return;
  }
  const { decimals = 0, prefix = "", suffix = "", duration = 780 } = opts;
  const render = (/** @type {number} */ v) => {
    el.textContent = `${prefix}${fmtNum(v, decimals)}${suffix}`;
  };
  if (!duration || prefersReducedMotion() || !Number.isFinite(target)) {
    render(target);
    return;
  }
  const start = performance.now();
  const step = (/** @type {number} */ now) => {
    const p = prefersReducedMotion() ? 1 : Math.min(Math.max(now - start, 0) / duration, 1);
    render(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) frames.set(el, requestAnimationFrame(step));
    else frames.delete(el);
  };
  frames.set(el, requestAnimationFrame(step));
}

/** Entrada única por painel. O conteúdo continua disponível antes do observador. */
export function revealAll(root = document.body) {
  document.documentElement.classList.remove("js-pending");
  if (prefersReducedMotion() || !("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((entries) => {
    let order = 0;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !(target instanceof HTMLElement)) continue;
      observer.unobserve(target);
      target.style.setProperty("--delay", Math.min(order++ * 55, 165) + "ms");
      target.classList.add("in-view");
    }
  }, { rootMargin: "0px 0px 32px" });
  root.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
}

const EASE = "cubic-bezier(.2, .75, .25, 1)";

function canMove() {
  return (
    typeof document !== "undefined" &&
    !document.documentElement.classList.contains("js-pending") &&
    !prefersReducedMotion() &&
    typeof Element.prototype.animate === "function"
  );
}

/** Fade curto sobre um texto ja trocado. @param {Element | null} el */
export function settle(el) {
  if (!(el instanceof HTMLElement) || !canMove()) return;
  el.animate([{ opacity: 0.35, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 150, easing: EASE });
}

/**
 * O fundo do botao escolhido desliza do anterior (`from`). No celular (seletor) nada se move.
 * @param {HTMLElement} root @param {DOMRect} from
 */
export function slidePressed(root, from) {
  if (!canMove()) return;
  const group = root.querySelector(".pills");
  const pill = group?.querySelector('button[aria-pressed="true"]');
  if (!(group instanceof HTMLElement) || !(pill instanceof HTMLElement) || !pill.getClientRects().length) return;
  const box = group.getBoundingClientRect();
  const to = pill.getBoundingClientRect();
  if (!to.width || !from.width) return;
  const ghost = document.createElement("span");
  ghost.className = "pill-ghost";
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    left: `${to.left - box.left}px`,
    top: `${to.top - box.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
  });
  group.prepend(ghost);
  pill.classList.add("is-arriving");
  const start = `translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})`;
  const move = ghost.animate([{ transform: start }, { transform: "none" }], { duration: 220, easing: EASE });
  const done = () => {
    ghost.remove();
    pill.style.transition = "none";
    pill.classList.remove("is-arriving");
    pill.getBoundingClientRect();
    pill.style.transition = "";
  };
  move.onfinish = done;
  move.oncancel = done;
}
