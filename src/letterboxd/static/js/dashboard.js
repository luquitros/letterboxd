// @ts-check
// Dashboard: monta cada painel a partir do stats.json.

import { barList, checkIcon, columns, heatmapClasses, heatmapKeydown, heatmapYear, lineChart, logo, pills, warnIcon } from "./lib/charts.js";
import {
  MONTHS,
  MONTHS_LONG,
  WEEKDAYS,
  WEEKDAYS_PLURAL,
  fmtDate,
  fmtDuration,
  fmtNum,
  fmtSigned,
  fmtStars,
  parseIsoDate,
  plural,
} from "./lib/format.js";
import { connectImport } from "./lib/session.js";
import { html, mount, setVisible } from "./lib/html.js";
import { connectMonths } from "./lib/months.js";
import { focusPeriod, renderPeriod } from "./lib/period.js";
import { countUp, revealAll, settle } from "./lib/motion.js";
import { describeReasons } from "./lib/bulk.js";
import {
  activeFilters,
  emptyFilters,
  filterFilms,
  filterLabel,
  filtersToSearch,
  heatmapOf,
  isFiltered,
  parseFilters,
  prepareFilms,
  rhythmDrills,
  summarizeFilms,
  toggleFilter,
  uniqueFilms,
} from "./lib/filters.js";
import { posterAt, posterSrcset } from "./lib/poster.js";
import { continuousMonths, loadStats, rewatchesOn, statsBulk, timeUnit, timelineView, viewFromHeatmap, yearEdges } from "./lib/stats.js";
import { rhythm } from "./lib/timeline.js";
import {
  HIDDEN,
  HIDDEN_TITLE,
  argmaxVisible,
  countText,
  heatClassesOf,
  heatLabels,
  isPublicStats,
  publicAgg,
  publicView,
  publicYears,
  rhythmOfAgg,
  scopeOfAgg,
  seriesItems,
  yearFromSearch,
} from "./lib/public.js";

/** @typedef {import("./lib/stats.js").Stats} Stats */

/** Largura que um poster ocupa na grade (components.css, .posters), medida de 320 a 1360px de tela. */
const POSTER_SIZES = "(max-width: 520px) 40vw, (max-width: 700px) 200px, 160px";
/** Numeros de tempo do recorte; no publico, `monthly` tem `null` nos meses protegidos. @typedef {ReturnType<typeof viewFromHeatmap> | ReturnType<typeof publicView>} View */
/** Resumo do recorte; no publico, `films` e `rewatches` omitidos ficam `null`. @typedef {ReturnType<typeof summarizeFilms> | ReturnType<typeof scopeOfAgg>} Scope */
/** @typedef {import("./lib/filters.js").Film} Film */
/** @typedef {import("./lib/filters.js").FilterKey} FilterKey */
/** @typedef {{ value: string, label: string, drill?: { title: string, films: Film[] } | null }} Card */

// estado da pagina: os dias de importacao suspeita ficam fora por padrao
const state = {
  /** @type {Stats | null} */ stats: null,
  /** @type {import("./lib/bulk.js").BulkInfo | null} */ bulk: null,
  includeBulk: false,
  /** @type {string | null} */ heatYear: null,
  // uma linha por visualizacao (null em stats.json antigo: sem filtros nem drill-down)
  /** @type {Film[] | null} */ films: null,
  // site publico: so agregados por ano (sem linhas por filme); `pubYear` e o filtro de ano
  pub: false,
  /** @type {string | null} */ pubYear: null,
  filters: emptyFilters(),
  /** @type {Map<string, { title: string, films: Film[] }>} */ drills: new Map(),
  lastWidth: 0,
  firstPaint: true,
  personal: false,
  /** @type {typeof import("./lib/plots.js") | null} */ plots: null,
  // rankings: "count" (mais vistos, padrao) ou "rating" (melhor avaliados, media bayesiana)
  /** @type {Record<"directors" | "actors" | "decades", "count" | "rating">} */
  rankMode: { directors: "count", actors: "count", decades: "count" },
};

const RANK_MODES = [
  { value: "count", label: "mais vistos" },
  { value: "rating", label: "melhor avaliados" },
];

/**
 * Visualizacoes que passam pelos filtros. `omit` ignora um filtro (o grafico dessa dimensao
 * continua mostrando as alternativas); `includeBulk` troca a escolha sobre importacao.
 * @param {FilterKey | null} [omit] @param {boolean} [includeBulk]
 * @returns {Film[]}
 */
function scopeFilms(omit = null, includeBulk = state.includeBulk) {
  return filterFilms(state.films || [], state.filters, { omit, suspected: state.bulk?.suspected, includeBulk });
}

/**
 * Numeros de tempo do recorte. Sem filtro, sai direto do stats.json (como antes); com filtro,
 * dos filmes filtrados, que concordam com o heatmap dia a dia.
 * @param {FilterKey | null} [omit]
 * @returns {View}
 */
function viewFor(omit = null) {
  const s = /** @type {Stats} */ (state.stats);
  if (state.pub) return publicView(s, omit === "year" ? null : state.pubYear);
  if (!state.films || !isFiltered(state.filters, omit)) {
    return timelineView(s, { includeBulk: state.includeBulk, bulk: state.bulk || undefined });
  }
  return viewFromHeatmap(heatmapOf(scopeFilms(omit)));
}

/** Atributos de filtro de um grafico (so quando ha dados por filme). @param {FilterKey} key */
const filterOpts = (key) =>
  state.films ? { filter: key, selected: state.filters[key] } : state.pub && key === "year" ? { filter: key, selected: state.pubYear } : {};

/** Agregado publico do recorte (ano escolhido ou historico). */
const agg = () => publicAgg(state.stats, state.pubYear);

/** Lista de veredictos de uma secao (texto gerado no Python a partir das estatisticas). @param {Stats} s @param {string[]} sections */
function verdictList(s, sections) {
  // Os textos gerados na exportacao descrevem o historico inteiro.
  if (state.pubYear || isFiltered(state.filters)) return "";
  const items = (s.verdicts || []).filter((v) => sections.includes(v.section));
  return items.length ? html`<ul class="verdicts">${items.map((v) => html`<li>${v.text}</li>`)}</ul>` : "";
}

/** Largura util de um painel, em px (para os graficos SVG). @param {string} id */
const panelWidth = (id) => Math.max(260, Math.floor(document.getElementById(id)?.clientWidth || 600));

/** "2023-07" -> "jul 2023" @param {string} ym */
const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Maior valor divulgado. @param {Record<string, number | null>} obj @returns {[string, number]} */
function topEntry(obj) {
  let label = "";
  let max = 0;
  for (const [key, n] of Object.entries(obj)) {
    if (n != null && n > max) {
      label = key;
      max = n;
    }
  }
  return [label, max];
}

/** Totais por dia da semana (0 = domingo). @param {Record<string, number>} heatmap */
function weekdayTotals(heatmap) {
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const [iso, count] of Object.entries(heatmap)) totals[parseIsoDate(iso).getDay()] += count;
  return totals;
}

/** @param {Stats} s @param {View} v @param {Scope | null} scope */
function renderHero(s, v, scope) {
  const years = Object.keys(v.byYear);
  const unit = timeUnit(s.date_source);
  const entries = state.pub ? agg().viewings : v.viewings;
  const total = scope ? scope.films : s.total;
  const avg = scope ? scope.avgRating : s.ratings?.media_geral;
  const [month, peak] = topEntry(v.monthly);
  const selected = state.pubYear || state.filters.year;
  document.querySelector('.nav a[href^="wrapped_generator.html"]')?.setAttribute("href", selected ? "wrapped_generator.html?ano=" + selected : "wrapped_generator.html");
  const period = years.length > 1 ? years[0] + " — " + years.at(-1) : years[0];
  mount("heroEyebrow", [state.personal ? "Seu histórico" : "Demonstração", period].filter(Boolean).join(" · "));
  mount("heroUnit", total === 1 ? "filme." : "filmes.");
  const opts = { duration: state.firstPaint ? 420 : 0 };
  countUp(document.getElementById("heroTotal"), total, opts);
  countUp(document.getElementById("kpiYears"), v.activeYears, opts);
  countUp(document.getElementById("kpiAvg"), v.avgPerYear, opts);
  countUp(document.getElementById("kpiRating"), avg ?? null, { ...opts, decimals: 1, prefix: "★ " });
  mount("kpiMonthLabel", month ? "Pico · " + monthLabel(month) : "Mês recorde");
  countUp(document.getElementById("kpiMonth"), month ? peak : null, opts);
  if (!state.firstPaint) {
    settle(document.getElementById("heroTitle"));
    settle(document.getElementById("heroLead"));
  }
  state.firstPaint = false;
  const lead = [plural(entries, unit.one, unit.many)];
  const rated = scope ? scope.rated : s.ratings?.total_avaliados;
  if (rated) lead.push(plural(rated, "nota dada", "notas dadas"));
  mount("heroLead", html`<strong>${lead[0]}</strong>${lead.length > 1 ? " · " + lead[1] : ""}`);
  mount("footerDate", state.personal ? "Seu arquivo do Letterboxd · processado no navegador" : `gerado em ${fmtDate(s.gerado_em)} a partir do export do Letterboxd`);
}

