// @ts-check
// Template de HTML seguro: tudo que entra em ${...} e escapado,
// exceto valores produzidos por html`` ou raw().

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** @param {unknown} value */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[/** @type {keyof typeof ESCAPES} */ (ch)]);
}

class SafeHtml {
  /** @param {string} value */
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

/** Marca uma string como HTML confiavel (use apenas com conteudo gerado pelo proprio codigo). */
export function raw(/** @type {unknown} */ value) {
  return new SafeHtml(String(value ?? ""));
}

/** @param {unknown} value @returns {string} */
function renderValue(value) {
  if (value === null || value === undefined || value === false) return "";
  if (Array.isArray(value)) return value.map(renderValue).join("");
  if (value instanceof SafeHtml) return value.value;
  return escapeHtml(value);
}

/**
 * @param {TemplateStringsArray} strings
 * @param {...unknown} values
 */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, i) => {
    out += renderValue(value) + strings[i + 1];
  });
  return new SafeHtml(out);
}

/**
 * Substitui o conteudo de um elemento (por id ou referencia).
 * @param {string | Element | null} target
 * @param {unknown} content
 */
export function mount(target, content) {
  const el = typeof target === "string" ? document.getElementById(target) : target;
  if (!el) return null;
  el.innerHTML = renderValue(content);
  return el;
}

/** @param {string | Element | null} target @param {boolean} visible */
export function setVisible(target, visible) {
  const el = typeof target === "string" ? document.getElementById(target) : target;
  if (el instanceof HTMLElement) el.hidden = !visible;
}
