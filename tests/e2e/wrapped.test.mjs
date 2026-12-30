// Wrapped: abre com os dados do site, navega por teclado, troca ano e cor, baixa o PNG
// e le um export enviado pelo usuario (CSVs soltos), tudo sem rede.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "../../src/letterboxd/static/vendor/fflate.js";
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

test("navegacao: setas, Home/End, botoes e indice; o foco nao se perde", async () => {
  const { context, page, errors } = await instrumentedPage(browser);
  try {
    await open(page);
    const total = await page.locator(".slide").count();
    assert.ok(total >= 8 && total <= 14, `entre 8 e 14 slides (veio ${total})`);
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

    await page.locator("#browse").click();
    // indice: padrao de abas (so o ativo no Tab) e o foco acompanha a troca
    assert.equal(await page.locator('#dots [role="tab"][tabindex="0"]').count(), 1);
    await page.locator('#dots [role="tab"][aria-selected="true"]:focus').waitFor();
    await page.keyboard.press("ArrowRight");
    assert.equal(await currentSlide(page), "3");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-selected")), "true", "o foco fica na aba do slide atual");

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
    const years = page.locator("#year option");
    assert.ok((await years.count()) >= 2, "seletor de ano com o historico e os anos");
    const label = await years.nth(1).textContent();
    await page.locator("#year").selectOption({ index: 1 });
    assert.equal(await page.locator("#year").inputValue(), label);
    assert.match(page.url(), new RegExp(String(label)));

    const before = await page.evaluate(() => getComputedStyle(/** @type {HTMLElement} */ (document.getElementById("deck"))).getPropertyValue("--accent"));
    await page.locator("#accentSwatches label").nth(1).click();
    assert.equal(await page.locator("#accentSwatches input").nth(1).isChecked(), true);
    const afterAccent = await page.evaluate(() => getComputedStyle(/** @type {HTMLElement} */ (document.getElementById("deck"))).getPropertyValue("--accent"));
    assert.notEqual(afterAccent, before);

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
    await page.locator("#historyLabel").waitFor();
    await page.locator("details.tweaks summary").click();
    await page.locator("#useSiteData").waitFor({ state: "visible" });
    assert.match((await page.locator("#status").textContent()) || "", /\d/);
    assert.ok((await page.locator(".slide").count()) >= 8);
    assert.deepEqual(external, [], "o export nao sai do navegador");

    page.once("dialog", (dialog) => dialog.dismiss());
    await page.locator("#useSiteData").click();
    assert.ok(await page.evaluate(() => sessionStorage.length));
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#useSiteData").click();
    await page.locator("#pickExport").waitFor();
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
    await page.locator("#status.is-error").waitFor();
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
    const loaded = await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.endsWith("/mapa_cinema.html")));
    assert.equal(loaded, false, "o mapa aguarda a rolagem até perto da seção");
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

// Somente dois CSVs, sem dados da TMDB ou histórico anterior.
function yearZip() {
  const diary = ["Date,Name,Year,Rating,Rewatch,Watched Date"];
  const ratings = ["Date,Name,Year,Rating"];
  const titles = ["O último bonde", "Dois sóis", "A ponte de papel", "Sábado no mar"];
  const months = [6, 4, 11, 7, 8, 12, 9, 3, 6, 5, 9, 14];
  for (const [m, count] of months.entries()) {
    for (let i = 0; i < count; i++) {
      const date = `2024-${String(m + 1).padStart(2, "0")}-${String(i * 2 + 1).padStart(2, "0")}`;
      const repeat = i < titles.length && m > 0 && m <= 5 - i;
      const name = repeat || (!m && i < titles.length) ? titles[i] : `Filme ${diary.length}`;
      const year = titles.includes(name) ? 2023 : 1980 + (diary.length % 45);
      diary.push(`${date},${name},${year},,${repeat ? "Yes" : ""},${date}`);
      if (!repeat) ratings.push(`${date},${name},${year},${[4, 3.5, 2, 4, 2.5, 3.5, 4.5, 3, 4, 1.5, 5][diary.length % 11]}`);
    }
  }
  return { name: "cinema.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync({
    "diary.csv": strToU8(diary.join("\n")), "ratings.csv": strToU8(ratings.join("\n")),
  })) };
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`ZIP do diário e notas em ${viewport.width}px: teclado, acessibilidade e PNG`, async () => {
    const { context, page, errors, external } = await instrumentedPage(browser, { viewport });
    try {
      await open(page);
      await page.locator("#exportInput").setInputFiles(yearZip());
      await page.locator("#useSiteData").waitFor({ state: "attached" });
      await page.waitForFunction(() => !document.getElementById("useSiteData").hidden);
      assert.equal(await page.locator("#status").innerText(), "80 filmes · 94 sessões");
      for (const selector of ["#year", "#deck", "#browse", "#download", "#downloadAll"]) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= viewport.height, selector);
      }
      const ids = await page.locator(".slide").evaluateAll((els) => els.map((el) => el.dataset.id));
      assert.equal(ids.length, 12, ids.join(", "));
      const charts = { semana: 7, meses: 12, regua: 10, revisitas: 0 };
      for (const [id, length] of Object.entries(charts)) {
        assert.ok(ids.includes(id), id);
        await page.keyboard.press("Home");
        for (let i = 0; i < ids.indexOf(id); i++) await page.keyboard.press("ArrowRight");
        const slide = page.locator("#slide-" + id);
        assert.ok(await slide.isVisible());
        assert.equal(await slide.locator(".b-columns li").count(), length);
        if (length) assert.ok(await slide.locator(".b-columns .is-on").count());
        else assert.equal(await slide.locator(".b-items li").count(), 4);
        assert.ok(await slide.locator(".slide-body").evaluate((body) => body.scrollHeight <= body.clientHeight + 1));
        const violations = await runAxe(page);
        assert.equal(violations.length, 0, formatViolations(violations));
        const dir = process.env.WRAPPED_CAPTURES;
        if (dir) {
          await slide.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
          await page.screenshot({ path: join(dir, `${id}-${viewport.width}-tela.png`) });
        }
        const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#download").click()]);
        assert.ok(download.suggestedFilename().endsWith(`-${id}.png`));
        const png = readFileSync(await download.path());
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920]);
        if (dir) await download.saveAs(join(dir, `${id}-${viewport.width}-story.png`));
      }
      assert.deepEqual(external, []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}


test("celular: índice por título e personalização sem perder o slide", async () => {
  const { context, page, errors } = await instrumentedPage(browser, {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  try {
    await open(page);
    await page.locator("#browse").tap();
    await page.locator("#dots button").nth(2).tap();
    assert.equal(await currentSlide(page), "3");
    assert.equal(await page.locator("#dots").isVisible(), false);
    await page.locator("#customize").tap();
    await page.locator("#accentSwatches label").nth(2).tap();
    await page.locator("#cardName").fill("Ana");
    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
    await page.getByRole("button", { name: "Concluir" }).tap();
    assert.equal(await page.locator("#appearance").isVisible(), false);
    assert.equal(await currentSlide(page), "3");
    assert.match(await page.locator(".slide:visible .slide-foot").innerText(), /Ana · cinema/);
    assert.ok(await page.locator("#accent-azul").isChecked());
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator("#appearance").waitFor();
    assert.equal(await page.locator("#cardName").inputValue(), "Ana");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
