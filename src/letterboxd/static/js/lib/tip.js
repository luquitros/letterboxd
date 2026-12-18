// @ts-check
// Dica dos graficos: segue o ponteiro, aparece no foco do teclado e num toque. Le o mesmo texto do
// `title` (que continua sendo o nome acessivel) e o esconde so enquanto o ponteiro esta em cima,
// para o navegador nao abrir a dica nativa por cima. Esc fecha.

const MARKS = ".bar-row, .col, .heat[title], svg rect";
const GAP = 14;

/** @param {Element} el */
function textOf(el) {
  const title = el.getAttribute("title") ?? el.querySelector(":scope > title")?.textContent ?? "";
  if (title || el.hasAttribute("data-tip")) return title || el.getAttribute("data-tip") || "";
  // barra sem title: o rotulo e o valor que ja estao na linha
  const label = el.querySelector(".bar-label")?.textContent?.trim();
  const value = el.querySelector(".bar-value")?.textContent?.trim();
  return label && value ? `${label}: ${value}` : "";
}

/** Contagem inteira ("1.234"); nota, media ou valor protegido ficam de fora. @param {Element | null} el */
const countOf = (el) => (/^\d{1,3}(\.\d{3})*$/.test(el?.textContent?.trim() ?? "") ? Number(el?.textContent?.trim().replaceAll(".", "")) : null);

/** Parte do total, so em graficos de contagem. @param {Element} el */
function shareOf(el) {
  const group = el.closest(".bars, .columns");
  const value = countOf(el.querySelector(".bar-value, .col-value"));
  if (!group || value === null) return "";
  let total = 0;
  for (const cell of group.querySelectorAll(".bar-value, .col-value")) {
    if (cell.closest("[data-omitted]")) continue;
    const n = countOf(cell);
    if (n === null) return "";
    total += n;
  }
  if (!total) return "";
  const pct = (100 * value) / total;
  return `${pct.toLocaleString("pt-BR", { maximumFractionDigits: pct < 10 ? 1 : 0 })}% do total`;
}

/** @param {Element} el */
function hintOf(el) {
  if (el.hasAttribute("data-filter")) return el.getAttribute("aria-pressed") === "true" ? "clique para tirar o filtro" : "clique para filtrar";
  if (el.getAttribute("role") === "button") return "clique para ver os filmes";
  return "";
}

/** @param {HTMLElement} root */
export function connectTips(root) {
  const tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.setAttribute("aria-hidden", "true");
  tip.hidden = true;
  document.body.append(tip);
  /** @type {Element | null} */
  let current = null;
  /** @type {Element | null} */
  let stash = null;
  let timer = 0;
  let touched = 0;

  /** @param {EventTarget | null} target */
  const markOf = (target) => {
    const el = target instanceof Element ? target.closest(MARKS) : null;
    // o grafico mensal tem o proprio cursor (months.js)
    if (!el || !root.contains(el) || el.closest(".month-explorer")) return null;
    return textOf(el) ? el : null;
  };

  const restore = () => {
    if (stash && current) current.prepend(stash), current.removeAttribute("data-tip");
    else if (current?.hasAttribute("data-tip")) {
      current.setAttribute("title", current.getAttribute("data-tip") || "");
      current.removeAttribute("data-tip");
    }
    stash = null;
  };

  const hide = () => {
    clearTimeout(timer);
    restore();
    current = null;
    tip.hidden = true;
  };

  /** @param {Element} el @param {boolean} hover */
  const show = (el, hover) => {
    if (current !== el) hide();
    const text = textOf(el);
    current = el;
    if (hover) {
      const svgTitle = el.querySelector(":scope > title");
      if (svgTitle) stash = svgTitle, svgTitle.remove(), el.setAttribute("data-tip", text);
      else if (el.getAttribute("title")) el.setAttribute("data-tip", text), el.removeAttribute("title");
    }
    const at = text.indexOf(": ");
    const head = at > 0 ? text.slice(0, at) : "";
    const body = at > 0 ? text.slice(at + 2) : text;
    const hint = hintOf(el);
    tip.replaceChildren(
      ...[["chart-tip-label", head], ["chart-tip-value", body], ["chart-tip-share", shareOf(el)], ["chart-tip-hint", hint]]
        .filter(([, value]) => value)
        .map(([cls, value]) => Object.assign(document.createElement("span"), { className: cls, textContent: value })),
    );
    tip.hidden = false;
  };

  /** @param {number} x @param {number} y @param {boolean} [above] */
  const place = (x, y, above = false) => {
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = above ? x - w / 2 : x + GAP;
    let top = above ? y - h - 10 : y + GAP;
    if (left + w > innerWidth - 8) left = above ? innerWidth - 8 - w : x - GAP - w;
    if (top + h > innerHeight - 8) top = y - GAP - h;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  };

  /** @param {Element} el */
  const anchor = (el) => {
    const r = el.getBoundingClientRect();
    place(r.left + r.width / 2, r.top, true);
  };

  root.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const el = markOf(event.target);
    if (!el) return void (current && !current.contains(/** @type {Node} */ (event.target)) && hide());
    show(el, true);
    place(event.clientX, event.clientY);
  });
  // depois de um toque o navegador "sai" da pagina: a dica do toque fecha sozinha
  root.addEventListener("pointerleave", (event) => event.pointerType !== "touch" && hide());
  root.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") touched = Date.now();
  });
  root.addEventListener("focusin", (event) => {
    // foco vindo de um toque: o botao ja agiu, a dica so atrapalharia
    if (Date.now() - touched < 1000) return;
    const el = markOf(event.target);
    if (el && el === event.target) {
      show(el, false);
      anchor(el);
    } else hide();
  });
  root.addEventListener("focusout", hide);
  // toque: so nas marcas que nao fazem nada ao clicar; as outras ja agem no toque
  root.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "touch") return;
    const el = markOf(event.target);
    if (!el || el.matches("button, [role=button]") || el.closest("button")) return hide();
    show(el, false);
    anchor(el);
    clearTimeout(timer);
    timer = window.setTimeout(hide, 2500);
  });
  document.addEventListener("keydown", (event) => event.key === "Escape" && !tip.hidden && hide());
  addEventListener("scroll", () => current && !current.matches(":focus") && hide(), { passive: true });
  // um novo desenho (troca de ano, filtro) tira do DOM a marca da dica
  new MutationObserver(() => current && !current.isConnected && hide()).observe(root, { childList: true, subtree: true });
}
