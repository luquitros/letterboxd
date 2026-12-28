// @ts-check
// Monta os slides do Wrapped a partir do resumo e das visualizacoes do periodo.
//
// Logica pura: nenhum DOM, nenhum canvas. Os dois renderizadores (HTML e imagem) leem
// o mesmo vocabulario de blocos, entao o que a pessoa ve na tela e o que sai no PNG.
//
// Um slide so entra quando o dado existe. Sem o cache da TMDB nao ha duracao, diretor
// nem idioma: esses slides simplesmente nao aparecem, nada e estimado.

import { fmtDate, fmtDuration, fmtNum, fmtSigned, fmtStars, MONTHS, MONTHS_LONG, plural, WEEKDAYS, WEEKDAYS_PLURAL } from "../lib/format.js";
import { uniqueFilms } from "../lib/filters.js";
import { timeUnit } from "../lib/stats.js";
import { dayNumber } from "../lib/timeline.js";
import { archetypes, chosen } from "./archetype.js";
import { filmsIn, yearTotals } from "./model.js";

/** @typedef {import("../lib/filters.js").Film} Film */
/** @typedef {import("./model.js").Source} Source */
/** @typedef {import("./model.js").Summary} Summary */

/**
 * @typedef {{ type: "big", value: string, unit?: string }} BigBlock
 * @typedef {{ type: "lead", text: string }} LeadBlock
 * @typedef {{ type: "note", text: string }} NoteBlock
 * @typedef {{ type: "film", name: string, year: string, meta?: string }} FilmBlock
 * @typedef {{ type: "items", items: { label: string, value: string, meta?: string }[] }} ItemsBlock
 * @typedef {{ type: "bars", items: { label: string, value: string, share: number, on?: boolean }[] }} BarsBlock
 * @typedef {{ type: "columns", items: BarsBlock["items"] }} ColumnsBlock
 * @typedef {{ type: "grid", items: { label: string, value: string }[] }} GridBlock
 * @typedef {BigBlock | LeadBlock | NoteBlock | FilmBlock | ItemsBlock | BarsBlock | ColumnsBlock | GridBlock} Block
 *
 * @typedef {{ id: string, kicker: string, title: string, blocks: Block[] }} Slide
 */

/** Cobertura minima de duracao para somar horas sem enganar. */
export const MIN_RUNTIME_COVERAGE = 0.6;

/** @param {number[]} values */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Maiores contagens de um mapa, da maior para a menor. @param {Record<string, number>} counts @param {number} [limit] */
function top(counts, limit = 5) {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, limit)
    .map(([label, value]) => ({ label, value }));
}

/** @param {Film[]} films @param {(film: Film) => string[]} pick */
function countBy(films, pick) {
  /** @type {Record<string, number>} */
  const counts = {};
  for (const film of films) for (const key of pick(film)) counts[key] = (counts[key] || 0) + 1;
  return counts;
}

/** "3 filmes" ou "1 filme". @param {number} n */
const films_ = (n) => plural(n, "filme", "filmes");

/** Percentual inteiro ("38%"). @param {number} share */
const pct = (share) => `${Math.round(share * 100)}%`;

/* ---------------------------------------------------------------- slides */

/** @param {Summary} s */
function abertura(s) {
  const unit = timeUnit(s.dateSource);
  const count = s.kind === "all" ? films_(s.films) : plural(s.films, unit.one, unit.many);
  /** @type {Block[]} */
  const blocks = [
    { type: "big", value: s.title },
    { type: "lead", text: `${count} em ${plural(s.activeDays, "dia", "dias")} de ${unit.one}.` },
  ];
  if (s.dateSource === "watched") {
    blocks.push({ type: "note", text: "Datas do watched.csv: é o dia em que o filme entrou na sua lista." });
  }
  if (s.bulk.days) {
    const d = s.bulk.days;
    blocks.push({
      type: "note",
      text: s.bulk.included
        ? `Inclui ${plural(s.bulk.records, "registro", "registros")} de importação em massa, de ${plural(d, "dia", "dias")}.`
        : `${plural(d, "dia", "dias")} de importação em massa ${d === 1 ? "ficou" : "ficaram"} de fora das contas de tempo.`,
    });
  }
  return { id: "abertura", kicker: "ABERTURA", title: s.kind === "all" ? "Seu tempo no cinema" : "Seu ano no cinema", blocks };
}

