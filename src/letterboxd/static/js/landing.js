// @ts-check
// O cartaz e a retrospectiva usam o mesmo recorte inicial.
import { billboard, strip } from "./lib/billboard.js";
import { fmtDate, plural } from "./lib/format.js";
import { html, mount, setVisible } from "./lib/html.js";
import { loadStats } from "./lib/stats.js";
import { defaultYear, filmsIn, isPublicSource, sourceFromStats, summarize } from "./wrapped/model.js";

async function main() {
  const stats = await loadStats();
  if (!stats) {
    mount("coverStatus", "Não foi possível ler o diário. Você ainda pode criar uma retrospectiva com seu arquivo.");
    setVisible("coverStatus", true);
    return;
  }
  const source = sourceFromStats(stats, document.body.dataset.user || "");
  const year = defaultYear(source);
  const poster = year === "all" ? null : billboard(source, summarize(source, year), filmsIn(source, year));
  if (!poster) {
    if (stats.total) mount("heroTitle", html`${plural(stats.total, "título", "títulos")} <span>no catálogo.</span>`);
    mount("coverStatus", "Sem dados anuais disponíveis para o cartaz.");
    setVisible("coverStatus", true);
    return;
  }

  mount("heroEyebrow", poster.source);
  mount("period", year);
  mount("heroTitle", html`${poster.first} <span>${poster.second}</span>`);
  if (isPublicSource(source) || source.detailed) {
    const url = `dashboard.html?ano=${encodeURIComponent(year)}`;
    document.getElementById("explore")?.setAttribute("href", url);
    document.getElementById("proof")?.setAttribute("href", `${url}#tempo`);
    mount("exploreLabel", `Explorar ${year}`);
  }
  if (!poster.bars.length) return;
  if (stats.gerado_em) mount("updatedAt", `Gerado em ${fmtDate(stats.gerado_em)}`);
  mount("seasonTitle", poster.caption);
  const months = mount("months", strip(poster.bars));
  months?.classList.toggle("long-values", poster.bars.some((bar) => bar.value.length > 3));
  mount("seriesKey", poster.key);
  setVisible("season", true);
  if (poster.note) {
    mount("monthIndex", poster.note.index);
    mount("noteTitle", poster.note.title);
    mount("noteBody", poster.note.detail);
    setVisible("annotation", true);
  }
}

// A pagina sai de js-pending (ver base.css) com a primeira montagem pronta, mesmo se ela falhar.
main().finally(() => document.documentElement.classList.remove("js-pending"));
