// @ts-check
// Pagina do Wrapped: um projetor de slides sobre os dados do site ou sobre o export
// que a pessoa enviar. Nada sai do navegador.

import { uniqueFilms } from "./lib/filters.js";
import { logo } from "./lib/charts.js";
import { fmtDate, fmtNum, plural } from "./lib/format.js";
import { connectImport } from "./lib/session.js";
import { html, mount, setVisible } from "./lib/html.js";
import { revealAll } from "./lib/motion.js";
import { loadStats, timeUnit } from "./lib/stats.js";
import { ACCENTS, describeSlide, footerText } from "./wrapped/card.js";
import { availableYears, defaultYear, filmsIn, sourceFromStats, summarize } from "./wrapped/model.js";
import { createReel } from "./wrapped/reel.js";
import { renderDeck, renderDots } from "./wrapped/render.js";
import { canShareFiles, saveBlob, shareFile, slidePng, slidesZip } from "./wrapped/share.js";
import { buildSlides, missingNotice } from "./wrapped/slides.js";

/** @typedef {import("./wrapped/model.js").Source} Source */
/** @typedef {import("./wrapped/slides.js").Slide} Slide */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

const yearSelect = /** @type {HTMLSelectElement} */ ($("year"));
const browse = /** @type {HTMLButtonElement} */ ($("browse"));
const deck = $("deck");
const nameInput = /** @type {HTMLInputElement} */ ($("cardName"));
const bulkInput = /** @type {HTMLInputElement} */ ($("includeBulk"));
const prevButton = /** @type {HTMLButtonElement} */ ($("prev"));
const nextButton = /** @type {HTMLButtonElement} */ ($("next"));
const downloadButton = /** @type {HTMLButtonElement} */ ($("download"));
const downloadAllButton = /** @type {HTMLButtonElement} */ ($("downloadAll"));
const shareButton = /** @type {HTMLButtonElement} */ ($("share"));

const YEAR_PARAM = "ano";
const SLIDE_HASH = /^#rolo-(\d+)$/;