/** @param {Summary} s */
function total(s) {
  const unit = timeUnit(s.dateSource);
  const label = s.kind === "all" ? (s.films === 1 ? "filme" : "filmes") : (s.films === 1 ? unit.one : unit.many);
  /** @type {Block[]} */
  const blocks = [{ type: "big", value: fmtNum(s.films), unit: label }];
  if (s.share !== null) {
    blocks.push({ type: "lead", text: `${pct(s.share)} de tudo que você já registrou aconteceu aqui.` });
  } else if (s.activeYears > 1) {
    blocks.push({ type: "lead", text: `Ao longo de ${plural(s.activeYears, "ano", "anos")} de registros.` });
  }
  if (s.peak) {
    blocks.push({
      type: "lead",
      text:
        s.kind === "all"
          ? `${s.peak.long} foi o seu ano mais cheio, com ${plural(s.peak.value, unit.one, unit.many)}.`
          : `${s.peak.long} foi o mês mais cheio, com ${plural(s.peak.value, unit.one, unit.many)}.`,
    });
  }
  if (s.rewatches) blocks.push({ type: "note", text: s.rewatches === 1 ? "1 filme foi revisita." : `${films_(s.rewatches)} foram revisitas.` });
  return { id: "total", kicker: "CONTAGEM", title: s.kind === "all" ? "Filmes assistidos" : unit.Many + " no ano", blocks };
}

/** @param {Film[]} films */
function horas(films) {
  const timed = films.filter((f) => f.runtime !== null);
  if (!films.length || timed.length / films.length < MIN_RUNTIME_COVERAGE) return null;
  const minutes = timed.reduce((sum, f) => sum + /** @type {number} */ (f.runtime), 0);
  const hours = Math.round(minutes / 60);
  const days = Math.floor(minutes / 1440);
  /** @type {Block[]} */
  const blocks = [
    { type: "big", value: fmtNum(hours), unit: hours === 1 ? "hora" : "horas" },
    {
      type: "lead",
      text: days
        ? `${plural(days, "dia inteiro", "dias inteiros")} na sala escura, sem pausa para dormir.`
        : "Tempo somado das sessões do período.",
    },
    { type: "lead", text: `Sessão média de ${fmtDuration(Math.round(minutes / timed.length))}.` },
  ];
  if (timed.length < films.length) {
    blocks.push({
      type: "note",
      text: `Somadas ${timed.length} das ${films.length} sessões: só essas têm duração no cache da TMDB.`,
    });
  }
  return { id: "horas", kicker: "DURAÇÃO", title: "Horas dedicadas", blocks };
}

/** A altura é relativa ao máximo. Empates recebem o mesmo destaque.
 * @param {string[]} labels @param {number[]} values @returns {ColumnsBlock} */
function columns(labels, values) {
  const max = Math.max(...values);
  return {
    type: "columns",
    items: labels.map((label, i) => ({ label, value: fmtNum(values[i]), share: values[i] / max, on: values[i] === max })),
  };
}

/** Dez visualizações datadas no diário ou no watched, no ano ou no histórico. filmsIn já aplica
 * includeBulk e exclui a demonstração pública, como nos demais slides abaixo.
 * @param {Film[]} films @param {Summary} s @returns {Slide | null} */
function semana(films, s) {
  if (films.length < 10) return null;
  const days = [1, 2, 3, 4, 5, 6, 0];
  const counts = countBy(films, (f) => [String(f.weekday)]);
  const values = days.map((day) => counts[day] || 0);
  const max = Math.max(...values);
  const winners = days.filter((d) => counts[d] === max);
  const day = winners[0];
  const unit = timeUnit(s.dateSource);
  const base = s.dateSource === "diary" ? "das suas" : "dos seus";
  const when = day === 0 || day === 6 ? "aos" : "às";
  const text = winners.length === 1
    ? `${pct(max / films.length)} ${base} ${unit.many} foram ${when} ${WEEKDAYS_PLURAL[day]}.`
    : `${plural(max, unit.one, unit.many)} em cada dia da semana em destaque.`;
  return {
    id: "semana", kicker: "RITMO", title: "Seu dia de cinema",
    blocks: [
      columns(days.map((d) => WEEKDAYS[d]), values),
      { type: "lead", text },
    ],
  };
}

