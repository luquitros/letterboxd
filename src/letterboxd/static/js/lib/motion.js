// @ts-check
// Movimento curto (--dur-* em tokens.css): nada com "reduzir movimento" nem antes da 1a montagem.

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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
