// @ts-check
// Pagina do Wrapped: um projetor de slides sobre os dados do site ou sobre o export
// que a pessoa enviar. Nada sai do navegador.

import { logo } from "./lib/charts.js";
import { renderPeriod } from "./lib/period.js";
import { fmtDate, fmtNum, plural } from "./lib/format.js";
import { html, mount, setVisible } from "./lib/html.js";
import { prefersReducedMotion } from "./lib/motion.js";
import { loadStats } from "./lib/stats.js";
import { ACCENTS, describeSlide } from "./wrapped/card.js";
import { readExportFiles } from "./wrapped/export.js";
import { availableYears, defaultYear, filmsIn, sourceFromExport, sourceFromStats, summarize } from "./wrapped/model.js";
import { renderDeck, renderDots } from "./wrapped/render.js";
import { canShareFiles, saveBlob, shareFile, slidePng, slidesZip } from "./wrapped/share.js";
import { buildSlides, missingNotice } from "./wrapped/slides.js";

/** @typedef {import("./wrapped/model.js").Source} Source */
/** @typedef {import("./wrapped/slides.js").Slide} Slide */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

const deck = $("deck");
const nameInput = /** @type {HTMLInputElement} */ ($("cardName"));
const fileInput = /** @type {HTMLInputElement} */ ($("exportInput"));
const bulkInput = /** @type {HTMLInputElement} */ ($("includeBulk"));
const prevButton = /** @type {HTMLButtonElement} */ ($("prev"));
const nextButton = /** @type {HTMLButtonElement} */ ($("next"));
const downloadButton = /** @type {HTMLButtonElement} */ ($("download"));
const downloadAllButton = /** @type {HTMLButtonElement} */ ($("downloadAll"));
const shareButton = /** @type {HTMLButtonElement} */ ($("share"));

const YEAR_PARAM = "ano";
const SLIDE_HASH = /^#rolo-(\d+)$/;

const state = {
  /** @type {Source | null} */ site: null,
  /** @type {Source | null} */ source: null,
  year: "all",
  accent: ACCENTS[0],
  /** @type {Slide[]} */ slides: [],
  current: 0,
  title: "",
  busy: false,
};

/** @param {string} message @param {boolean} [error] */
function setStatus(message, error = false) {
  const el = $("status");
  el.textContent = message;
  el.classList.toggle("is-error", error);
}

/** @param {Source} source */
function describeSource(source) {
  const films = plural(source.totalFilms, "filme", "filmes");
  const dates = source.dateSource === "diary" ? "datas do diário" : "datas de quando foram marcados";
  return `${films} · ${dates}`;
}

/** Opcoes do card para o canvas e para o HTML. */
function cardOpts() {
  return {
    accent: state.accent.color,
    name: nameInput.value,
    user: state.source?.user || "",
    title: state.title,
  };
}

/* ------------------------------------------------------------- navegacao */

/** @param {number} index @param {"next" | "prev" | null} [direction] */
function goTo(index, direction = null) {
  const total = state.slides.length;
  if (!total) return;
  const next = Math.max(0, Math.min(total - 1, index));
  const way = direction || (next > state.current ? "next" : next < state.current ? "prev" : null);
  state.current = next;
  showCurrent(way);
  writeUrl();
}

/** Mostra o slide atual e esconde os outros. @param {"next" | "prev" | null} direction */
function showCurrent(direction) {
  const slides = [...deck.querySelectorAll(".slide")];
  slides.forEach((el, i) => {
    const on = i === state.current;
    el.toggleAttribute("hidden", !on);
    el.toggleAttribute("inert", !on);
    el.removeAttribute("data-enter");
    if (on && direction && !prefersReducedMotion()) {
      // reinicia a animacao de entrada
      void /** @type {HTMLElement} */ (el).offsetWidth;
      el.setAttribute("data-enter", direction);
    }
  });
  // os pontos sao redesenhados: se o foco estava neles (teclado), volta para o ponto do slide atual
  const dotsEl = $("dots");
  const hadFocus = dotsEl.contains(document.activeElement);
  mount("dots", renderDots(state.slides, state.current));
  if (hadFocus) /** @type {HTMLElement | null} */ (dotsEl.querySelector('[aria-selected="true"]'))?.focus();
  prevButton.disabled = state.current === 0;
  nextButton.disabled = state.current === state.slides.length - 1;
  const slide = state.slides[state.current];
  downloadButton.disabled = !slide || state.busy;
  downloadAllButton.disabled = !state.slides.length || state.busy;
  if (slide) deck.setAttribute("aria-label", `Slide ${state.current + 1} de ${state.slides.length}: ${slide.title}`);
}

function writeUrl() {
  const params = new URLSearchParams(location.search);
  if (state.year && state.source?.origin === "site") params.set(YEAR_PARAM, state.year);
  else params.delete(YEAR_PARAM);
  const search = params.toString();
  const url = `${location.pathname}${search ? `?${search}` : ""}#rolo-${state.current + 1}`;
  history.replaceState(null, "", url);
}