/** Só um ano com três meses ativos após o filtro de importações. O mínimo
 * mede variedade de meses, tanto no diário quanto nos registros do watched.
 * @param {Film[]} films @param {Summary} s @returns {Slide | null} */
function meses(films, s) {
  if (s.kind === "all") return null;
  const counts = countBy(films, (f) => [String(f.month)]);
  if (Object.keys(counts).length < 3) return null;
  const values = MONTHS.map((_, i) => counts[i + 1] || 0);
  const high = Math.max(...values);
  const low = Math.min(...values);
  const unit = timeUnit(s.dateSource);
  const text = high === low
    ? `${plural(high, unit.one, unit.many)} em cada mês do ano.`
    : `${plural(high, unit.one, unit.many)} em ${MONTHS_LONG[values.indexOf(high)]} e ${fmtNum(low)} em ${MONTHS_LONG[values.indexOf(low)]}.`;
  return { id: "meses", kicker: "CALENDÁRIO", title: "Mês a mês", blocks: [columns(MONTHS, values), { type: "lead", text }] };
}

/** Dez títulos com nota no diário ou watched, sem repetir a nota nas revisitas.
 * No histórico ou com importação excluída no ano anterior, omite a comparação
 * pois ratingByYear não permite descontar dias. Sem linhas não há distribuição.
 * @param {Source} source @param {Film[]} films @param {Summary} s @returns {Slide | null} */
function regua(source, films, s) {
  const unique = uniqueFilms(films);
  const rated = unique.filter((f) => f.rating !== null);
  if (rated.length < 10 || s.avgRating === null) return null;
  const counts = countBy(rated, (f) => [String(f.rating)]);
  const stars = Array.from({ length: 10 }, (_, i) => (i + 1) / 2);
  const labels = stars.map((n) => Number.isInteger(n) ? String(n) : (n < 1 ? "½" : Math.floor(n) + "½"));
  const previous = String(Number(s.title) - 1);
  const avg = source.ratingByYear[previous];
  const excluded = !s.bulk.included && [...source.bulk.suspected].some((d) => d.startsWith(previous + "-"));
  let text = `${fmtStars(s.avgRating)} foi sua média.`;
  if (s.kind === "year" && avg != null && !excluded) {
    const delta = Math.round((s.avgRating - avg) * 100) / 100;
    text += delta ? ` ${fmtSigned(delta, 2)} em relação a ${previous}.` : ` A mesma de ${previous}.`;
  }
  /** @type {Block[]} */
  const blocks = [columns(labels, stars.map((n) => counts[n] || 0)), { type: "lead", text }];
  if (rated.length < unique.length) blocks.push({ type: "note", text: `Você deu nota a ${fmtNum(rated.length)} dos ${films_(unique.length)}.` });
  return { id: "regua", kicker: "ESTRELAS", title: "Sua régua", blocks };
}

/** Só no diário detalhado, no ano ou no histórico após o filtro de importações.
 * Dois títulos já permitem comparar retornos, mesmo com só uma sessão marcada.
 * @param {Film[]} films @param {Summary} s @returns {Slide | null} */
function revisitas(films, s) {
  if (s.dateSource !== "diary") return null;
  const counts = countBy(films, (f) => [f.key]);
  const marked = new Set(films.filter((f) => f.rewatch).map((f) => f.key));
  const repeated = uniqueFilms(films).filter((f) => counts[f.key] >= 2 || marked.has(f.key));
  if (repeated.length < 2) return null;
  repeated.sort((a, b) => counts[b.key] - counts[a.key]);
  const items = repeated.slice(0, 4).map((f) => ({
    label: plural(counts[f.key], "sessão", "sessões"), value: f.name, meta: f.year,
  }));
  return {
    id: "revisitas", kicker: "REVISITAS", title: "De volta",
    blocks: [{ type: "items", items }, { type: "note", text: "Sessões no período, incluindo as que você marcou como revisita no diário." }],
  };
}

