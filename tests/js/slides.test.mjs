// Arquetipos e montagem dos slides: regras contadas sobre dados reais, nada estimado.
import assert from "node:assert/strict";
import test from "node:test";

import { prepareFilms } from "../../src/letterboxd/static/js/lib/filters.js";
import { CLASSIC_AGE, MIN_SAMPLE, MIN_SHARE, archetypes, chosen } from "../../src/letterboxd/static/js/wrapped/archetype.js";
import { sourceFromExport, sourceFromStats, summarize } from "../../src/letterboxd/static/js/wrapped/model.js";
import { buildSlides, missingNotice } from "../../src/letterboxd/static/js/wrapped/slides.js";

/** Linhas no formato do stats.json, para montar filmes com os campos que o teste precisa. */
function films(rows, meta = {}) {
  return prepareFilms(rows, meta);
}

/** n visualizacoes iguais, com dias diferentes para nao virarem o mesmo registro. */
function many(n, base, start = 1) {
  return Array.from({ length: n }, (_, i) => ({
    ...base,
    n: `${base.n} ${i}`,
    d: `2024-01-${String(start + i).padStart(2, "0")}`,
  }));
}

/* ------------------------------------------------------------- arquetipos */

test("sem filmes suficientes nenhuma regra e calculada", () => {
  const result = archetypes(films(many(4, { n: "F", y: "1950" })), "2024");
  assert.equal(result.scores.length, 0);
  assert.equal(result.winner, null);
  assert.equal(chosen(result).id, "ecletico");
  assert.match(chosen(result).rule, /insuficientes/);
});

test("classicista conta filmes com 30 anos ou mais", () => {
  const antigos = many(6, { n: "Velho", y: String(2024 - CLASSIC_AGE) });
  const novos = many(4, { n: "Novo", y: "2020" }, 10);
  const result = archetypes(films([...antigos, ...novos]), "2024");
  const classicista = result.scores.find((s) => s.id === "classicista");
  assert.equal(classicista.hits, 6);
  assert.equal(classicista.sampled, 10);
  assert.equal(classicista.share, 0.6);
  assert.equal(result.winner.id, "classicista");
});

test("caçador de lançamentos conta o ano e o anterior", () => {
  const rows = [...many(7, { n: "Novo", y: "2023" }), ...many(3, { n: "Velho", y: "1990" }, 10)];
  const lancamentos = archetypes(films(rows), "2024").scores.find((s) => s.id === "lancamentos");
  assert.equal(lancamentos.hits, 7);
  assert.equal(lancamentos.share, 0.7);
});

test("explorador do cinema mundial ignora inglês e português", () => {
  const rows = [
    ...many(5, { n: "JP", y: "2010", l: "ja" }),
    ...many(3, { n: "EN", y: "2010", l: "en" }, 10),
    ...many(2, { n: "PT", y: "2010", l: "pt" }, 20),
  ];
  const mundial = archetypes(films(rows), "2024").scores.find((s) => s.id === "mundial");
  assert.equal(mundial.hits, 5);
  assert.equal(mundial.sampled, 10);
});

test("a regra do idioma não é calculada quando quase ninguém tem idioma", () => {
  const rows = [...many(3, { n: "JP", y: "2010", l: "ja" }), ...many(7, { n: "Sem", y: "2010" }, 10)];
  const scores = archetypes(films(rows), "2024").scores;
  assert.equal(
    scores.find((s) => s.id === "mundial"),
    undefined,
    `só 3 filmes têm idioma, abaixo do mínimo de ${MIN_SAMPLE}`,
  );
});

test("autorista conta filmes de diretores repetidos, não visualizações repetidas", () => {
  const meta = { directors: ["Repetida", "Única A", "Única B", "Única C"] };
  const rows = [
    ...many(4, { n: "Dela", y: "2010", D: [0] }),
    { n: "Outro A", d: "2024-02-01", y: "2010", D: [1] },
    { n: "Outro B", d: "2024-02-02", y: "2010", D: [2] },
    { n: "Outro C", d: "2024-02-03", y: "2010", D: [3] },
    // a mesma visualizacao de novo: nao pode contar duas vezes
    { n: "Dela 0", d: "2024-03-01", y: "2010", D: [0] },
  ];
  const autorista = archetypes(films(rows, meta), "2024").scores.find((s) => s.id === "autorista");
  assert.equal(autorista.sampled, 7, "7 filmes únicos com diretor");
  assert.equal(autorista.hits, 4);
});