/** Le ano e slide da URL. @param {Source} source */
function readUrl(source) {
  const years = new Set([...availableYears(source), "all"]);
  const year = new URLSearchParams(location.search).get(YEAR_PARAM);
  const match = SLIDE_HASH.exec(location.hash);
  return {
    year: year && years.has(year) ? year : null,
    slide: match ? Math.max(1, Number(match[1])) - 1 : 0,
  };
}

/* ------------------------------------------------------------- renderizacao */

function renderYearPills() {
  const source = state.source;
  setVisible("yearControl", Boolean(source));
  if (!source) return;
  const options = availableYears(source).map((y) => ({ value: y, label: y }));
  options.push({ value: "all", label: "Tudo" });
  renderPeriod("yearPills", options, state.year, "Período da retrospectiva");
}

function renderSwatches() {
  mount(
    "accentSwatches",
    ACCENTS.map(
      (a) => html`<div class="swatch" style="--swatch: ${a.color}">
        <input type="radio" name="accent" id="accent-${a.id}" value="${a.id}" ${a.id === state.accent.id ? "checked" : ""}>
        <label for="accent-${a.id}" title="${a.label}"><span>${a.label}</span></label>
      </div>`,
    ),
  );
}

/** Remonta os slides do periodo atual. @param {number} [keepIndex] */
function rebuild(keepIndex = 0) {
  const source = state.source;
  if (!source) return;
  const summary = summarize(source, state.year, { includeBulk: bulkInput.checked });
  state.title = summary.title;
  state.slides = buildSlides(source, summary, state.year, { includeBulk: bulkInput.checked });
  state.current = Math.max(0, Math.min(state.slides.length - 1, keepIndex));

  deck.style.setProperty("--accent", state.accent.color);
  mount(deck, renderDeck(state.slides, state.current, { user: source.user, name: nameInput.value }));
  for (const el of deck.querySelectorAll(".slide")) {
    const slide = state.slides.find((s) => s.id === el.getAttribute("data-id"));
    if (slide) el.setAttribute("aria-description", describeSlide(slide));
  }
  showCurrent(null);
  writeUrl();

  const origin = source.public ? "public" : source.origin;
  const notice = missingNotice(state.slides, filmsIn(source, state.year, bulkInput.checked), origin);
  const noticeEl = $("missingNotice");
  noticeEl.textContent = notice;
  setVisible(noticeEl, Boolean(notice));
}

/** Mostra a opcao de incluir importacoes so quando ha dias suspeitos. @param {Source} source */
function renderBulkControl(source) {
  // no site publico os agregados ja vem sem as importacoes: nao ha o que incluir
  const suspected = source.public ? [] : source.bulk.report.candidates.filter((d) => d.suspected);
  setVisible("bulkControl", suspected.length > 0);
  bulkInput.checked = false;
  if (!suspected.length) return;
  const first = suspected[0];
  const days = plural(suspected.length, "dia parece", "dias parecem");
  mount(
    "bulkHint",
    `${days} importação em massa (ex.: ${fmtDate(first.iso)} com ${fmtNum(first.count)} registros). Por padrão esses ${plural(source.bulk.records, "registro fica", "registros ficam")} fora dos slides; os dados originais não mudam.`,
  );
}

/** @param {Source} source @param {boolean} [fromUrl] */
function useSource(source, fromUrl = false) {
  state.source = source;
  renderBulkControl(source);
  const url = fromUrl ? readUrl(source) : { year: null, slide: 0 };
  state.year = url.year || defaultYear(source);
  nameInput.value = source.user;
  setVisible("useSiteData", source.origin === "export" && Boolean(state.site));
  renderYearPills();
  rebuild(url.slide);
}

/* ------------------------------------------------------------- exportacao */

/** @param {boolean} busy @param {string} [message] */
function setBusy(busy, message = "") {
  state.busy = busy;
  downloadButton.disabled = busy || !state.slides.length;
  downloadAllButton.disabled = busy || !state.slides.length;
  shareButton.disabled = busy;
  $("exportProgress").textContent = message;
}

