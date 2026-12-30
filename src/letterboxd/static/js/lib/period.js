// @ts-check
// Um único conjunto de opções para botões em telas largas e seletor no celular.
import { pills } from "./charts.js";
import { html, mount } from "./html.js";
import { slidePressed } from "./motion.js";

/**
 * @param {string} id
 * @param {{ value: string, label: string }[]} options
 * @param {string} selected
 * @param {string} label
 * @param {string} [filter]
 */
export function renderPeriod(id, options, selected, label, filter) {
  const root = document.getElementById(id);
  if (!root) return;
  const restore = root.contains(document.activeElement);
  const previous = root.dataset.selected;
  const from = root.querySelector('.pills button[aria-pressed="true"]')?.getBoundingClientRect();
  mount(root, html`
    ${pills(options, selected, label, filter)}
    <select class="period-select" aria-label="${label}">
      ${options.map((o) => html`<option value="${o.value}" ${selected === o.value ? "selected" : ""}>${filter === "year" && !o.value ? "Todos os anos" : o.label}</option>`)}
    </select>
  `);
  root.dataset.selected = selected;
  if (from && previous !== undefined && previous !== selected) slidePressed(root, from);
  if (restore) focusPeriod(id);
}

/** @param {string} id */
export function focusPeriod(id) {
  const root = document.getElementById(id);
  const select = root?.querySelector("select");
  const pressed = root?.querySelector('button[aria-pressed="true"]');
  const target = select?.getClientRects().length ? select : pressed;
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
}