test("do contra olha só filmes com votação suficiente na TMDB", () => {
  const rows = [
    // distantes mas com poucos votos: fora da conta
    ...many(4, { n: "Obscuro", y: "2010", r: 5, t: 2, v: 10 }),
    ...many(6, { n: "Longe", y: "2010", r: 5, t: 2.5, v: 900 }, 10),
    ...many(4, { n: "Perto", y: "2010", r: 3.5, t: 3.5, v: 900 }, 20),
  ];
  const contra = archetypes(films(rows), "2024").scores.find((s) => s.id === "docontra");
  assert.equal(contra.sampled, 10);
  assert.equal(contra.hits, 6);
});

test("nenhuma regra forte devolve o eclético", () => {
  // 10 filmes de 2010: ninguém é clássico, lançamento, nem nada
  const result = archetypes(films(many(10, { n: "Meio", y: "2010" })), "2024");
  assert.ok(result.scores.every((s) => s.share < MIN_SHARE));
  assert.equal(result.winner, null);
  assert.equal(chosen(result).title, "Eclético");
});

/* ---------------------------------------------------------------- slides */

/** Fonte de site com um ano cheio de dados da TMDB. */
function richSource() {
  const rows = [];
  for (let i = 0; i < 40; i += 1) {
    const dia = String((i % 28) + 1).padStart(2, "0");
    const mes = String(Math.floor(i / 14) + 1).padStart(2, "0");
    rows.push({
      n: `Filme ${i}`,
      d: `2024-${mes}-${dia}`,
      y: String(1990 + (i % 30)),
      r: 3 + (i % 5) * 0.5,
      w: i < 2 ? 1 : 0,
      t: 3.2,
      v: 1000,
      g: [i % 2 ? "Drama" : "Terror"],
      m: 100 + (i % 40),
      l: i % 3 === 0 ? "ja" : "en",
      D: [i % 7],
    });
  }
  // um ano anterior, para "descobertas" e "comparado com antes"
  for (let i = 0; i < 20; i += 1) {
    rows.push({ n: `Antigo ${i}`, d: `2023-0${(i % 9) + 1}-10`, y: "2005", r: 3, g: ["Drama"], m: 95, l: "en", D: [0] });
  }
  const stats = {
    total: 60,
    active_years: 2,
    heatmap: Object.fromEntries(rows.map((r) => [r.d, rows.filter((o) => o.d === r.d).length])),
    by_decade: {},
    date_source: "diary",
    films: rows,
    film_meta: { directors: ["A", "B", "C", "D", "E", "F", "G"], languages: { ja: "Japonês", en: "Inglês" } },
    ratings: { media_geral: 3.8, media_por_ano: {} },
  };
  return sourceFromStats(stats, "eu");
}

test("com dados completos saem 14 slides, numerados em ordem", () => {
  const source = richSource();
  const slides = buildSlides(source, summarize(source, "2024"), "2024");
  assert.equal(slides.length, 14);
  assert.deepEqual(
    slides.map((s) => s.id),
    ["abertura", "total", "horas", "semana", "meses", "extras", "regua", "destaque", "autoria", "idade", "arquetipo", "revisitas", "pontas", "final"],
  );
  slides.forEach((slide, i) => {
    assert.ok(slide.kicker.startsWith(`ROLO ${String(i + 1).padStart(2, "0")} ·`), slide.kicker);
    assert.ok(slide.title, "todo slide tem título");
    assert.ok(slide.blocks.length, `${slide.id} tem blocos`);
  });
  assert.equal(missingNotice(slides, source.films), "");
});

test("sem dados da TMDB os slides que dependem deles ficam de fora", () => {
  const diary = Array.from({ length: 30 }, (_, i) => ({
    "Watched Date": `2024-0${(i % 9) + 1}-1${i % 10}`,
    Name: `Filme ${i}`,
    Year: String(1995 + (i % 25)),
    Rating: "4",
    Rewatch: "",
  }));
  const source = sourceFromExport({ diary, files: [] }, "eu");
  const slides = buildSlides(source, summarize(source, "2024"), "2024");
  const ids = slides.map((s) => s.id);
  assert.ok(!ids.includes("horas"), "sem duração não há slide de horas");
  assert.ok(!ids.includes("autoria"), "sem diretor nem gênero não há slide de assinatura");
  assert.ok(ids.includes("idade"), "o ano de lançamento vem do próprio CSV");
  assert.ok(slides.length >= 8, `${slides.length} slides`);
  const aviso = missingNotice(slides, source.films, "export");
  assert.match(aviso, /horas de cinema/);
  assert.match(aviso, /TMDB/);
});

test("stats antigo, sem registro por filme, avisa em vez de inventar", () => {
  const stats = {
    total: 30,
    active_years: 1,
    heatmap: { "2024-01-02": 1, "2024-02-03": 1, "2024-03-04": 1 },
    by_decade: { "2010s": 30 },
    ratings: { media_geral: 3.5, media_por_ano: { 2024: 3.5 } },
  };
  const source = sourceFromStats(stats, "eu");
  assert.equal(source.detailed, false);
  const slides = buildSlides(source, summarize(source, "2024"), "2024");
  assert.ok(slides.length >= 1);
  assert.ok(!slides.some((s) => ["horas", "destaque", "arquetipo", "final"].includes(s.id)));
  assert.match(missingNotice(slides, source.films, "site"), /versão antiga/);
});