/** Aviso sobre a origem das datas. @param {Stats} s */
function dateSourceNotice(s) {
  if (s.date_source === "diary") {
    const rewatches = s.rewatches ? ` · ${plural(s.rewatches, "reassistido", "reassistidos")}` : "";
    return html`<p class="notice notice--ok">${checkIcon()}<span>Datas reais vindas do <code>diary.csv</code>: ${plural(s.viewings ?? s.total, "visualização registrada", "visualizações registradas")}${rewatches}.</span></p>`;
  }
  return html`<p class="notice">${warnIcon()}<span>As datas vêm do <code>watched.csv</code>, que guarda o dia do <strong>registro</strong>, não o dia em que você viu o filme. Para ver as datas das sessões, importe também o <code>diary.csv</code>.</span></p>`;
}

/**
 * Explicação da importação em massa para a seção "Sobre os dados".
 * @param {import("./lib/bulk.js").BulkInfo} bulk
 * @param {boolean} include
 */
function bulkNotice(bulk, include) {
  const candidates = bulk.report.candidates;
  const suspected = candidates.filter((d) => d.suspected);
  const kept = candidates.filter((d) => !d.suspected);
  if (!candidates.length) return "";

  const keptText = kept.length
    ? html` ${plural(kept.length, "outro dia", "outros dias")} com mais de ${bulk.report.limit} filmes ${kept.length === 1 ? "parece" : "parecem"} sessão real e ${kept.length === 1 ? "continua" : "continuam"} na conta (${kept
        .slice(0, 3)
        .map((d) => `${fmtDate(d.iso)}: ${fmtNum(d.count)}, ${describeReasons(d.reasons)}`)
        .join(" · ")}).`
    : "";
  if (!suspected.length) {
    return html`<p class="notice notice--ok">${checkIcon()}<span>Nenhum dia parece importação em massa.${keptText}</span></p>`;
  }

  const first = suspected[0];
  const days = plural(suspected.length, "dia parece", "dias parecem");
  const status = include
    ? html`Eles <strong>estão incluídos</strong> nos gráficos e indicadores de tempo.`
    : html`Esses ${plural(bulk.records, "registro fica", "registros ficam")} <strong>fora</strong> dos gráficos e indicadores de tempo (os dados originais não mudam).`;
  return html`<p class="notice">${warnIcon()}<span>${days} importação em massa: ${fmtDate(first.iso)} com ${fmtNum(first.count)} registros (${describeReasons(first.reasons)})${suspected.length > 1 ? `, entre outros` : ""}. ${status}${keptText}</span></p>`;
}

/** @param {number} records @param {boolean} include */
function bulkControl(records, include) {
  if (state.pub || !records) return "";
  return html`<div class="notice notice--bulk">${warnIcon()}<div>
      <p>${plural(records, "registro", "registros")} ${include ? "nas médias" : "fora das médias"}.</p>
      <button type="button" class="btn" id="bulkToggle" aria-pressed="${String(include)}">${include ? "Excluir registros em massa" : "Incluir registros em massa"}</button>
    </div></div>`;
}

/** O histórico importado não tem a TMDB: diz o que fica de fora, para não parecer defeito. */
function tmdbNotice() {
  if (!state.personal) return "";
  return html`<p class="notice" id="tmdbMissing">${warnIcon()}<span>O mapa de produção, os gêneros, os diretores, a duração e Padrões e vieses aparecem só na demonstração: esses dados vêm da TMDB, e o export do Letterboxd não os traz.</span></p>`;
}

/** @param {Stats} s @param {import("./lib/bulk.js").BulkInfo} bulk @param {boolean} include */
function renderDateNotice(s, bulk, include) {
  const diary = s.date_source === "diary";
  // O aviso longo fica nos detalhes. A contagem e a ação continuam visíveis antes dos gráficos.
  mount("dateNotice", html`${diary ? dateSourceNotice(s) : ""}${bulkNotice(bulk, include)}`);
  mount("warnings", html`${diary ? "" : dateSourceNotice(s)}${bulkControl(bulk.records, include)}${tmdbNotice()}`);
  const excluded = state.pub && bulk.records ? " · " + plural(bulk.records, "registro excluído", "registros excluídos") : "";
  mount("sourceSummary", "Sobre os dados" + excluded);
  setVisible("dateNotice", true);
}

/** Cartoes com `drill` viram botoes que abrem a lista de filmes por tras do numero. @param {Card[]} cards */
const insightCards = (cards) =>
  cards.map((c) => {
    const body = html`<div class="insight-value">${c.value}</div><div class="insight-label">${c.label}</div>`;
    if (!c.drill?.films.length) return html`<div class="insight">${body}</div>`;
    const id = `drill-${state.drills.size}`;
    state.drills.set(id, c.drill);
    return html`<button type="button" class="insight insight--action" data-drill="${id}">${body}</button>`;
  });

/**
 * Cartoes de ritmo (sequencias, dias com 2+ filmes, maior pausa), no mesmo formato do Raio-x.
 * @param {ReturnType<typeof rhythm> | ReturnType<typeof rhythmOfAgg>} r
 * @param {ReturnType<typeof rhythmDrills> | null} drills filmes de cada numero (null sem dados por filme)
 * @returns {Card[]}
 */
function rhythmCards(r, drills) {
  /** @type {Card[]} */
  const cards = [];
  if (r.dayStreak) {
    const span = r.dayStreak.from === r.dayStreak.to ? `em ${fmtDate(r.dayStreak.from)}` : `de ${fmtDate(r.dayStreak.from)} a ${fmtDate(r.dayStreak.to)}`;
    const title = `Maior sequência: ${plural(r.dayStreak.length, "dia", "dias")}, ${span}`;
    cards.push({ value: plural(r.dayStreak.length, "dia", "dias"), label: "maior sequência de dias seguidos", drill: drills && { title, films: drills.dayStreak } });
  }
  if (r.weekStreak) {
    const title = `Maior sequência: ${plural(r.weekStreak.length, "semana", "semanas")}, a partir de ${fmtDate(r.weekStreak.from)}`;
    cards.push({ value: plural(r.weekStreak.length, "semana", "semanas"), label: "maior sequência de semanas com filme", drill: drills && { title, films: drills.weekStreak } });
  }
  if (r.multiFilmDays != null) {
    cards.push({ value: fmtNum(r.multiFilmDays), label: "dias com dois ou mais filmes", drill: drills && { title: "Dias com dois ou mais filmes", films: drills.multiFilmDays } });
  }
  if (r.gap && r.gap.days > 0) {
    cards.push({ value: plural(r.gap.days, "dia", "dias"), label: `maior pausa, entre ${fmtDate(r.gap.from)} e ${fmtDate(r.gap.to)}` });
  }
  return cards;
}

/** @param {Stats} s @param {View} v @param {Scope | null} scope */
function renderInsights(s, v, scope) {
  /** @type {Card[]} */
  const cards = [];
  const heatmap = v.heatmap;
  const r = state.pub ? rhythmOfAgg(agg()) : rhythm(heatmap);
  const films = state.films ? scopeFilms() : null;
  const drills = films && "multiFilmDays" in r && r.multiFilmDays !== null ? rhythmDrills(/** @type {ReturnType<typeof rhythm>} */ (r), films) : null;
  if (r.activeDays) {
    cards.push({ value: fmtNum(r.activeDays), label: "dias com pelo menos um filme" });
    cards.push(...rhythmCards(r, drills));
    const wd = state.pub ? agg().weekdays : weekdayTotals(heatmap);
    const top = argmaxVisible(wd);
    if (top !== null) cards.push({ value: WEEKDAYS_PLURAL[top], label: "seu dia da semana mais cinéfilo" });
  }
  const decadeCounts = scope ? scope.decades : s.by_decade || {};
  const decades = Object.entries(decadeCounts);
  if (decades.length) {
    const total = decades.reduce((sum, [, c]) => sum + c, 0);
    const [decade, count] = topEntry(decadeCounts);
    cards.push({ value: decade, label: `década dominante (${Math.round((count / total) * 100)}% dos filmes)` });
  }
  const rewatches = state.pub
    ? s.date_source === "diary"
      ? agg().rewatches
      : null
    : scope
      ? s.date_source === "diary"
        ? scope.rewatches
        : null
      : (rewatchesOn(s, heatmap) ?? (s.date_source === "diary" ? s.rewatches : null));
  if (rewatches) cards.push({ value: fmtNum(rewatches), label: "reassistidos no diário", drill: drills && { title: "Filmes reassistidos", films: drills.rewatches } });
  // gêneros, diretores e idiomas vem do resumo da TMDB (histórico inteiro): ficam fora quando ha filtro
  const t = scope ? null : s.tmdb;
  if (t?.runtime) cards.push({ value: `${fmtNum(t.runtime.total_hours)}h`, label: `de tela, cerca de ${fmtNum(t.runtime.total_days, 1)} dias` });
  if (t?.genres?.length) cards.push({ value: t.genres[0].name, label: "gênero favorito" });
  if (t?.directors?.length) cards.push({ value: t.directors[0].name, label: `diretor mais visto (${plural(t.directors[0].count, "filme", "filmes")})` });
  if (t?.languages?.length && t.coverage.matched) {
    const nonEnglish = t.languages.filter((l) => l.code !== "en").reduce((sum, l) => sum + l.count, 0);
    cards.push({ value: `${Math.round((nonEnglish / t.coverage.matched) * 100)}%`, label: "dos filmes fora do inglês" });
  }

  mount("insights", insightCards(cards));
  setVisible("raio-x", cards.length > 0);
}

