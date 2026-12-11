// Versao publica (a que vai para o GitHub Pages): sem films/film_meta, as paginas continuam
// funcionando com os agregados, sem erro de console e sem violacoes do axe.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ensurePublicSite, formatViolations, instrumentedPage, launch, PUBLIC_SITE, ROOT, runAxe, startServer } from "./helpers.mjs";

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {import("playwright").Browser} */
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

describe("site publico", () => {
  test("a revisao de privacidade aprova a pasta gerada", () => {
    const python = process.env.PYTHON || "python";
    const out = execFileSync(python, ["-m", "letterboxd.privacy", PUBLIC_SITE], { cwd: ROOT, encoding: "utf8" });
    assert.match(out, /nenhum dado privado encontrado/);
    const stats = JSON.parse(readFileSync(join(PUBLIC_SITE, "stats.json"), "utf8"));
    assert.equal(stats.films, undefined);
    assert.equal(stats.public, true);
    // nada do que estava so na pasta privada chega ao site
    const leaks = readdirSync(PUBLIC_SITE, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(html|json|js|css|svg|txt)$/.test(f))
      .filter((f) => /pessoa\.teste@|Filme Apagado|comentario privado/.test(readFileSync(join(PUBLIC_SITE, f), "utf8")));
    assert.deepEqual(leaks, []);
  });

  for (const name of ["index.html", "dashboard.html", "wrapped_generator.html"]) {
    for (const [label, viewport] of Object.entries({ desktop: { width: 1280, height: 900 }, celular: { width: 390, height: 844 } })) {
      test(`${name} (${label}): sem historico embutido, sem erros e sem violacoes do axe`, async () => {
        const { context, page, errors, external } = await instrumentedPage(browser, { viewport });
        try {
          await page.goto(`${server.url}/${name}`, { waitUntil: "networkidle" });
          const embedded = await page.evaluate(() => JSON.parse(document.getElementById("embedded-stats")?.textContent || "{}"));
          assert.equal(embedded.films, undefined, "a pagina publica nao pode embutir a lista de visualizacoes");
          assert.equal(embedded.film_meta, undefined);
          assert.deepEqual(errors, [], `erros de console:\n${errors.join("\n")}`);
          assert.deepEqual(external, []);
          const violations = await runAxe(page);
          assert.equal(violations.length, 0, formatViolations(violations));
        } finally {
          await context.close();
        }
      });
    }
  }

  test("dashboard: agregados e destaques aparecem; o que depende do historico some sem quebrar", async () => {
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
      assert.match(await page.locator("#heroTotal").innerText(), /\d/);
      assert.ok(await page.locator("#timeline svg").count(), "linha do tempo vem dos agregados");
      assert.ok(await page.locator("#heatmap .heat").count(), "heatmap vem dos agregados");
      // sem historico: o heatmap nao vira botao (nao ha detalhe do dia para abrir)
      assert.equal(await page.locator('#heatmap [role="button"]').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("wrapped: abre com os dados do site e navega ate o fim", async () => {
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      await page.goto(`${server.url}/wrapped_generator.html`, { waitUntil: "networkidle" });
      await page.locator(".slide").first().waitFor({ state: "attached" });
      const total = await page.locator(".slide").count();
      assert.ok(total >= 4, `slides: ${total}`);
      // a falta do historico e proposital na versao publica: nada de "versao antiga, rode o build"
      assert.equal(await page.locator("#missingNotice").isVisible(), false, "aviso de versao antiga no site publico");
      await page.keyboard.press("End");
      assert.equal(await page.locator('#dots [role="tab"][aria-selected="true"]').count(), 1);
      assert.equal(await page.locator("#next").isDisabled(), true, "chegou ao ultimo slide");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});
