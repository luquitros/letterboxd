// @ts-check
// Animacoes discretas, desligadas quando o sistema pede menos movimento.

import { fmtNum } from "./format.js";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Conta de 0 ate o valor final.
 * @param {Element | null} el
 * @param {number} target
 * @param {{ decimals?: number, prefix?: string, suffix?: string, duration?: number }} [opts]
 */
export function countUp(el, target, opts = {}) {
  if (!el) return;
  const { decimals = 0, prefix = "", suffix = "", duration = 1000 } = opts;
  const render = (/** @type {number} */ v) => {
    el.textContent = `${prefix}${fmtNum(v, decimals)}${suffix}`;
  };
  if (prefersReducedMotion() || !Number.isFinite(target)) {
    render(target);
    return;
  }
  const start = performance.now();
  const step = (/** @type {number} */ now) => {
    const p = Math.min((now - start) / duration, 1);
    render(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
    else render(target);
  };
  requestAnimationFrame(step);
}

/** Revela os elementos .reveal em sequencia. */
export function revealAll(root = document.body) {
  root.querySelectorAll(".reveal").forEach((el, i) => {
    if (el instanceof HTMLElement) el.style.setProperty("--delay", `${Math.min(i * 60, 600)}ms`);
  });
  root.classList.add("is-revealed");
}