/** @param {Stats} s @param {View} v */
function renderTime(s, v) {
  // com diario, cada linha e uma sessao; sem diario, um registro por titulo (data do registro)
  const unit = timeUnit(s.date_source);
  const year = state.pub ? state.pubYear : state.filters.year;
  // mes protegido (null) mantem a posicao e abre uma lacuna: nao recebe 0 nem e estimado
  // No filtro anual público, as 12 posições incluem os zeros das pontas.
  // O histórico e os recortes por filme usam o intervalo compacto.
  const series = state.pub && year
    ? agg().months.map((value, i) => ({ key: `${year}-${String(i + 1).padStart(2, "0")}`, value }))
    : continuousMonths(v.monthly);
  const chart = mount(
    "timeline",
    lineChart(
      series.map((p) =>
        p.value === null
          ? { label: monthLabel(p.key), value: null, title: `${monthLabel(p.key)}: ${HIDDEN_TITLE}` }
          : { label: monthLabel(p.key), value: p.value, title: `${monthLabel(p.key)}: ${plural(p.value, unit.one, unit.many)}` },
      ),
      { label: `${unit.Many} por mês ${year ? `em ${year}` : "ao longo do histórico"}`, height: 170, header: ["Mês", unit.Many] },
    ),
  );
  if (chart instanceof HTMLElement) {
    connectMonths(chart, series, unit, state.films
      ? (key, title) => openDrill(title, scopeFilms().filter((film) => film.iso.slice(0, 7) === key))
      : null);
  }
  const gaps = series.some((p) => p.value === null) ? " Meses protegidos no site público aparecem como lacunas e não entram no máximo nem no mínimo." : "";
  mount("timelineSub", `${unit.Many} por mês, ${unit.basis}.${gaps}`);

  renderHeatmap(s, v);

  // cada grafico ignora o proprio filtro: mostra as alternativas e destaca a escolhida
  const yv = viewFor("year");
  const byYear = Object.entries(yv.byYear);
  mount("yearsTitle", `${unit.Many} por ano`);
  mount("years", columns(byYear.map(([label, value]) => ({ label, value, title: `${label}: ${plural(value, unit.one, unit.many)}` })), filterOpts("year")));
  const [bestYear, bestCount] = topEntry(yv.byYear);
  const viewings = byYear.reduce((sum, [, c]) => sum + c, 0);
  if (bestYear && viewings) {
    const share = Math.round((bestCount / viewings) * 100);
    mount("yearsSub", share >= 50 ? `${bestYear} sozinho tem ${share}% do total dos anos exibidos.` : `${bestYear} foi o ano mais intenso, com ${plural(bestCount, unit.one, unit.many)}.`);
  } else {
    mount("yearsSub", "");
  }

  const order = [1, 2, 3, 4, 5, 6, 0];
  /** @type {(number | null)[]} */
  const wd = state.pub ? agg().weekdays : weekdayTotals(viewFor("weekday").heatmap);
  mount(
    "weekdays",
    barList(
      seriesItems(
        order.map((i) => wd[i]),
        order.map((i) => WEEKDAYS[i]),
        order.map(String),
      ),
      { mono: true, ...filterOpts("weekday") },
    ),
  );
  const topWd = argmaxVisible(wd);
  mount("weekdaysSub", topWd !== null ? `${WEEKDAYS_PLURAL[topWd]} lideram.` : "");

  /** @type {(number | null)[]} */
  let months = new Array(12).fill(0);
  if (state.pub) months = agg().months;
  else for (const [ym, count] of Object.entries(viewFor("month").monthly)) if (count !== null) months[Number(ym.slice(5, 7)) - 1] = (months[Number(ym.slice(5, 7)) - 1] ?? 0) + count;
  mount(
    "months",
    barList(
      seriesItems(
        months,
        MONTHS,
        MONTHS.map((_, i) => String(i + 1)),
      ),
      { mono: true, ...filterOpts("month") },
    ),
  );
  mount("monthsSub", year ? `${unit.Many} em ${year}, mês a mês.` : `${unit.Many} de todos os anos somados, mês a mês.`);
  mount("tempoInfo", html`${coverageTempo(s, v)}${verdictList(s, ["tempo"])}`);

  renderDecades(s);
}

/** Decadas: filmes vistos por decada, ou as melhor avaliadas (media bayesiana). @param {Stats} s */
function renderDecades(s) {
  const best = s.ratings?.melhores_decadas;
  const canRate = Array.isArray(best);
  const mode = canRate ? state.rankMode.decades : "count";
  mount("decadesMode", canRate ? pills(RANK_MODES, mode, "Ordem das décadas") : "");
  if (mode === "rating" && best) {
    mount(
      "decades",
      best.length
        ? barList(best.map((d) => ({ label: d.name, value: d.bayes_rating ?? 0, display: groupRating(d), title: groupRatingTitle(d), key: d.name })), {
            mono: true,
            labelWidth: 52,
            valueWidth: 88,
            ...filterOpts("decade"),
          })
        : notEnoughRatings(),
    );
    // o ranking por nota usa as notas de todo o histórico (a média bayesiana vem do Python)
    const note = isFiltered(state.filters) ? " Ranking do histórico completo, sem os filtros." : "";
    if (best.length) mount("decadesSub", `Pela nota ajustada dos filmes avaliados. Os ${best[0].name} lideram.${note}`);
    return;
  }
  // com filtros, conta filmes unicos do recorte (ignorando o filtro de decada); sem filtro, o resumo de sempre
  const counts = state.pub
    ? Object.fromEntries(agg().decades.map((d) => [d.name, d.count]))
    : state.films && isFiltered(state.filters, "decade")
      ? summarizeFilms(scopeFilms("decade")).decades
      : s.by_decade || {};
  // "Outros" (decadas com menos de 3 filmes, no site publico) fica por ultimo
  const decades = Object.entries(counts).sort((a, b) => (a[0] === "Outros" ? 1 : b[0] === "Outros" ? -1 : a[0] < b[0] ? 1 : -1));
  mount(
    "decades",
    barList(
      decades.map(([label, value]) => ({ label, value, key: label, ...(label === "Outros" ? { title: "décadas com menos de 3 filmes, somadas" } : {}) })),
      { mono: true, labelWidth: 52, ...filterOpts("decade") },
    ),
  );
  const [decade] = topEntry(Object.fromEntries(decades.filter(([label]) => label !== "Outros")));
  mount("decadesSub", decade ? `Pelo ano de lançamento. Os ${decade} dominam.` : "");
  mount("decadesInfo", verdictList(s, ["decadas"]));
}

/**
 * Heatmap do ano escolhido. Usa os dados brutos para mostrar os dias suspeitos
 * (hachurados), mas so conta os demais quando eles estao excluidos.
 * @param {Stats} s @param {View} v
 */
