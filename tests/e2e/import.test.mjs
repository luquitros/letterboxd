// Capa original, indicadores públicos e uso do arquivo pessoal nas três páginas.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { strToU8, zipSync } from "../../src/letterboxd/static/vendor/fflate.js";
import { ensurePublic1300Site, formatViolations, instrumentedPage, launch, PUBLIC_1300_SITE, runAxe, startServer } from "./helpers.mjs";

let server;
let browser;
let stats;
const fmt = (n) => n.toLocaleString("pt-BR");

before(async () => {
  ensurePublic1300Site();
  stats = JSON.parse(readFileSync(join(PUBLIC_1300_SITE, "stats.json"), "utf8"));
  server = await startServer(PUBLIC_1300_SITE);
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function visit(path, check, options = {}) {
  const ctx = await instrumentedPage(browser, options);
  const { page, context, errors, external } = ctx;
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

test("capa pública original usa anos divulgados, mesmo sem diário incorporado", async () => {
  assert.ok(stats.total > 1000);
  const years = Object.keys(stats.years).filter((y) => y !== "all");
  const best = years.reduce((a, b) => stats.years[a].viewings >= stats.years[b].viewings ? a : b);
  const count = years.reduce((n, y) => n + stats.years[y].viewings, 0);
  await visit("index.html", async (page) => {
    assert.equal(await page.locator("#heroTotal").innerText(), fmt(stats.total));
    assert.equal(await page.locator("#kpiYears").innerText(), fmt(years.length));
    assert.equal(await page.locator("#kpiAvg").innerText(), fmt(Math.round(count / years.length)));
    assert.equal(await page.locator("#kpiBestYear").innerText(), best);
    assert.deepEqual(await page.locator(".entry-card h2").allTextContents(), ["Dashboard", "Wrapped"]);
    assert.equal(await page.locator(".entry-card--accent").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(0, 224, 84)");
    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
  });
});

test("troca de ano cancela contagem, preserva zeros e acompanha o Wrapped", async () => {
  const years = Object.keys(stats.years).filter((y) => y !== "all");
  const year = years.find((y) => stats.years[y].months[11] === 0);
  assert.ok(year);
  const a = stats.years[year];
  await visit("dashboard.html", async (page) => {
    const verdicts = await page.locator("#tempoInfo .verdicts li").allTextContents();
    assert.ok(verdicts.length);
    await page.locator('#filterYears button[data-value="' + year + '"]').click();
    assert.equal(await page.locator("#heroTotal").textContent(), fmt(a.films));
    assert.equal(await page.locator("#tempoInfo .verdicts li").count(), 0);
    assert.equal(await page.locator(".nav a[href*=wrapped]").getAttribute("href"), "wrapped_generator.html?ano=" + year);
    const values = await page.locator("#timeline tbody tr td").allTextContents();
    assert.deepEqual(values, a.months.map((v) => v === null ? "omitido" : fmt(v)));
    const filled = await page.locator("#months .bar-fill").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width > 0));
    assert.deepEqual(filled, a.months.map((v) => v !== null && v > 0));
    await page.waitForTimeout(1100);
    assert.equal(await page.locator("#heroTotal").textContent(), fmt(a.films));
    await page.locator('#filterYears button[data-value=""]').click();
    assert.equal(await page.locator("#heroTotal").textContent(), fmt(stats.total));
    assert.deepEqual(await page.locator("#tempoInfo .verdicts li").allTextContents(), verdicts);
  }, { reducedMotion: "no-preference" });
});

const diary = "Date,Name,Year,Rating,Rewatch,Tags,Watched Date\n" +
  "2024-04-02,FilmeSentinela,1980,4,,TAGPRIVADA,2024-04-01\n" +
  "2024-06-02,FilmeSentinela,1980,4,Yes,,2024-06-01\n" +
  "2024-06-03,Outro,2020,5,,,2024-06-03\n";
const archive = {
  name: "export.zip",
  mimeType: "application/zip",
  buffer: Buffer.from(zipSync({
    "caixa/diary.csv": strToU8(diary),
    "caixa/profile.csv": strToU8("Username,Email\nPERFILPRIVADO,email@example.org"),
    "caixa/comments.csv": strToU8("Text\nCOMENTARIOPRIVADO"),
    "caixa/deleted/diary.csv": strToU8(diary.replaceAll("Outro", "APAGADO")),
  })),
};
const csv = (text) => ({ name: "watched.csv", mimeType: "text/csv", buffer: Buffer.from(text) });

test("ZIP no celular passa por Início, Dashboard e Wrapped. Remover limpa a sessão e o histórico de Voltar", async () => {
  await visit("index.html", async (page) => {
    const requests = [];
    page.context().on("request", (request) => requests.push([request.method(), request.url(), request.postData()]));
    await page.locator("#exportInput").setInputFiles(archive);
    await page.locator("#historyLabel").waitFor();
    assert.equal(await page.locator("#heroTotal").innerText(), "2");
    const data = await page.evaluate(() => JSON.stringify(sessionStorage));
    assert.match(data, /FilmeSentinela/);
    assert.doesNotMatch(data, /COMENTARIOPRIVADO|TAGPRIVADA|PERFILPRIVADO|email@example|APAGADO/);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    await page.locator(".entry-card--accent").click();
    await page.locator("#filterYears select").waitFor();
    assert.match(await page.locator("#heroLead").innerText(), /3 sessões/);
    assert.equal(await page.locator("#mapa, #tmdb, .map-frame").count(), 0);
    await page.locator("#drillOpen").click();
    assert.match(await page.locator("#drill").innerText(), /FilmeSentinela/);
    await page.locator("#drillClose").click();
    await page.locator(".nav a[href*=wrapped]").click();
    await page.locator("#historyLabel").waitFor();
    assert.match(await page.locator("#status").innerText(), /2 filmes/);
    assert.match(await page.locator("#deck").textContent(), /3 sessões/);
    assert.doesNotMatch(await page.locator("#deck").textContent(), /luquitros|PERFILPRIVADO/);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.locator("#cardName").inputValue(), "");
    assert.ok(requests.every(([method]) => method === "GET"));
    assert.doesNotMatch(JSON.stringify(requests), /FilmeSentinela|PERFILPRIVADO|TAGPRIVADA/);
    await page.locator("details.tweaks summary").click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#useSiteData").click();
    await page.locator("#pickExport").waitFor();
    await page.locator("#useSiteData").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    await page.goBack({ waitUntil: "networkidle" });
    await page.locator("#years button").first().waitFor();
    assert.equal(await page.locator("#heroTotal").innerText(), fmt(stats.total));
    assert.equal(await page.locator("#mapa").count(), 1);
  }, { viewport: { width: 390, height: 860 } });
});

test("no celular, o Wrapped oferece a importação antes do primeiro slide e o Dashboard diz o que fica de fora", async () => {
  await visit("dashboard.html", async (page) => {
    assert.equal(await page.locator("#tmdbMissing").count(), 0);
  }, { viewport: { width: 390, height: 844 } });
  await visit("wrapped_generator.html", async (page) => {
    const pick = page.locator("#pickExport");
    assert.equal(await pick.isVisible(), true);
    assert.equal(await page.locator("details.tweaks").evaluate((el) => el.open), false);
    const pickTop = (await pick.boundingBox()).y;
    const slideTop = (await page.locator("#deck .slide").first().boundingBox()).y;
    assert.ok(pickTop < slideTop, `botão em ${pickTop}, primeiro slide em ${slideTop}`);
    assert.ok(pickTop + 44 < 844, "o botão aparece na primeira tela");
    assert.doesNotMatch(await page.locator("#status").innerText(), /abaixo/);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), pick.click()]);
    await chooser.setFiles(archive);
    await page.locator("#historyLabel").waitFor();
    assert.equal(await pick.isVisible(), false);
    assert.equal(await page.locator("#status").innerText(), "2 filmes · 3 sessões");
    await page.locator("details.tweaks summary").click();
    assert.equal(await page.locator("#sourceLabel").innerText(), "Seu histórico nesta aba");
    await page.keyboard.press("Escape");
    await page.locator(".nav a[href*=dashboard]").click();
    await page.locator("#tmdbMissing").waitFor();
    assert.match(await page.locator("#tmdbMissing").innerText(), /mapa de produção.*TMDB/s);
    assert.equal(await page.locator("#mapa, #tmdb").count(), 0);
    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
  }, { viewport: { width: 390, height: 844 } });
});

