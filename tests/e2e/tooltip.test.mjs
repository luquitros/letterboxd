// Dica dos graficos do painel (lib/tip.js): segue o ponteiro, aparece no foco e num toque, mostra o
// valor e a parte do total, esconde a dica nativa so durante o hover e some quando o grafico e
// redesenhado ou com Esc.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ensurePublicSite, instrumentedPage, launch, PUBLIC_SITE, startServer } from "./helpers.mjs";

let server;
let browser;
before(async () => {
  ensurePublicSite();
  server = await startServer(PUBLIC_SITE);
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** @param {(page: import("playwright").Page) => Promise<void>} check @param {object} [options] */
async function dashboard(check, options = {}) {
  const { page, context, errors, external } = await instrumentedPage(browser, options);
  page.setDefaultTimeout(8000);
  try {
    await page.goto(server.url + "/dashboard.html", { waitUntil: "networkidle" });
    await check(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await context.close();
  }
}

/** @param {import("playwright").Page} page */
const tip = (page) => page.locator(".chart-tip");

/** @param {import("playwright").Locator} el */
async function settle(el) {
  await el.scrollIntoViewIfNeeded();
  await el.page().waitForTimeout(150); // a dica fecha ao rolar; espera a rolagem acabar
}

test("mouse: valor, parte do total e acao, seguindo o ponteiro, sem a dica nativa por cima", async () => {
  await dashboard(async (page) => {
    const col = page.locator("#years .col").nth(1);
    await settle(col);
    const title = await col.getAttribute("title");
    assert.match(title || "", /^\d{4}: /);
    const box = await col.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20);
    await tip(page).waitFor();
    const lines = (await tip(page).innerText()).split("\n");
    assert.equal(lines[0], title?.split(": ")[0]);
    assert.equal(lines[1], title?.split(": ")[1]);
    assert.match(lines[2], /^\d+(,\d)?% do total$/);
    assert.match(lines[3], /clique para filtrar|clique para tirar o filtro/);
    assert.equal(await tip(page).getAttribute("aria-hidden"), "true");
    assert.equal(await col.getAttribute("title"), null, "a dica nativa nao abre por cima");

    const first = await tip(page).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 60);
    const second = await tip(page).boundingBox();
    assert.ok(first && second && second.y < first.y, "a dica acompanha o ponteiro");
    const viewport = page.viewportSize();
    assert.ok(second && viewport && second.x >= 0 && second.x + second.width <= viewport.width);

    await page.mouse.move(2, 2);
    await tip(page).waitFor({ state: "hidden" });
    assert.equal(await col.getAttribute("title"), title, "o title volta: continua sendo a descricao acessivel");
  });
});

test("teclado: o foco mostra a dica acima da marca; Esc e Tab fecham", async () => {
  await dashboard(async (page) => {
    const button = page.locator("#years button.col").nth(2);
    await settle(button);
    await button.focus();
    await tip(page).waitFor();
    const [mark, card] = [await button.boundingBox(), await tip(page).boundingBox()];
    assert.ok(mark && card && card.y + card.height <= mark.y + 1, "acima da coluna");
    assert.ok(await button.getAttribute("title"), "no foco o title fica");
    await page.keyboard.press("Escape");
    await tip(page).waitFor({ state: "hidden" });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await tip(page).waitFor();
    await page.keyboard.press("Tab");
    assert.ok(await tip(page).isHidden() || (await page.evaluate(() => document.activeElement?.matches(".col, .bar-row"))));
  });
});

test("redesenho apos filtrar nao deixa dica solta; o grafico mensal segue com o proprio cursor", async () => {
  await dashboard(async (page) => {
    const col = page.locator("#years button.col").nth(3);
    await settle(col);
    await col.hover();
    await tip(page).waitFor();
    await col.click();
    // o grafico foi redesenhado: a dica, se houver, e da coluna nova sob o ponteiro
    const pressed = page.locator("#years button.col[aria-pressed='true']");
    if (await tip(page).isVisible()) assert.match(await tip(page).innerText(), /clique para tirar o filtro/);
    assert.equal(await pressed.count(), 1);
    await page.mouse.move(2, 2);
    await tip(page).waitFor({ state: "hidden" });
    assert.equal(await page.locator("[data-tip]").count(), 0, "nenhum title preso");

    const plot = page.locator(".month-plot");
    if (await plot.count()) {
      await settle(plot);
      const box = await plot.boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      assert.ok(await tip(page).isHidden(), "sem dica sobre o explorador do mes");
    }
  });
});

test("toque: marca sem acao mostra a dica e ela some sozinha; botao de filtro so filtra", async () => {
  await dashboard(
    async (page) => {
      const quiet = page.locator(":not(.month-plot) > .chart-svg rect:not([data-omitted])").nth(1);
      await settle(quiet);
      await quiet.tap();
      await tip(page).waitFor();
      assert.ok((await tip(page).innerText()).length > 0);
      await tip(page).waitFor({ state: "hidden", timeout: 4000 });

      const filter = page.locator("#years button.col").first();
      await settle(filter);
      await filter.tap();
      assert.ok(await tip(page).isHidden());
    },
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  );
});