function renderHeatmap(s, v) {
  if (state.pub) {
    renderPublicHeatmap(s);
    return;
  }
  // com filtros, o heatmap mostra so os filmes do recorte (dias suspeitos incluidos, hachurados)
  const raw = state.films && isFiltered(state.filters) ? heatmapOf(scopeFilms(null, true)) : s.heatmap || {};
  const heatYears = [...new Set(Object.keys(raw).map((d) => d.slice(0, 4)))].sort();
  setVisible("heatYears", !state.filters.year);
  if (!heatYears.length) {
    mount("heatmap", "");
    mount("heatYears", "");
    mount("heatSub", state.films && isFiltered(state.filters) ? "Nenhum filme neste recorte." : "");
    mount("heatFacts", "");
    setVisible("heatFacts", false);
    return;
  }
  if (state.filters.year && heatYears.includes(state.filters.year)) state.heatYear = state.filters.year;
  if (!state.heatYear || !heatYears.includes(state.heatYear)) {
    // abre no ano mais recente com pelo menos 10 filmes (um ano recem-comecado fica quase vazio)
    const yearTotal = (/** @type {string} */ y) =>
      Object.entries(v.heatmap).reduce((sum, [d, c]) => (d.startsWith(y) ? sum + c : sum), 0);
    state.heatYear = [...heatYears].reverse().find((y) => yearTotal(y) >= 10) || heatYears[heatYears.length - 1];
  }
  const selected = state.heatYear;
  const suspected = state.bulk?.suspected || new Set();
  mount("heatYears", pills(heatYears.map((y) => ({ value: y, label: y })), selected, "Ano do heatmap"));
  const unit = timeUnit(s.date_source);
  mount("heatmap", heatmapYear(raw, Number(selected), { bulk: suspected, includeBulk: state.includeBulk, interactive: Boolean(state.films), unit: [unit.one, unit.many] }));

  const days = Object.entries(v.heatmap).filter(([d]) => d.startsWith(selected));
  const entries = days.reduce((sum, [, c]) => sum + c, 0);
  const bulkDays = Object.entries(raw).filter(([d]) => d.startsWith(selected) && suspected.has(d));
  const bulkRecords = bulkDays.reduce((sum, [, c]) => sum + c, 0);
  let sub = `${selected}: ${plural(entries, unit.one, unit.many)} em ${plural(days.length, "dia", "dias")}.`;
  if (bulkDays.length) {
    sub += state.includeBulk
      ? ` Inclui ${plural(bulkRecords, "registro", "registros")} de importação suspeita.`
      : ` ${plural(bulkRecords, "registro", "registros")} de importação suspeita (hachurados) fora da conta.`;
  }
  mount("heatSub", sub);
  renderYearFacts(s, selected, Object.fromEntries(days));
}

/**
 * Numeros do ano escolhido no heatmap: primeiro e ultimo filme, sequencias, pausa e reassistidos.
 * @param {Stats} s @param {string} year @param {Record<string, number>} yearDays dias visiveis do ano
 */
function renderYearFacts(s, year, yearDays) {
  /** @type {Card[]} */
  const cards = [];
  // sem diario, a data e a do registro no Letterboxd: e o primeiro registro, nao o primeiro filme visto
  const what = s.date_source === "diary" ? "filme" : "registro";
  const filtered = Boolean(state.films) && isFiltered(state.filters);
  const films = state.films ? scopeFilms().filter((f) => f.wy === year) : null;
  /** @param {{ name: string, iso: string, same_day: number }} f */
  const when = (f) => `${fmtDate(f.iso)}${f.same_day ? ` (+${plural(f.same_day, "outro", "outros")} no dia)` : ""}`;
  /** @param {Film} f */
  const sameDay = (f) => ({ name: f.name, iso: f.iso, same_day: (films || []).filter((o) => o.iso === f.iso).length - 1 });
  // sem filtro vale o primeiro/ultimo do Python (que desempata pela ordem de registro)
  const edges = (filtered || state.personal) && films ? (films.length ? { first: sameDay(films[0]), last: sameDay(films[films.length - 1]) } : null) : yearEdges(s, year, state.includeBulk);
  if (edges) {
    cards.push({ value: edges.first.name, label: `primeiro ${what} de ${year}, em ${when(edges.first)}` });
    cards.push({ value: edges.last.name, label: `último ${what} de ${year}, em ${when(edges.last)}` });
  }
  const r = rhythm(yearDays);
  const drills = films ? rhythmDrills(r, films) : null;
  if (r.activeDays) cards.push(...rhythmCards(r, drills));
  const rewatches = films ? (s.date_source === "diary" ? films.filter((f) => f.rewatch).length : null) : rewatchesOn(s, yearDays);
  if (rewatches !== null) cards.push({ value: fmtNum(rewatches), label: `reassistidos em ${year}`, drill: drills && { title: `Reassistidos em ${year}`, films: drills.rewatches } });
  mount("heatFacts", insightCards(cards));
  setVisible("heatFacts", cards.length > 0);
}

/**
 * Heatmap do site publico: classes por dia ("1–2", "3–5", "6+"), sem a contagem exata.
 * @param {Stats} s
 */
function renderPublicHeatmap(s) {
  const years = publicYears(s);
  setVisible("heatYears", !state.pubYear);
  if (!years.length) {
    for (const id of ["heatmap", "heatYears", "heatSub", "heatFacts"]) mount(id, "");
    setVisible("heatFacts", false);
    return;
  }
  if (state.pubYear) state.heatYear = state.pubYear;
  if (!state.heatYear || !years.includes(state.heatYear)) {
    state.heatYear = [...years].reverse().find((y) => s.years[y].viewings >= 10) || years[years.length - 1];
  }
  const year = state.heatYear;
  const a = s.years[year];
  const labels = heatLabels(s);
  const unit = timeUnit(s.date_source);
  mount("heatYears", pills(years.map((y) => ({ value: y, label: y })), year, "Ano do heatmap"));
  mount("heatmap", heatmapClasses(heatClassesOf(s, year), Number(year), { labels, months: a.months, bulk: state.bulk?.suspected, unit: [unit.one, unit.many] }));
  mount(
    "heatSub",
    `${year}: ${plural(a.viewings, unit.one, unit.many)} em ${plural(a.rhythm.active_days, "dia", "dias")}. Cada dia mostra a faixa (${labels.join(", ")} ${unit.many}), não o número exato.`,
  );
  /** @type {Card[]} */
  const cards = [];
  const what = s.date_source === "diary" ? "filme" : "registro";
  const edges = s.year_edges?.[year];
  if (edges?.first && edges?.last) {
    cards.push({ value: edges.first.name, label: `primeiro ${what} de ${year}` });
    cards.push({ value: edges.last.name, label: `último ${what} de ${year}` });
  }
  cards.push(...rhythmCards(rhythmOfAgg(a), null));
  if (a.top_day) cards.push({ value: plural(a.top_day.count, unit.one, unit.many), label: `dia mais cheio de ${year}, ${fmtDate(a.top_day.iso)}` });
  if (s.date_source === "diary" && a.rewatches != null) cards.push({ value: fmtNum(a.rewatches), label: `reassistidos em ${year}` });
  mount("heatFacts", insightCards(cards));
  setVisible("heatFacts", cards.length > 0);
}

/** Base de "Quando você assiste": quantas visualizacoes entram e o que fica fora. @param {Stats} s @param {View} v */
function coverageTempo(s, v) {
  const unit = timeUnit(s.date_source);
  const parts = [plural(state.pub ? agg().viewings : v.viewings, unit.one, unit.many)];
  const excluded = "excludedRecords" in v ? Number(v.excludedRecords || 0) : 0;
  if (excluded && !state.pubYear) parts.push(`${plural(excluded, "registro", "registros")} de importação suspeita fora`);
  parts.push(s.date_source === "diary" ? "datas reais do diário" : "datas de registro no Letterboxd, não da sessão");
  if (state.pub) parts.push(`anos com menos de 3 ${unit.many} ficam fora do filtro`);
  return html`<p class="coverage">Base: ${parts.join(" · ")}.</p>`;
}

/** Resumo da TMDB do recorte: no publico, com ano escolhido, generos/diretores/idiomas sao do ano. @param {Stats} s */
function tmdbView(s) {
  const t = /** @type {import("./lib/stats.js").TmdbSummary} */ (s.tmdb);
  if (!state.pub || !state.pubYear || !t) return t;
  const a = agg();
  return { ...t, genres: a.genres, directors: a.directors, languages: a.languages };
}

/** @param {import("./lib/stats.js").TmdbSummary} t */
function renderLanguages(t) {
  mount(
    "languages",
    barList(
      t.languages.slice(0, 10).map((l) => ({ label: l.name, value: l.count, ...(l.name === "Outros" ? { title: "idiomas com menos de 3 filmes, somados" } : {}) })),
      { labelWidth: 120 },
    ),
  );
}

/** Cobertura e veredictos de "O que você assiste" e "Suas notas". @param {Stats} s */
function renderSectionInfo(s) {
  const c = s.coverage;
  const a = state.pub ? agg() : null;
  if (c) {
    const tmdbBase =
      a && state.pubYear
        ? `Base em ${state.pubYear}: ${a.coverage.tmdb == null ? HIDDEN : fmtNum(a.coverage.tmdb)} de ${countText(a.films, "filme", "filmes")} com dados da TMDB · duração conhecida em ${a.coverage.runtime == null ? HIDDEN : fmtNum(a.coverage.runtime)}.`
        : `Base: ${fmtNum(c.tmdb_matched)} de ${plural(c.films, "filme", "filmes")} com dados da TMDB · duração conhecida em ${fmtNum(c.runtime_known)}.`;
    mount("tmdbInfo", html`<p class="coverage">${tmdbBase}${state.pub ? " Grupos com menos de 3 filmes vão para “Outros”." : ""}</p>${verdictList(s, ["tmdb"])}`);
    const rated = a && state.pubYear ? a.rated : c.rated;
    const films = a && state.pubYear ? a.films : c.films;
    mount(
      "notasInfo",
      html`<p class="coverage">Base${a && state.pubYear ? ` em ${state.pubYear}` : ""}: ${rated == null ? HIDDEN : fmtNum(rated)} de ${countText(films, "filme", "filmes")} com a sua nota.</p>${verdictList(s, ["notas"])}`,
    );
  }
}