test("capa explica a importação em massa, esconde o crédito do dono e erros dizem qual arquivo veio", async () => {
  // 30 filmes marcados num único dia e 12 espalhados: o dia em massa sai das médias
  let rows = "Date,Name,Year,Letterboxd URI\n";
  for (let i = 0; i < 30; i++) rows += `2023-03-10,Em massa ${i},1990,u${i}\n`;
  for (let i = 0; i < 12; i++) rows += `2024-${String(i + 1).padStart(2, "0")}-05,Avulso ${i},2001,v${i}\n`;
  await visit("index.html", async (page) => {
    assert.equal(await page.locator("#pickExport").isVisible(), true);
    assert.equal(await page.locator("#ownerCredit").isVisible(), true);
    await page.locator("#exportInput").setInputFiles({ name: "watchlist.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Name,Year\n2026-01-01,Quero ver,2020\n") });
    await page.locator("#importStatus.is-error").waitFor();
    assert.match(await page.locator("#importStatus").innerText(), /watchlist\.csv/);
    await page.locator("#exportInput").setInputFiles({ name: "notas.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await page.waitForFunction(() => /não é do export/.test(document.querySelector("#importStatus")?.textContent || ""));
    await page.locator("#exportInput").setInputFiles(csv(rows));
    await page.locator("#historyLabel").waitFor();
    assert.equal(await page.locator("#pickExport").isVisible(), false);
    assert.equal(await page.locator("#ownerCredit").isVisible(), false);
    assert.match(await page.locator("#coverNote").innerText(), /30 registros de 10 mar\.? 2023 ficaram fora das médias/);
    await page.locator("#coverNote a").click();
    const bulk = page.locator("#bulkToggle");
    assert.equal(await page.locator(".notice--bulk p").innerText(), "30 registros fora das médias.");
    await page.locator("#sourceSummary").click();
    assert.match(await page.locator("#dateNotice").innerText(), /10 mar\.? 2023 com 30 registros/);
    await page.locator("#sourceSummary").click();
    await bulk.click();
    assert.equal(await bulk.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".notice--bulk p").innerText(), "30 registros nas médias.");
    assert.equal(await page.locator("#kpiYears").innerText(), "2");
    await bulk.click();
    assert.equal(await bulk.getAttribute("aria-pressed"), "false");
    assert.equal(await page.locator("#kpiYears").innerText(), "1");
  }, { viewport: { width: 390, height: 844 } });
});

