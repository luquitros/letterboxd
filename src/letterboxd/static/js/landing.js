// @ts-check
// Landing: numeros principais.

import { logo } from "./lib/charts.js";
import { fmtDate } from "./lib/format.js";
import { mount } from "./lib/html.js";
import { countUp, revealAll } from "./lib/motion.js";
import { loadStats, timelineView } from "./lib/stats.js";

async function main() {
  mount("brandLogo", logo());
  const s = await loadStats();
  if (s) {
    // indicadores de tempo sem os dias de importacao suspeita (como no dashboard)
    const v = timelineView(s);
    countUp(document.getElementById("heroTotal"), s.total);
    countUp(document.getElementById("kpiYears"), v.activeYears);
    countUp(document.getElementById("kpiAvg"), v.avgPerYear);
    const [bestYear] = Object.entries(v.byYear).sort((a, b) => b[1] - a[1])[0] || ["—"];
    mount("kpiBestYear", bestYear);
    if (s.ratings) {
      countUp(document.getElementById("kpiExtra"), s.ratings.media_geral, { decimals: 1, prefix: "★ " });
    } else if (s.tmdb?.runtime) {
      mount("kpiExtraLabel", "horas de tela");
      countUp(document.getElementById("kpiExtra"), s.tmdb.runtime.total_hours, { suffix: "h" });
    }
    const years = Object.keys(v.byYear);
    if (years.length) mount("heroEyebrow", `cinema em escala pessoal · ${years[0]} — ${years[years.length - 1]}`);
    mount("updatedAt", `atualizado em ${fmtDate(s.gerado_em)}`);
  }
  revealAll();
}

main();