/** @param {Film[]} films */
function destaque(films) {
  const rated = uniqueFilms(films).filter((f) => f.rating !== null);
  if (!rated.length) return null;
  const best = Math.max(...rated.map((f) => /** @type {number} */ (f.rating)));
  const winners = rated.filter((f) => f.rating === best);
  // entre os empatados, o que mais se afasta da media publica para cima (a escolha mais sua);
  // sem nota da TMDB a distancia e zero, entao vale a ordem cronologica
  const gap = (/** @type {Film} */ f) => (f.tmdb === null ? 0 : /** @type {number} */ (f.rating) - f.tmdb);
  const pick = [...winners].sort((a, b) => gap(b) - gap(a))[0];
  /** @type {Block[]} */
  const blocks = [
    { type: "film", name: pick.name, year: pick.year, meta: fmtStars(best) },
    {
      type: "lead",
      text:
        winners.length > 1
          ? `Dividiu a sua nota mais alta com outros ${films_(winners.length - 1)}.`
          : "A sua nota mais alta do período, sozinha no topo.",
    },
  ];
  const rest = winners.filter((f) => f !== pick);
  const others = rest.slice(0, 4);
  if (others.length) {
    // o nome do filme e o que importa; o ano fica na etiqueta
    blocks.push({ type: "items", items: others.map((f) => ({ label: f.year || "sem ano", value: f.name })) });
    if (rest.length > others.length) {
      blocks.push({ type: "lead", text: `E outros ${films_(rest.length - others.length)} com a mesma nota.` });
    }
  }
  blocks.push({ type: "note", text: `${rated.length} de ${uniqueFilms(films).length} filmes do período têm nota sua.` });
  return { id: "destaque", kicker: "DESTAQUE", title: "O mais bem avaliado", blocks };
}

/** @param {Film[]} films */
function autoria(films) {
  const unique = uniqueFilms(films);
  const directors = top(countBy(unique, (f) => f.directors), 1);
  const genres = top(countBy(unique, (f) => f.genres), 5);
  if (!directors.length && !genres.length) return null;

  /** @type {Block[]} */
  const blocks = [];
  /** @type {ItemsBlock["items"]} */
  const headline = [];
  if (directors.length) headline.push({ label: "Diretor", value: directors[0].label, meta: films_(directors[0].value) });
  if (genres.length) headline.push({ label: "Gênero", value: genres[0].label, meta: films_(genres[0].value) });
  blocks.push({ type: "items", items: headline });
  if (genres.length > 1) {
    const max = genres[0].value;
    blocks.push({
      type: "bars",
      items: genres.map((g, i) => ({ label: g.label, value: fmtNum(g.value), share: g.value / max, on: i === 0 })),
    });
  }
  if (!directors.length) {
    blocks.push({ type: "note", text: "Sem diretores: o cache da TMDB não cobriu os filmes do período." });
  }
  const title = directors.length && genres.length ? "Diretor e gênero" : directors.length ? "Diretor de destaque" : "Gênero de destaque";
  return { id: "autoria", kicker: "ASSINATURA", title, blocks };
}

/** @param {Film[]} films */
function idade(films) {
  const unique = uniqueFilms(films);
  const years = unique.flatMap((f) => {
    const y = Number(f.year);
    return Number.isInteger(y) && y >= 1870 && y <= 2100 ? [y] : [];
  });
  if (years.length < 5) return null;
  const firstYear = Math.min(...years);
  const lastYear = Math.max(...years);
  const oldest = unique.find((f) => Number(f.year) === firstYear);
  const newest = unique.find((f) => Number(f.year) === lastYear);
  /** @type {Block[]} */
  const blocks = [
    { type: "big", value: String(median(years)) },
    { type: "lead", text: "O ano de lançamento que divide a sua lista ao meio." },
  ];
  /** @type {ItemsBlock["items"]} */
  const edges = [];
  if (oldest) edges.push({ label: "Mais antigo", value: oldest.name, meta: oldest.year });
  if (newest && newest !== oldest) edges.push({ label: "Mais recente", value: newest.name, meta: newest.year });
  if (edges.length) blocks.push({ type: "items", items: edges });
  const recent = unique.filter((f) => {
    const age = Number(f.wy) - Number(f.year);
    return Number(f.year) >= 1870 && (age === 0 || age === 1);
  });
  blocks.push({ type: "lead", text: `${pct(recent.length / years.length)} dos filmes saíram no ano do seu registro ou no anterior.` });
  if (years.length < unique.length) {
    blocks.push({ type: "note", text: `Ano de lançamento disponível para ${fmtNum(years.length)} dos ${films_(unique.length)}.` });
  }
  return { id: "idade", kicker: "ACERVO", title: "Idade cinéfila", blocks };
}

