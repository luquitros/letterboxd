// Movimento da capa e do painel (ajudantes em lib/motion.js).
// Regras: so transform, opacidade e recorte; nada passa de 700 ms nem fica em loop; a primeira
// pintura nao se mexe (CLS) e o maior conteudo continua sendo o titulo; com "reduzir movimento"
// nada anima. Os outros testes de navegador rodam com "reduzir movimento": este liga o movimento.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ensurePublic1300Site, ensureSite, instrumentedPage, launch, PUBLIC_1300_SITE, startServer } from "./helpers.mjs";

// cores (transicoes de estado que o site ja tinha) so repintam; o resto nao pode mexer no layout
const ALLOWED = new Set(["transform", "opacity", "clipPath", "translate", "scale"]);
const isColor = (/** @type {string} */ prop) => /color$/i.test(prop);
const MAX_DURATION = 700;
const MAX_DELAY = 600;

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** Site local, com o histórico por filme: só nele barras, colunas e dias são clicáveis. */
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
 * Animacoes em curso: alvo, propriedades, duracao, atraso e repeticoes.
 * @param {import("playwright").Page} page
 */
function running(page) {
  return page.evaluate(() =>
    document.getAnimations().map((animation) => {
      const effect = /** @type {KeyframeEffect} */ (animation.effect);
      const target = /** @type {Element} */ (effect.target);
      const timing = effect.getTiming();
      const props = new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)));
      for (const key of ["offset", "computedOffset", "easing", "composite"]) props.delete(key);
      const name = typeof target.className === "string" && target.className ? target.className : target.tagName;
      return { target: name, props: [...props], duration: Number(timing.duration), delay: Number(timing.delay ?? 0), iterations: Number(timing.iterations) };
    }),
  );
}

/** @param {Awaited<ReturnType<typeof running>>} list @param {string} where */
function assertRules(list, where) {
  for (const a of list) {
    assert.deepEqual(a.props.filter((p) => !ALLOWED.has(p) && !isColor(p)), [], `${where}: ${a.target} anima ${a.props.join(", ")}`);
    assert.ok(a.duration > 0 && a.duration <= MAX_DURATION, `${where}: ${a.target} dura ${a.duration} ms`);
    assert.ok(a.delay <= MAX_DELAY, `${where}: ${a.target} espera ${a.delay} ms`);
    assert.equal(a.iterations, 1, `${where}: ${a.target} repete`);
  }
}