const state = {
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

const reel = createReel(deck, (step, offset) => goTo(state.current + step, offset));

/** @param {number} index @param {number} [offset] */
function goTo(index, offset = 0) {
  const total = state.slides.length;
  if (!total) return;
  const next = Math.max(0, Math.min(total - 1, index));
  const previous = state.current;
  if (next === previous) return;
  reel.reset();
  state.current = next;
  showCurrent();
  writeUrl();
  reel.settle(previous, next, offset, true);
}

function showCurrent() {
  [...deck.children].forEach((el, i) => {
    el.toggleAttribute("hidden", i !== state.current);
    el.toggleAttribute("inert", i !== state.current);
  });
  const position = String(state.current + 1).padStart(2, "0") + " de " + state.slides.length;
  browse.disabled = !state.slides.length;
  browse.setAttribute("aria-label", "Escolher slide, " + position);
  $("position").textContent = position;
  if (!state.busy) $("exportProgress").textContent = "";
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
  if (state.year && state.year !== "all") params.set(YEAR_PARAM, state.year);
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

function renderSwatches() {
  mount(
    "accentSwatches",
    ACCENTS.map(
      (a) => html`<div class="swatch" style="--swatch: ${a.color}">
        <input type="radio" name="accent" id="accent-${a.id}" value="${a.id}" ${a.id === state.accent.id ? "checked" : ""}>
        <label for="accent-${a.id}" title="${a.label}">
          <span class="icon check" aria-hidden="true"></span>
          <span class="visually-hidden">${a.label}</span>
        </label>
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
  reel.reset();
  deck.toggleAttribute("data-detailed", source.detailed);
  mount(deck, renderDeck(state.slides, state.current, { user: source.user, name: nameInput.value }));
  for (const el of deck.querySelectorAll(".slide")) {
    const slide = state.slides.find((s) => s.id === el.getAttribute("data-id"));
    if (slide) el.setAttribute("aria-description", describeSlide(slide));
  }
  showCurrent();
  writeUrl();

  const origin = source.public ? "public" : source.origin;
  const films = filmsIn(source, state.year, bulkInput.checked);
  const count = source.detailed ? films.length : summary.films;
  const unit = timeUnit(source.dateSource);
  const sessions = plural(count, unit.one, unit.many);
  const distinct = origin === "export" && summary.kind === "year" ? uniqueFilms(films).length : summary.films;
  const titles = plural(distinct, "filme", "filmes");
  setStatus(origin === "export" ? titles + " · " + sessions : "Demonstração · " + (summary.kind === "all" ? titles : sessions));

  const notice = missingNotice(state.slides, films, origin);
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
  yearSelect.replaceChildren(...availableYears(source).map((year) => new Option(year, year)), new Option("Tudo", "all"));
  yearSelect.value = state.year;
  yearSelect.disabled = false;
  rebuild(url.slide);
}

/* ------------------------------------------------------------- exportacao */

/** @param {boolean} busy @param {string} [message] */
function setBusy(busy, message = "") {
  state.busy = busy;
  downloadButton.disabled = busy || !state.slides.length;
  downloadAllButton.disabled = busy || !state.slides.length;
  shareButton.disabled = busy;
  yearSelect.disabled = busy;
  bulkInput.disabled = busy;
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

function bindNavigation() {
  prevButton.addEventListener("click", () => goTo(state.current - 1));
  nextButton.addEventListener("click", () => goTo(state.current + 1));

  $("dots").addEventListener("toggle", () => {
    const tab = $("dots").querySelector('[aria-selected="true"]');
    if (tab instanceof HTMLElement && $("dots").matches(":popover-open")) tab.focus();
  });
  $("dots").addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button[data-go]");
    if (!(button instanceof HTMLElement) || !button.dataset.go) return;
    goTo(Number(button.dataset.go));
    $("dots").hidePopover();
    browse.focus();
  });

  document.addEventListener("keydown", (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if ($("appearance").matches(":popover-open") || document.querySelector(".tweaks[open]")) return;
    const choosing = $("dots").contains(target);
    if (event.key === "ArrowRight" || (choosing && event.key === "ArrowDown")) goTo(state.current + 1);
    else if (event.key === "ArrowLeft" || (choosing && event.key === "ArrowUp")) goTo(state.current - 1);
    else if (event.key === "Home") goTo(0);
    else if (event.key === "End") goTo(state.slides.length - 1);
    else return;
    event.preventDefault();
  });
}

function bindControls() {
  const mobile = matchMedia("(max-width: 800px)");
  const syncAppearance = () => { $("appearance").popover = mobile.matches ? "auto" : null; };
  syncAppearance();
  mobile.addEventListener("change", syncAppearance);

  yearSelect.addEventListener("change", () => {
    state.year = yearSelect.value;
    rebuild();
  });

  $("accentSwatches").addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.accent = ACCENTS.find((a) => a.id === input.value) || ACCENTS[0];
    deck.style.setProperty("--accent", state.accent.color);
    if (!state.busy) $("exportProgress").textContent = "";
  });

  nameInput.addEventListener("input", () => {
    const name = footerText(cardOpts());
    if (!state.busy) $("exportProgress").textContent = "";
    for (const el of deck.querySelectorAll(".slide-foot span:first-child")) el.textContent = name;
  });
  bulkInput.addEventListener("change", () => rebuild(0));
  downloadButton.addEventListener("click", () => void downloadCurrent());
  downloadAllButton.addEventListener("click", () => void downloadAll());
  shareButton.addEventListener("click", () => void shareCurrent());
}

async function main() {
  mount("brandLogo", logo());
  renderSwatches();
  bindNavigation();
  bindControls();
  setVisible("share", canShareFiles());

  const personal = connectImport();
  const stats = personal || await loadStats();
  if (stats && stats.total) {
    const source = sourceFromStats(stats, personal ? "" : document.body.dataset.user || "");
    if (personal) source.origin = "export";
    useSource(source, true);
  } else {
    setStatus("Envie o export do Letterboxd para montar os slides.");
  }
  deck.dataset.ready = "";
  revealAll();
}

main().catch((error) => {
  deck.dataset.ready = "";
  console.error(error);
  setStatus("Algo deu errado ao montar a página. Veja o console do navegador.", true);
});