/**
 * Intervalo de confianca em linha: faixa de `lo` a `hi`, ponto no valor, linha no zero (ou na referencia).
 * @param {{ value: number, lo: number, hi: number, min: number, max: number, ref?: number, label: string }} o
 */
function ciBar(o) {
  const pos = (/** @type {number} */ x) => `${(((Math.min(o.max, Math.max(o.min, x)) - o.min) / (o.max - o.min)) * 100).toFixed(1)}%`;
  return html`<span class="ci" role="img" aria-label="${o.label}"><span class="ci-ref" style="left:${pos(o.ref ?? 0)}"></span><span class="ci-range" style="left:${pos(o.lo)};right:calc(100% - ${pos(o.hi)})"></span><span class="ci-dot" style="left:${pos(o.value)}"></span></span>`;
}

/** "1950s" -> "anos 1950" @param {string} d */
const decadeName = (d) => `anos ${String(d).replace(/s$/, "")}`;

const pct = (/** @type {number} */ x) => `${fmtNum(Math.round(x * 100))}%`;

/** Padroes e vieses (metricas): popularidade, notas altas por ano, atraso de registro, duracao, terra incognita. @param {Stats} s */
function renderPatterns(s) {
  const m = s.metrics;
  setVisible("padroes", Boolean(m));
  if (!m) return;
  const c = s.coverage || {};

  const bias = m.popularity_bias;
  setVisible("biasPanel", Boolean(bias?.bands?.length));
  if (bias?.bands?.length) {
    const rows = bias.bands.map((b) =>
      b.n == null || b.diff == null || b.lo == null || b.hi == null
        ? html`<li class="ci-row"><span class="ci-label">${b.band}</span><span class="ci-value" title="${HIDDEN_TITLE}">${HIDDEN}</span></li>`
        : html`<li class="ci-row"><span class="ci-label">${b.band}<small>${plural(b.n, "filme", "filmes")}</small></span>${ciBar({ value: b.diff, lo: b.lo, hi: b.hi, min: -1.5, max: 1.5, label: `${b.band}: ${fmtSigned(b.diff, 2)}★, intervalo de 95% de ${fmtSigned(b.lo, 2)} a ${fmtSigned(b.hi, 2)}` })}<span class="ci-value">${fmtSigned(b.diff, 2)}★</span></li>`,
    );
    mount("bias", html`<ul class="ci-list">${rows}</ul><p class="plot-legend"><span>ponto: diferença média (você − TMDB) · faixa: intervalo de 95% · traço: zero</span></p>`);
    mount("biasSub", `Base: ${plural(bias.n, "filme", "filmes")} com a sua nota e pelo menos ${fmtNum(bias.min_votes)} votos na TMDB (de ${fmtNum(c.rated ?? 0)} avaliados).`);
  }

  const hr = m.high_ratings;
  const years = Object.entries(hr?.by_year || {}).filter(([, v]) => v && v.p != null);
  setVisible("highPanel", years.length > 0);
  if (years.length) {
    mount(
      "high",
      html`<ul class="ci-list">${years.map(
        ([y, v]) =>
          html`<li class="ci-row"><span class="ci-label">${y}<small>${plural(v.n, "filme", "filmes")}</small></span>${ciBar({ value: v.p, lo: v.lo, hi: v.hi, min: 0, max: 1, ref: hr.overall?.p ?? 0, label: `${y}: ${pct(v.p)} com ${fmtNum(hr.threshold, 0)}★ ou mais, intervalo de 95% de ${pct(v.lo)} a ${pct(v.hi)}` })}<span class="ci-value">${pct(v.p)}</span></li>`,
      )}</ul><p class="plot-legend"><span>faixa: intervalo de 95% (Wilson) · traço: média do histórico${hr.overall?.p != null ? ` (${pct(hr.overall.p)})` : ""}</span></p>`,
    );
    mount("highSub", `Filmes avaliados com ${fmtNum(hr.threshold, 0)}★ ou mais, por ano em que foram vistos. Anos com poucos filmes têm faixas largas: a diferença só conta quando as faixas não se sobrepõem.`);
  }

  const lag = m.logging_lag;
  setVisible("lagPanel", Boolean(lag?.n));
  if (lag?.n) {
    const labels = Object.keys(lag.classes);
    mount("lag", barList(seriesItems(Object.values(lag.classes), labels), { labelWidth: 150 }));
    mount("lagSub", `Base: ${plural(lag.n, "visualização", "visualizações")} do diário com data de registro. Mediana: ${plural(lag.median_days ?? 0, "dia", "dias")}.`);
  }

  const rc = m.runtime_classes;
  const rcTotal = Object.values(rc || {}).reduce((/** @type {number} */ a, b) => a + (b ?? 0), 0);
  setVisible("runtimeClassPanel", rcTotal > 0);
  if (rcTotal) {
    const values = state.pub && state.pubYear ? agg().runtime : Object.values(rc);
    mount("runtimeClasses", barList(seriesItems(values, Object.keys(rc)), { labelWidth: 120 }));
    mount("runtimeClassesSub", `Base: ${countText(state.pub && state.pubYear ? agg().coverage.runtime : (c.runtime_known ?? rcTotal), "filme", "filmes")} com duração conhecida${state.pubYear ? ` em ${state.pubYear}` : ""}.`);
  }

  const terra = m.terra_incognita;
  setVisible("terraPanel", Boolean(terra));
  if (terra) {
    mount(
      "terra",
      terra.missing.length
        ? html`<p class="big-number">${terra.missing.length}</p><p>${terra.missing.length === 1 ? "década sem nenhum filme" : "décadas sem nenhum filme"} entre os ${decadeName(terra.from)} e os ${decadeName(terra.to)}: ${terra.missing.map(decadeName).join(", ")}.</p>`
        : html`<p>Nenhuma década vazia entre os ${decadeName(terra.from)} e os ${decadeName(terra.to)}.</p>`,
    );
  }
  mount("padroesInfo", verdictList(s, ["padroes"]));
}

/** Redesenha tudo o que depende das datas. */
function renderTimeDependent() {
  const s = state.stats;
  if (!s || !state.bulk) return;
  const v = viewFor();
  const scope = state.pub ? (state.pubYear ? scopeOfAgg(agg()) : null) : state.films && isFiltered(state.filters) ? summarizeFilms(scopeFilms()) : null;
  renderHero(s, v, scope);
  renderDateNotice(s, state.bulk, state.includeBulk);
  renderInsights(s, v, scope);
  renderTime(s, v);
  renderRelease();
}

/** Generos (resumo da TMDB, historico inteiro); clicar liga o filtro de genero. @param {import("./lib/stats.js").TmdbSummary} t */
function renderGenres(t) {
  mount(
    "genres",
    barList(
      t.genres.slice(0, 10).map((g) => ({
        label: g.name,
        value: g.count,
        key: g.name,
        display: groupRating(g) ? `${fmtNum(g.count)} · ${groupRating(g)}` : fmtNum(g.count),
        title: groupRatingTitle(g),
      })),
      { labelWidth: 140, valueWidth: 128, ...filterOpts("genre") },
    ),
  );
}

/** @param {Stats} s */
function renderTmdb(s) {
  const t = s.tmdb;
  setVisible("tmdbEmpty", !t);
  setVisible("tmdbContent", Boolean(t));
  if (!t) {
    mount("tmdbMeta", "sem dados da TMDB");
    return;
  }
  mount("tmdbMeta", `${fmtNum(t.coverage.matched)} de ${fmtNum(t.coverage.total)} filmes encontrados na TMDB`);

  const rt = t.runtime;
  if (rt) {
    mount(
      "runtime",
      html`<div><h3 class="panel-title">Tempo de tela</h3><p class="panel-sub">em ${plural(rt.films, "filme", "filmes")} com duração conhecida</p></div>
        <div>
          <p class="big-number">${fmtNum(rt.total_hours)}h</p>
          <p style="margin-top:8px">≈ ${fmtNum(rt.total_days, 1)} dias inteiros de filme · média de ${fmtDuration(rt.avg_minutes)}</p>
        </div>
        <div class="facts">
          <div class="fact"><small>mais longo</small>${rt.longest.name} · ${fmtDuration(rt.longest.minutes)}</div>
          <div class="fact"><small>mais curto</small>${rt.shortest.name} · ${fmtDuration(rt.shortest.minutes)}</div>
        </div>`,
    );
  } else {
    setVisible("runtime", false);
  }

  renderGenres(t);

  renderPeople(t);
  renderLanguages(t);
  mount("countries", barList(t.countries.slice(0, 10).map((c) => ({ label: c.name, value: c.count })), { labelWidth: 150 }));
}

