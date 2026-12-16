// Amostra publica na escala de um historico real (1.300 filmes sinteticos): a capa e o painel
// contam o mesmo ano com os mesmos numeros, e a troca de ano no painel vale no mesmo instante.
// Nada de totais fixos: tudo sai do stats.json gerado.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ensurePublic1300Site, formatViolations, instrumentedPage, launch, PUBLIC_1300_SITE, runAxe, startServer } from "./helpers.mjs";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const fmt = (/** @type {number} */ n) => new Intl.NumberFormat("pt-BR").format(n);
const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${fmt(n)} ${n === 1 ? one : many}`;
const sessions = (/** @type {number} */ n) => plural(n, "sessão", "sessões");
const titles = (/** @type {number | null} */ n) => (n == null ? "— títulos" : plural(n, "título", "títulos"));
const squash = (/** @type {string | null} */ text) => (text || "").replace(/\s+/g, " ").trim();

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {import("playwright").Browser} */
let browser;
/** @type {any} */
let stats;
/** @type {string[]} */
let years;

before(async () => {
  ensurePublic1300Site();
  stats = JSON.parse(readFileSync(join(PUBLIC_1300_SITE, "stats.json"), "utf8"));
  years = Object.keys(stats.years).filter((y) => y !== "all").sort();
  server = await startServer(PUBLIC_1300_SITE);
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.close();
});

/** Ano da capa: o mais recente com pelo menos 10 sessoes publicas (o mesmo recorte da retrospectiva). */
const coverYear = () => [...years].reverse().find((y) => stats.years[y].viewings >= 10) || years[years.length - 1];

/**
 * Meses lideres de um ano, so entre os divulgados (null = protegido, fora da comparacao).
 * @param {(number | null)[]} months
 */
function leaders(months) {
  const visible = /** @type {number[]} */ (months.filter((n) => n !== null));
  const max = Math.max(0, ...visible);
  const peaks = max > 0 && visible.length > 1 ? months.flatMap((n, i) => (n === max ? [i] : [])) : [];
  return { max, peaks, partial: visible.length < months.length };
}

/** Cabecalho, filtro e graficos do painel num unico instante. @param {import("playwright").Page} page */
function panelState(page) {
  return page.evaluate(() => ({
    title: document.getElementById("heroTitle")?.textContent ?? "",
    total: document.getElementById("heroTotal")?.textContent ?? "",
    entries: document.querySelector("#heroLead strong")?.textContent ?? "",
    status: document.getElementById("filterStatus")?.textContent ?? "",
    heat: document.getElementById("heatSub")?.textContent ?? "",
    timeline: document.querySelector("#timeline svg title")?.textContent ?? "",
    pill: [...document.querySelectorAll('#filterYears button[aria-pressed="true"]')].map((b) => /** @type {HTMLElement} */ (b).dataset.value),
    select: /** @type {HTMLSelectElement | null} */ (document.querySelector("#filterYears select"))?.value ?? null,
    column: [...document.querySelectorAll('#years [aria-pressed="true"]')].map((b) => /** @type {HTMLElement} */ (b).dataset.value),
    search: location.search,
    reel: document.getElementById("yearReel")?.getAttribute("href") ?? "",
  }));
}

/** O que o painel deve mostrar com o ano `year` escolhido. @param {string} year */
function expectedPanel(year) {
  const a = stats.years[year];
  return {
    title: `Painel de ${year}`,
    total: a.films == null ? "—" : fmt(a.films),
    entries: sessions(a.viewings),
    status: `${sessions(a.viewings)} · ${titles(a.films)} em ${year}`,
    timeline: `Sessões por mês em ${year}`,
    pill: [year],
    select: year,
    column: [year],
    search: `?ano=${year}`,
    reel: `wrapped_generator.html?ano=${year}`,
  };
}

/** @param {Awaited<ReturnType<typeof panelState>>} got @param {string} year @param {string} when */
function assertPanel(got, year, when) {
  const { heat, ...rest } = got;
  assert.deepEqual(rest, expectedPanel(year), `${when}: painel fora do ano ${year}`);
  assert.ok(heat.startsWith(`${year}: ${sessions(stats.years[year].viewings)} em `), `${when}: heatmap fora do ano ${year}: ${heat}`);
}

describe("amostra publica de 1.300 filmes", () => {
  test("a amostra tem escala real e varios anos publicos", () => {
    assert.equal(stats.public, true);
    assert.equal(stats.date_source, "diary");
    assert.ok(stats.total >= 1000, `catalogo: ${stats.total}`);
    assert.ok(years.length >= 5, `anos publicos: ${years.length}`);
  });

  test("capa: ano, totais e nota de leitura vem do mesmo recorte e batem com o painel", async () => {
    const year = coverYear();
    const a = stats.years[year];
    const { max, peaks, partial } = leaders(a.months);
    const { context, page, errors, external } = await instrumentedPage(browser, { reducedMotion: "no-preference" });
    try {
      await page.goto(`${server.url}/index.html`, { waitUntil: "networkidle" });
      await page.locator("#season").waitFor({ state: "visible" });
      assert.equal(await page.locator("#period").textContent(), year, "ano da capa");

      // titulos unicos e sessoes do ano escolhido, nunca o catalogo inteiro nem o historico
      const hero = squash(await page.locator("#heroTitle").textContent());
      const distinct = a.films != null && a.films !== a.viewings;
      assert.equal(hero, distinct ? `${titles(a.films)}. ${sessions(a.viewings)}.` : `${sessions(a.viewings)}. Em ${plural(a.rhythm.active_days, "dia", "dias")}.`);
      for (const other of [stats.total, stats.years.all.viewings, stats.viewings]) {
        if (other !== a.films && other !== a.viewings) assert.ok(!hero.includes(fmt(other)), `a capa mostrou um total do historico (${fmt(other)}): ${hero}`);
      }

      // faixa mensal: 12 meses do ano, protegido como protegido, zero divulgado como zero
      assert.equal(squash(await page.locator("#seasonTitle").textContent()), `Sessões por mês · ${year}`);
      const strip = await page.locator("#months > li").evaluateAll((els) =>
        els.map((li) => ({ state: li.className.trim(), text: li.querySelector(".visually-hidden")?.textContent ?? "", mark: li.querySelector(".mark")?.textContent ?? "" })),
      );
      assert.equal(strip.length, 12);
      strip.forEach((bar, i) => {
        const n = a.months[i];
        assert.equal(bar.text, `${MONTHS_LONG[i]} · ${n === null ? "valor protegido" : fmt(n)}`);
        assert.equal(squash(bar.mark), n === null ? "—" : fmt(n));
        assert.equal(bar.state, n === null ? "protected" : n === 0 ? "zero" : peaks.includes(i) ? "peak" : "", `estado de ${MONTHS_LONG[i]}`);
      });

      // nota de leitura: o mes lider (ou o empate) entre os meses divulgados
      assert.ok(peaks.length > 0, "o ano da capa precisa de um mes lider");
      const cap = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
      const title = peaks.length === 1 ? `${cap(MONTHS_LONG[peaks[0]])} liderou.` : peaks.length === 2 ? `${cap(MONTHS_LONG[peaks[0]])} e ${MONTHS_LONG[peaks[1]]} empataram.` : `${peaks.length} meses empataram.`;
      assert.equal(await page.locator("#noteTitle").textContent(), title);
      assert.equal(
        await page.locator("#noteBody").textContent(),
        `${sessions(max)} ${peaks.length > 1 ? "em cada mês." : "no mês."}${partial ? " Só entram na comparação os meses divulgados." : ""}`,
      );
      if (peaks.length <= 2) assert.equal(await page.locator("#monthIndex").textContent(), peaks.map((i) => String(i + 1).padStart(2, "0")).join(" + "));

      // os dois caminhos levam ao mesmo ano no painel
      assert.equal(await page.locator("#explore").getAttribute("href"), `dashboard.html?ano=${year}`);
      assert.equal(await page.locator("#proof").getAttribute("href"), `dashboard.html?ano=${year}#tempo`);
      assert.equal(await page.locator("#exploreLabel").textContent(), `Explorar ${year}`);
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      const violations = await runAxe(page);
      assert.equal(violations.length, 0, formatViolations(violations));

      await page.locator("#explore").click();
      await page.waitForURL((url) => url.pathname.endsWith("/dashboard.html") && url.search === `?ano=${year}`);
      await page.locator("#heroTotal").waitFor();
      assertPanel(await panelState(page), year, "vindo da capa");
      // o lider da nota e o lider das barras mensais do painel
      const leadersInPanel = await page.locator("#months .bar-row.is-peak .bar-label").allTextContents();
      assert.deepEqual(leadersInPanel, peaks.map((i) => MONTHS[i]));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("painel: a troca de ano vale no mesmo instante, sem numero de outro ano depois", async () => {
    assert.ok(years.length >= 3, "a amostra precisa de pelo menos tres anos publicos");
    const [first, middle, last] = [years[0], years[Math.floor(years.length / 2)], years[years.length - 1]];
    // movimento liberado: nenhuma animacao pode atrasar ou sobrescrever os numeros
    const { context, page, errors } = await instrumentedPage(browser, { reducedMotion: "no-preference" });
    try {
      await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
      const start = await panelState(page);
      assert.equal(start.title, "Painel do histórico");
      assert.equal(start.total, fmt(stats.total), "sem ano: titulos do catalogo");
      assert.equal(start.search, "");

      // logo depois do clique, sem esperar nada
      await page.locator(`#filterYears button[data-value="${middle}"]`).click();
      assertPanel(await panelState(page), middle, "logo apos o clique");

      // trocas seguidas no mesmo quadro: vale a ultima, agora e depois de qualquer transicao
      await page.evaluate(([a, b]) => {
        for (const y of [a, b]) /** @type {HTMLElement} */ (document.querySelector(`#filterYears button[data-value="${y}"]`)).click();
      }, [first, last]);
      assertPanel(await panelState(page), last, "trocas seguidas");
      await page.waitForTimeout(1200);
      assertPanel(await panelState(page), last, "depois das transicoes");

      // a coluna do ano no grafico "por ano" troca o recorte do mesmo jeito
      await page.locator(`#years button[data-value="${first}"]`).click();
      assertPanel(await panelState(page), first, "coluna do ano");

      // de volta ao historico
      await page.locator('#filterYears button[data-value=""]').click();
      const back = await panelState(page);
      assert.equal(back.title, "Painel do histórico");
      assert.equal(back.total, fmt(stats.total));
      assert.equal(back.search, "");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("painel no celular: o seletor de ano tambem troca tudo na hora", async () => {
    const year = years[years.length - 2];
    const { context, page, errors } = await instrumentedPage(browser, { viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    try {
      await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
      const select = page.locator("#filterYears select");
      assert.equal(await select.isVisible(), true, "no celular, o ano e escolhido num seletor");
      await select.selectOption(year);
      assertPanel(await panelState(page), year, "seletor");
      await page.waitForTimeout(1200);
      assertPanel(await panelState(page), year, "seletor, depois das transicoes");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});
