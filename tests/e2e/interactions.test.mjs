// Fluxos interativos com o histórico público e com o arquivo da própria aba.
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

async function visit(path, check, options = {}) {
  const { page, context, errors, external } = await instrumentedPage(browser, options);
  page.setDefaultTimeout(8000);
  try {
    await page.goto(server.url + "/" + path, { waitUntil: "networkidle" });
    await check(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await context.close();
  }
}

const mobile = { viewport: { width: 320, height: 820 }, reducedMotion: "no-preference" };

test("os atalhos da capa levam ao ano e gráfico indicados, mesmo a 320 px", async () => {
  await visit("index.html", async (page) => {
    const year = await page.locator("#kpiBestYear").innerText();
    assert.deepEqual(await page.locator(".metric-link").evaluateAll(links => links.map(a => a.hash)),
      ["#annual", "#tempo", "#tempo", "#notas"]);
    await page.locator("#kpiBestYear").click();
    await page.locator(".month-plot").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("ano"), year);
    assert.equal(new URL(page.url()).hash, "#tempo");
    assert.ok((await page.locator(".month-value").innerText()).includes(year));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  }, mobile);
});

test("teclado e mouse exploram o mês sem revelar contagens protegidas", async () => {
  await visit("dashboard.html?ano=2023#tempo", async (page) => {
    const range = page.getByRole("slider", { name: "Explorar mês do gráfico" });
    await range.press("Home");
    assert.match(await range.getAttribute("aria-valuetext"), /janeiro de 2023, 6 sessões/);
    await range.press("ArrowRight");
    assert.match(await range.getAttribute("aria-valuetext"), /fevereiro de 2023, valor protegido/);
    const plot = page.locator(".month-plot");
    assert.equal(await plot.evaluate(el => el.style.getPropertyValue("--y")), "");
    assert.equal(await page.locator(".month-films").count(), 0);
    await page.getByRole("button", { name: "Próximo mês" }).click();
    assert.equal(await range.inputValue(), "2");
    assert.ok(await plot.evaluate(el => el.style.getPropertyValue("--y")));
    const box = await plot.boundingBox();
    await page.mouse.move(box.x + box.width * .99, box.y + 50);
    assert.equal(await range.inputValue(), "11");
    assert.equal(await page.locator("#timeline tbody tr").count(), 12);
  });
});

test("o diário mostra os filmes do mês, inclui revisitas e distingue zero de lacuna", async () => {
  await visit("dashboard.html", async (page) => {
    const csv = "Date,Name,Year,Rating,Rewatch,Tags,Watched Date\n" +
      "2024-01-01,Primeiro,1999,3,,,2024-01-01\n" +
      "2024-03-01,Segundo,2000,4,,,2024-03-01\n" +
      "2024-03-04,Segundo,2000,4,Yes,,2024-03-04\n";
    await page.locator("#exportInput").setInputFiles({ name: "diary.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.locator(".month-films").waitFor();
    await page.goto(server.url + "/index.html");
    await page.locator("#kpiBestYear").click();
    await page.locator(".month-films").waitFor();
    const top = await page.locator("#tempo").evaluate(el => el.getBoundingClientRect().top);
    assert.ok(top >= 70 && top <= 120, "o atalho deve alinhar o título abaixo do cabeçalho");
    const range = page.locator(".month-plot input");
    await range.press("End");
    await range.press("Enter");
    await page.locator("#drill").waitFor();
    assert.equal(await page.locator("#drillTitle").innerText(), "março de 2024");
    assert.equal(await page.locator("#drillList li").count(), 2);
    for (const row of await page.locator("#drillList li").allTextContents()) assert.match(row, /Segundo/);
    await page.keyboard.press("Escape");
    await range.press("ArrowLeft");
    assert.match(await range.getAttribute("aria-valuetext"), /fevereiro de 2024, 0 sessões/);
    assert.ok(await page.locator(".month-films").isDisabled());
    assert.equal(await page.locator(".month-plot.protected").count(), 0);
    await page.getByRole("button", { name: "Mês anterior" }).click();
    await page.locator(".month-films").click();
    assert.match(await page.locator("#drillList").innerText(), /Primeiro/);
  });
});

test("o rolo volta em gestos curtos, aceita o arraste e tolera trocas sucessivas", async () => {
  await visit("wrapped_generator.html", async (page) => {
    const deck = page.locator("#deck");
    await deck.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const b = await deck.boundingBox();
    const x = b.x + b.width * .7, y = b.y + b.height / 2;
    const current = deck.locator(".slide:not([hidden])");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 25, y, { steps: 3 });
    assert.equal(await deck.locator("[hidden][inert][data-preview]").count(), 1);
    await page.mouse.up();
    await deck.locator("[data-preview]").waitFor({ state: "detached" });
    assert.equal(await current.getAttribute("data-index"), "1");
    await page.mouse.down();
    await page.mouse.move(x - b.width * .36, y, { steps: 4 });
    await page.mouse.up();
    assert.equal(await current.getAttribute("data-index"), "2");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await deck.locator("[data-preview]").waitFor({ state: "detached" });
    assert.equal(new URL(page.url()).hash, "#rolo-2");
    assert.equal(await current.evaluate(el => getComputedStyle(el).transform), "none");
  }, { reducedMotion: "no-preference" });
});

test("toque no gráfico e no rolo funciona inclusive com movimento reduzido", async () => {
  await visit("dashboard.html?ano=2023#tempo", async (page) => {
    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    async function swipe(selector, inspect) {
      const target = page.locator(selector);
      await target.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const box = await target.boundingBox();
      const touch = (type, t) => client.send("Input.dispatchTouchEvent", {
        type, touchPoints: t ? [{ x: box.x + box.width * t, y: box.y + box.height / 2 }] : [],
      });
      await touch("touchStart", .87);
      for (const fraction of [.77, .6, .42, .28, .1]) await touch("touchMove", fraction);
      if (inspect) await inspect();
      await touch("touchEnd");
    }
    await swipe(".month-plot");
    assert.equal(await page.locator(".month-plot input").inputValue(), "1");
    await page.goto(server.url + "/wrapped_generator.html", { waitUntil: "networkidle" });
    await swipe("#deck", async () => assert.equal(await page.locator("#deck.dragging [data-preview]").count(), 1));
    await page.waitForURL(/#rolo-2$/);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await swipe("#deck", async () => assert.equal(await page.locator("#deck.dragging, [data-preview]").count(), 0));
    await page.waitForURL(/#rolo-3$/);
    assert.equal(await page.locator("#deck").evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  }, mobile);
});
