// Paginas principais: carregam sem erro de console, sem rede externa, com CSP, sem violacoes
// do axe (WCAG 2.1 AA) em desktop e celular, e sem executar HTML vindo dos titulos.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ensureSite, formatViolations, instrumentedPage, launch, runAxe, startServer } from "./helpers.mjs";

const PAGES = ["index.html", "dashboard.html", "wrapped_generator.html", "mapa_cinema.html"];
const VIEWPORTS = { desktop: { width: 1280, height: 900 }, celular: { width: 390, height: 844 } };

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

for (const name of PAGES) {
  describe(name, () => {
    for (const [label, viewport] of Object.entries(VIEWPORTS)) {
      test(`${label}: sem erros de console, sem rede externa e sem violacoes do axe`, async () => {
        const { context, page, errors, external } = await instrumentedPage(browser, { viewport });
        try {
          await page.goto(`${server.url}/${name}`, { waitUntil: "networkidle" });
          assert.deepEqual(errors, [], `erros de console:\n${errors.join("\n")}`);
          assert.deepEqual(external, [], "a pagina nao deve buscar nada fora do site (alem dos posteres)");
          const violations = await runAxe(page);
          assert.equal(violations.length, 0, formatViolations(violations));
        } finally {
          await context.close();
        }
      });
    }

    test("tem CSP sem 'unsafe-inline' para scripts e nao executa HTML dos titulos", async () => {
      const { context, page, errors } = await instrumentedPage(browser);
      try {
        await page.goto(`${server.url}/${name}`, { waitUntil: "networkidle" });
        const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', "content");
        assert.ok(csp, "falta a meta de Content-Security-Policy");
        const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src")) || "";
        assert.ok(!scriptSrc.includes("unsafe-inline") && !scriptSrc.includes("unsafe-eval"), scriptSrc);
        assert.match(csp, /object-src 'none'/);
        assert.match(csp, /base-uri 'none'/);
        // o fixture tem um titulo '</script><img src=x onerror=...>': nada disso pode virar elemento
        assert.equal(await page.evaluate(() => /** @type {any} */ (window).__xss), undefined);
        assert.equal(await page.locator('img[src="x"]').count(), 0);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  });
}

test("posteres: dimensoes explicitas, lazy fora da primeira dobra e sem imagem quebrada", async () => {
  const { context, page } = await instrumentedPage(browser);
  try {
    await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
    const posters = await page.locator("img").evaluateAll((imgs) =>
      imgs.map((img) => {
        const el = /** @type {HTMLImageElement} */ (img);
        return { w: el.getAttribute("width"), h: el.getAttribute("height"), alt: el.getAttribute("alt"), loading: el.loading, ok: el.complete && el.naturalWidth > 0, lazyLoaded: el.loading === "lazy" };
      }),
    );
    assert.ok(posters.length > 0, "o fixture tem posteres");
    for (const p of posters) {
      assert.ok(p.w && p.h, "toda imagem precisa de width/height (evita CLS)");
      assert.notEqual(p.alt, null, "toda imagem precisa de alt");
    }
    // cada imagem visivel e levada a tela (o lazy so carrega perto do viewport) e tem de carregar
    // o logo da TMDB e um SVG so com viewBox (arquivo oficial, sem alteracao): decode() nao se aplica
    // a ele, e o proprio teste dos creditos o cobre
    const visible = page.locator("img:visible:not([src*='tmdb-logo'])");
    const count = await visible.count();
    for (let i = 0; i < count; i++) await visible.nth(i).scrollIntoViewIfNeeded();
    // espera cada imagem terminar de carregar e decodificar: so o networkidle deixava corrida
    // (naturalWidth ainda 0 com a resposta ja recebida)
    const broken = await visible.evaluateAll(async (imgs) => {
      const all = /** @type {HTMLImageElement[]} */ (imgs);
      await Promise.all(all.map((img) => img.decode().catch(() => undefined)));
      return all.filter((img) => !(img.naturalWidth > 0)).map((img) => img.currentSrc);
    });
    assert.ok(count > 0);
    assert.deepEqual(broken, []);
  } finally {
    await context.close();
  }
});

test("navegacao por teclado: o Tab percorre links e controles com foco visivel", async () => {
  const { context, page } = await instrumentedPage(browser);
  try {
    await page.goto(`${server.url}/index.html`, { waitUntil: "networkidle" });
    /** @type {string[]} */
    const seen = [];
    // anda com Tab ate o foco dar a volta: todo elemento focado tem de ter contorno visivel
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || !(el instanceof HTMLElement)) return null;
        const style = getComputedStyle(el);
        const again = el.dataset.tabSeen === "1";
        el.dataset.tabSeen = "1";
        return { key: `${el.tagName}:${el.getAttribute("href") || el.id}`, again, outline: style.outlineStyle !== "none" && style.outlineWidth !== "0px" };
      });
      if (!info || info.again) break;
      assert.ok(info.outline, `${info.key} recebeu foco sem contorno visivel`);
      seen.push(info.key);
    }
    assert.ok(seen.length >= 4, `poucos elementos focaveis: ${seen.join(", ")}`);
    assert.ok(seen.some((k) => k.startsWith("A:dashboard")), "o link do dashboard entra no Tab");
  } finally {
    await context.close();
  }
});

// Atribuicao obrigatoria da TMDB (api-terms-of-use, secao 3): logo aprovado, menos proeminente
// que a marca do site, aviso dos Termos em destaque e tudo numa secao de creditos.
const NOTICE = "This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.";

for (const name of ["index.html", "dashboard.html", "wrapped_generator.html"]) {
  for (const [label, viewport] of Object.entries(VIEWPORTS)) {
    test(`${name} (${label}): creditos da TMDB com logo local e o aviso dos Termos`, async () => {
      const { context, page, external } = await instrumentedPage(browser, { viewport });
      try {
        await page.goto(`${server.url}/${name}`, { waitUntil: "networkidle" });
        const section = page.locator("#creditos");
        await section.scrollIntoViewIfNeeded();
        assert.equal(await section.count(), 1);
        assert.equal(await section.getByRole("heading", { name: "Créditos" }).count(), 1);
        assert.equal(await section.locator("p[lang=en]").innerText(), NOTICE);

        const logo = section.locator("a.tmdb-logo img");
        assert.equal(await logo.getAttribute("alt"), "TMDB");
        assert.match((await logo.getAttribute("src")) ?? "", /^static\/vendor\/tmdb-logo\.svg$/, "o logo e um arquivo do proprio site");
        // SVG so com viewBox: decode() rejeita, mas complete + naturalWidth > 0 mostra que carregou
        assert.ok(await logo.evaluate((img) => img.complete && img.naturalWidth > 0), "o logo carregou");
        assert.equal(await section.locator("a.tmdb-logo").getAttribute("href"), "https://www.themoviedb.org/");
        assert.deepEqual(external, [], "o logo nao pode vir de fora do site");

        // "menos proeminente que o logo ou a marca que identifica o aplicativo": o logo e menor e
        // mais discreto que o titulo do site
        const logoBox = await logo.boundingBox();
        const brand = await page.locator(".site-header .brand, header .brand, h1").first().boundingBox();
        assert.ok(logoBox && brand, "logo e marca do site visiveis");
        assert.ok(logoBox.width <= 140 && logoBox.height <= 20, `logo discreto (${logoBox.width}x${logoBox.height})`);
        assert.ok(logoBox.height < brand.height, "o logo da TMDB e menor que a marca do site");

        // sem rolagem horizontal por causa do bloco novo
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "sem rolagem horizontal");
      } finally {
        await context.close();
      }
    });
  }
}
