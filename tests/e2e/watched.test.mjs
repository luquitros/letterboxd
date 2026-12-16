// Site gerado so com o watched.csv (sem diary.csv): cada titulo entra uma vez, na data em que foi
// registrado no Letterboxd. As series no tempo contam registros e dizem que a data e a do
// registro, nao a da sessao; nada de sessoes nem de revisitas estimadas.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ensureWatchedSite, formatViolations, instrumentedPage, launch, runAxe, startServer, WATCHED_SITE } from "./helpers.mjs";

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {import("playwright").Browser} */
let browser;

before(async () => {
  ensureWatchedSite();
  server = await startServer(WATCHED_SITE);
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.close();
});

describe("so watched.csv", () => {
  test("painel: series contam registros pela data de registro, sem sessoes nem revisitas", async () => {
    const stats = JSON.parse(readFileSync(join(WATCHED_SITE, "stats.json"), "utf8"));
    assert.equal(stats.date_source, "watched", "a fixture tem de sair sem diario");
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
      assert.equal(await page.locator("#timeline svg > title").textContent(), "Registros por mês ao longo do histórico");
      assert.equal(
        await page.locator("#timelineSub").textContent(),
        "Registros por mês, pela data de registro no Letterboxd, não pela data da sessão.",
      );
      assert.equal(await page.locator("#yearsTitle").textContent(), "Registros por ano");
      assert.match(await page.locator("#yearsSub").textContent() || "", /registros/);
      assert.equal(await page.locator("#monthsSub").textContent(), "Registros de todos os anos somados, mês a mês.");
      assert.match(await page.locator("#heatSub").textContent() || "", /^\d{4}: [\d.]+ registros? em [\d.]+ dias?\./);
      assert.match(await page.locator("#tempoInfo .coverage").textContent() || "", /datas de registro no Letterboxd, não da sessão/);
      assert.match(await page.locator("#filterStatus").textContent() || "", /^[\d.]+ registros? · [\d.]+ títulos?$/);
      // contagem do dia no heatmap tambem e de registros
      const titles = await page.locator("#heatmap .heat[title]").evaluateAll((els) => els.map((e) => e.getAttribute("title") || ""));
      assert.ok(titles.some((t) => /: \d+ registros?$/.test(t)), "heatmap sem a contagem de registros");
      assert.ok(!titles.some((t) => /: \d+ (filmes?|sess(ão|ões))$/.test(t)), "heatmap com outra unidade");
      // nada contado em sessoes nem revisitas: sem diario, nao da para saber (a palavra so aparece
      // para dizer que a data nao e a da sessao)
      const tempo = (await page.locator("#tempo").textContent()) || "";
      assert.doesNotMatch(tempo, /\d sess(ão|ões)/);
      const insights = (await page.locator("#insights").textContent()) || "";
      assert.doesNotMatch(`${insights} ${await page.locator("#heatFacts").textContent()}`, /reassist|revisit/i);
      const violations = await runAxe(page, { include: "#tempo" });
      assert.equal(violations.length, 0, formatViolations(violations));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});
