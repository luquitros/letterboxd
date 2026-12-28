// Utilitarios dos testes de navegador: servidor estatico, pagina instrumentada e axe-core.
// Nada sai para a rede: os posteres da TMDB sao respondidos com um PNG local.

import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize, resolve } from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
export const ROOT = resolve(import.meta.dirname, "..", "..");
export const SITE = resolve(ROOT, process.env.E2E_SITE_DIR || "build/e2e-site");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

// PNG cinza 342x513 (tamanho de um poster w342), no lugar dos posteres da TMDB. Tem de ter o
// tamanho real: com srcset, naturalWidth e corrigido pela densidade e um PNG minusculo daria 0.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAVYAAAIBCAAAAAA3p8iNAAACiElEQVR42u3QMQ0AAAwDoEqsfzVVsWMJSCDlQBRo1aoVrVq1olWrVrRq1YpWrVrRqlUrWrVqRatWrWjVqhWtWrWiVatWtGrVilatWtGqVStatWpFq1ataNWqFa1ataJVq1a0atWKVq1a0apVK1q1akWrVq1o1aoVrVq1olWrVrRq1YpWrVq1olWrVrRq1YpWrVrRqlUrWrVqRatWrWjVqhWtWrWiVatWtGrVilatWtGqVStatWpFq1ataNWqFa1ataJVq1a0atWKVq1a0apVK1q1akWrVq1o1aoVrVq1olWrVrRq1YpWrVrRqlWrVrRq1YpWrVrRqlUrWrVqRatWrWjVqhWtWrWiVatWtGrVilatWtGqVStatWpFq1ataNWqFa1ataJVq1a0atWKVq1a0apVK1q1akWrVq1o1aoVrVq1olWrVrRq1YpWrVrRqlUrWrVq1apAq1ataNWqFa1ataJVq1a0atWKVq1a0apVK1q1akWrVq1o1aoVrVq1olWrVrRq1YpWrVrRqlUrWrVqRatWrWjVqhWtWrWiVatWtGrVilatWtGqVStatWpFq1ataNWqFa1ataJVq1a0atWqFa1ataJVq1a0atWKVq1a0apVK1q1akWrVq1o1aoVrVq1olWrVrRq1YpWrVrRqlUrWrVqRatWrWjVqhWtWrWiVatWtGrVilatWtGqVStatWpFq1ataNWqFa1ataJVq1a0atWKVq1ataJVq1a0atWKVq1a0apVK1q1akWrVq1o1aoVrVq1olWrVrRq1YpWrVrRqlUrWrVqRatWrWjVqhWtWrWiVatWtGrVilatWtGqVStatWpFq1ataNWqFa1ataJVq1a0atWKVq3PDDEfN2tAq1UzAAAAAElFTkSuQmCC", "base64");

/** Gera o site sintetico (python -m tests.e2e.fixture_site), se ainda nao existir. */
export function ensureSite() {
  if (process.env.E2E_SITE_DIR && existsSync(join(SITE, "index.html"))) return SITE;
  const python = process.env.PYTHON || "python";
  execFileSync(python, ["-m", "tests.e2e.fixture_site", SITE], { cwd: ROOT, stdio: "inherit" });
  return SITE;
}

/**
 * Site publico gerado como no workflow: uma pasta "privada" (com profile.csv e deleted/ de
 * proposito) passa pelo letterboxd-publish, que escreve so a versao publica.
 */
export const PUBLIC_SITE = resolve(ROOT, "build/e2e-public");
export const PRIVATE_FOLDER = resolve(ROOT, "build/e2e-private");
export function ensurePublicSite() {
  const python = process.env.PYTHON || "python";
  execFileSync(python, ["-m", "tests.e2e.fixture_site", PRIVATE_FOLDER, "--private-folder"], { cwd: ROOT, stdio: "inherit" });
  execFileSync(python, ["-m", "letterboxd.publish", "--data", PRIVATE_FOLDER, "--out", PUBLIC_SITE], { cwd: ROOT, stdio: "inherit" });
  return PUBLIC_SITE;
}

/**
 * Amostra publica na escala de um historico real (1.300 filmes sinteticos, varios anos), a mesma
 * que o Lighthouse do CI usa. Os testes leem os totais do stats.json gerado, nunca de constantes.
 */
export const PUBLIC_1300_SITE = resolve(ROOT, "build/e2e-public-1300");
export function ensurePublic1300Site() {
  const python = process.env.PYTHON || "python";
  execFileSync(python, ["-m", "tests.e2e.fixture_site", PUBLIC_1300_SITE, "--no-posters", "--public", "--films", "1300"], { cwd: ROOT, stdio: "inherit" });
  return PUBLIC_1300_SITE;
}

/** Site gerado so com o watched.csv (sem diary.csv): um registro por titulo, na data do registro. */
export const WATCHED_SITE = resolve(ROOT, "build/e2e-watched");
export function ensureWatchedSite() {
  const python = process.env.PYTHON || "python";
  execFileSync(python, ["-m", "tests.e2e.fixture_site", WATCHED_SITE, "--no-diary"], { cwd: ROOT, stdio: "inherit" });
  return WATCHED_SITE;
}

/** Servidor HTTP estatico (como o GitHub Pages) na porta livre que o sistema der. */
export async function startServer(root = SITE) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url || "/", "http://x").pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", () => done(undefined)));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((done) => server.close(done)) };
}

export async function launch() {
  return chromium.launch();
}

/**
 * Abre uma pagina registrando erros de console, excecoes e requisicoes para fora do site.
 * @param {import("playwright").Browser} browser
 * @param {{ viewport?: { width: number, height: number }, reducedMotion?: "reduce" | "no-preference", hasTouch?: boolean, isMobile?: boolean }} [opts]
 */
export async function instrumentedPage(browser, opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 900 },
    reducedMotion: opts.reducedMotion || "reduce",
    locale: "pt-BR",
    hasTouch: Boolean(opts.hasTouch),
    isMobile: Boolean(opts.isMobile),
  });
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const external = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") errors.push(`[console.${msg.type()}] ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`[pageerror] ${err.message}`));
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    if (url.hostname === "image.tmdb.org") return route.fulfill({ status: 200, contentType: "image/png", body: PIXEL });
    external.push(url.href);
    return route.abort();
  });
  return { context, page, errors, external };
}

/**
 * Roda o axe-core (WCAG 2.0/2.1 A e AA) e devolve as violacoes resumidas.
 * @param {import("playwright").Page} page
 * @param {{ include?: string, exclude?: string[] }} [scope]
 */
export async function runAxe(page, scope = {}) {
  const source = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");
  // via protocolo do DevTools: nao passa pela CSP da pagina (um <script> injetado seria bloqueado,
  // e e bom que seja). A pagina segue com a CSP ligada durante o teste.
  if (!(await page.evaluate(() => "axe" in window))) await page.evaluate(`${source}\n;undefined`);
  return page.evaluate(async (s) => {
    // @ts-ignore axe e global depois da injecao
    const result = await window.axe.run(
      { include: s.include ? [s.include] : [document], exclude: (s.exclude || []).map((sel) => [sel]) },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] },
    );
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n").slice(0, 2).join(" ")}`),
      count: v.nodes.length,
    }));
  }, scope);
}

/** @param {Awaited<ReturnType<typeof runAxe>>} violations */
export function formatViolations(violations) {
  return violations.map((v) => `${v.id} (${v.impact}, ${v.count}x): ${v.help}\n    ${v.nodes.join("\n    ")}`).join("\n");
}
