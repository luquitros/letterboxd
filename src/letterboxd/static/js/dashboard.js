// @ts-check
// Dashboard: monta cada painel a partir do stats.json.

import { barList, checkIcon, columns, heatmapYear, lineChart, logo, pills, warnIcon } from "./lib/charts.js";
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
import { html, mount, setVisible } from "./lib/html.js";
import { countUp, revealAll } from "./lib/motion.js";
import { describeReasons } from "./lib/bulk.js";
import { loadStats, rewatchesOn, statsBulk, timelineView, yearEdges } from "./lib/stats.js";
import { daysInYear, rhythm } from "./lib/timeline.js";

/** @typedef {import("./lib/stats.js").Stats} Stats */
/** @typedef {ReturnType<typeof timelineView>} View */

// estado da pagina: os dias de importacao suspeita ficam fora por padrao
const state = {
  /** @type {Stats | null} */ stats: null,
  /** @type {import("./lib/bulk.js").BulkInfo | null} */ bulk: null,
  includeBulk: false,
  /** @type {string | null} */ heatYear: null,
  // rankings: "count" (mais vistos, padrao) ou "rating" (melhor avaliados, media bayesiana)
  /** @type {Record<"directors" | "actors" | "decades", "count" | "rating">} */
  rankMode: { directors: "count", actors: "count", decades: "count" },
};

const RANK_MODES = [
  { value: "count", label: "mais vistos" },
  { value: "rating", label: "melhor avaliados" },
];

/** "2023-07" -> "jul 2023" @param {string} ym */
const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Maior entrada de um objeto {chave: numero}. @param {Record<string, number>} obj */
function topEntry(obj) {
  return Object.entries(obj || {}).reduce((best, cur) => (cur[1] > best[1] ? cur : best), ["", 0]);
}

/** Totais por dia da semana (0 = domingo). @param {Record<string, number>} heatmap */
function weekdayTotals(heatmap) {
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const [iso, count] of Object.entries(heatmap)) totals[parseIsoDate(iso).getDay()] += count;
  return totals;
}

/** Serie mensal continua (meses sem filme = 0). @param {Record<string, number>} monthly */
function continuousMonths(monthly) {
  const keys = Object.keys(monthly).sort();
  if (!keys.length) return [];
  const [startY, startM] = keys[0].split("-").map(Number);
  const [endY, endM] = keys[keys.length - 1].split("-").map(Number);
  const series = [];
  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    series.push({ key, value: monthly[key] || 0 });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return series;
}

/** @param {Stats} s @param {View} v @param {boolean} animate */
function renderHero(s, v, animate) {
  const years = Object.keys(v.byYear);
  const [topMonth, topMonthCount] = topEntry(v.monthly);
  const motion = animate ? {} : { duration: 1 };
  if (years.length) {
    mount("heroEyebrow", `programa pessoal · ${years[0]} — ${years[years.length - 1]}`);
  }
  countUp(document.getElementById("heroTotal"), s.total, motion);
  countUp(document.getElementById("kpiYears"), v.activeYears, motion);
  countUp(document.getElementById("kpiAvg"), v.avgPerYear, motion);
  if (s.ratings) countUp(document.getElementById("kpiRating"), s.ratings.media_geral, { decimals: 1, prefix: "★ ", ...motion });
  if (topMonth) {
    mount("kpiMonthLabel", `mês recorde · ${monthLabel(topMonth)}`);
    countUp(document.getElementById("kpiMonth"), topMonthCount, motion);
  }

  const parts = [plural(v.activeYears, "ano de sessões", "anos de sessões")];
  if (s.ratings) parts.push(plural(s.ratings.total_avaliados, "nota dada", "notas dadas"));
  let lead = parts.join(", ");
  if (topMonth) {
    lead += ` e um recorde de ${plural(topMonthCount, "filme", "filmes")} em ${MONTHS_LONG[Number(topMonth.slice(5, 7)) - 1]} de ${topMonth.slice(0, 4)}`;
  }
  mount("heroLead", `${lead[0].toUpperCase()}${lead.slice(1)}. Cada painel abaixo responde a uma pergunta sobre o seu jeito de ver filmes.`);
  mount("updatedAt", `atualizado em ${fmtDate(s.gerado_em)}`);
  mount("footerDate", `gerado em ${fmtDate(s.gerado_em)} a partir do export do Letterboxd`);
}

