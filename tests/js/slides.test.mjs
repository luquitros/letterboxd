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
    const mes = String(Math.floor(i / 28) + 1).padStart(2, "0");
    rows.push({
      n: `Filme ${i}`,
      d: `2024-${mes}-${dia}`,
      y: String(1990 + (i % 30)),
      r: 3 + (i % 5) * 0.5,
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

test("com dados completos saem 12 slides, numerados em ordem", () => {
  const source = richSource();
  const slides = buildSlides(source, summarize(source, "2024"), "2024");
  assert.equal(slides.length, 12);
  assert.deepEqual(
    slides.map((s) => s.id),
    ["abertura", "total", "horas", "destaque", "autoria", "idade", "arquetipo", "descobertas", "comparacao", "pontas", "extras", "final"],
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