/** @param {Film[]} films @param {string} year */
function arquetipo(films, year) {
  const result = archetypes(films, year);
  const pick = chosen(result);
  /** @type {Block[]} */
  const blocks = [
    { type: "big", value: pick.title },
    { type: "lead", text: pick.blurb },
  ];
  if (result.winner) {
    blocks.push({
      type: "lead",
      text: `${pct(pick.share)} dos seus filmes eram ${pick.rule} — ${pick.hits} de ${pick.sampled}.`,
    });
  } else {
    blocks.push({ type: "lead", text: "Nenhuma regra passou de um quarto dos filmes." });
  }
  if (result.scores.length) {
    const max = Math.max(...result.scores.map((s) => s.share), 0.01);
    blocks.push({
      type: "bars",
      items: result.scores.map((s) => ({
        label: s.title,
        value: pct(s.share),
        share: s.share / max,
        on: s.id === pick.id,
      })),
    });
  }
  blocks.push({ type: "note", text: "Regras contadas sobre os seus próprios filmes. Nada é comparado com outras pessoas." });
  return { id: "arquetipo", kicker: "PERFIL", title: "Arquétipo cinéfilo", blocks };
}

/** @param {Source} source @param {Film[]} films @param {string} year @param {boolean} includeBulk */
function descobertas(source, films, year, includeBulk) {
  if (year === "all") return null;
  const before = filmsIn(source, "all", includeBulk).filter((f) => f.wy < year);
  if (before.length < 10) return null; // sem passado, tudo seria "descoberta"

  const unique = uniqueFilms(films);
  const seenKeys = new Set(before.map((f) => f.key));
  const firstTime = unique.filter((f) => !seenKeys.has(f.key));

  /** @param {Film[]} list @param {(f: Film) => string[]} pick */
  const fresh = (list, pick) => {
    const old = new Set(before.flatMap(pick));
    return [...new Set(list.flatMap(pick))].filter((value) => !old.has(value));
  };
  const newDirectors = fresh(unique, (f) => f.directors);
  const newLanguages = fresh(unique, (f) => (f.languageName ? [f.languageName] : []));
  const newDecades = fresh(unique, (f) => (f.decade ? [f.decade] : []));

  /** @type {ItemsBlock["items"]} */
  const items = [];
  if (newDirectors.length) {
    items.push({ label: "Diretores inéditos", value: fmtNum(newDirectors.length), meta: newDirectors.slice(0, 3).join(", ") });
  }
  if (newLanguages.length) {
    items.push({ label: "Idiomas novos", value: fmtNum(newLanguages.length), meta: newLanguages.slice(0, 3).join(", ") });
  }
  if (newDecades.length) {
    items.push({ label: "Décadas novas", value: fmtNum(newDecades.length), meta: newDecades.slice(0, 4).join(", ") });
  }
  if (!firstTime.length && !items.length) return null;

  /** @type {Block[]} */
  const blocks = [
    { type: "big", value: fmtNum(firstTime.length), unit: firstTime.length === 1 ? "estreia" : "estreias" },
    { type: "lead", text: `Filmes que entraram na sua lista pela primeira vez em ${year}.` },
  ];
  if (items.length) blocks.push({ type: "items", items });
  blocks.push({ type: "note", text: `Comparado com ${films_(uniqueFilms(before).length)} registrados antes de ${year}.` });
  return { id: "descobertas", kicker: "PRIMEIRA VEZ", title: "Descobertas", blocks };
}

/** @param {Source} source @param {Summary} s @param {string} year @param {boolean} includeBulk */
function comparacao(source, s, year, includeBulk) {
  if (year === "all") return null;
  const perYear = yearTotals(source, includeBulk);
  const unit = timeUnit(s.dateSource);
  const years = Object.keys(perYear).sort();
  if (years.length < 2) return null;

  // janela de ate 6 anos que sempre contem o ano escolhido
  const at = Math.max(0, years.indexOf(year));
  const from = Math.min(Math.max(0, at - 2), Math.max(0, years.length - 6));
  const shown = years.slice(from, from + 6);
  const max = Math.max(...shown.map((y) => perYear[y]));
  const previous = years[years.indexOf(year) - 1];
  /** @type {Block[]} */
  const blocks = [
    {
      type: "bars",
      items: shown.map((y) => ({ label: y, value: fmtNum(perYear[y]), share: perYear[y] / max, on: y === year })),
    },
  ];
  if (previous) {
    const delta = perYear[year] - perYear[previous];
    blocks.push({
      type: "lead",
      text: delta
        ? `${Math.abs(delta) === 1 ? "É" : "São"} ${plural(Math.abs(delta), unit.one, unit.many)} ${delta > 0 ? "a mais" : "a menos"} que em ${previous}.`
        : `Exatamente o mesmo número de ${previous}.`,
    });
  }
  const best = years.reduce((b, y) => (perYear[y] > perYear[b] ? y : b));
  blocks.push({
    type: "lead",
    text: best === year ? "É o seu ano mais cheio até agora." : `Seu recorde continua sendo ${best}, com ${plural(perYear[best], unit.one, unit.many)}.`,
  });
  if (!s.bulk.included && s.bulk.days) {
    blocks.push({ type: "note", text: "Dias de importação em massa estão fora de todos os anos." });
  }
  return { id: "comparacao", kicker: "HISTÓRICO", title: "Comparado com antes", blocks };
}