/** Aviso sobre a origem das datas. @param {Stats} s */
function dateSourceNotice(s) {
  if (s.date_source === "diary") {
    const rewatches = s.rewatches ? ` · ${plural(s.rewatches, "reassistido", "reassistidos")}` : "";
    return html`<p class="notice notice--ok">${checkIcon()}<span>Datas reais vindas do <code>diary.csv</code>: ${plural(s.viewings ?? s.total, "visualização registrada", "visualizações registradas")}${rewatches}.</span></p>`;
  }
  return html`<p class="notice">${warnIcon()}<span>As datas vêm do <code>watched.csv</code>, que guarda o dia do <strong>registro</strong>, não o dia em que você viu o filme. Coloque o <code>diary.csv</code> do export em <code>data/</code> para usar as datas reais.</span></p>`;
}

/**
 * Aviso de importacao em massa, com o botao para incluir/excluir esses dias.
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
  return html`<div class="notice notice--bulk">${warnIcon()}<div>
      <p>${days} importação em massa: ${fmtDate(first.iso)} com ${fmtNum(first.count)} registros (${describeReasons(first.reasons)})${suspected.length > 1 ? `, entre outros` : ""}. ${status}${keptText}</p>
      <button type="button" class="btn" id="bulkToggle" aria-pressed="${String(include)}">${include ? "Excluir registros em massa" : "Incluir registros em massa"}</button>
    </div></div>`;
}

/** @param {Stats} s @param {import("./lib/bulk.js").BulkInfo} bulk @param {boolean} include */
function renderDateNotice(s, bulk, include) {
  mount("dateNotice", html`${dateSourceNotice(s)}${bulkNotice(bulk, include)}`);
  setVisible("dateNotice", true);
}

/** @param {{ value: string, label: string }[]} cards */
const insightCards = (cards) =>
  cards.map((c) => html`<div class="insight"><div class="insight-value">${c.value}</div><div class="insight-label">${c.label}</div></div>`);

/**
 * Cartoes de ritmo (sequencias, dias com 2+ filmes, maior pausa), no mesmo formato do Raio-x.
 * @param {ReturnType<typeof rhythm>} r
 */
function rhythmCards(r) {
  /** @type {{ value: string, label: string }[]} */
  const cards = [];
  if (r.dayStreak) cards.push({ value: plural(r.dayStreak.length, "dia", "dias"), label: "maior sequência de dias seguidos" });
  if (r.weekStreak) cards.push({ value: plural(r.weekStreak.length, "semana", "semanas"), label: "maior sequência de semanas com filme" });
  cards.push({ value: fmtNum(r.multiFilmDays), label: "dias com dois ou mais filmes" });
  if (r.gap && r.gap.days > 0) {
    cards.push({ value: plural(r.gap.days, "dia", "dias"), label: `maior pausa, entre ${fmtDate(r.gap.from)} e ${fmtDate(r.gap.to)}` });
  }
  return cards;
}

/** @param {Stats} s @param {View} v */
function renderInsights(s, v) {
  /** @type {{ value: string, label: string }[]} */
  const cards = [];
  const heatmap = v.heatmap;
  const r = rhythm(heatmap);
  if (r.activeDays) {
    cards.push({ value: fmtNum(r.activeDays), label: "dias com pelo menos um filme" });
    cards.push(...rhythmCards(r));
    const wd = weekdayTotals(heatmap);
    cards.push({ value: WEEKDAYS_PLURAL[wd.indexOf(Math.max(...wd))], label: "seu dia da semana mais cinéfilo" });
  }
  const decades = Object.entries(s.by_decade || {});
  if (decades.length) {
    const total = decades.reduce((sum, [, c]) => sum + c, 0);
    const [decade, count] = topEntry(s.by_decade);
    cards.push({ value: decade, label: `década dominante (${Math.round((count / total) * 100)}% dos filmes)` });
  }
  const rewatches = rewatchesOn(s, heatmap) ?? (s.date_source === "diary" ? s.rewatches : null);
  if (rewatches) cards.push({ value: fmtNum(rewatches), label: "reassistidos no diário" });
  const t = s.tmdb;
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
  const series = continuousMonths(v.monthly);
  mount(
    "timeline",
    lineChart(
      series.map((p) => ({ label: monthLabel(p.key), value: p.value, title: `${monthLabel(p.key)}: ${plural(p.value, "filme", "filmes")}` })),
      { label: "Filmes por mês ao longo do histórico", height: 170 },
    ),
  );

  renderHeatmap(s, v);

  const heatmap = v.heatmap;
  const byYear = Object.entries(v.byYear);
  mount("years", columns(byYear.map(([label, value]) => ({ label, value }))));
  const [bestYear, bestCount] = topEntry(v.byYear);
  const viewings = byYear.reduce((sum, [, c]) => sum + c, 0);
  if (bestYear && viewings) {
    const share = Math.round((bestCount / viewings) * 100);
    mount("yearsSub", share >= 50 ? `${bestYear} sozinho tem ${share}% do histórico.` : `${bestYear} foi o ano mais intenso, com ${plural(bestCount, "filme", "filmes")}.`);
  }

  const wd = weekdayTotals(heatmap);
  const order = [1, 2, 3, 4, 5, 6, 0];
  mount("weekdays", barList(order.map((i) => ({ label: WEEKDAYS[i], value: wd[i] })), { mono: true }));
  if (wd.some(Boolean)) mount("weekdaysSub", `${WEEKDAYS_PLURAL[wd.indexOf(Math.max(...wd))]} lideram.`);

  const months = new Array(12).fill(0);
  for (const [ym, count] of Object.entries(v.monthly)) months[Number(ym.slice(5, 7)) - 1] += count;
  mount("months", barList(months.map((value, i) => ({ label: MONTHS[i], value })), { mono: true }));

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
        ? barList(best.map((d) => ({ label: d.name, value: d.bayes_rating ?? 0, display: groupRating(d), title: groupRatingTitle(d) })), {
            mono: true,
            labelWidth: 52,
            valueWidth: 88,
          })
        : notEnoughRatings(),
    );
    if (best.length) mount("decadesSub", `Pela nota ajustada dos filmes avaliados. Os ${best[0].name} lideram.`);
    return;
  }
  const decades = Object.entries(s.by_decade || {}).reverse();
  mount("decades", barList(decades.map(([label, value]) => ({ label, value })), { mono: true, labelWidth: 52 }));
  const [decade] = topEntry(s.by_decade);
  if (decade) mount("decadesSub", `Pelo ano de lançamento. Os ${decade} dominam.`);
}