/**
 * Media de um grupo (genero, diretor, ator) para exibir: a bayesiana quando o stats.json
 * a tiver, senao a simples (stats antigos), com quantas notas entraram.
 * @param {import("./lib/stats.js").Ranked} item
 */
function groupRating(item) {
  const value = item.bayes_rating ?? item.avg_rating;
  if (value == null) return "";
  return item.rated != null ? `${fmtStars(value)} (${fmtNum(item.rated)})` : fmtStars(value);
}

/** Explica a media no tooltip, com a media simples preservada. @param {import("./lib/stats.js").Ranked} item */
function groupRatingTitle(item) {
  if (item.bayes_rating == null || item.avg_rating == null) return "";
  return `média ajustada ${fmtStars(item.bayes_rating)} com ${plural(item.rated ?? 0, "nota", "notas")} (média simples ${fmtStars(item.avg_rating)})`;
}

/** Quantos filmes ficaram fora da comparação por terem poucos votos na TMDB. @param {NonNullable<import("./lib/stats.js").TmdbSummary["rating_vs_tmdb"]>} vs */
function vsSkipped(vs) {
  if (!vs.skipped_low_votes) return "";
  return ` · ${fmtNum(vs.skipped_low_votes)} fora (menos de ${fmtNum(vs.min_votes ?? 50)} votos)`;
}

/** @param {import("./lib/stats.js").Ranked[]} people */
const rankList = (people) =>
  html`<ol class="rank">${people.slice(0, 10).map(
    (p, i) =>
      html`<li class="rank-item"><span class="rank-pos">${String(i + 1).padStart(2, "0")}</span><span class="rank-name" title="${p.name}">${p.name}</span><span class="rank-meta" title="${groupRatingTitle(p)}">${plural(p.count, "filme", "filmes")}${groupRating(p) ? ` · ${groupRating(p)}` : ""}</span></li>`,
  )}</ol>`;

/** Aviso de ranking por nota vazio (poucas notas por nome). */
const notEnoughRatings = () => html`<p class="panel-sub">Ainda não há notas suficientes: o ranking por avaliação pede pelo menos 2 filmes avaliados por nome.</p>`;

/**
 * Diretores e atores: mais vistos ou melhor avaliados (media bayesiana).
 * O seletor so aparece quando o stats.json traz o ranking por nota.
 * @param {import("./lib/stats.js").TmdbSummary} t
 */
function renderPeople(t) {
  for (const [key, byCount, byRating] of /** @type {const} */ ([
    ["directors", t.directors, t.best_directors],
    ["actors", t.actors, t.best_actors],
  ])) {
    const canRate = Array.isArray(byRating);
    const mode = canRate ? state.rankMode[key] : "count";
    mount(`${key}Mode`, canRate ? pills(RANK_MODES, mode, key === "directors" ? "Ordem dos diretores" : "Ordem dos atores") : "");
    const list = mode === "rating" ? byRating || [] : byCount;
    mount(key, list.length ? rankList(list) : mode === "rating" ? notEnoughRatings() : "");
  }
}

/** Remove imagens que falharam, deixando o titulo de reserva visivel. @param {string} id */
function handleBrokenImages(id) {
  document.getElementById(id)?.querySelectorAll("img").forEach((img) => {
    img.addEventListener("error", () => img.remove(), { once: true });
  });
}

/** @param {Stats} s */
function renderRatings(s) {
  const r = s.ratings;
  setVisible("ratingsEmpty", !r);
  setVisible("ratingsContent", Boolean(r));
  if (!r) return;

  const perYear = Object.entries(r.media_por_ano || {});
  if (perYear.length) {
    mount(
      "ratingYears",
      lineChart(
        perYear.map(([label, value]) => {
          const n = r.avaliacoes_por_ano?.[label];
          const count = n != null ? ` · ${plural(n, "nota", "notas")}` : "";
          return { label, value, display: fmtStars(value), title: `${label}: ${fmtStars(value)}${count}` };
        }),
        {
          label: "Nota média por ano",
          header: ["Ano", "Nota média"],
          min: 0,
          max: 5,
          area: false,
          height: 160,
        },
      ),
    );
    const [firstY, firstV] = perYear[0];
    const [lastY, lastV] = perYear[perYear.length - 1];
    const trend = lastV - firstV > 0.3 ? "Você ficou mais generoso" : lastV - firstV < -0.3 ? "Você ficou mais exigente" : "Suas notas andam estáveis";
    mount("ratingYearsSub", `${trend}: de ${fmtStars(firstV)} em ${firstY} para ${fmtStars(lastV)} em ${lastY}.`);
  }

  const vs = s.tmdb?.rating_vs_tmdb;
  setVisible("vsPanel", Boolean(vs));
  if (vs) {
    /** @param {import("./lib/stats.js").Comparison} f */
    const item = (f) =>
      html`<li class="vs-item">${f.poster ? html`<img class="thumb" src="${posterAt(f.poster, 92)}" srcset="${posterSrcset(f.poster, [92, 154])}" sizes="36px" width="36" height="54" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : html`<span class="thumb"></span>`}
        <div>${f.name}<small>${f.year} · você ${fmtStars(f.rating)} · tmdb ${fmtStars(f.tmdb)}</small></div>
        <span class="vs-diff ${f.diff > 0 ? "is-up" : "is-down"}">${fmtSigned(f.diff)}</span></li>`;
    const tone =
      vs.avg_diff > 0.15 ? "Você costuma dar notas acima do público." : vs.avg_diff < -0.15 ? "Você costuma ser mais exigente que o público." : "Suas notas andam perto da média do público.";
    mount(
      "vs",
      html`<div class="vs-head">
          <div><p class="vs-num">${fmtStars(vs.your_avg)}</p><p class="vs-cap">sua média</p></div>
          <div><p class="vs-num is-cool">${fmtStars(vs.tmdb_avg)}</p><p class="vs-cap">média da TMDB</p></div>
          <div><p class="vs-num">${fmtSigned(vs.avg_diff, 2)}</p><p class="vs-cap">${tone}<br>${plural(vs.compared, "filme comparado", "filmes comparados")}${vsSkipped(vs)}</p></div>
        </div>
        ${
          vs.more_generous.length || vs.harsher.length
            ? html`<div class="vs-cols">
          <div class="vs-col"><h4>você gostou bem mais</h4><ul class="vs-list">${vs.more_generous.map(item)}</ul></div>
          <div class="vs-col"><h4>você gostou bem menos</h4><ul class="vs-list">${vs.harsher.map(item)}</ul></div>
        </div>`
            : state.pub
              ? html`<p class="panel-sub">A lista filme a filme (sua nota e a do público) não é publicada.</p>`
              : ""
        }`,
    );
    handleBrokenImages("vs");
  }

  const favorites = r.nota_maxima || [];
  // no site publico a lista de 5 estrelas e opt-in: sem ela, o painel some
  setVisible("favoritesPanel", (!state.pub && !state.personal) || favorites.length > 0);
  const hasPosters = favorites.some((f) => f.poster);
  if (!hasPosters) mount("favoritesSub", "Filmes que receberam cinco estrelas.");
  const search = /** @type {HTMLInputElement | null} */ (document.getElementById("favoritesSearch"));
  const draw = () => {
    const q = (search?.value || "").trim().toLowerCase();
    const items = q ? favorites.filter((f) => f.name.toLowerCase().includes(q) || String(f.year).includes(q)) : favorites;
    mount("favoritesCount", `${fmtNum(items.length)} de ${fmtNum(favorites.length)}`);
    mount(
      "favorites",
      items.length
        ? html`<ul class="posters">${items.map(
            (f) => html`<li><figure class="poster">
              <div class="poster-frame"><span class="poster-fallback">${f.name}</span>${f.poster ? html`<img src="${f.poster}" srcset="${posterSrcset(f.poster)}" sizes="${POSTER_SIZES}" width="185" height="278" alt="Pôster de ${f.name}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ""}</div>
              <figcaption>${f.name}<span>${f.year}</span></figcaption>
            </figure></li>`,
          )}</ul>`
        : html`<p class="panel-sub">Nenhum filme corresponde a essa busca.</p>`,
    );
    handleBrokenImages("favorites");
  };
  search?.addEventListener("input", draw);
  draw();
}