/** @param {Summary} s @param {Film[]} films */
function pontas(s, films) {
  // o resumo so traz as pontas de um ano; no "tempo todo" elas saem das proprias visualizacoes
  const first = s.first || (films.length ? { name: films[0].name, iso: films[0].iso } : null);
  const last = s.last || (films.length ? { name: films[films.length - 1].name, iso: films[films.length - 1].iso } : null);
  if (!first || !last) return null;
  /** @type {Block[]} */
  const blocks = [
    {
      type: "items",
      items: [
        { label: "Primeiro", value: first.name, meta: first.iso ? fmtDate(first.iso) : "" },
        { label: "Último", value: last.name, meta: last.iso ? fmtDate(last.iso) : "" },
      ],
    },
  ];
  // site publico: as pontas vem sem data (o dia junto do titulo identificaria a sessao)
  if (!first.iso || !last.iso) return { id: "pontas", kicker: "ABERTURA E FIM", title: "Primeiro e último", blocks };
  const span = dayNumber(last.iso) - dayNumber(first.iso);
  if (span > 0) {
    blocks.push({ type: "lead", text: `${plural(span, "dia", "dias")} entre o primeiro e o último registro.` });
  } else {
    blocks.push({ type: "lead", text: "Tudo aconteceu no mesmo dia." });
  }
  return { id: "pontas", kicker: "ABERTURA E FIM", title: "Primeiro e último", blocks };
}

/** @param {Summary} s */
function extras(s) {
  /** @type {GridBlock["items"]} */
  const items = [];
  if (s.streak > 1) items.push({ label: "Dias seguidos", value: fmtNum(s.streak) });
  if (s.weekStreak > 1) items.push({ label: "Semanas seguidas", value: fmtNum(s.weekStreak) });
  if (s.multiFilmDays) items.push({ label: "Dias com 2+ filmes", value: fmtNum(s.multiFilmDays) });
  if (s.topDay) {
    const unit = timeUnit(s.dateSource);
    items.push({ label: "Dia mais cheio", value: plural(s.topDay.count, unit.one, unit.many) });
  }
  if (s.gap && s.gap.days > 1) items.push({ label: "Maior intervalo", value: `${fmtNum(s.gap.days)} dias` });
  if (s.rewatches) items.push({ label: "Revisitas", value: fmtNum(s.rewatches) });
  if (s.avgRating !== null) items.push({ label: "Nota média", value: fmtStars(s.avgRating) });
  if (s.topDecade) items.push({ label: "Década favorita", value: `${s.topDecade.decade} (${pct(s.topDecade.share)})` });
  if (items.length < 3) return null;

  /** @type {Block[]} */
  const blocks = [{ type: "grid", items: items.slice(0, 8) }];
  if (s.gap && s.gap.days > 1) {
    blocks.push({ type: "note", text: `O intervalo mais longo foi entre ${fmtDate(s.gap.from)} e ${fmtDate(s.gap.to)}.` });
  }
  return { id: "extras", kicker: "MIUDEZAS", title: "O resto do ritmo", blocks };
}