async function downloadCurrent() {
  const slide = state.slides[state.current];
  if (!slide) return;
  setBusy(true, "Desenhando o slide…");
  try {
    const { blob, name } = await slidePng(slide, state.current + 1, state.slides.length, cardOpts());
    saveBlob(blob, name);
    setBusy(false, `Baixado: ${name}`);
  } catch (error) {
    setBusy(false);
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

async function downloadAll() {
  if (!state.slides.length) return;
  setBusy(true, "Desenhando os slides…");
  try {
    const blob = await slidesZip(state.slides, cardOpts(), (done, total) => {
      $("exportProgress").textContent = `Desenhando os slides… ${done} de ${total}`;
    });
    const name = `wrapped-${(state.title || "cinema").replace(/[^\w-]+/g, "-")}.zip`;
    saveBlob(blob, name);
    setBusy(false, `Baixado: ${name} (${state.slides.length} imagens)`);
  } catch (error) {
    setBusy(false);
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

async function shareCurrent() {
  const slide = state.slides[state.current];
  if (!slide) return;
  setBusy(true, "Preparando a imagem…");
  try {
    const { blob, name } = await slidePng(slide, state.current + 1, state.slides.length, cardOpts());
    const shared = await shareFile(blob, name, `Wrapped ${state.title} · ${slide.title}`);
    setBusy(false, shared ? "Compartilhado." : "");
  } catch (error) {
    setBusy(false);
    setStatus("O compartilhamento falhou. Use o botão de baixar.", true);
    console.error(error);
  }
}

/* ------------------------------------------------------------- eventos */

/** @param {File[]} files */
async function handleFiles(files) {
  if (!files.length) return;
  setStatus("Lendo o export…");
  try {
    const data = await readExportFiles(files);
    if (!data.files.length) {
      throw new Error("Não reconheci os arquivos. Envie o .zip do export ou o watched.csv/diary.csv.");
    }
    const source = sourceFromExport(data, "");
    useSource(source);
    const who = source.user ? `de ${source.user}` : "enviado";
    setStatus(`Export ${who} lido: ${describeSource(source)}. Nada saiu do seu navegador.`);
  } catch (error) {
    console.error(error);
    setStatus(`Não consegui ler: ${error instanceof Error ? error.message : String(error)}`, true);
  } finally {
    fileInput.value = "";
  }
}

function bindNavigation() {
  prevButton.addEventListener("click", () => goTo(state.current - 1, "prev"));
  nextButton.addEventListener("click", () => goTo(state.current + 1, "next"));

  $("dots").addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button[data-go]");
    if (button instanceof HTMLElement && button.dataset.go) goTo(Number(button.dataset.go));
  });

  document.addEventListener("keydown", (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (event.key === "ArrowRight") goTo(state.current + 1, "next");
    else if (event.key === "ArrowLeft") goTo(state.current - 1, "prev");
    else if (event.key === "Home") goTo(0, "prev");
    else if (event.key === "End") goTo(state.slides.length - 1, "next");
    else return;
    event.preventDefault();
  });

  // arrastar para o lado no celular
  let startX = 0;
  let startY = 0;
  let tracking = false;
  deck.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length !== 1) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      tracking = true;
    },
    { passive: true },
  );
  deck.addEventListener(
    "touchend",
    (event) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        goTo(state.current + (dx < 0 ? 1 : -1), dx < 0 ? "next" : "prev");
      }
    },
    { passive: true },
  );
}

function bindControls() {
  $("yearPills").addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    state.year = event.target.value;
    renderYearPills();
    rebuild(0);
  });

  $("yearPills").addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button[data-value]");
    if (!(button instanceof HTMLElement) || !button.dataset.value) return;
    state.year = button.dataset.value;
    renderYearPills();
    rebuild(0);
  });

  $("accentSwatches").addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.accent = ACCENTS.find((a) => a.id === input.value) || ACCENTS[0];
    deck.style.setProperty("--accent", state.accent.color);
  });

  nameInput.addEventListener("input", () => rebuild(state.current));
  bulkInput.addEventListener("change", () => rebuild(0));
  fileInput.addEventListener("change", () => handleFiles([...(fileInput.files || [])]));

  const dropzone = $("dropzone");
  for (const type of ["dragenter", "dragover"]) {
    dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-dragging");
    });
  }
  for (const type of ["dragleave", "drop"]) {
    dropzone.addEventListener(type, () => dropzone.classList.remove("is-dragging"));
  }
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    handleFiles([.../** @type {DragEvent} */ (event).dataTransfer?.files || []]);
  });

  $("useSiteData").addEventListener("click", () => {
    if (!state.site) return;
    useSource(state.site);
    setStatus(`De volta aos dados deste site: ${describeSource(state.site)}.`);
  });

  downloadButton.addEventListener("click", () => void downloadCurrent());
  downloadAllButton.addEventListener("click", () => void downloadAll());
  shareButton.addEventListener("click", () => void shareCurrent());
}

async function main() {
  const selectFile = location.hash === "#arquivo";
  mount("brandLogo", logo());
  renderSwatches();
  bindNavigation();
  bindControls();
  setVisible("share", canShareFiles());

  const stats = await loadStats();
  if (stats && stats.total) {
    state.site = sourceFromStats(stats, document.body.dataset.user || "");
    useSource(state.site, true);
    setStatus(`Dados de luquitros · ${describeSource(state.site)}.`);
  } else {
    renderYearPills();
    setStatus("Envie o export do Letterboxd para montar os slides.");
  }
  if (selectFile) $("arquivo").focus();
}

main().catch((error) => {
  console.error(error);
  setStatus("Algo deu errado ao montar a página. Veja o console do navegador.", true);
});