/** Distribuicao das notas: dot plot por filme (filtravel) ou, sem dados por filme, as colunas de antes. @param {Stats} s */
function renderDistribution(s) {
  const r = s.ratings;
  if (!r) return;
  if (state.pub) {
    const a = agg();
    const labels = ["½", "1", "1½", "2", "2½", "3", "3½", "4", "4½", "5"];
    mount(
      "ratingDist",
      columns(
        a.ratings.map((n, i) => ({ label: labels[i], value: n ?? 0, title: n === null ? `★${labels[i]}: ${HIDDEN_TITLE}` : `★${labels[i]}: ${fmtNum(n)}` })),
        { height: 180, gap: 6, showValues: false },
      ),
    );
    const top = argmaxVisible(a.ratings);
    const hidden = a.ratings.some((n) => n === null) ? " Notas com menos de 3 filmes ficam omitidas (barra vazia)." : "";
    mount(
      "ratingDistSub",
      `${countText(a.rated, "filme avaliado", "filmes avaliados")}${state.pubYear ? ` em ${state.pubYear}` : ""}.${top !== null ? ` A nota mais dada é ★${labels[top]}.` : ""}${hidden}`,
    );
    return;
  }
  if (state.plots && state.films?.some((f) => f.rating !== null)) {
    const groups = state.plots.ratingGroups(scopeFilms("rating"));
    const total = [...groups.values()].reduce((sum, g) => sum + g.length, 0);
    mount("ratingDist", state.plots.dotPlot(groups, { width: panelWidth("ratingDist"), selected: state.filters.rating }));
    const top = [...groups.entries()].reduce((best, cur) => (cur[1].length > best[1].length ? cur : best));
    const scope = isFiltered(state.filters, "rating") ? " neste recorte" : "";
    mount(
      "ratingDistSub",
      total
        ? `${plural(total, "filme avaliado", "filmes avaliados")}${scope}, um ponto por filme. A nota mais dada é ★${fmtNum(top[0], top[0] % 1 ? 1 : 0)}.`
        : `Nenhum filme avaliado${scope}.`,
    );
    return;
  }
  const order = ["0.5", "1.0", "1.5", "2.0", "2.5", "3.0", "3.5", "4.0", "4.5", "5.0"];
  const labels = ["½", "1", "1½", "2", "2½", "3", "3½", "4", "4½", "5"];
  const dist = order.map((key, i) => ({ label: labels[i], value: r.distribuicao[key] || 0, title: `★${labels[i]}: ${fmtNum(r.distribuicao[key] || 0)}` }));
  mount("ratingDist", columns(dist, { height: 180, gap: 6, showValues: false }));
  const [mostGiven] = topEntry(r.distribuicao);
  mount("ratingDistSub", `${plural(r.total_avaliados, "avaliação", "avaliações")}. A nota mais dada é ★${fmtNum(Number(mostGiven), Number(mostGiven) % 1 ? 1 : 0)}.`);
}

/** Dispersao: sua nota x nota da TMDB, com a diagonal de referencia. */
function renderScatter() {
  const available = Boolean(state.films?.some((f) => f.rating !== null && f.tmdb !== null));
  setVisible("scatterPanel", available);
  if (!available || !state.plots) return;
  const { points, skipped } = state.plots.scatterData(scopeFilms());
  if (!points.length) {
    mount("scatterPlot", "");
    mount("scatterSub", "Nenhum filme com a sua nota e a da TMDB neste recorte.");
    return;
  }
  mount("scatterPlot", state.plots.scatterChart(points, { width: panelWidth("scatterPlot") }));
  const skippedText = skipped ? ` ${plural(skipped, "filme com menos de 50 votos na TMDB ficou", "filmes com menos de 50 votos na TMDB ficaram")} de fora.` : "";
  mount(
    "scatterSub",
    `${plural(points.length, "filme", "filmes")}. A linha tracejada é onde a sua nota seria igual à do público; abaixo dela, você gostou mais.${skippedText} Os pontos têm um leve desvio horizontal para não se sobrepor.`,
  );
}

/** Ano de lancamento x data em que cada filme foi assistido. */
function renderRelease() {
  setVisible("releasePanel", Boolean(state.films));
  if (!state.films || !state.plots) return;
  const films = scopeFilms();
  const chart = state.plots.releaseChart(films, { width: panelWidth("releasePlot") });
  if (!chart) {
    mount("releasePlot", "");
    mount("releaseSub", "Nenhuma visualização com ano de lançamento neste recorte.");
    return;
  }
  const hasRewatch = films.some((f) => f.rewatch);
  mount(
    "releasePlot",
    html`${chart}<p class="plot-legend"><span><i></i>${hasRewatch ? "primeira vez" : "visualização"}</span>${hasRewatch ? html`<span><i class="is-warm"></i>reassistido</span>` : ""}<span>linha tracejada: lançado no ano em que você viu</span></p>`,
  );
  mount("releaseSub", `${plural(films.length, "visualização", "visualizações")}, uma por ponto. Quanto mais abaixo da linha, mais antigo era o filme quando você o assistiu.`);
}

/** Avisa quais paineis nao seguem os filtros (resumos da TMDB e medias historicas). */
function renderScopeNotes() {
  if (state.pub) {
    const on = Boolean(state.pubYear);
    setVisible("tmdbScope", on);
    setVisible("ratingsScope", on);
    mount("tmdbScope", `Em ${state.pubYear}: gêneros, diretores e idiomas do ano. Tempo de tela, atores e países são do histórico completo.`);
    mount("ratingsScope", `A distribuição segue o ano escolhido; a média por ano e a comparação com o público são do histórico completo.`);
    return;
  }
  const filtered = Boolean(state.films) && isFiltered(state.filters);
  setVisible("tmdbScope", filtered);
  setVisible("ratingsScope", filtered);
  mount("tmdbScope", "Estes painéis resumem o histórico completo; os filtros não se aplicam a eles. Clicar em um gênero aqui filtra os demais gráficos.");
  mount("ratingsScope", state.personal ? "A distribuição segue os filtros. As médias anuais e os destaques usam o histórico completo." : "A distribuição e a dispersão seguem os filtros; a média por ano, a comparação com o público e a nota máxima mostram o histórico completo.");
}

/** Barra de filtros: pilulas de ano, filtros ativos como chips e contagem do recorte. */
function renderFilterBar() {
  if (state.pub && state.stats) {
    const years = publicYears(state.stats);
    setVisible("filters", years.length > 0);
    renderPeriod("filterYears", [{ value: "", label: "Todos" }, ...years.map((y) => ({ value: y, label: y }))], state.pubYear ?? "", "Ano do painel", "year");
    mount("filterChips", "");
    const a = agg();
    const unit = timeUnit(state.stats.date_source);
    // entradas (sessoes ou registros) e titulos unicos sao contas diferentes; um titulo omitido fica "—"
    mount("filterStatus", `${plural(a.viewings, unit.one, unit.many)} · ${countText(a.films, "título", "títulos")}${state.pubYear ? ` em ${state.pubYear}` : ""}`);
    setVisible("filterClear", Boolean(state.pubYear));
    setVisible("drillOpen", false);
    mount(
      "filtersHint",
      `Contagens públicas abaixo de 3 aparecem como “—” ou em “Outros”.`,
    );
    return;
  }
  setVisible("filters", Boolean(state.films));
  if (!state.films) return;
  const years = [...new Set(state.films.map((f) => f.wy))].sort();
  renderPeriod("filterYears", [{ value: "", label: "Todos" }, ...years.map((y) => ({ value: y, label: y }))], state.filters.year ?? "", "Ano do painel", "year");
  const chips = activeFilters(state.filters).filter((f) => f.key !== "year");
  mount(
    "filterChips",
    chips.map((f) => {
      const label = filterLabel(f.key, f.value);
      return html`<button type="button" class="chip" data-clear="${f.key}" aria-label="Remover filtro: ${label}">${label} ×</button>`;
    }),
  );
  const films = scopeFilms();
  const unique = uniqueFilms(films).length;
  const filtered = isFiltered(state.filters);
  const unit = timeUnit(state.stats?.date_source);
  mount(
    "filterStatus",
    films.length
      ? `${plural(films.length, unit.one, unit.many)} · ${plural(unique, "título", "títulos")}${filtered ? " no recorte" : ""}`
      : "Nenhum filme neste recorte",
  );
  setVisible("filterClear", filtered);
  const open = /** @type {HTMLButtonElement | null} */ (document.getElementById("drillOpen"));
  if (open) open.disabled = films.length === 0;
}

/** Mantem os filtros na URL (sem criar historico), para compartilhar ou recarregar. */
function syncUrl() {
  if (state.pub) {
    try {
      history.replaceState(null, "", `${location.pathname}${state.pubYear ? `?ano=${state.pubYear}` : ""}${location.hash}`);
    } catch {
      // idem abaixo
    }
    return;
  }
  if (!state.films) return;
  try {
    history.replaceState(null, "", `${location.pathname}${filtersToSearch(state.filters, state.includeBulk)}${location.hash}`);
  } catch {
    // paginas abertas fora de um servidor podem bloquear replaceState; os filtros seguem funcionando
  }
}

