// @ts-check
// Pagina do Wrapped: abre com os dados do site e aceita o export do Letterboxd de qualquer pessoa.

import { logo, pills } from "./lib/charts.js";
import { fmtDate, fmtNum, plural } from "./lib/format.js";
import { html, mount, setVisible } from "./lib/html.js";
import { revealAll } from "./lib/motion.js";
import { loadStats } from "./lib/stats.js";
import { ACCENTS, describeCard, drawCard, ensureFonts } from "./wrapped/card.js";
import { readExportFiles } from "./wrapped/export.js";
import { availableYears, defaultYear, sourceFromExport, sourceFromStats, summarize } from "./wrapped/model.js";

/** @typedef {import("./wrapped/model.js").Source} Source */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

const canvas = /** @type {HTMLCanvasElement} */ ($("card"));
const nameInput = /** @type {HTMLInputElement} */ ($("cardName"));
const fileInput = /** @type {HTMLInputElement} */ ($("exportInput"));
const downloadButton = /** @type {HTMLButtonElement} */ ($("download"));
const shareButton = /** @type {HTMLButtonElement} */ ($("share"));
const bulkInput = /** @type {HTMLInputElement} */ ($("includeBulk"));

const state = {
  /** @type {Source | null} */ site: null,
  /** @type {Source | null} */ source: null,
  year: "all",
  accent: ACCENTS[0],
  /** @type {string} */ title: "",
  fontsReady: /** @type {Promise<void> | null} */ (null),
  frame: 0,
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

function renderYearPills() {
  const source = state.source;
  setVisible("yearControl", Boolean(source));
  if (!source) return;
  const options = availableYears(source).map((y) => ({ value: y, label: y }));
  options.push({ value: "all", label: "Tudo" });
  mount("yearPills", pills(options, state.year, "Período do wrapped"));
}

function renderSwatches() {
  mount(
    "accentSwatches",
    ACCENTS.map(
      (a) => html`<div class="swatch" style="--swatch: ${a.color}">
        <input type="radio" name="accent" id="accent-${a.id}" value="${a.id}" ${a.id === state.accent.id ? "checked" : ""}>
        <label for="accent-${a.id}">${a.label}</label>
      </div>`,
    ),
  );
}

/** Redesenha no proximo quadro (agrupa varias mudancas seguidas). */
function scheduleDraw() {
  cancelAnimationFrame(state.frame);
  state.frame = requestAnimationFrame(() => {
    draw();
  });
}

async function draw() {
  const source = state.source;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (!source) {
    downloadButton.disabled = true;
    return;
  }
  state.fontsReady ||= ensureFonts();
  await state.fontsReady;
  const summary = summarize(source, state.year, { includeBulk: bulkInput.checked });
  drawCard(ctx, summary, { accent: state.accent.color, name: nameInput.value, user: source.user });
  canvas.setAttribute("aria-label", describeCard(summary));
  state.title = summary.title;
  downloadButton.disabled = false;
}

/** Mostra a opcao de incluir importacoes so quando ha dias suspeitos. @param {Source} source */
function renderBulkControl(source) {
  const suspected = source.bulk.report.candidates.filter((d) => d.suspected);
  setVisible("bulkControl", suspected.length > 0);
  bulkInput.checked = false;
  if (!suspected.length) return;
  const first = suspected[0];
  const days = plural(suspected.length, "dia parece", "dias parecem");
  mount(
    "bulkHint",
    `${days} importação em massa (ex.: ${fmtDate(first.iso)} com ${fmtNum(first.count)} registros). Por padrão esses ${plural(source.bulk.records, "registro fica", "registros ficam")} fora do card; os dados originais não mudam.`,
  );
}

/** @param {Source} source */
function useSource(source) {
  state.source = source;
  renderBulkControl(source);
  state.year = defaultYear(source);
  nameInput.value = source.user;
  setVisible("useSiteData", source.origin === "export" && Boolean(state.site));
  renderYearPills();
  scheduleDraw();
}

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
    const message = error instanceof Error ? error.message : String(error);
    setStatus(`Não consegui ler: ${message}`, true);
  } finally {
    fileInput.value = "";
  }
}

/** @returns {Promise<Blob>} */
function canvasBlob() {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Falha ao gerar o PNG."))), "image/png");
  });
}

function fileName() {
  const slug = (state.title || "wrapped").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "");
  return `wrapped-${slug || "cinema"}.png`;
}

async function download() {
  const url = URL.createObjectURL(await canvasBlob());
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName();
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function share() {
  const file = new File([await canvasBlob()], fileName(), { type: "image/png" });
  try {
    await navigator.share({ files: [file], title: `Wrapped ${state.title}` });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      setStatus("O compartilhamento falhou. Use o botão de baixar.", true);
    }
  }
}

function canShareFiles() {
  try {
    const probe = new File([new Uint8Array(1)], "probe.png", { type: "image/png" });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function bindEvents() {
  $("yearPills").addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button[data-value]");
    if (!(button instanceof HTMLElement) || !button.dataset.value) return;
    state.year = button.dataset.value;
    renderYearPills();
    scheduleDraw();
  });

  $("accentSwatches").addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    state.accent = ACCENTS.find((a) => a.id === input.value) || ACCENTS[0];
    scheduleDraw();
  });

  nameInput.addEventListener("input", scheduleDraw);
  bulkInput.addEventListener("change", scheduleDraw);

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
    handleFiles([...(event.dataTransfer?.files || [])]);
  });

  $("useSiteData").addEventListener("click", () => {
    if (!state.site) return;
    useSource(state.site);
    setStatus(`De volta aos dados deste site: ${describeSource(state.site)}.`);
  });

  downloadButton.addEventListener("click", () => {
    download().catch((error) => setStatus(String(error.message || error), true));
  });
  shareButton.addEventListener("click", () => {
    share();
  });
}

async function main() {
  mount("brandLogo", logo());
  renderSwatches();
  bindEvents();
  setVisible("share", canShareFiles());

  const stats = await loadStats();
  if (stats && stats.total) {
    state.site = sourceFromStats(stats, document.body.dataset.user || "");
    useSource(state.site);
    setStatus(`Usando os dados deste site: ${describeSource(state.site)}. Para outra pessoa, envie o export abaixo.`);
  } else {
    renderYearPills();
    setStatus("Envie o export do Letterboxd para gerar o card.");
  }
  revealAll();
}

main().catch((error) => {
  console.error(error);
  setStatus("Algo deu errado ao montar a página. Veja o console do navegador.", true);
});

