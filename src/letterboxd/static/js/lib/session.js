// @ts-check
// Uma chave por site. O ZIP, perfil, tags e resenhas nunca são gravados.
import { mount, setVisible } from "./html.js";

const key = "letterboxd:web:1:" + new URL("../../", import.meta.url).pathname;
const MAX_BYTES = 32 * 1024 * 1024;

/** @returns {import("./stats.js").Stats | null} */
function readSession() {
  try {
    const stats = JSON.parse(sessionStorage.getItem(key) || "null");
    if (stats?.total > 0 && Array.isArray(stats.films) && stats.films.length && stats.heatmap) return stats;
  } catch {
    // A demonstração funciona mesmo com o armazenamento do navegador bloqueado.
  }
  return null;
}

/** @param {File[]} files @returns {Promise<import("./stats.js").Stats>} */
function readFiles(files) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./import-worker.js", import.meta.url), { type: "module" });
    const timer = setTimeout(() => {
      stop();
      reject(new Error("A leitura demorou demais. Tente importar os CSVs separados."));
    }, 30000);
    function stop() {
      clearTimeout(timer);
      worker.terminate();
    }
    worker.onmessage = ({ data }) => {
      stop();
      if (data.stats) resolve(data.stats);
      else reject(new Error(data.error));
    };
    worker.onerror = () => {
      stop();
      reject(new Error("Não foi possível iniciar a leitura. Recarregue a página e tente novamente."));
    };
    worker.postMessage(files);
  });
}

/** @param {HTMLElement} input @param {HTMLElement} zone */
function bindHistory(input, zone) {
  const menu = /** @type {HTMLDetailsElement} */ (document.querySelector(".tweaks"));
  const close = () => { menu.open = false; };
  document.addEventListener("click", (event) => {
    if (event.target instanceof Node && !menu.contains(event.target)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (menu.open && event.key === "Escape") {
      close();
      menu.querySelector("summary")?.focus();
    }
  });
  input.addEventListener("change", close);
  zone.addEventListener("drop", close);
}

/** Conecta o mesmo menu de histórico nas três páginas. */
export function connectImport() {
  const current = readSession();
  setVisible("historyLabel", Boolean(current));
  mount("sourceLabel", current ? "Seu histórico nesta aba" : "Demonstração de luquitros");
  const input = /** @type {HTMLInputElement} */ (document.getElementById("exportInput"));
  const button = /** @type {HTMLButtonElement | null} */ (document.getElementById("pickExport"));
  const zone = /** @type {HTMLElement} */ (document.getElementById("dropzone"));
  const remove = /** @type {HTMLButtonElement | null} */ (document.getElementById("useSiteData"));
  const status = /** @type {HTMLElement} */ (document.getElementById("importStatus") || document.getElementById("status"));
  setVisible(remove, Boolean(current));
  bindHistory(input, zone);
  setVisible(button, !current);
  // O crédito do dono do site não acompanha o histórico de outra pessoa.
  setVisible("ownerCredit", !current);
  // Voltar no navegador não deve restaurar o diário anterior depois de removê-lo.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });
  function resetPage() {
    // A troca de origem invalida filtros e slides da origem anterior.
    location.replace(location.pathname);
  }
  remove?.addEventListener("click", () => {
    if (!window.confirm("Remover seu histórico desta aba e voltar à demonstração?")) return;
    try {
      sessionStorage.removeItem(key);
      resetPage();
    } catch {
      status.textContent = "O navegador bloqueou a remoção. Feche esta aba e limpe os dados do site.";
    }
  });

  /** @param {File[]} files */
  async function load(files) {
    if (!files.length || input.disabled) return;
    input.value = "";
    input.disabled = true;
    if (button) button.disabled = true;
    if (remove) remove.disabled = true;
    status.classList.remove("is-error");
    status.textContent = "Lendo seu histórico…";
    try {
      if (files.length > 4 || files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
        throw new Error("Escolha até 4 arquivos, no máximo 32 MB no total. Você pode usar os CSVs separados.");
      }
      if (files.length > 1 && files.some((file) => /\.zip$/i.test(file.name))) {
        throw new Error("Escolha um único ZIP ou selecione os CSVs juntos.");
      }
      const stats = await readFiles(files);
      try {
        sessionStorage.setItem(key, JSON.stringify(stats));
      } catch {
        throw new Error("Não há espaço disponível nesta aba ou o armazenamento foi bloqueado. Verifique as permissões ou tente só o diary.csv.");
      }
      resetPage();
    } catch (error) {
      input.disabled = false;
      if (button) button.disabled = false;
      if (remove) remove.disabled = false;
      status.classList.add("is-error");
      status.textContent = error instanceof Error ? error.message : "Não foi possível ler o arquivo.";
    }
  }

  button?.addEventListener("click", () => input.click());
  input.addEventListener("change", () => void load(Array.from(input.files || [])));
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("is-dragging");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("is-dragging"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("is-dragging");
    void load(Array.from(event.dataTransfer?.files || []));
  });
  return current;
}