/** @param {Summary} s @param {Film[]} films @param {string} year */
function final(s, films, year) {
  const unique = uniqueFilms(films);
  /** @type {GridBlock["items"]} */
  const items = [{ label: s.kind === "all" ? "Filmes" : timeUnit(s.dateSource).Many, value: fmtNum(s.films) }];
  const timed = films.filter((f) => f.runtime !== null);
  if (films.length && timed.length / films.length >= MIN_RUNTIME_COVERAGE) {
    const hours = Math.round(timed.reduce((sum, f) => sum + /** @type {number} */ (f.runtime), 0) / 60);
    items.push({ label: "Horas", value: fmtNum(hours) });
  }
  if (s.avgRating !== null) items.push({ label: "Nota média", value: fmtStars(s.avgRating) });
  const genre = top(countBy(unique, (f) => f.genres), 1)[0];
  if (genre) items.push({ label: "Gênero", value: genre.label });
  const director = top(countBy(unique, (f) => f.directors), 1)[0];
  if (director) items.push({ label: "Diretor", value: director.label });
  if (s.peak) items.push({ label: s.kind === "all" ? "Ano mais cheio" : "Mês mais cheio", value: s.peak.long });

  const pick = chosen(archetypes(films, year));
  return {
    id: "final",
    kicker: "FIM DE SESSÃO",
    title: s.kind === "all" ? "Seu tempo no cinema" : `Seu ${s.title} no cinema`,
    blocks: /** @type {Block[]} */ ([
      { type: "big", value: pick.title },
      { type: "grid", items: items.slice(0, 6) },
      { type: "note", text: "Feito no navegador, a partir do seu export do Letterboxd." },
    ]),
  };
}

/* ---------------------------------------------------------------- montagem */

/**
 * Os slides do periodo, na ordem de exibicao. Até 14, conforme os dados disponiveis.
 * @param {Source} source
 * @param {Summary} summary
 * @param {string} year ano ("2024") ou "all"
 * @param {{ includeBulk?: boolean }} [opts]
 * @returns {Slide[]}
 */
export function buildSlides(source, summary, year, opts = {}) {
  const includeBulk = Boolean(opts.includeBulk);
  const films = filmsIn(source, year, includeBulk);
  const detailed = films.length > 0;

  const calendar = detailed ? meses(films, summary) : null;
  const ratings = detailed ? regua(source, films, summary) : null;
  const details = extras(ratings ? { ...summary, avgRating: null } : summary);
  const slides = [
    abertura(summary),
    total(calendar ? { ...summary, peak: null } : summary),
    detailed ? horas(films) : null,
    comparacao(source, summary, year, includeBulk),
    detailed ? semana(films, summary) : null,
    calendar,
    detailed ? details : null,
    ratings,
    detailed ? destaque(films) : null,
    detailed ? autoria(films) : null,
    detailed ? idade(films) : null,
    detailed ? arquetipo(films, year) : null,
    detailed ? descobertas(source, films, year, includeBulk) : null,
    detailed ? revisitas(films, summary) : null,
    pontas(summary, films),
    detailed ? null : details,
    detailed ? final(summary, films, year) : null,
  ].filter(/** @returns {slide is Slide} */ (slide) => slide !== null);

  // Dê preferência ao próprio período antes de recorrer a outros anos.
  for (const id of ["comparacao", "descobertas"]) {
    const index = slides.findIndex((slide) => slide.id === id);
    if (slides.length > 14 && index >= 0) slides.splice(index, 1);
  }

  return slides.map((slide, i) => ({ ...slide, kicker: `ROLO ${String(i + 1).padStart(2, "0")} · ${slide.kicker}` }));
}

/**
 * O que ficou de fora por falta de dados, para a pessoa nao achar que sumiu sozinho.
 * @param {Slide[]} slides
 * @param {Film[]} films
 * @param {"site" | "export" | "public"} [origin] "public": site publicado, que nao traz o
 *   historico por filme de proposito; ai nao ha o que avisar.
 */
export function missingNotice(slides, films, origin = "site") {
  if (!films.length) {
    return origin === "site"
      ? "Estes dados vieram de uma versão antiga do painel, sem o registro por filme: vários slides ficam de fora. Importe seu ZIP para ver os slides disponíveis."
      : "";
  }
  const ids = new Set(slides.map((s) => s.id));
  const missing = [];
  if (!ids.has("horas")) missing.push("as horas de cinema");
  if (!films.some((f) => f.directors.length)) missing.push("os diretores");
  if (!films.some((f) => f.language)) missing.push("os idiomas");
  if (!missing.length) return "";
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} e ${missing[missing.length - 1]}` : missing[0];
  return `Alguns slides ficaram de fora: ${list} vêm do cache da TMDB, que o export do Letterboxd não traz.`;
}