/**
 * Heatmap do ano escolhido. Usa os dados brutos para mostrar os dias suspeitos
 * (hachurados), mas so conta os demais quando eles estao excluidos.
 * @param {Stats} s @param {View} v
 */
function renderHeatmap(s, v) {
  const raw = s.heatmap || {};
  const heatYears = [...new Set(Object.keys(raw).map((d) => d.slice(0, 4)))].sort();
  if (!heatYears.length) return;
  if (!state.heatYear || !heatYears.includes(state.heatYear)) {
    // abre no ano mais recente com pelo menos 10 filmes (um ano recem-comecado fica quase vazio)
    const yearTotal = (/** @type {string} */ y) =>
      Object.entries(v.heatmap).reduce((sum, [d, c]) => (d.startsWith(y) ? sum + c : sum), 0);
    state.heatYear = [...heatYears].reverse().find((y) => yearTotal(y) >= 10) || heatYears[heatYears.length - 1];
  }
  const selected = state.heatYear;
  const suspected = state.bulk?.suspected || new Set();
  mount("heatYears", pills(heatYears.map((y) => ({ value: y, label: y })), selected, "Ano do heatmap"));
  mount("heatmap", heatmapYear(raw, Number(selected), { bulk: suspected, includeBulk: state.includeBulk }));

  const days = Object.entries(v.heatmap).filter(([d]) => d.startsWith(selected));
  const films = days.reduce((sum, [, c]) => sum + c, 0);
  const bulkDays = Object.entries(raw).filter(([d]) => d.startsWith(selected) && suspected.has(d));
  const bulkRecords = bulkDays.reduce((sum, [, c]) => sum + c, 0);
  let sub = `${selected}: ${plural(films, "filme", "filmes")} em ${plural(days.length, "dia", "dias")}.`;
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
  /** @type {{ value: string, label: string }[]} */
  const cards = [];
  // sem diario, a data e a do registro no Letterboxd: e o primeiro registro, nao o primeiro filme visto
  const what = s.date_source === "diary" ? "filme" : "registro";
  const edges = yearEdges(s, year, state.includeBulk);
  /** @param {import("./lib/stats.js").DatedFilm} f */
  const when = (f) => `${fmtDate(f.iso)}${f.same_day ? ` (+${plural(f.same_day, "outro", "outros")} no dia)` : ""}`;
  if (edges) {
    cards.push({ value: edges.first.name, label: `primeiro ${what} de ${year}, em ${when(edges.first)}` });
    cards.push({ value: edges.last.name, label: `último ${what} de ${year}, em ${when(edges.last)}` });
  }
  const r = rhythm(yearDays);
  if (r.activeDays) cards.push(...rhythmCards(r));
  const rewatches = rewatchesOn(s, yearDays);
  if (rewatches !== null) cards.push({ value: fmtNum(rewatches), label: `reassistidos em ${year}` });
  mount("heatFacts", insightCards(cards));
  setVisible("heatFacts", cards.length > 0);
}

/** Redesenha tudo o que depende das datas. @param {boolean} animate */
function renderTimeDependent(animate) {
  const s = state.stats;
  if (!s || !state.bulk) return;
  const v = timelineView(s, { includeBulk: state.includeBulk, bulk: state.bulk });
  renderHero(s, v, animate);
  renderDateNotice(s, state.bulk, state.includeBulk);
  renderInsights(s, v);
  renderTime(s, v);
}