test("arrastar CSV, trocar por arquivo inválido e preservar os dados anteriores", async () => {
  await visit("dashboard.html", async (page) => {
    await page.locator("#dropzone").evaluate((zone) => {
      const data = new DataTransfer();
      data.items.add(new File(["Date,Name,Year\n2024-01-01,Primeiro,2021"], "watched.csv"));
      zone.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    await page.locator("#historyLabel").waitFor();
    await page.locator("#timeline svg").waitFor();
    assert.equal(await page.locator("#heroTitle").textContent(), "1 filme.");
    assert.equal(await page.locator("#yearsTitle").innerText(), "Registros por ano");
    assert.equal(await page.locator("#ratingsEmpty").isVisible(), true);
    const before = await page.evaluate(() => JSON.stringify(sessionStorage));
    await page.locator("#exportInput").setInputFiles(csv("Date,Name\n2024-02-31,dia impossível"));
    await page.locator("#importStatus.is-error").waitFor();
    assert.equal(await page.evaluate(() => JSON.stringify(sessionStorage)), before);
    await page.locator("#exportInput").setInputFiles(archive);
    await page.waitForFunction(() => document.querySelector("#heroTotal")?.textContent === "2");
    assert.equal(await page.locator("#yearsTitle").innerText(), "Sessões por ano");
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify(sessionStorage)), /Primeiro/);
    const violations = await runAxe(page);
    assert.equal(violations.length, 0, formatViolations(violations));
  }, { viewport: { width: 320, height: 720 } });
});

test("armazenamento bloqueado informa o problema sem substituir a demonstração", async () => {
  await visit("index.html", async (page) => {
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("sem espaço", "QuotaExceededError"); }; });
    await page.locator("#exportInput").setInputFiles(archive);
    await page.locator("#importStatus.is-error").waitFor();
    assert.match(await page.locator("#importStatus").innerText(), /armazenamento/);
    assert.equal(await page.locator("#heroTotal").innerText(), fmt(stats.total));
    assert.equal(await page.locator("#pickExport").isEnabled(), true);
  });
});
