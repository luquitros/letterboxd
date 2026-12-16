// @ts-check
// Landing: numeros principais.

import { logo } from "./lib/charts.js";
import { fmtDate } from "./lib/format.js";
import { connectImport } from "./lib/session.js";
import { isPublicStats, publicView } from "./lib/public.js";
import { html, mount } from "./lib/html.js";
import { countUp, revealAll } from "./lib/motion.js";
import { loadStats, timelineView } from "./lib/stats.js";

/** Cada indicador aponta para o gráfico que explica aquele número.
 * @param {string} id @param {string} href @param {string} label */
function linkMetric(id, href, label) {
  const cell = document.getElementById(id);
  if (!cell) return;
  const link = document.createElement("a");
  link.className = "metric-link";
  link.href = "dashboard.html" + href;
  const hint = document.createElement("span");
  hint.className = "visually-hidden";
  hint.textContent = label + " · ";
  const value = document.createElement("span");
  cell.removeAttribute("id");
  value.id = id;
  link.append(hint, value);
  cell.replaceChildren(link);
}

async function main() {
  mount("brandLogo", logo());
  const personal = connectImport();
  const s = personal || await loadStats();
  if (personal) {
    mount("coverLead", "Seu histórico do Letterboxd, com os dias de cinema, as notas e os filmes que marcaram cada ano.");
    mount("dashboardCopy", "Explore seu histórico por ano, mês, dia da semana, década e nota. Abra os gráficos para ver os filmes.");
    mount("wrappedCopy", "Escolha um ano do seu histórico, personalize as cores e baixe seus slides em 1080×1920.");
  }
  if (s) {
    // indicadores de tempo sem os dias de importacao suspeita (como no dashboard)
    const v = isPublicStats(s) ? publicView(s, null) : timelineView(s);
    mount("heroUnit", s.total === 1 ? "filme." : "filmes.");
    if (v.activeYears) {
      // Miniatura do histórico real nos cartões da capa.
      const recent = Object.values(v.byYear).slice(-12);
      const max = Math.max(...recent, 1);
      mount("yearPreview", recent.map((n, i) => html`<i style="height:${100 * n / max}%; --lag:${i * 24}ms"></i>`));
      linkMetric("kpiYears", "#annual", "Ver registros por ano");
      linkMetric("kpiAvg", "#tempo", "Explorar o ritmo mensal");
    }
    countUp(document.getElementById("heroTotal"), s.total);
    countUp(document.getElementById("kpiYears"), v.activeYears);
    countUp(document.getElementById("kpiAvg"), v.avgPerYear);
    const [bestYear] = Object.entries(v.byYear).sort((a, b) => b[1] - a[1])[0] || ["—"];
    if (v.activeYears) linkMetric("kpiBestYear", "?ano=" + bestYear + "#tempo", "Explorar " + bestYear + ", o ano mais intenso");
    mount("kpiBestYear", bestYear);
    if (s.ratings) {
      linkMetric("kpiExtra", "#notas", "Ver a distribuição de notas");
      countUp(document.getElementById("kpiExtra"), s.ratings.media_geral, { decimals: 1, prefix: "★ " });
    } else if (s.tmdb?.runtime) {
      linkMetric("kpiExtra", "#runtime", "Ver o tempo de tela");
      mount("kpiExtraLabel", "horas de tela");
      countUp(document.getElementById("kpiExtra"), s.tmdb.runtime.total_hours, { suffix: "h" });
    }
    const years = Object.keys(v.byYear);
    if (years.length) mount("heroEyebrow", "cinema em escala pessoal · " + (years.length === 1 ? years[0] : years[0] + " — " + years.at(-1)));
    mount("updatedAt", personal ? "seu histórico · nesta aba" : `atualizado em ${fmtDate(s.gerado_em)}`);
  } else {
    mount("heroTitle", "Seu cinema.");
    mount("coverLead", "Importe o ZIP do Letterboxd para abrir seu Dashboard ou criar um Wrapped.");
    document.querySelector(".kpis")?.remove();
  }
}

main().finally(() => revealAll());