/** @param {Stats} s */
function renderTmdb(s) {
  const t = s.tmdb;
  setVisible("tmdbEmpty", !t);
  setVisible("tmdbContent", Boolean(t));
  if (!t) {
    mount("tmdbMeta", "dados da TMDB ainda não baixados");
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

  mount(
    "genres",
    barList(
      t.genres.slice(0, 10).map((g) => ({
        label: g.name,
        value: g.count,
        display: groupRating(g) ? `${fmtNum(g.count)} · ${groupRating(g)}` : fmtNum(g.count),
        title: groupRatingTitle(g),
      })),
      { labelWidth: 140, valueWidth: 128 },
    ),
  );

  renderPeople(t);
  mount("languages", barList(t.languages.slice(0, 10).map((l) => ({ label: l.name, value: l.count })), { labelWidth: 120 }));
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

  const order = ["0.5", "1.0", "1.5", "2.0", "2.5", "3.0", "3.5", "4.0", "4.5", "5.0"];
  const labels = ["½", "1", "1½", "2", "2½", "3", "3½", "4", "4½", "5"];
  const dist = order.map((key, i) => ({ label: labels[i], value: r.distribuicao[key] || 0, title: `★${labels[i]}: ${fmtNum(r.distribuicao[key] || 0)}` }));
  mount("ratingDist", columns(dist, { height: 180, gap: 6, showValues: false }));
  const [mostGiven] = topEntry(r.distribuicao);
  mount("ratingDistSub", `${plural(r.total_avaliados, "avaliação", "avaliações")}. A nota mais dada é ★${fmtNum(Number(mostGiven), Number(mostGiven) % 1 ? 1 : 0)}.`);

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
      html`<li class="vs-item">${f.poster ? html`<img class="thumb" src="${f.poster}" alt="" loading="lazy">` : html`<span class="thumb"></span>`}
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
        <div class="vs-cols">
          <div class="vs-col"><h4>você gostou bem mais</h4><ul class="vs-list">${vs.more_generous.map(item)}</ul></div>
          <div class="vs-col"><h4>você gostou bem menos</h4><ul class="vs-list">${vs.harsher.map(item)}</ul></div>
        </div>`,
    );
    handleBrokenImages("vs");
  }

  const favorites = r.nota_maxima || [];
  const hasPosters = favorites.some((f) => f.poster);
  if (!hasPosters) mount("favoritesSub", "Os pôsteres aparecem depois de rodar o letterboxd com a chave da TMDB.");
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
              <div class="poster-frame"><span class="poster-fallback">${f.name}</span>${f.poster ? html`<img src="${f.poster}" alt="Pôster de ${f.name}" loading="lazy">` : ""}</div>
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

function renderError() {
  mount("updatedAt", "dados não encontrados");
  mount(
    "main",
    html`<div class="empty"><strong>Não foi possível carregar os dados.</strong>Rode <code>letterboxd</code> para gerar o <code>stats.json</code> e as páginas.</div>`,
  );
}

function bindEvents() {
  document.getElementById("heatYears")?.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("button[data-value]");
    if (!(button instanceof HTMLElement) || !button.dataset.value || !state.stats) return;
    state.heatYear = button.dataset.value;
    renderHeatmap(state.stats, timelineView(state.stats, { includeBulk: state.includeBulk, bulk: state.bulk || undefined }));
  });
  for (const key of /** @type {const} */ (["directors", "actors", "decades"])) {
    document.getElementById(`${key}Mode`)?.addEventListener("click", (event) => {
      const button = /** @type {HTMLElement} */ (event.target).closest("button[data-value]");
      if (!(button instanceof HTMLElement) || !state.stats) return;
      state.rankMode[key] = button.dataset.value === "rating" ? "rating" : "count";
      if (key === "decades") renderDecades(state.stats);
      else if (state.stats.tmdb) renderPeople(state.stats.tmdb);
      /** @type {HTMLElement | null} */ (document.querySelector(`#${key}Mode button[data-value="${state.rankMode[key]}"]`))?.focus();
    });
  }
  document.getElementById("dateNotice")?.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest("#bulkToggle");
    if (!button) return;
    state.includeBulk = !state.includeBulk;
    renderTimeDependent(false);
    document.getElementById("bulkToggle")?.focus();
  });
}

async function main() {
  mount("brandLogo", logo());
  const stats = await loadStats();
  if (!stats) {
    renderError();
    revealAll();
    return;
  }
  state.stats = stats;
  state.bulk = statsBulk(stats);
  bindEvents();
  renderTimeDependent(true);
  renderTmdb(stats);
  renderRatings(stats);
  revealAll();
}

main();
