// Primeira pintura da capa e do painel, como o Lighthouse do CI as mede (tela de celular, scripts
// chegando depois da primeira pintura). O que o JS monta nao pode empurrar o que ja foi pintado
// (CLS), e o maior conteudo tem de estar na primeira pintura, sem esperar os scripts (LCP).
// Sem JS ou com a pagina aberta do disco, nada pode ficar escondido a espera de um script.

import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { ensurePublic1300Site, ensureSite, instrumentedPage, launch, PUBLIC_1300_SITE, startServer } from "./helpers.mjs";

const PHONE = { width: 412, height: 823 }; // tela emulada pelo Lighthouse
const SCRIPT_DELAY = 800; // ms de atraso em cada .js: a primeira pintura acontece antes deles
const MAX_SHIFT = 0.025; // o CI reprova acima de 0,1; aqui a folga avisa antes

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {Awaited<ReturnType<typeof startServer>>} */
let localServer;
/** @type {import("playwright").Browser} */
let browser;

before(async () => {
  ensurePublic1300Site();
  server = await startServer(PUBLIC_1300_SITE);
  localServer = await startServer(ensureSite());
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.close();
  await localServer?.close();
});

/**
 * Abre a pagina com os scripts atrasados e devolve deslocamentos e candidatos a LCP, com o
 * instante em que a pagina saiu de js-pending (montagem pronta).
 * @param {string} path
 */
async function loadWithLateScripts(path, base = server) {
  const { context, page, errors, external } = await instrumentedPage(browser, { viewport: PHONE });
  await page.route("**/*.js", async (route) => {
    await new Promise((done) => setTimeout(done, SCRIPT_DELAY));
    await route.fallback();
  });
  await page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    const paint = (w.__paint = { pending: /** @type {number | null} */ (null), ready: /** @type {number | null} */ (null), shifts: /** @type {any[]} */ ([]), lcp: /** @type {any[]} */ ([]) });
    /** @param {Node | null | undefined} node */
    const label = (node) => (node instanceof Element ? (node.id ? `#${node.id}` : `${node.tagName.toLowerCase()}.${node.className}`) : "?");
    new PerformanceObserver((list) => {
      for (const entry of /** @type {any[]} */ (list.getEntries())) {
        if (!entry.hadRecentInput) paint.shifts.push({ value: entry.value, at: Math.round(entry.startTime), nodes: (entry.sources || []).map((/** @type {any} */ s) => label(s.node)) });
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of /** @type {any[]} */ (list.getEntries())) paint.lcp.push({ at: Math.round(entry.startTime), size: entry.size, node: label(entry.element) });
    }).observe({ type: "largest-contentful-paint", buffered: true });
    const watch = () =>
      new MutationObserver(() => {
        const pending = document.documentElement.classList.contains("js-pending");
        if (pending && paint.pending === null) paint.pending = performance.now();
        if (!pending && paint.pending !== null && paint.ready === null) paint.ready = performance.now();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    if (document.documentElement) watch();
    else
      new MutationObserver((_, observer) => {
        if (!document.documentElement) return;
        observer.disconnect();
        watch();
      }).observe(document, { childList: true });
  });
  await page.goto(`${base.url}/${path}`);
  await page.waitForFunction(() => /** @type {any} */ (window).__paint.ready !== null, null, { timeout: 15000 });
  // deixa o navegador pintar e registrar o que a montagem mudou
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 200)))));
  const result = await page.evaluate(() => ({
    .../** @type {any} */ (window).__paint,
    fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null,
  }));
  await context.close();
  return { ...result, errors, external };
}

// Blocos do topo que a montagem atualiza no lugar: nem um pixel de deslocamento.
const STEADY = {
  "index.html": [],
  "dashboard.html": ["#heroTitle", "#heroLead", ".kpis", "#filters"],
};

describe("primeira pintura (como o Lighthouse do CI)", () => {
  for (const [path, steady] of Object.entries(STEADY)) {
    for (const local of [false, true]) {
      test(`${path} (${local ? "local" : "público"}): a montagem por JS nao desloca o que ja foi pintado e nao cria um LCP tardio`, async () => {
        const r = await loadWithLateScripts(path, local ? localServer : server);
        assert.deepEqual(r.errors, [], "sem erros de console");
        assert.deepEqual(r.external, [], "sem requisicoes externas");
        assert.ok(r.pending !== null, "a pagina comeca em js-pending");
        assert.ok(r.fcp !== null && r.fcp < r.ready, `a primeira pintura (${Math.round(r.fcp)} ms) vem antes da montagem (${Math.round(r.ready)} ms)`);

        const cls = r.shifts.reduce((sum, /** @type {{ value: number }} */ s) => sum + s.value, 0);
        assert.ok(cls < MAX_SHIFT, `CLS ${cls.toFixed(4)} >= ${MAX_SHIFT}: ${JSON.stringify(r.shifts)}`);
        const moved = r.shifts.flatMap((/** @type {{ nodes: string[] }} */ s) => s.nodes).filter((/** @type {string} */ n) => steady.includes(n));
        assert.deepEqual(moved, [], `o topo ficou parado: ${JSON.stringify(r.shifts)}`);

        // candidato a LCP pintado depois da montagem: o LCP passaria a depender dos scripts
        const late = r.lcp.filter((/** @type {{ at: number }} */ e) => e.at >= r.ready);
        assert.deepEqual(late, [], `LCP antes da montagem: ${JSON.stringify(r.lcp)}`);
        assert.ok(r.lcp.length > 0, "algum conteudo entra na primeira pintura");
      });
    }
  }

  test("sem JS ou aberto do disco, nada fica escondido a espera do script", async () => {
    /** @param {import("playwright").Page} page @param {string} selector */
    const visibility = (page, selector) => page.locator(selector).evaluate((el) => getComputedStyle(el).visibility);

    const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: PHONE });
    const page = await noJs.newPage();
    await page.goto(`${server.url}/index.html`);
    assert.equal(await page.locator("html.js-pending").count(), 0);
    assert.equal(await visibility(page, ".entry-cards"), "visible");
    await page.goto(`${server.url}/dashboard.html`);
    assert.equal(await page.locator("html.js-pending").count(), 0);
    assert.equal(await visibility(page, "#tempo"), "visible");
    await noJs.close();

    const disk = await browser.newContext({ viewport: PHONE });
    const local = await disk.newPage();
    for (const [file, section] of [["index.html", ".entry-cards"], ["dashboard.html", "#tempo"]]) {
      await local.goto(pathToFileURL(join(PUBLIC_1300_SITE, file)).href);
      assert.equal(await local.locator("html.js-pending").count(), 0, `${file} em file:// nao espera modulos`);
      assert.equal(await local.locator("#fileWarning").isVisible(), true, `${file}: aviso de file:// visivel`);
      assert.equal(await visibility(local, section), "visible", `${file}: ${section} visivel`);
    }
    await disk.close();
  });
});
