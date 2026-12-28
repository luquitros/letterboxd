// Wrapped: abre com os dados do site, navega por teclado, troca ano e cor, baixa o PNG
// e le um export enviado pelo usuario (CSVs soltos), tudo sem rede.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { ensureSite, formatViolations, instrumentedPage, launch, runAxe, SITE, startServer } from "./helpers.mjs";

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
const currentSlide = (page) => page.evaluate(() => document.querySelector(".slide:not([hidden])")?.getAttribute("data-index"));

/** @param {import("playwright").Page} page */
async function open(page, query = "") {
  await page.goto(`${server.url}/wrapped_generator.html${query}`, { waitUntil: "networkidle" });
  await page.locator(".slide").first().waitFor({ state: "attached" });
}

test("navegacao: setas, Home/End, botoes e pontos; o foco nao se perde", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    const total = await page.locator(".slide").count();
    assert.ok(total >= 8 && total <= 12, `entre 8 e 12 slides (veio ${total})`);
    assert.equal(await currentSlide(page), "1");

    await page.keyboard.press("ArrowRight");
    assert.equal(await currentSlide(page), "2");
    assert.match(page.url(), /#rolo-2$/);
    await page.keyboard.press("End");
    assert.equal(await currentSlide(page), String(total));
    assert.equal(await page.locator("#next").isDisabled(), true);
    await page.keyboard.press("Home");
    assert.equal(await currentSlide(page), "1");
    assert.equal(await page.locator("#prev").isDisabled(), true);

    await page.locator("#next").click();
    assert.equal(await currentSlide(page), "2");

    // pontos: padrao de abas (so o ativo no Tab) e o foco acompanha a troca
    assert.equal(await page.locator('#dots [role="tab"][tabindex="0"]').count(), 1);
    await page.locator('#dots [role="tab"][aria-selected="true"]').focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await currentSlide(page), "3");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-selected")), "true", "o foco fica no ponto do slide atual");

    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("ano, cor de destaque e nome mudam os slides", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    const pills = page.locator("#yearPills button");
    assert.ok((await pills.count()) >= 2, "seletor de ano com o historico e os anos");
    const year = pills.nth(1);
    const label = (await year.textContent())?.trim();
    await year.click();
    assert.equal(await year.getAttribute("aria-pressed"), "true");
    assert.match(page.url(), new RegExp(String(label)));

    const before = await page.evaluate(() => getComputedStyle(/** @type {HTMLElement} */ (document.getElementById("deck"))).getPropertyValue("--accent"));
    await page.locator("#accentSwatches label").nth(1).click();
    assert.equal(await page.locator("#accentSwatches input").nth(1).isChecked(), true);
    const afterAccent = await page.evaluate(() => getComputedStyle(/** @type {HTMLElement} */ (document.getElementById("deck"))).getPropertyValue("--accent"));
    assert.notEqual(afterAccent, before);

    await page.locator("details.tweaks summary").click();
    await page.locator("#cardName").fill("Fulana");
    await page.waitForFunction(() => document.querySelector(".slide:not([hidden]) .slide-foot")?.textContent?.includes("Fulana"));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("baixar o slide gera um PNG 1080x1920", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    await page.waitForFunction(() => !(/** @type {HTMLButtonElement} */ (document.getElementById("download"))).disabled);
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#download").click()]);
    assert.match(download.suggestedFilename(), /\.png$/);
    const path = await download.path();
    const png = readFileSync(path);
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1920);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("export enviado: le os CSVs no navegador e volta para os dados do site", async () => {
  const { context, page, errors, external } = await instrumentedPage(browser);
  try {
    await open(page);
    const dataDir = `${SITE}-data`;
    await page.locator("details.tweaks summary").click();
    await page.locator("#exportInput").setInputFiles(["watched.csv", "diary.csv", "ratings.csv"].map((f) => join(dataDir, f)));
    await page.locator("#useSiteData").waitFor({ state: "visible" });
    assert.match((await page.locator("#status").textContent()) || "", /\d/);
    assert.ok((await page.locator(".slide").count()) >= 8);
    assert.deepEqual(external, [], "o export nao sai do navegador");

    await page.locator("#useSiteData").click();
    await page.locator("#useSiteData").waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("export invalido mostra erro em texto, sem quebrar a pagina", async () => {
  const { context, page } = await instrumentedPage(browser);
  try {
    await open(page);
    await page.locator("details.tweaks summary").click();
    await page.locator("#exportInput").setInputFiles({ name: "watched.csv", mimeType: "text/csv", buffer: Buffer.from("isto,nao\ne,um export\n") });
    await page.waitForFunction(() => /** @type {HTMLElement} */ (document.getElementById("status")).textContent !== "Carregando dados…");
    assert.ok((await page.locator("#status").textContent())?.length);
    assert.ok((await page.locator(".slide").count()) >= 1, "os slides anteriores continuam na tela");
  } finally {
    await context.close();
  }
});

test("pagina inicial e mapa: o iframe do mapa carrega dentro da CSP", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
    // o iframe e loading="lazy": so carrega perto da area visivel, como para quem rola a pagina
    await page.locator("iframe.map-frame").scrollIntoViewIfNeeded();
    const frame = page.frameLocator("iframe.map-frame");
    await frame.locator("svg#world").waitFor({ state: "attached" });
    assert.ok((await frame.locator("path[data-iso], path[id]").count()) > 10, "o mapa desenha os paises");
    assert.deepEqual(errors, []);
    assert.ok(readFileSync(join(SITE, "mapa_cinema.html"), "utf8").length < 120_000);
  } finally {
    await context.close();
  }
});

test("PNG de doze colunas preserva o destaque e valores de quatro dígitos", async () => {
  const { context, page } = await instrumentedPage(browser);
  try {
    await open(page);
    const result = await page.evaluate(async () => {
      const { slidePng } = await import("/static/js/wrapped/share.js");
      const items = Array.from({ length: 12 }, (_, i) => ({ label: "dez", value: "9.999", share: 1, on: i === 11 }));
      const slide = { title: "Ano", kicker: "TESTE", id: "teste", blocks: [{ type: "columns", items }] };
      const { blob } = await slidePng(slide, 1, 1, { accent: "#FF8A3D" });
      const image = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      return [image.width, image.height, ...ctx.getImageData(932, 1000, 1, 1).data];
    });
    assert.deepEqual(result, [1080, 1920, 255, 138, 61, 255]);
  } finally {
    await context.close();
  }
});