/** @param {{ reducedMotion: "reduce" | "no-preference", viewport?: { width: number, height: number } }} opts @param {string} path */
async function open(opts, path, base = server) {
  const opened = await instrumentedPage(browser, opts);
  await opened.page.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__shift = 0;
    w.__lcp = [];
    new PerformanceObserver((list) => {
      for (const e of /** @type {any[]} */ (list.getEntries())) if (!e.hadRecentInput) w.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      // o titulo e trocado na montagem (o no original sai do DOM): o que importa e nao vir do que anima
      for (const e of /** @type {any[]} */ (list.getEntries())) w.__lcp.push(e.element?.closest?.(".entry-card, .wrapped-page .reveal, .b-counter") ? "animado" : e.element?.id || "?");
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  await opened.page.goto(`${base.url}/${path}`);
  await opened.page.waitForFunction(() => !document.documentElement.classList.contains("js-pending"));
  return opened;
}

describe("movimento", () => {
  test("capa: os atalhos entram uma vez, sem mexer no layout nem no LCP", async () => {
    for (const viewport of [{ width: 1280, height: 900 }, { width: 412, height: 823 }]) {
      const { context, page, errors } = await open({ reducedMotion: "no-preference", viewport }, "index.html");
      try {
        const card = page.locator(".entry-card--accent");
        await card.hover();
        const list = await running(page);
        assert.ok(list.some(a => a.target === "I"), "as barras da prévia respondem ao ponteiro");
        assert.ok(!list.some(a => /hero|display/.test(a.target)), "a entrada não anima o título");
        assertRules(list, `capa ${viewport.width}`);
        await page.waitForTimeout(1500);
        assert.deepEqual(await running(page), [], "nada continua animando");
        const { shift, lcp } = await page.evaluate(() => ({ shift: /** @type {any} */ (window).__shift, lcp: /** @type {any} */ (window).__lcp }));
        assert.ok(shift < 0.01, `CLS ${shift}`);
        assert.ok(lcp.length && !lcp.includes("animado"), `LCP: ${lcp}`);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  });

  test("painel: troca de ano desliza o destaque e redesenha os graficos, com os numeros ja certos", async () => {
    const { context, page, errors } = await open({ reducedMotion: "no-preference" }, "dashboard.html");
    try {
      assertRules(await running(page), "painel ao abrir");
      await page.waitForTimeout(1500);
      assert.deepEqual(await running(page), []);

      const years = await page.$$eval("#filterYears .pills button[data-value]", (b) => b.map((x) => /** @type {HTMLElement} */ (x).dataset.value).filter(Boolean));
      const year = years[Math.floor(years.length / 2)];
      await page.locator(`#filterYears button[data-value="${year}"]`).click();
      const now = await page.evaluate(() => ({ title: document.getElementById("heroEyebrow")?.textContent }));
      assert.equal(now.title, `programa pessoal · ${year}`, "o titulo troca no mesmo quadro");
      const list = await running(page);
      assertRules(list, "troca de ano");
      const targets = list.map((a) => a.target);
      assert.ok(targets.includes("pill-ghost"), `destaque deslizando: ${targets}`);
      await page.locator("#annual").scrollIntoViewIfNeeded();
      await page.waitForSelector("#annual.in-view");
      const charts = await running(page);
      assertRules(charts, "entrada dos gráficos");
      assert.ok(charts.map(a => a.target).some((t) => t.includes("col-bar") || t.includes("bar-fill")), "barras redesenhadas");

      await page.waitForTimeout(1500);
      assert.deepEqual(await running(page), [], "nada continua animando");
      assert.equal(await page.locator(".pill-ghost").count(), 0, "a copia do destaque some");
      assert.equal(await page.locator(".pill.is-arriving").count(), 0);
      assert.equal(await page.getAttribute(`#filterYears button[data-value="${year}"]`, "aria-pressed"), "true");
      assert.ok((await page.evaluate(() => /** @type {any} */ (window).__shift)) < 0.01);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("painel: o hover desliza em barras, colunas, dias e atalhos, sem mexer no layout", async () => {
    const { context, page, errors } = await open({ reducedMotion: "no-preference" }, "dashboard.html", localServer);
    try {
      await page.waitForTimeout(1500);
      const targets = ["button.bar-row", "button.col", ".heat[data-day]", ".insight--action", ".btn:not(:disabled)"];
      for (const selector of targets) {
        const el = page.locator(selector).first();
        assert.ok(await el.count(), `${selector} existe no painel local`);
        await el.scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(300);
        await el.hover();
        const list = await running(page);
        assert.ok(list.length, `${selector} responde ao ponteiro`);
        assertRules(list, `hover em ${selector}`);
      }
      await page.waitForTimeout(800);
      assert.deepEqual(await running(page), [], "nada continua animando");
      assert.ok((await page.evaluate(() => /** @type {any} */ (window).__shift)) < 0.01, "hover não desloca o layout");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("capa: o atalho da primeira tela leva ao botão de importar", async () => {
    const { context, page, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 } }, "index.html");
    try {
      const jump = page.locator("#importJump");
      assert.ok((await jump.boundingBox()).y < 844, "atalho na primeira tela");
      await jump.click();
      await page.waitForFunction(() => document.activeElement?.id === "pickExport");
      await page.waitForTimeout(900);
      const box = await page.locator("#pickExport").boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= 844, `botão visível depois do atalho (y = ${box.y})`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("com reduzir movimento, nada anima", async () => {
    for (const path of ["index.html", "dashboard.html"]) {
      const { context, page } = await open({ reducedMotion: "reduce" }, path);
      try {
        assert.deepEqual(await running(page), [], path);
        if (path === "dashboard.html") {
          const year = await page.$eval("#filterYears .pills button[data-value]:not([data-value=''])", (b) => /** @type {HTMLElement} */ (b).dataset.value);
          await page.locator(`#filterYears button[data-value="${year}"]`).click();
          await page.locator(".nav a").first().hover();
          for (const selector of [".bar-row", ".heat[data-day]"]) {
            const el = page.locator(selector).first();
            if (await el.count()) await el.hover();
          }
          assert.deepEqual(await running(page), [], "troca de ano e hover");
          assert.equal(await page.locator(".pill-ghost").count(), 0);
        }
      } finally {
        await context.close();
      }
    }
  });
});

for (const reducedMotion of ["no-preference", "reduce"]) {
  test(`Wrapped: entrada, contagem e gráficos com ${reducedMotion}`, async () => {
    const { context, page, errors } = await open({ reducedMotion }, "wrapped_generator.html", localServer);
    try {
      const reduce = reducedMotion === "reduce";
      await page.waitForTimeout(1500);
      assert.deepEqual(await running(page), []);
      const { shift, lcp } = await page.evaluate(() => ({ shift: window.__shift, lcp: window.__lcp }));
      assert.ok(shift < 0.01, `CLS ${shift}`);
      assert.ok(lcp.length && !lcp.includes("animado"), `LCP: ${lcp}`);
      const total = page.locator("#slide-total .b-big-value:not(.b-counter)");
      const final = await total.textContent();
      await page.keyboard.press("ArrowRight");
      assert.equal(await total.textContent(), final);
      assert.equal(await page.locator('.b-counter[aria-hidden="true"]').count(), reduce ? 0 : 1);
      const entry = await running(page);
      assertRules(entry, "entrada");
      if (reduce) assert.deepEqual(entry, []);
      else assert.ok(entry.some((a) => a.target === "b-lead" && a.delay > 0));
      await page.waitForTimeout(1500);
      assert.equal(await page.locator(".b-counter").count(), 0);
      assert.deepEqual(await running(page), []);
      for (const [id, target] of [["semana", "I"], ["arquetipo", "bar-fill"]]) {
        await page.locator(`[aria-controls="slide-${id}"]`).click();
        const list = await running(page);
        assertRules(list, id);
        if (reduce) assert.deepEqual(list, []);
        else assert.ok(list.some((a) => a.target === target && a.props.includes("transform")), id);
        await page.waitForTimeout(1500);
        assert.deepEqual(await running(page), []);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("Wrapped no celular: o título estático é o LCP antes da montagem dos slides", async () => {
  const { context, page, errors } = await open(
    { reducedMotion: "no-preference", viewport: { width: 390, height: 844 } },
    "wrapped_generator.html", localServer,
  );
  try {
    await page.locator("#slide-abertura").waitFor();
    await page.waitForTimeout(1500);
    const { shift, lcp } = await page.evaluate(() => ({ shift: window.__shift, lcp: window.__lcp }));
    assert.ok(shift < 0.01, `CLS ${shift}`);
    assert.equal(lcp.at(-1), "pageTitle");
    assert.deepEqual(await running(page), []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
