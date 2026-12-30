// Amostra publica na escala de um historico real (1.300 filmes sinteticos): o atalho da capa leva
// ao ano mais intenso. O painel muda no mesmo instante, mesmo após cliques seguidos.
// Nada de totais fixos: tudo sai do stats.json gerado.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ensurePublic1300Site, formatViolations, instrumentedPage, launch, PUBLIC_1300_SITE, runAxe, startServer } from "./helpers.mjs";

const MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const fmt = (/** @type {number} */ n) => new Intl.NumberFormat("pt-BR").format(n);
const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${fmt(n)} ${n === 1 ? one : many}`;
const sessions = (/** @type {number} */ n) => plural(n, "sessão", "sessões");
const titles = (/** @type {number | null} */ n) => (n == null ? "— títulos" : plural(n, "título", "títulos"));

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

/** Cabecalho, filtro e graficos do painel num unico instante. @param {import("playwright").Page} page */
function panelState(page) {
  return page.evaluate(() => ({
    title: document.getElementById("heroEyebrow")?.textContent ?? "",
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
    title: `Demonstração · ${year}`,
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

  for (const viewport of [{ width: 1440, height: 960 }, { width: 390, height: 844 }]) {
    test(`capa, ano, seção e mapa ampliado em ${viewport.width}px`, async () => {
      const touch = viewport.width < 600;
      const { context, page, errors, external } = await instrumentedPage(browser, { viewport, isMobile: touch, hasTouch: touch });
      try {
        const year = years.at(-2) || years[0];
        await page.goto(server.url + "/index.html");
        const bar = page.locator(`#yearPreview a[href$="ano=${year}#tempo"]`);
        if (touch) await bar.tap();
        else await bar.press("Enter");
        await page.waitForURL(`**/dashboard.html?ano=${year}#tempo`);
        await page.locator("#filterYears select").waitFor({ state: "attached" });
        assertPanel(await panelState(page), year, "atalho anual");

        await page.locator("#jump").selectOption("mapa");
        assert.equal(new URL(page.url()).hash, "#mapa");
        await page.locator(".map-link").click();
        await page.waitForURL("**/mapa_cinema.html");
        const country = page.locator(".countries tbody button").first();
        if (touch) await country.tap();
        else await country.press("Enter");
        assert.equal(await country.getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator("#tip strong").textContent(), await country.textContent());
        assert.equal(await page.locator(".has.is-active").count(), 1);
        await page.keyboard.press("Escape");
        assert.equal(await country.getAttribute("aria-pressed"), "false");
        const world = page.locator("#world");
        const initial = await world.getAttribute("viewBox");
        await page.locator("[data-zoom=in]").click();
        assert.notEqual(await world.getAttribute("viewBox"), initial);
        await page.locator("[data-zoom=reset]").click();
        assert.equal(await world.getAttribute("viewBox"), initial);
        await page.locator("#back").click();
        await page.waitForURL(`**/dashboard.html?ano=${year}#mapa`);
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
      } finally {
        await context.close();
      }
    });
  }

  test("capa e painel concordam sobre o ano mais intenso e os 12 pontos divulgados ou protegidos", async () => {
    const year = years.reduce((a, b) => stats.years[a].viewings >= stats.years[b].viewings ? a : b);
    const { context, page, errors, external } = await instrumentedPage(browser);
    try {
      await page.goto(server.url + "/index.html", { waitUntil: "networkidle" });
      assert.equal(await page.locator("#kpiBestYear").innerText(), year);
      assert.equal(await page.locator("#heroTotal").innerText(), fmt(stats.total));
      const preview = await page.locator("#yearPreview i").evaluateAll(els => els.map(e => parseFloat(e.style.height)));
      const recent = years.slice(-12).map(y => stats.years[y].viewings);
      assert.equal(preview.length, recent.length);
      preview.forEach((h, i) => assert.ok(Math.abs(h - 100 * recent[i] / Math.max(...recent)) < .001));
      await page.locator("#kpiBestYear").click();
      await page.locator(".month-plot").waitFor();
      assertPanel(await panelState(page), year, "atalho da capa");
      const range = page.locator(".month-plot input");
      await range.press("Home");
      for (const [i, n] of stats.years[year].months.entries()) {
        if (i) await range.press("ArrowRight");
        const label = MONTHS_LONG[i] + " de " + year + ", " + (n === null ? "valor protegido" : sessions(n));
        assert.equal(await range.getAttribute("aria-valuetext"), label);
        assert.equal(await page.locator(".month-plot.protected").count(), n === null ? 1 : 0);
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      const violations = await runAxe(page, { include: "#timeline" });
      assert.equal(violations.length, 0, formatViolations(violations));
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
      assert.equal(start.title, "Demonstração · " + years[0] + " — " + years.at(-1));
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
      assert.equal(back.title, "Demonstração · " + years[0] + " — " + years.at(-1));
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
