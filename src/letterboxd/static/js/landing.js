// @ts-check
// Landing: numeros principais.

import { logo } from "./lib/charts.js";
import { fmtDate, fmtNum, plural } from "./lib/format.js";
import { connectImport } from "./lib/session.js";
import { isPublicStats, publicView } from "./lib/public.js";
import { html, mount, setVisible } from "./lib/html.js";
import { countUp, revealAll } from "./lib/motion.js";
import { loadStats, statsBulk, timelineView, timeUnit } from "./lib/stats.js";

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

/** @param {Record<string, number>} totals @param {ReturnType<typeof timeUnit>} unit */
function renderYears(totals, unit) {
  const recent = Object.entries(totals).slice(-12);
  const max = Math.max(...recent.map(([, n]) => n), 1);
  mount("yearTitle", unit.Many + " por ano");
  mount("yearRange", recent.length > 1 ? recent[0][0] + " – " + recent.at(-1)?.[0] : "");
  mount("yearPreview", recent.map(([year, n], i) => html`
    <a href="dashboard.html?ano=${year}#tempo"
       class="${n === max ? "peak" : ""}" style="--count-width:${fmtNum(n).length}ch">
      <span class="column"><i style="height:${100 * n / max}%; --lag:${i * 24}ms"><b>${fmtNum(n)}</b></i></span>
      <span class="visually-hidden"> ${n === 1 ? unit.one : unit.many} em </span><span class="year"><span>${year.slice(0, 2)}</span>${year.slice(2)}</span>
    </a>`));
}

/**
 * Com dias de importação em massa fora da conta, os indicadores não batem com o total do título.
 * Uma linha diz o que ficou de fora, antes de a pessoa abrir o Dashboard.
 * @param {import("./lib/stats.js").Stats} s
 */
function renderCoverNote(s) {
  const bulk = statsBulk(s);
  if (!bulk.suspected.size) return;
  const first = bulk.report.candidates.find((d) => d.suspected);
  const days = bulk.suspected.size;
  const when = days === 1 && first ? `de ${fmtDate(first.iso)}` : `de ${fmtNum(days)} dias`;
  mount("coverNote", html`${fmtNum(bulk.records)} registros ${when} ficaram fora das médias: parecem importação em massa. <a href="dashboard.html">Ver no Dashboard</a>`);
  setVisible("coverNote", true);
}

async function main() {
  mount("brandLogo", logo());
  const personal = connectImport();
  const s = personal || await loadStats();
  if (personal) {
    mount("heroEyebrow", "Seu histórico");
    mount("footerDate", "Seu arquivo do Letterboxd · processado no navegador");
  } else if (s) {
    mount("footerDate", "Dados atualizados em " + fmtDate(s.gerado_em));
  }
  if (s) {
    // indicadores de tempo sem os dias de importacao suspeita (como no dashboard)
    const v = isPublicStats(s) ? publicView(s, null) : timelineView(s);
    mount("heroUnit", s.total === 1 ? "filme." : "filmes.");
    const unit = timeUnit(s.date_source);
    const rated = s.ratings?.total_avaliados;
    mount("coverLead", plural(v.viewings, unit.one, unit.many) + (rated ? " · " + plural(rated, "nota", "notas") : ""));
    setVisible("annualPreview", Boolean(v.activeYears));
    if (v.activeYears) {
      renderYears(v.byYear, unit);
      linkMetric("kpiYears", "#annual", "Ver registros por ano");
      linkMetric("kpiAvg", "#tempo", "Explorar o ritmo mensal");
    }
    if (personal) renderCoverNote(s);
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
      mount("kpiExtraLabel", "Horas de tela");
      countUp(document.getElementById("kpiExtra"), s.tmdb.runtime.total_hours, { suffix: "h" });
    }
  } else {
    setVisible("annualPreview", false);
    mount("heroTitle", "Seu cinema.");
    mount("coverLead", "Importe o ZIP do Letterboxd para abrir seu Dashboard ou criar um Wrapped.");
    document.querySelector(".kpis")?.remove();
  }
}

main().finally(() => revealAll());