/** Redesenha tudo o que depende de filtros ou da escolha sobre importacao. */
function refresh() {
  const s = state.stats;
  if (!s || !state.bulk) return;
  state.drills.clear();
  syncUrl();
  renderFilterBar();
  renderTimeDependent();
  if (s.tmdb) {
    const t = tmdbView(s);
    renderGenres(t);
    if (state.pub) {
      renderPeople(t);
      renderLanguages(t);
    }
  }
  renderDistribution(s);
  renderScatter();
  renderScopeNotes();
  renderSectionInfo(s);
  renderPatterns(s);
  const jump = /** @type {HTMLSelectElement} */ (document.getElementById("jump"));
  jump.length = 1;
  for (const section of document.querySelectorAll("main > .section:not([hidden])")) {
    const label = section.querySelector("h2")?.textContent;
    if (label) jump.add(new Option(label, section.id));
  }
}

const MAX_DRILL = 500;

/**
 * Lista de visualizacoes por tras de um numero, em um dialogo.
 * @param {string} title @param {Film[]} films
 */
function openDrill(title, films) {
  const dialog = /** @type {HTMLDialogElement | null} */ (document.getElementById("drill"));
  if (!dialog) return;
  const unique = uniqueFilms(films).length;
  const dates = state.stats?.date_source === "diary" ? "" : " Datas de registro no Letterboxd.";
  mount("drillTitle", title);
  mount("drillSub", `${plural(films.length, "visualização", "visualizações")} · ${plural(unique, "filme", "filmes")}.${films.length > MAX_DRILL ? ` Mostrando as primeiras ${MAX_DRILL}.` : ""}${dates}`);
  mount(
    "drillList",
    films.slice(0, MAX_DRILL).map((f) => {
      const meta = [f.rating !== null ? fmtStars(f.rating) : "", f.rewatch ? "reassistido" : ""].filter(Boolean).join(" · ");
      return html`<li class="drill-item"><span class="drill-date">${fmtDate(f.iso)}</span><span class="drill-name">${f.name}${f.year ? html` <small>(${f.year})</small>` : ""}</span><span class="drill-meta">${meta}</span></li>`;
    }),
  );
  if (!dialog.open) dialog.showModal();
}

function renderError() {
  mount(
    "main",
    html`<div class="empty"><strong>Não foi possível carregar os dados.</strong><a href="index.html">Importe seu histórico na página inicial.</a></div>`,
  );
}

function bindEvents() {
  document.getElementById("jump")?.addEventListener("change", (event) => {
    const menu = /** @type {HTMLSelectElement} */ (event.target);
    if (menu.value) location.hash = menu.value;
    menu.value = "";
  });
  document.getElementById("filterYears")?.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const year = event.target.value || null;
    if (state.pub) state.pubYear = year;
    else state.filters.year = year;
    refresh();
  });
  document.getElementById("heatYears")?.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button[data-value]");
    if (!(button instanceof HTMLElement) || !button.dataset.value || !state.stats) return;
    state.heatYear = button.dataset.value;
    renderHeatmap(state.stats, state.pub ? viewFor() : timelineView(state.stats, { includeBulk: state.includeBulk, bulk: state.bulk || undefined }));
  });
  for (const key of /** @type {const} */ (["directors", "actors", "decades"])) {
    document.getElementById(`${key}Mode`)?.addEventListener("click", (event) => {
      const button = /** @type {HTMLElement} */ (event.target).closest("button[data-value]");
      if (!(button instanceof HTMLElement) || !state.stats) return;
      state.rankMode[key] = button.dataset.value === "rating" ? "rating" : "count";
      if (key === "decades") renderDecades(state.stats);
      else if (state.stats.tmdb) renderPeople(tmdbView(state.stats));
      /** @type {HTMLElement | null} */ (document.querySelector(`#${key}Mode button[data-value="${state.rankMode[key]}"]`))?.focus();
    });
  }
  document.getElementById("warnings")?.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("#bulkToggle");
    if (!button) return;
    state.includeBulk = !state.includeBulk;
    refresh();
    document.getElementById("bulkToggle")?.focus();
  });

  // filtros: qualquer elemento com data-filter liga/desliga o valor; o foco volta ao mesmo controle
  document.addEventListener("click", (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const control = target.closest("[data-filter]");
    const origin = control?.closest("#years") ? "#years " : "";
    if (control instanceof HTMLElement && state.pub && control.dataset.filter === "year") {
      const value = control.dataset.value || null;
      state.pubYear = value === state.pubYear ? null : value;
      refresh();
      /** @type {HTMLElement | null} */ (document.querySelector(`${origin}[data-filter="year"][data-value="${CSS.escape(control.dataset.value ?? "")}"]`))?.focus();
      return;
    }
    if (control instanceof HTMLElement && state.films) {
      const key = /** @type {FilterKey} */ (control.dataset.filter);
      const value = control.dataset.value ?? "";
      state.filters = toggleFilter(state.filters, key, value);
      refresh();
      /** @type {HTMLElement | null} */ (document.querySelector(`${origin}[data-filter="${key}"][data-value="${CSS.escape(value)}"]`))?.focus();
      return;
    }
    const chip = target.closest("[data-clear]");
    if (chip instanceof HTMLElement) {
      state.filters = { ...state.filters, [/** @type {FilterKey} */ (chip.dataset.clear)]: null };
      refresh();
      return;
    }
    const drill = target.closest("[data-drill]");
    if (drill instanceof HTMLElement) {
      const entry = state.drills.get(drill.dataset.drill ?? "");
      if (entry) openDrill(entry.title, entry.films);
      return;
    }
    const day = target.closest("[data-day]");
    if (day instanceof HTMLElement && state.films) {
      const iso = day.dataset.day ?? "";
      openDrill(fmtDate(iso), scopeFilms(null, true).filter((f) => f.iso === iso));
    }
  });
  document.getElementById("heatmap")?.addEventListener("keydown", (event) => {
    heatmapKeydown(event);
  });
  document.getElementById("filterClear")?.addEventListener("click", () => {
    state.pubYear = null;
    state.filters = emptyFilters();
    refresh();
    focusPeriod("filterYears");
  });
  document.getElementById("drillOpen")?.addEventListener("click", () => {
    const labels = activeFilters(state.filters).map((f) => filterLabel(f.key, f.value));
    openDrill(labels.length ? labels.join(" · ") : "Todos os filmes", scopeFilms());
  });
  const dialog = /** @type {HTMLDialogElement | null} */ (document.getElementById("drill"));
  document.getElementById("drillClose")?.addEventListener("click", () => dialog?.close());
  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close(); // clique no fundo escurecido
  });

  // os graficos SVG usam a largura real do painel: redesenha quando a tela muda de largura
  state.lastWidth = document.documentElement.clientWidth;
  let frame = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = document.documentElement.clientWidth;
      if (width === state.lastWidth || !state.stats) return;
      state.lastWidth = width;
      renderDistribution(state.stats);
      renderScatter();
      renderRelease();
    });
  });
}

async function main() {
  mount("brandLogo", logo());
  const personal = connectImport();
  state.personal = Boolean(personal);
  if (personal) {
    // O mapa e o enriquecimento do site pertencem à demonstração.
    document.getElementById("mapa")?.remove();
    document.getElementById("tmdb")?.remove();
  }
  const stats = personal || await loadStats();
  if (!stats) {
    renderError();
    return;
  }
  state.stats = stats;
  state.bulk = statsBulk(stats);
  if (isPublicStats(stats)) {
    state.pub = true;
    state.pubYear = yearFromSearch(location.search, publicYears(stats));
  } else if (stats.films?.length) {
    // Os gráficos por filme só são necessários quando há linhas individuais.
    state.plots = await import("./lib/plots.js");
    state.films = prepareFilms(stats.films, stats.film_meta);
    // filtros vindos da URL; o que nao existe nos dados e ignorado
    const parsed = parseFilters(location.search, state.films);
    state.filters = parsed.filters;
    state.includeBulk = parsed.includeBulk;
  }
  bindEvents();
  renderTmdb(stats);
  renderRatings(stats);
  refresh();
  // A dica dos gráficos só serve a ponteiro, foco ou toque: chega depois do primeiro desenho.
  const root = document.getElementById("main");
  if (root) import("./lib/tip.js").then(({ connectTips }) => connectTips(root));
  // A importação assíncrona dos gráficos do diário pode terminar depois que
  // o navegador já rolou até a âncora, ainda com os painéis vazios.
  if (state.films && ["#annual", "#tempo", "#notas", "#runtime"].includes(location.hash)) {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
}

main().finally(() => revealAll());