test("site publicado (public: true) não mostra o aviso de versão antiga", () => {
  const stats = {
    public: true,
    total: 3,
    date_source: "diary",
    active_years: 1,
    heatmap: { "2024-01-02": 1, "2024-02-03": 1, "2024-03-04": 1 },
    by_decade: { "2010s": 3 },
    ratings: { media_geral: 3.5, media_por_ano: { 2024: 3.5 } },
  };
  const source = sourceFromStats(stats, "eu");
  assert.equal(source.public, true);
  assert.equal(source.detailed, false);
  const slides = buildSlides(source, summarize(source, "2024"), "2024");
  assert.deepEqual(slides.map((s) => s.id), ["abertura", "total", "extras"]);
  assert.equal(missingNotice(slides, source.films, "public"), "");
  assert.equal(sourceFromStats({ ...stats, public: undefined }, "eu").public, false);
});

test("as horas só aparecem quando a duração cobre quase todas as sessões", () => {
  const base = (m) => (i) => ({ n: `F ${i}`, d: `2024-01-${String(i + 1).padStart(2, "0")}`, y: "2010", ...(m ? { m } : {}) });
  const metade = [...Array.from({ length: 10 }, (_, i) => base(100)(i)), ...Array.from({ length: 10 }, (_, i) => base(0)(i + 10))];
  const quase = [...Array.from({ length: 18 }, (_, i) => base(100)(i)), ...Array.from({ length: 2 }, (_, i) => base(0)(i + 18))];

  const comMetade = (rows) => {
    const stats = { total: 20, active_years: 1, heatmap: Object.fromEntries(rows.map((r) => [r.d, 1])), films: rows, ratings: null };
    const source = sourceFromStats(stats, "eu");
    return buildSlides(source, summarize(source, "2024"), "2024").map((s) => s.id);
  };
  assert.ok(!comMetade(metade).includes("horas"), "50% de cobertura é pouco");
  assert.ok(comMetade(quase).includes("horas"), "90% de cobertura basta");
});

test("o slide de comparação sempre mostra o ano escolhido, mesmo com muitos anos", () => {
  const rows = [];
  for (const ano of [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023]) {
    for (let i = 0; i < 5; i += 1) rows.push({ n: `F ${ano} ${i}`, d: `${ano}-03-0${i + 1}`, y: "2010" });
  }
  const stats = { total: 40, active_years: 8, heatmap: Object.fromEntries(rows.map((r) => [r.d, 1])), films: rows, ratings: null };
  const source = sourceFromStats(stats, "eu");
  const slides = buildSlides(source, summarize(source, "2016"), "2016");
  const bars = slides.find((s) => s.id === "comparacao").blocks.find((b) => b.type === "bars");
  assert.ok(bars.items.some((i) => i.label === "2016" && i.on), JSON.stringify(bars.items.map((i) => i.label)));
});

test("colunas mantêm zeros, rótulos e destaque no HTML e na descrição", async () => {
  const { describeSlide } = await import("../../src/letterboxd/static/js/wrapped/card.js");
  const { renderSlide } = await import("../../src/letterboxd/static/js/wrapped/render.js");
  const items = [{ label: "jan", value: "0", share: 0 }, { label: "fev", value: "1.234", share: 1, on: true }];
  const slide = { id: "teste", kicker: "TESTE", title: "Ano", blocks: [{ type: "columns", items }] };
  assert.equal(describeSlide(slide), "Ano. jan: 0. fev: 1.234, destaque.");
  const markup = String(renderSlide(slide, { index: 1, count: 1 }));
  assert.match(markup, /height: 0%/);
  assert.match(markup, /is-on[^]*fev[^]*1\.234/);
});

function deck(source, year = "2024", includeBulk = false) {
  const opts = { includeBulk };
  return Object.fromEntries(buildSlides(source, summarize(source, year, opts), year, opts).map((s) => [s.id, s.blocks]));
}

const diaryRows = (n) => Array.from({ length: n }, (_, i) => ({
  Date: `2024-01-${String(i + 1).padStart(2, "0")}`, Name: "Filme " + i, Year: i < 2 ? "2023" : "1990",
  Rating: String((i % 10 + 1) / 2),
}));

