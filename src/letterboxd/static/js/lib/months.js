// @ts-check
import { MONTHS_LONG, plural } from "./format.js";
import { html, mount } from "./html.js";

/**
 * O cursor só lê a série que já foi desenhada. A lista de filmes, quando
 * disponível, consulta o recorte atual apenas na hora de abrir o diálogo.
 * @param {HTMLElement} host
 * @param {{key: string, value: number | null}[]} points
 * @param {{one: string, many: string}} unit
 * @param {((key: string, title: string) => void) | null} open
 */
export function connectMonths(host, points, unit, open) {
  const svg = host.querySelector("svg");
  if (!svg || !points.length) return;
  const marks = svg.querySelectorAll("rect");
  const end = points.length - 1;
  const controls = document.createElement("div");
  controls.className = "month-explorer";
  mount(controls, html`
    <div class="month-tools">
      <div class="month-step">
        <button type="button" aria-label="Mês anterior" class="btn"><span class="icon back" aria-hidden="true"></span></button>
        <button type="button" aria-label="Próximo mês" class="btn"><span class="icon forward" aria-hidden="true"></span></button>
      </div>
      <span class="month-value"></span>
      ${open ? html`<button type="button" class="month-films btn" aria-haspopup="dialog">Ver filmes</button>` : ""}
    </div>
    <div class="month-plot">
      <span class="month-guide" aria-hidden="true"></span>
      <input type="range" min="0" max="${end}" step="1" aria-label="Explorar mês do gráfico">
    </div>
  `);
  svg.before(controls);
  const range = /** @type {HTMLInputElement} */ (controls.querySelector("input"));
  const plot = /** @type {HTMLElement} */ (range.parentElement);
  plot.prepend(svg);
  const [back, forward, films] = controls.querySelectorAll("button");
  const value = /** @type {HTMLElement} */ (controls.querySelector(".month-value"));
  range.disabled = end === 0;
  let index = -1;
  let title = "";

  /** @param {number} i */
  function select(i) {
    if (i === index || !points[i]) return;
    index = i;
    const { key, value: count } = points[i];
    const [year, month] = key.split("-");
    title = MONTHS_LONG[Number(month) - 1] + " de " + year;
    const amount = count === null ? "valor protegido" : plural(count, unit.one, unit.many);
    mount(value, html`<strong>${title}</strong> <span>${amount}</span>`);
    range.value = String(i);
    range.setAttribute("aria-valuetext", title + ", " + amount);
    back.disabled = i === 0;
    forward.disabled = i === end;
    if (films) {
      films.disabled = !count;
      films.setAttribute("aria-label", "Ver filmes de " + title);
    }
    plot.style.setProperty("--x", (end ? 100 * i / end : 50) + "%");
    plot.classList.toggle("protected", count === null);
    if (count === null) plot.style.removeProperty("--y");
    else plot.style.setProperty("--y", marks[i].dataset.y + "px");
  }

  /** @param {number} step */
  function move(step) {
    select(index + step);
    range.focus({ preventScroll: true });
  }
  back.onclick = () => move(-1);
  forward.onclick = () => move(1);
  if (films && open) films.onclick = () => open(points[index].key, title);
  range.oninput = () => select(range.valueAsNumber);
  range.onkeydown = (event) => {
    if (event.key === "Enter" && films) {
      event.preventDefault();
      films.click();
    }
  };
  // Após um clique, conserve a seleção enquanto a pessoa vai até “Ver filmes”.
  let pinned = false;
  range.onpointerleave = () => { pinned = false; };
  range.onpointerdown = () => { pinned = true; };
  range.onpointermove = (event) => {
    if (pinned || event.pointerType !== "mouse" || event.buttons) return;
    const box = range.getBoundingClientRect();
    select(Math.round((event.clientX - box.left) / box.width * end));
  };
  // Começa no maior mês divulgado, inclusive se houver só zeros.
  select(points.reduce((best, p, i) => (p.value ?? -1) > (points[best].value ?? -1) ? i : best, 0));
}
