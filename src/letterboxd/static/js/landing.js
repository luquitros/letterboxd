// @ts-check
// Landing: numeros principais.

import { logo } from "./lib/charts.js";
import { fmtDate } from "./lib/format.js";
import { mount } from "./lib/html.js";
import { countUp, revealAll } from "./lib/motion.js";
import { loadStats } from "./lib/stats.js";

async function main() {
  mount("brandLogo", logo());
  const s = await loadStats();
  if (s) {
    countUp(document.getElementById("heroTotal"), s.total);
    countUp(document.getElementById("kpiYears"), s.active_years);
    countUp(document.getElementById("kpiAvg"), s.avg_per_year);
    const [bestYear] = Object.entries(s.by_year || {}).sort((a, b) => b[1] - a[1])[0] || ["—"];
    mount("kpiBestYear", bestYear);
    if (s.ratings) {
      countUp(document.getElementById("kpiExtra"), s.ratings.media_geral, { decimals: 1, prefix: "★ " });
    } else if (s.tmdb?.runtime) {
      mount("kpiExtraLabel", "horas de tela");
      countUp(document.getElementById("kpiExtra"), s.tmdb.runtime.total_hours, { suffix: "h" });
    }
    const years = Object.keys(s.by_year || {});
    if (years.length) mount("heroEyebrow", `cinema em escala pessoal · ${years[0]} — ${years[years.length - 1]}`);
    mount("updatedAt", `atualizado em ${fmtDate(s.gerado_em)}`);
  }
  revealAll();
}

main();