test("semana e régua começam em dez, meses em três meses ativos, idade em cinco títulos", () => {
  const from = (n) => deck(sourceFromExport({ diary: diaryRows(n) }, ""));
  assert.equal(from(4).idade, undefined);
  assert.match(from(5).idade.at(-1).text, /40%/);
  assert.equal(from(9).semana, undefined);
  assert.equal(from(9).regua, undefined);
  const ten = from(10);
  assert.deepEqual(ten.semana[0].items.map((i) => i.value), ["2", "2", "2", "1", "1", "1", "1"]);
  assert.match(ten.semana[1].text, /2 sessões em cada dia/);
  assert.match(from(15).semana[1].text, /20% das suas sessões foram às segundas/);
  assert.deepEqual(ten.regua[0].items.map((i) => i.value), Array(10).fill("1"));
  assert.equal(ten.meses, undefined);
  const watched = diaryRows(10);
  watched[0].Date = "2024-02-05";
  assert.equal(deck(sourceFromExport({ watched }, "")).meses, undefined);
  watched[1].Date = "2024-03-04";
  const source = sourceFromExport({ watched }, "");
  const annual = deck(source);
  assert.deepEqual(annual.meses[0].items.map((i) => i.value), ["8", "1", "1", ...Array(9).fill("0")]);
  assert.match(annual.meses[1].text, /8 registros em janeiro e 0 em abril/);
  assert.match(annual.semana[1].text, /dos seus registros/);
  assert.ok(!JSON.stringify(annual.total).includes("janeiro"));
  assert.equal(annual.revisitas, undefined);
  assert.equal(deck(source, "all").meses, undefined);
  assert.ok(deck(source, "all").semana);
});

test("régua usa a base avaliada, a moda e somente o ano civil anterior", () => {
  const diary = diaryRows(11);
  diary[0].Rating = "5";
  diary[10].Rating = "";
  const source = sourceFromExport({ diary }, "");
  source.ratingByYear = { 2022: 1, 2023: 3 };
  const { regua, extras } = deck(source);
  assert.deepEqual(regua[0].items.filter((i) => i.on).map((i) => i.label), ["5"]);
  assert.match(regua[1].text, /★3,2.*\+0,20.*2023/);
  assert.match(regua[2].text, /10 dos 11 filmes/);
  assert.ok(!JSON.stringify(extras).includes("Nota média"));
  assert.doesNotMatch(deck(source, "all").regua[1].text, /2023/);
  delete source.ratingByYear[2023];
  assert.doesNotMatch(deck(source).regua[1].text, /2022|2023/);
  diary[9].Rating = "";
  assert.equal(deck(sourceFromExport({ diary }, "")).regua, undefined);
});

test("revisitas contam sessões por título e ano, inclusive marcações isoladas, até quatro", () => {
  const diary = diaryRows(6);
  diary.push({ ...diary[0], Date: "2024-02-01" });
  const read = () => sourceFromExport({ diary }, "");
  assert.equal(deck(read()).revisitas, undefined);
  diary[1].Rewatch = "Yes";
  assert.deepEqual(deck(read()).revisitas[0].items.map((i) => i.label), ["2 sessões", "1 sessão"]);
  for (const row of diary) row.Rewatch = "Yes";
  assert.equal(deck(read(), "all").revisitas[0].items.length, 4);
  assert.equal(deck(sourceFromExport({ watched: diary }, "")).revisitas, undefined);
});

test("a opção de importação em massa vale para os quatro slides", () => {
  const diary = diaryRows(12);
  diary[1].Date = "2024-02-01";
  for (const row of diary.slice(2)) Object.assign(row, { Date: "2024-03-01", Rewatch: "Yes" });
  const source = sourceFromExport({ diary }, "");
  for (const id of ["semana", "meses", "regua", "revisitas"]) {
    assert.equal(deck(source)[id], undefined);
    assert.ok(deck(source, "2024", true)[id], id);
  }
});

test("há espaço para descobertas e comparação quando faltam dados da TMDB", () => {
  const source = richSource();
  for (const film of source.films) Object.assign(film, { runtime: null, directors: [], genres: [] });
  const slides = deck(source);
  assert.ok(slides.descobertas && slides.comparacao);
  assert.equal(Object.keys(slides).length, 14);
});

test("aviso fala só dos slides ausentes, inclusive com cobertura parcial da TMDB", () => {
  const source = richSource();
  function notice() {
    return missingNotice(buildSlides(source, summarize(source, "2024"), "2024"), source.films);
  }
  for (const film of source.films) Object.assign(film, { directors: [], language: null });
  assert.equal(notice(), "", "gênero mantém a assinatura, idioma não é um slide");
  for (const film of source.films) film.genres = [];
  assert.match(notice(), /direção e gênero/);
  assert.doesNotMatch(notice(), /horas|idioma/);
  for (const film of source.films) Object.assign(film, { directors: ["Alguém"], runtime: null });
  assert.match(notice(), /horas de cinema/);
  assert.doesNotMatch(notice(), /direção|gênero|idioma/);
  assert.equal(missingNotice([], source.films, "public"), "");
});
