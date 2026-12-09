// Dashboard: filtros cruzados, URL, graficos, tabelas de dados, heatmap por teclado e drill-down.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ensureSite, formatViolations, instrumentedPage, launch, runAxe, startServer } from "./helpers.mjs";

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {import("playwright").Browser} */
let browser;

before(async () => {
  ensureSite();
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.close();
});

/** @param {import("playwright").Page} page */
async function open(page, query = "") {
  await page.goto(`${server.url}/dashboard.html${query}`, { waitUntil: "networkidle" });
  await page.locator("#years button[data-filter]").first().waitFor();
}

test("graficos renderizam com title/desc e tabela de dados", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    for (const id of ["timeline", "ratingYears", "scatterPlot", "releasePlot"]) {
      const svg = page.locator(`#${id} svg[role="img"]`).first();
      assert.equal(await svg.count(), 1, `${id}: grafico SVG`);
      const labelledby = await svg.getAttribute("aria-labelledby");
      const describedby = await svg.getAttribute("aria-describedby");
      assert.ok(labelledby && describedby, `${id}: aria-labelledby e aria-describedby`);
      assert.ok((await page.locator(`[id="${labelledby}"]`).textContent())?.trim(), `${id}: <title> com texto`);
      assert.ok((await page.locator(`[id="${describedby}"]`).textContent())?.trim(), `${id}: <desc> com texto`);
      const table = page.locator(`#${id} details.data-table`);
      assert.equal(await table.count(), 1, `${id}: tabela de dados`);
      await table.locator("summary").click();
      assert.ok((await table.locator("tbody tr").count()) > 0, `${id}: tabela com linhas`);
      assert.ok(await table.locator("caption").textContent());
    }
    assert.ok((await page.locator("#heatmap details.data-table tbody tr").count()) === 12, "heatmap: tabela mensal");
    // com todas as tabelas abertas, o axe ainda passa
    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("filtro por ano: aplica, vai para a URL, sobrevive ao recarregar e limpa", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    const before = await page.locator("#heroTotal").textContent();
    const year = page.locator('#years button[data-filter="year"]').first();
    const value = await year.getAttribute("data-value");
    await year.click();
    assert.equal(await page.locator(`#years button[data-value="${value}"]`).getAttribute("aria-pressed"), "true");
    assert.match(page.url(), new RegExp(String(value)), "o filtro vai para a URL");
    // o ano tambem fica marcado na barra de filtros, e o status conta o recorte
    assert.equal(await page.locator(`#filterYears button[data-value="${value}"]`).getAttribute("aria-pressed"), "true");
    assert.match((await page.locator("#filterStatus").textContent()) || "", /no recorte/);
    await page.waitForFunction((b) => document.getElementById("heroTotal")?.textContent !== b, before);

    // o foco continua no controle clicado (filtros redesenham o painel)
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-filter")), "year");

    // filtro cruzado: o grafico de meses passa a mostrar so o ano escolhido
    const monthsFiltered = await page.locator("#months .bar-value").allTextContents();

    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.locator(`#years button[data-value="${value}"]`).getAttribute("aria-pressed"), "true", "o filtro vem da URL");
    assert.deepEqual(await page.locator("#months .bar-value").allTextContents(), monthsFiltered);

    await page.locator("#filterClear").click();
    assert.equal(await page.locator(`#years button[data-value="${value}"]`).getAttribute("aria-pressed"), "false");
    assert.doesNotMatch(page.url(), new RegExp(`=${value}`));
    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("filtro por nota no dot plot e combinacao com outro filtro", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    const bin = page.locator('.dot-bin[data-filter="rating"]').nth(7);
    const name = (await bin.textContent())?.replace(/\s+/g, " ").trim();
    assert.match(name || "", /Nota 4: \d+ filmes?/, "nome acessivel do botao vem do texto");
    await bin.click();
    assert.equal(await page.locator('.dot-bin[data-filter="rating"][aria-pressed="true"]').count(), 1);
    await page.locator('#weekdays button[data-filter="weekday"]').first().click();
    assert.equal(await page.locator("[data-clear]").count(), 2, "dois filtros ativos");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("heatmap: dias navegaveis por teclado e Enter abre o detalhe", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    const tabStops = page.locator('#heatmap [data-day][role="button"][tabindex="0"]');
    assert.equal(await tabStops.count(), 1, "so um dia entra no Tab (roving tabindex)");
    await tabStops.focus();
    const first = await page.evaluate(() => document.activeElement?.getAttribute("data-day"));
    await page.keyboard.press("ArrowRight");
    const second = await page.evaluate(() => document.activeElement?.getAttribute("data-day"));
    assert.ok(second && first && second > first, "seta para a direita vai ao proximo dia com filme");
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-day")), first);
    await page.keyboard.press("End");
    const last = await page.evaluate(() => document.activeElement?.getAttribute("data-day"));
    assert.ok(last && last > /** @type {string} */ (second));

    await page.keyboard.press("Enter");
    const dialog = page.locator("dialog#drill");
    await dialog.waitFor({ state: "visible" });
    assert.ok((await page.locator("#drillList li").count()) > 0, "o detalhe lista os filmes do dia");
    const violations = await runAxe(page, { include: "dialog#drill" });
    assert.equal(violations.length, 0, formatViolations(violations));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("celular: graficos cabem na tela e nao ha rolagem horizontal", async () => {
  const { context, page, errors } = await instrumentedPage(browser, { viewport: { width: 360, height: 780 } });
  try {
    await open(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `rolagem horizontal de ${overflow}px`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
