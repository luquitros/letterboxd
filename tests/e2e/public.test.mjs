// Versao publica (a que vai para o GitHub Pages): sem films/film_meta, as paginas continuam
// funcionando com os agregados, sem erro de console e sem violacoes do axe.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { ensurePublicSite, formatViolations, instrumentedPage, launch, PUBLIC_SITE, ROOT, runAxe, startServer } from "./helpers.mjs";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fmt = (/** @type {number} */ n) => new Intl.NumberFormat("pt-BR").format(n);
const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${fmt(n)} ${n === 1 ? one : many}`;

/**
 * Serie mensal esperada na linha do tempo publica, direto do stats.json: um ano, ou todos os anos
 * publicos em sequencia. Meses protegidos (null) e meses de anos sem bloco publico ficam null;
 * so o historico corta zeros das pontas. O ano selecionado preserva os 12 meses da capa.
 * @param {any} stats @param {string | null} year
 */
function expectedTimeline(stats, year) {
  const years = Object.keys(stats.years).filter((y) => y !== "all").sort();
  const first = Number(years[0]);
  const last = Number(years[years.length - 1]);
  /** @type {{ label: string, value: number | null }[]} */
  const points = [];
  for (let y = year ? Number(year) : first; y <= (year ? Number(year) : last); y++) {
    const months = stats.years[String(y)]?.months ?? new Array(12).fill(null);
    months.forEach((/** @type {number | null} */ value, /** @type {number} */ i) => points.push({ label: `${MONTHS[i]} ${y}`, value }));
  }
  if (year) return points;
  const start = points.findIndex((p) => p.value !== 0);
  const end = points.length - 1 - [...points].reverse().findIndex((p) => p.value !== 0);
  return start < 0 ? [] : points.slice(start, end + 1);
}

/** Trechos de valores divulgados (indices), quebrados nos protegidos. @param {(number | null)[]} values */
function runs(values) {
  /** @type {number[][]} */
  const out = [];
  values.forEach((v, i) => {
    if (v === null) return;
    if (i > 0 && values[i - 1] !== null && out.length) out[out.length - 1].push(i);
    else out.push([i]);
  });
  return out;
}

/** Linha do tempo como a pagina desenhou: caminhos, alvos de hover, tabela e resumo. @param {import("playwright").Page} page */
function readTimeline(page) {
  return page.evaluate(() => {
    const svg = document.querySelector("#timeline svg");
    const d = (/** @type {string} */ cls) => svg?.querySelector(`path.${cls}`)?.getAttribute("d") ?? null;
    return {
      title: svg?.querySelector("title")?.textContent ?? "",
      desc: svg?.querySelector("desc")?.textContent ?? "",
      line: d("chart-line"),
      area: d("chart-area"),
      dot: d("chart-dot"),
      rects: [...(svg?.querySelectorAll("rect") ?? [])].map((r) => ({ x: Number(r.getAttribute("x")), width: Number(r.getAttribute("width")), omitted: r.dataset.omitted === "true", title: r.querySelector("title")?.textContent ?? "" })),
      rows: [...document.querySelectorAll("#timeline tbody tr")].map((tr) => [tr.querySelector("th")?.textContent ?? "", tr.querySelector("td")?.textContent ?? ""]),
      sub: document.getElementById("timelineSub")?.textContent ?? "",
    };
  });
}

/** Subcaminhos (um por "M") de um atributo d, com as coordenadas [x, y]. @param {string | null} d */
const subpaths = (d) => (d ? d.split(/(?=M)/).map((part) => [...part.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])) : []);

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

  test("dashboard: filtro de ano publico recalcula tudo pelos agregados, sem titulos nem datas novas", async () => {
    const stats = JSON.parse(readFileSync(join(PUBLIC_SITE, "stats.json"), "utf8"));
    const years = Object.keys(stats.years).filter((y) => y !== "all").sort();
    assert.ok(years.length >= 2, "a fixture precisa de pelo menos dois anos publicos");
    // titulos que o site publico pode mostrar: pontas de cada ano e os extremos de duracao
    const allowed = new Set([
      ...Object.values(stats.year_edges).flatMap((e) => [e.first.name, e.last.name]),
      stats.tmdb.runtime.longest.name,
      stats.tmdb.runtime.shortest.name,
    ]);
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      await page.goto(`${server.url}/dashboard.html`, { waitUntil: "networkidle" });
      assert.equal(await page.locator("#filters").isVisible(), true, "barra de filtro de ano visivel no publico");
      assert.equal(await page.locator("#drillOpen").isVisible(), false, "sem lista de filmes no publico");
      const before = await page.locator("#filterStatus").innerText();

      for (const year of years) {
        await page.locator(`#filterYears [data-value="${year}"]`).click();
        await page.waitForFunction((y) => location.search === `?ano=${y}`, year);
        const a = stats.years[year];
        // entradas (sessoes, com diario) e titulos unicos lado a lado, cada um com a sua unidade
        assert.equal(await page.locator("#filterStatus").innerText(), `${plural(a.viewings, "sessão", "sessões")} · ${a.films == null ? "— títulos" : plural(a.films, "título", "títulos")} em ${year}`);
        assert.ok((await page.locator("#heatSub").innerText()).startsWith(`${year}: ${plural(a.viewings, "sessão", "sessões")} em `));
        assert.equal(await page.locator('#years [aria-pressed="true"]').innerText().then((t) => t.includes(year)), true);
        // o heatmap publico nunca mostra a contagem do dia
        const titles = await page.locator("#heatmap .heat[title]").evaluateAll((els) => els.map((e) => e.getAttribute("title") || ""));
        assert.ok(titles.every((t) => !/: \d+ (filmes?|sess(ão|ões)|registros?)$/.test(t)), "contagem exata no heatmap");
        // nenhum titulo fora dos previstos, e nenhum titulo junto de uma data
        const text = await page.locator("main").innerText();
        const found = new Set(text.match(/Filme \d{3}/g) || []);
        assert.deepEqual([...found].filter((t) => !allowed.has(t)), [], `titulos inesperados em ${year}`);
        assert.doesNotMatch(text, /Filme \d{3}[^\n]{0,30}\d{1,2} (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez) \d{4}/);
        const violations = await runAxe(page);
        assert.equal(violations.length, 0, formatViolations(violations));
      }

      // valores omitidos aparecem como "—" com explicacao, nunca como zero
      const omitted = await page.locator('.bar-value:text-is("—")').count();
      if (omitted) assert.match((await page.locator('.bar-row:has(.bar-value:text-is("—"))').first().getAttribute("title")) || "", /omitido/);

      // clicar de novo no ano ativo volta ao historico completo
      await page.locator(`#filterYears [data-value="${years[years.length - 1]}"]`).click();
      await page.waitForFunction(() => location.search === "");
      assert.equal(await page.locator("#filterStatus").innerText(), before);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("linha do tempo: meses protegidos viram lacunas (sem coordenada nem zero), 'omitido' na tabela e fora dos extremos", async () => {
    const stats = JSON.parse(readFileSync(join(PUBLIC_SITE, "stats.json"), "utf8"));
    // a fixture publica pequena tem meses protegidos em 2023: confira antes de confiar nas assertivas
    const hidden2023 = stats.years["2023"].months.flatMap((/** @type {number | null} */ v, /** @type {number} */ i) => (v === null ? [MONTHS[i]] : []));
    assert.ok(hidden2023.length > 0, "a fixture publica precisa de meses protegidos em 2023");
    const years = Object.keys(stats.years).filter((y) => y !== "all").sort();
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      for (const year of ["2023", null, ...years.filter((y) => y !== "2023")]) {
        await page.goto(`${server.url}/dashboard.html${year ? `?ano=${year}` : ""}`, { waitUntil: "networkidle" });
        const expected = expectedTimeline(stats, year);
        const values = expected.map((p) => p.value);
        const got = await readTimeline(page);
        const where = year || "historico";
        assert.equal(got.title, `Sessões por mês ${year ? `em ${year}` : "ao longo do histórico"}`);
        // posicao no tempo: um alvo por mes, inclusive os protegidos, na ordem
        assert.equal(got.rects.length, expected.length, `${where}: um ponto por mes`);
        assert.deepEqual(got.rects.map((r) => r.omitted), values.map((v) => v === null), `${where}: protegidos no lugar certo`);
        for (const r of got.rects) if (r.omitted) assert.match(r.title, /omitido/);
        // a tabela identifica cada protegido e preserva os zeros divulgados
        assert.deepEqual(got.rows, expected.map((p) => [p.label, p.value === null ? "omitido" : fmt(p.value)]), `${where}: tabela`);
        // nenhum protegido vira coordenada: x de cada mes = i * passo
        const step = expected.length > 1 ? 1000 / (expected.length - 1) : 0;
        const hiddenX = values.flatMap((v, i) => (v === null ? [(expected.length > 1 ? i * step : 500).toFixed(1)] : []));
        const drawn = [got.line, got.area, got.dot].flatMap((d) => subpaths(d).flat().map(([x]) => x.toFixed(1)));
        assert.deepEqual(drawn.filter((x) => hiddenX.includes(x)), [], `${where}: mes protegido desenhado`);
        assert.doesNotMatch(`${got.line} ${got.area} ${got.dot}`, /NaN|Infinity/);
        // linha e area so nos trechos de 2+ meses divulgados; mes isolado vira marcador
        const expectedRuns = runs(values);
        assert.equal(subpaths(got.line).length, expectedRuns.filter((r) => r.length > 1).length, `${where}: trechos de linha`);
        assert.equal(subpaths(got.area).length, expectedRuns.filter((r) => r.length > 1).length, `${where}: trechos de area`);
        assert.equal(subpaths(got.dot).length, expectedRuns.filter((r) => r.length === 1).length, `${where}: pontos isolados`);
        // extremos so entre os divulgados; os protegidos aparecem so na contagem de omitidos
        const shown = expected.filter((p) => p.value !== null);
        const nulls = expected.length - shown.length;
        const max = Math.max(...shown.map((p) => /** @type {number} */ (p.value)));
        const min = Math.min(...shown.map((p) => /** @type {number} */ (p.value)));
        const extremes = got.desc.match(/Máximo em ([^(]*) \(([^)]*)\), mínimo em ([^(]*) \(([^)]*)\)\./);
        assert.ok(extremes, `${where}: resumo sem extremos: ${got.desc}`);
        assert.ok(extremes[1].startsWith(shown.find((p) => p.value === max)?.label ?? "?"), `${where}: maximo errado: ${got.desc}`);
        assert.ok(extremes[3].startsWith(shown.find((p) => p.value === min)?.label ?? "?"), `${where}: minimo errado: ${got.desc}`);
        assert.equal(extremes[2].replace(" cada", ""), fmt(max));
        assert.equal(extremes[4].replace(" cada", ""), fmt(min));
        for (const p of expected.filter((q) => q.value === null)) assert.ok(!extremes[0].includes(p.label), `${where}: ${p.label} protegido nos extremos`);
        if (nulls) {
          assert.match(got.desc, new RegExp(`${nulls === 1 ? "1 ponto omitido" : `${nulls} pontos omitidos`}\\.$`));
          assert.match(got.sub, /lacunas/);
        } else {
          assert.doesNotMatch(got.desc, /omitido/);
          assert.doesNotMatch(got.sub, /lacunas/);
        }
        assert.match(got.sub, /^Sessões por mês, pela data da sessão, do diário\./);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("unidades: series contam sessoes; titulos unicos e revisitas publicadas, nunca a diferenca", async () => {
    const stats = JSON.parse(readFileSync(join(PUBLIC_SITE, "stats.json"), "utf8"));
    const years = Object.keys(stats.years).filter((y) => y !== "all").sort();
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      for (const year of years) {
        const a = stats.years[year];
        await page.goto(`${server.url}/dashboard.html?ano=${year}`, { waitUntil: "networkidle" });
        assert.equal(await page.locator("#yearsTitle").innerText(), "Sessões por ano");
        assert.equal(await page.locator("#monthsSub").innerText(), `Sessões em ${year}, mês a mês.`);
        const columnTitles = await page.locator("#years [title]").evaluateAll((els) => els.map((e) => e.getAttribute("title")));
        assert.deepEqual(columnTitles, years.map((y) => `${y}: ${plural(stats.years[y].viewings, "sessão", "sessões")}`));
        // barras do mes: protegido com "—", sem barra, nunca com a altura de um zero
        const bars = await page.locator("#months .bar-row").evaluateAll((els) =>
          els.map((e) => ({ value: e.querySelector(".bar-value")?.textContent, omitted: e.getAttribute("data-omitted") === "true", width: e.querySelector(".bar-fill")?.getAttribute("style") })),
        );
        assert.deepEqual(bars.map((b) => b.omitted), a.months.map((/** @type {number | null} */ v) => v === null));
        for (const b of bars.filter((x) => x.omitted)) assert.deepEqual([b.value, b.width], ["—", "--w:0%"]);
        // revisitas: so o numero publicado, nunca sessoes - titulos
        const rewatchCards = await page.locator(".insight").evaluateAll((els) =>
          els.map((e) => [e.querySelector(".insight-value")?.textContent ?? "", e.querySelector(".insight-label")?.textContent ?? ""]).filter(([, label]) => /reassist|revisit/i.test(label)),
        );
        if (a.rewatches == null) assert.deepEqual(rewatchCards, [], `${year}: revisita omitida apareceu`);
        else {
          assert.ok(rewatchCards.length > 0, `${year}: revisitas publicadas sumiram`);
          for (const [value] of rewatchCards) assert.equal(value, fmt(a.rewatches));
        }
        if (a.films != null && a.viewings - a.films !== a.rewatches) {
          assert.ok(!rewatchCards.some(([value]) => value === fmt(a.viewings - a.films)), `${year}: revisitas deduzidas da diferenca`);
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });

  test("dashboard: ?ano= na URL abre o recorte; ano inexistente cai no historico", async () => {
    const { context, page, errors } = await instrumentedPage(browser);
    try {
      await page.goto(`${server.url}/dashboard.html?ano=2023`, { waitUntil: "networkidle" });
      assert.match(await page.locator("#filterStatus").innerText(), /em 2023/);
      await page.goto(`${server.url}/dashboard.html?ano=1901`, { waitUntil: "networkidle" });
      assert.doesNotMatch(await page.locator("#filterStatus").innerText(), / em \d{4}/);
      assert.equal(await page.locator("#padroes").isVisible(), true, "secao de padroes e vieses");
      assert.match(await page.locator("#notasInfo").innerText(), /Base: \d+ de \d+ filmes com a sua nota/);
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
