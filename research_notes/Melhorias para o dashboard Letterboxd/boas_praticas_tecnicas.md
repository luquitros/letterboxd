# Technical best practices for a static, no-build personal data dashboard on GitHub Pages (late 2026)

> Method note: page fetching (WebFetch) was blocked in this session for docs.github.com, developer.mozilla.org, typescriptlang.org and w3.org. Findings below come from web search results (titles and snippets of the cited pages), plus a local look at the repo. Where a claim rests on a secondary source or on prior knowledge, it says so. Before acting on exact numbers, check the primary pages.
>
> Repo state seen locally (2026-12-07): `docs/mapa_cinema.html` is **4,857,012 bytes** (about 4.9 MB, more than the ~3.5 MB in the brief). Workflows (`ci.yml`, `pages.yml`, `update_dashboard.yml`) use actions pinned to **tags, not SHAs**: `actions/checkout@v4`, `actions/setup-python@v5`, `actions/setup-node@v4`, `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`, `gitleaks/gitleaks-action@v2`. `.github/` has no `dependabot.yml`. No page in `docs/` has a `Content-Security-Policy` meta tag. `fonts.googleapis` is referenced from `dashboard.html`, `index.html` and `wrapped_generator.html`. Dependencies are in `requirements.txt` and `requirements-dev.txt` next to `pyproject.toml`.

## Performance: map alternatives, fonts, images, Core Web Vitals

### Takeaway
The plotly map is by far the heaviest asset (about 4.9 MB). Almost all of that is the inlined plotly.js bundle, and the topojson still comes from cdn.plot.ly. Pre-rendering the choropleth to a static SVG in Python, then adding hand-written JS tooltips, removes most of the weight and the third-party request. It also fits the hand-made SVG charts the site already has. Self-hosting fonts and applying standard image rules (`width`/`height`, never lazy-load the LCP image, right-sized TMDB posters) are cheap wins.

### Cited Findings
- By default, Plotly HTML export inlines plotly.js so the file works offline. That inlined copy is why files reach about 5 MB+ — [Plotly Julia: Interactive HTML export](https://plotly.com/julia/interactive-html-export/); [Plotly Python: Interactive HTML export](https://plotly.com/python/interactive-html-export/)
- `include_plotlyjs="cdn"` replaces the inlined library with a `<script>` tag. One forum user reported the file dropping from about 3 MB to a few KB (anecdotal). The catch is that the chart then needs network access, plus a third-party CDN — [Plotly community: What does include_plotlyjs="cdn" do?](https://community.plotly.com/t/what-does-include-plotlyjs-cdn-do/50457)
- `include_plotlyjs="directory"` expects a local `plotly.min.js` next to the HTML, which allows self-hosting with no CDN — [Julia Discourse: Offline HTML plot](https://discourse.julialang.org/t/offline-html-plot/93609); [Plotly Python docs](https://plotly.com/python/interactive-html-export/)
- A smaller **geo partial bundle** exists (scatter, scattergeo, choropleth), published as `plotly.js-geo-dist` / `plotly.js-geo-dist-min`. I found no size figure for it in the search results — [npm plotly.js-geo-dist](https://www.npmjs.com/package/plotly.js-geo-dist); [plotly.js dist README](https://unpkg.com/plotly.js@4.3.0/dist/README.md)
- The `topojsonURL` config option sends geo topojson requests to a self-hosted folder (`Plotly.setPlotConfig({topojsonURL})`, or `config={'topojsonURL': ...}` in Python). File names such as `world_110m.json` must match what plotly requests, and a trailing slash avoids a path-concatenation bug in older builds — [Plotly community: Loading geo assets offline](https://community.plotly.com/t/loading-geo-assets-offline-solved/11869); [plotly.js PR #7393](https://github.com/plotly/plotly.js/pull/7393)
- Observable Plot can draw a world choropleth with `Plot.geo` over `topojson.feature(world, world.objects.countries)`, with fill looked up by ISO code and an `equal-earth` projection — [GIZ ai-language-proficiency-monitor WorldMap.js](https://huggingface.co/spaces/GIZ/ai-language-proficiency-monitor/blob/00e463a8e3c3a56928c3355a9cf7947db0ddc04f/frontend/src/components/WorldMap.js); [Andrew Heiss: USAID maps with Observable Plot](https://andrewheiss.com/blog/2025/02/10/usaid-ojs-maps)
- A static choropleth SVG can be generated on the command line (d3 `geo2svg` pipeline), which is the "pre-render at build time" pattern — [Mike Bostock gist](https://gist.github.com/mbostock/fb6c1e5ff700f9713a9dc2f0fd392c35)
- Google Fonts and privacy: on 20 Jan 2022, Landgericht München I ordered a site operator to pay €100 in damages for sending a visitor's IP to Google through Google-hosted fonts without consent. The court noted that self-hosting was possible — [The Hacker News](https://thehackernews.com/2022/01/german-court-rules-websites-embedding.html?m=1); [WP Tavern](https://wptavern.com/german-court-fines-website-owner-for-violating-the-gdpr-by-using-google-hosted-fonts?nb=1)
- HTTP cache partitioning and HTTP/2 removed much of the old performance argument for shared third-party font CDNs, because a cached file is no longer reused across sites — [Go Make Things: Google Fonts and GDPR](https://gomakethings.com/google-fonts-and-gdpr/) (secondary; no web.dev benchmark found)
- Use the default eager loading for above-the-fold and LCP images, and `loading=lazy` only for images outside the initial viewport. In HTTP Archive data, median pages with lazy loading had a worse p75 LCP (3,546 ms vs 2,922 ms). This is a correlation, not proof of cause — [web.dev: Performance effects of too much lazy loading](https://web.dev/articles/lcp-lazy-loading?hl=en)
- Add `fetchpriority="high"` to the LCP image. Never combine it with `loading="lazy"`, and never lazy-load the LCP image — [web.dev: Fetch Priority](https://web.dev/articles/fetch-priority); [Chrome: Optimize image priority](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/optimize-image-priority)
- Explicit `width`/`height` let the browser reserve space for an image, which prevents layout shift (CLS) — [web.dev Learn Images: Key performance issues](https://web.dev/learn/images/performance-issues?authuser=3)
- TMDB poster sizes from the configuration endpoint: `w92, w154, w185, w342, w500, w780, original` — [TMDB forum](https://www.themoviedb.org/talk/5aeaaf56c3a3682ddf0010de) (forum quote of `/configuration`; confirm via the live endpoint)

### Inferences
- **Recommended map path (no npm):** do the projection in Python. Read Natural Earth or world-atlas geometry with a small library, project it once, write `<path data-iso="BRA" ...>` elements with fills from the existing palette into a static SVG or inline it, and add ~50 lines of vanilla JS for tooltip, focus and click. Expect hundreds of KB, not MBs (estimate; depends on geometry resolution, e.g. 110m vs 50m). This drops the iframe, the cdn.plot.ly topojson fetch and plotly.js. It also makes CSP and accessibility easier, because the SVG is in the page DOM and can share the theme tokens.
- **Smallest change that keeps plotly:** `include_plotlyjs="directory"` (or a vendored `plotly.js-geo-dist-min`) plus a self-hosted `topojsonURL`. Size drops, but the page still loads a large library.
- **D3 or Observable Plot from a vendored ESM file** works without a build step, but adds roughly a few hundred KB of library (unverified estimate). Server-side Plot rendering with jsdom would need npm in CI. MapLibre is built for tiled, zoomable slippy maps and is overkill for a country choropleth.
- Fonts: download the WOFF2 subsets (latin plus latin-ext for Portuguese), serve them from `docs/static/fonts/`, use `font-display: swap`, and `<link rel=preload>` the primary weight. This removes two third-party origins (fonts.googleapis.com and fonts.gstatic.com), which simplifies the CSP, and removes the GDPR question for EU visitors.
- TMDB images: posters in a grid of ~150 px CSS width at 2x DPR need about `w342`. Use `w185` for 1x thumbnails, or offer `srcset` with `w185 185w, w342 342w`. Use `original` only for the share canvas if at all. If the canvas draws cross-origin TMDB images, confirm image.tmdb.org sends CORS headers, otherwise the canvas is tainted and `toBlob` fails.

### Gaps
- web.dev's current Core Web Vitals thresholds page was not fetched. Prior knowledge (unverified this session): good LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 at p75.
- No measured size found for `plotly.js-geo-dist-min` in 2026, and no measured benchmark for self-hosted fonts vs Google Fonts.
- Did not confirm whether image.tmdb.org serves `Access-Control-Allow-Origin`, which the canvas share image needs.

## PWA / offline: is it worth it?

### Takeaway
For a personal dashboard that rebuilds daily, a full offline service worker is optional and has a cache-staleness cost. A web app manifest plus icons is cheap and is enough for installability in Chrome. A minimal network-first service worker is only worth it if offline viewing of the last snapshot matters to the owner.

### Cited Findings
- Chrome removed the requirement for a service worker with a `fetch` handler for menu installation, starting in Chrome 108 (mobile) and 112 (desktop), because sites were adding empty fetch handlers just to qualify — [Chrome blog: Revisiting Chrome's installability criteria](https://developer.chrome.com/blog/update-install-criteria)
- The manifest is still central: `name` or `short_name`, icons including 192 px and 512 px, `start_url`, and `display` in {fullscreen, standalone, minimal-ui, window-controls-overlay} — [web.dev: What does it take to be installable?](https://web.dev/articles/install-criteria?hl=nl)
- A service worker is not required for installability, but many PWAs use one for offline behavior — [MDN: Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_Installable)

### Inferences
- Add `manifest.webmanifest` (scope `/letterboxd/` for a project Pages site), a maskable icon, and `theme-color` tied to the dark and light tokens. That covers about 90% of the "app-like" benefit with no SW maintenance.
- If you add a SW, use network-first for `stats.json` and HTML, and cache-first with versioned filenames for fonts, JS and CSS. Since there is no build step, the cache version can be a hash written by the Python generator. The main risk is a cache-first SW serving yesterday's stats.
- Keep the 4.9 MB map out of any precache, or replace it first (see above).

### Gaps
- Did not verify Safari/iOS install behavior in 2026, or whether Chrome has since dropped more manifest-field requirements (the blog said it would experiment).

## Accessibility of charts and canvas images (WCAG 2.2)

### Takeaway
Treat each hand-made SVG chart as one image: `role="img"`, `<title>`/`<desc>` linked with `aria-labelledby`, and a concise text summary. Pair it with a real HTML data table, visible or behind a `<details>` toggle. Chart marks need 3:1 contrast in both themes (SC 1.4.11), and color must not be the only cue. The canvas share image needs `role="img"` plus a text label, and the downloaded PNG needs alt-text guidance.

### Cited Findings
- On `<svg>`, put `role="img"` and `<title>` + `<desc>` referenced via `aria-labelledby`. Screen readers then announce only the title and description and do not traverse the internals — [EU Data Visualisation Guide: Accessible SVG and ARIA](https://data.europa.eu/apps/data-visualisation-guide/accessible-svg-and-aria); [making SVG content fully accessible](https://data.europa.eu/apps/data-visualisation-guide/making-svg-content-fully-accessible)
- `role="img"` fits when a graphic is a single, indivisible element. To expose individual data points, use structured graphics roles instead — [W3C wiki: SVG Accessibility / ARIA roles for charts](https://www.w3.org/wiki/SVG_Accessibility/ARIA_roles_for_charts)
- SVG user agents must honor ARIA roles and properties, per the SVG-AAM working draft (May 2026) — [W3C SVG-AAM 1.0 WD 2026-05-29](https://www.w3.org/TR/2026/WD-svg-aam-1.0-20260529/)
- An adjacent or linked data table is often the most accessible alternative for complex charts. A native HTML `<table>` can't go inside SVG, so keep the table outside it — [Charts and Graphs Accessibility Best Practices](https://mgifford.github.io/ACCESSIBILITY.md/examples/CHARTS_GRAPHS_ACCESSIBILITY_BEST_PRACTICES.html); [d3-aria-table-chart](https://github.com/radiocontrolled/d3-aria-table-chart)
- SC 1.4.11 Non-text Contrast (AA): bars, lines and data points need ≥3:1 against adjacent colors. Check in both light and dark modes — [Charts and Graphs Accessibility Best Practices](https://mgifford.github.io/ACCESSIBILITY.md/examples/CHARTS_GRAPHS_ACCESSIBILITY_BEST_PRACTICES.html) (secondary)
- Canvas pattern: `role="img"` and `aria-label` on `<canvas>` plus fallback content inside it, or provide a linked table or SVG instead — [same source](https://mgifford.github.io/ACCESSIBILITY.md/examples/CHARTS_GRAPHS_ACCESSIBILITY_BEST_PRACTICES.html)
- A worked case study of accessible SVG charts (Khan Academy report) favors simple, robust patterns over heavy ARIA — [Sara Soueidan](https://sarasoueidan.com/blog/accessible-data-charts-for-khan-academy-2018-annual-report/)

### Inferences
- The Python generator already has the numbers. It can emit the `<desc>` text ("Most watched decade: 2010s, 312 films; ...") and a `<table>` for each chart at build time, with no JS.
- Interactive tooltips must also work on keyboard focus (`tabindex="0"` on focusable marks or a roving tabindex) and must not hide content behind hover only. This relates to SC 1.4.13 Content on Hover or Focus and SC 2.1.1 Keyboard. WCAG 2.2 also added 2.4.11 Focus Not Obscured and 2.5.8 Target Size (Minimum, 24×24 CSS px), both relevant to small chart controls (from WCAG 2.2 knowledge; w3.org was not fetchable).
- Plotly's map iframe needs a `title` attribute at minimum. A pre-rendered SVG map can carry a country-count table instead.
- For the 1080×1920 share image, also show a generated plain-text summary next to the download button, and suggest it as alt text when users post the image.
- Add axe-core checks to the Playwright suite (see next section) to catch contrast and ARIA regressions automatically.

### Gaps
- Could not fetch W3C WAI's complex-images tutorial or the WCAG 2.2 Understanding pages directly. SC numbers above beyond 1.4.11 come from prior knowledge.

## Type safety and testing without a build step

### Takeaway
Keep `// @ts-check` + JSDoc and add a `tsc --noEmit` CI job using `allowJs`/`checkJs`. That needs the `typescript` package, but only as a CI-time dev tool (`npx -p typescript@X tsc`), not as a build. For linting, Biome ships a standalone binary with no Node needed, so a pinned binary download in CI keeps "no npm". Playwright (smoke, a11y, visual) and Lighthouse CI add real value but do need Node/npm in CI.

### Cited Findings
- TypeScript type-checks `.js` files with `--checkJs` (since TS 2.3). The usual setup is a tsconfig/jsconfig with `allowJs`, `checkJs`, `noEmit`, and running `tsc` as a check-only step in CI — [TypeScript wiki: Type-Checking JavaScript Files](https://github.com/microsoft/TypeScript/wiki/Type-Checking-JavaScript-Files/c316faae044273494ca339a1b0664cdd219332ad); [voxpelli/types-in-js](https://github.com/voxpelli/types-in-js)
- `tsc` normally comes from the npm `typescript` package. No non-npm distribution was found — [types-in-js](https://github.com/voxpelli/types-in-js)
- Biome ships as an npm package and as a standalone executable that does not need Node.js (GitHub release binary, curl script, or Docker `ghcr.io/biomejs/biome`). Pin the version — [Biome: Manual installation](https://biomejs.dev/guides/manual-installation)
- `biomejs/setup-biome` reads the version from lockfiles or package.json and otherwise installs the latest. Without package.json, pass an explicit version — [biomejs/setup-biome](https://github.com/biomejs/setup-biome)
- Playwright visual tests: the main source of flakiness is OS, font and anti-aliasing drift between local and CI. Fixes are to pin the Playwright Docker image tag (never `:latest`), wait for `document.fonts.ready`, and generate baselines in the same container. Playwright waits for two identical consecutive screenshots before comparing — [Argos: Fix flaky visual tests](https://argos-ci.com/blog/fix-flaky-visual-tests); [Argos: Playwright VRT in CI](https://argos-ci.com/blog/playwright-visual-regression-testing-ci); [adequatica: OS-independent screenshot testing with Docker](https://adequatica.github.io/2025/04/10/operating-system-independent-screenshot-testing-with-playwright-and-docker.html)
- Lighthouse CI: `staticDistDir` makes LHCI serve the built folder itself, so no deploy is needed. Assertions go in `lighthouserc` (`ci.assert.assertions`) at `off`/`warn`/`error` levels. Use ~3 runs to reduce noise. A GitHub token is only needed for PR status checks — [web.dev: Performance monitoring with Lighthouse CI](https://web.dev/articles/lighthouse-ci?hl=en); [treosh/lighthouse-ci-action](https://raw.githubusercontent.com/treosh/lighthouse-ci-action/main/README.md)

### Inferences
- Minimal-footprint CI job: `actions/setup-node` (already used for `node --test`), then `npx --yes -p typescript@5.x tsc -p jsconfig.json`, then a pinned Biome binary run as `biome ci docs/static`. There is no package.json to maintain, but versions must be pinned by hand, and Dependabot can't bump them without a manifest. Committing a tiny `package.json` with dev-deps only (no bundler) is a reasonable middle ground: it gets Dependabot updates and stays build-free.
- Playwright is the biggest payoff for this repo. One spec that loads each of the 3 pages from `docs/` (via `python -m http.server`) can assert no console errors, run `@axe-core/playwright`, and check `toHaveScreenshot` for the dashboard. Screenshots must be taken with fixed `stats.json` fixture data, since the live data changes daily. Run it in `mcr.microsoft.com/playwright:vX` to avoid font drift. Self-hosted fonts also make screenshots more deterministic than Google Fonts.
- Lighthouse CI with `staticDistDir: ./docs` and budgets (e.g. total byte weight, error on any page >1 MB) would have flagged the 4.9 MB map.

### Gaps
- Did not verify the current Biome 2.x release-tag URL format or the latest TypeScript (5.x vs native "TS 7"/tsgo) status in late 2026. If tsgo is stable, it may offer a Go binary without npm, but this is unverified.

## Security: CSP, SRI, action pinning, Dependabot

### Takeaway
GitHub Pages can't set response headers, so CSP must be a `<meta http-equiv>` tag. That works for `script-src`/`style-src`/`img-src`/`connect-src`, but not `frame-ancestors`, `report-uri` or `sandbox`. The inline `<script type="application/json">` data block is not executed, so it doesn't need `'unsafe-inline'`. Pin every action to a full commit SHA (or adopt the new Actions lockfile), and add Dependabot for `github-actions` and `uv`/`pip`.

### Cited Findings
- `frame-ancestors` cannot be delivered in a `<meta>` tag, so clickjacking protection via CSP isn't available on header-less hosts like GitHub Pages — [web.dev: Content security policy](https://web.dev/articles/csp?hl=en); [gist: meta-injected CSP](https://gist.github.com/theengineear/5d4a98bcaed6f1be38731b15fa49b52e)
- Meta-tag delivery is the documented option where headers aren't under your control. Hash-based `script-src 'sha256-…'` allows specific inline scripts, but any change, even whitespace, breaks the hash — [OWASP CSP Cheat Sheet](https://cheatsheetseries.owasp.org:443/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)
- Hash sources must use sha256, sha384 or sha512, and apply only to `<script>` and `<style>` — [MDN: CSP source values](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/Sources)
- GitHub's secure-use guidance: pinning to a full-length commit SHA is currently the only way to use an action as an immutable release. Repo and org policies can now *require* SHA pinning (Aug 2025) — [GitHub Docs: Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use); [GitHub changelog 2025-08-15](https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/)
- Dependabot updates SHA-pinned actions and keeps the `# vX.Y.Z` comment. Playwright's own repo added a 7-day Dependabot cooldown for actions. Caveat: SHA pinning does not pin transitive actions inside composite actions — [freeCodeCamp: poisoned GitHub Actions dependencies](https://www.freecodecamp.org/news/how-to-prevent-poisoned-github-actions-dependencies/); [microsoft/playwright PR #42107](https://github.com/microsoft/playwright/pull/42107)
- **New in 2026:** GitHub Actions workflow lockfiles (`.github/workflows/actions.lock`, managed by the `gh actions-lock` CLI extension) went into public preview on 14 Oct 2026 and became **GA on 28 Oct 2026**, including on Free plans. The runner executes the locked commits even if tags move. Locking does not mean the code was reviewed — [GitHub changelog 2026-10-28](https://github.blog/changelog/2026-10-28-github-actions-workflow-lockfiles-are-generally-available); [InfoQ](https://infoq.com/news/2026/11/github-actions-lockfiles-ga); [GitHub 2026 Actions security roadmap](https://github.blog/news-insights/product-news/whats-coming-to-our-github-actions-2026-security-roadmap/)
- A Classmethod write-up reports that `--verify` semantics changed in gh-actions-lock v0.3.0, so pin the extension version — [Classmethod](https://dev.classmethod.jp/en/articles/github-actions-lockfile-ga-operations/)
- Dependabot version updates support `uv` (GA 13 Mar 2025), and security updates support uv (16 Dec 2025). Astral notes some uv use cases still don't work (astral-sh/uv#2512) — [GitHub changelog 2025-03-13](https://github.blog/changelog/2025-03-13-dependabot-version-updates-now-support-uv-in-general-availability/); [GitHub changelog 2025-12-16](https://github.blog/changelog/2025-12-16-dependabot-security-updates-now-support-uv/); [uv docs: Dependabot](https://docs.astral.sh/uv/guides/integration/dependabot/)

### Inferences
- Suggested meta CSP once fonts are self-hosted and the map no longer uses plotly: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://image.tmdb.org data: blob:; connect-src 'self'; font-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'`. Check before adopting:
  - Inline `style="..."` attributes in generated SVG would need `'unsafe-inline'` for styles, or moving to classes or `style-src-attr` with hashes.
  - fflate loaded as a module from `'self'` is fine.
  - `blob:` is needed for canvas `toBlob` download links when used as `img`. Downloads via `<a href=blob:>` aren't governed by `img-src`.
  - The current plotly iframe needs `frame-src 'self'`. The plotly page itself uses inline scripts and `cdn.plot.ly`, so it would need its own relaxed CSP or `'unsafe-eval'`. This is another reason to replace it (prior knowledge: plotly.js has historically needed `'unsafe-eval'` for some features; unverified).
- The JSON data island (`<script type="application/json">`) is not executed, so `script-src` doesn't apply to it. Still escape `</` (e.g. `<\/`) when embedding JSON to prevent breaking out of the tag. Python's `json.dumps` does not do this by default.
- SRI (`integrity=`) matters only for third-party resources. After self-hosting fonts, there should be none left. Google Fonts CSS can't usefully take SRI anyway, because its response varies by user agent (prior knowledge).
- In this repo: either convert all 7 action references to `@<sha> # vX` or adopt `actions.lock`, then add `.github/dependabot.yml` with `github-actions` and `pip` (or `uv`) ecosystems on a weekly schedule with a cooldown. Also set `permissions:` to least privilege per workflow (`contents: read`; the Pages job needs `pages: write`, `id-token: write`). Consider adding zizmor (an Actions static analyzer) to CI.

### Gaps
- GitHub Docs pages could not be fetched to quote the exact Dependabot `cooldown` syntax or the lockfile CLI usage. Check the changelog posts.
- Did not confirm whether Dependabot can update `actions.lock` entries directly.

## Python side: uv, packaging, validation, caching, TMDB rate limiting

### Takeaway
Moving to uv with `pyproject.toml` + `uv.lock` (dropping `requirements*.txt`) gives reproducible, faster CI, and Dependabot supports it. For TMDB, the documented 40 requests per 10 s limit was removed in Dec 2019, but TMDB still applies "some" rate limiting. Use a modest concurrency cap, honor 429/`Retry-After` with exponential backoff, and keep a persistent on-disk cache keyed by TMDB id, since film metadata rarely changes.

### Cited Findings
- `astral-sh/setup-uv` installs uv and can persist its cache (`enable-cache: true`). The cache invalidation glob covers `uv.lock` and requirements files, and newer versions also cover `pyproject.toml`. Then run `uv sync --locked`, and `uv cache prune --ci` keeps the cache small — [uv docs: GitHub Actions](https://docs.astral.sh/uv/guides/integration/github/); [setup-uv](https://redirect.github.com/astral-sh/setup-uv); [hynek/setup-cached-uv](https://github.com/hynek/setup-cached-uv)
- The `uv pip` interface needs a venv by default, or `UV_SYSTEM_PYTHON=1` on runners — [uv GitHub Actions guide (mirror)](https://www.mintlify.com/astral-sh/uv/integrations/github-actions)
- setup-uv defaults changed across majors (v3–v9 seen), so check the README of the pinned version — [setup-uv v9 README mirror](https://gitea.psi.ch/actions/setup-uv/src/tag/v9.0.0/README.md)
- TMDB: the original 40 requests / 10 s limit "has been disabled since December 2019" (TMDB forum, pointing at developer.themoviedb.org/docs/rate-limiting). The developer portal still says "We enforce some amount of rate limiting" — [TMDB forum thread](https://www.themoviedb.org/talk/5317af69c3a3685c4a0003b1?page=1); [TMDB developer: Getting started](https://developer.themoviedb.org)
- Conflicting third-party figures: "40 requests/10 s per IP, 429 on excess" ([mintlify TMDB integration doc](https://mintlify.com/otniel0820/connect-world-v1/integrations/tmdb)) vs "~50 requests/s per API key" ([tmdb-api Rust crate source](https://docs.rs/tmdb-api/0.7.0/src/tmdb_api/client.rs.html)). Neither is official.

### Inferences
- uv migration in this repo: move `requirements.txt` and `requirements-dev.txt` into `[project.dependencies]` and `[dependency-groups] dev` in the existing `pyproject.toml`, commit `uv.lock`, run `uv run pytest` / `uv run ruff` / `uv run mypy` in CI, and use `requires-python = ">=3.12"`. Trade-off: contributors need uv, although `pip install .` still works from pyproject.
- HTTP layer: a single `requests.Session` with `urllib3.util.Retry(total=5, backoff_factor=1, status_forcelist=[429,500,502,503,504], respect_retry_after_header=True)` is enough for a daily batch. Async (`httpx.AsyncClient` + `asyncio.Semaphore(~8–20)`) only helps for the first full backfill of thousands of films. Add `append_to_response=credits,release_dates` to cut the number of calls per film (TMDB feature; prior knowledge).
- Caching: persist TMDB responses as JSON on disk (or in SQLite) keyed by `tmdb_id`, with a TTL. Commit it or store it with `actions/cache`. Ratings and diary entries change, but production countries and runtime almost never do, so incremental runs should fetch only new ids. The `requests-cache` library is a drop-in option (prior knowledge).
- Validation: the input is Letterboxd CSV exports, which are tabular. Use pandera `DataFrameModel` schemas for the CSV columns (dates parse, rating in 0.5–5 steps), and pydantic (or `TypedDict` + mypy) for the `stats.json` output contract. Exporting a JSON Schema from pydantic would also let the JS side generate JSDoc typedefs, keeping Python and JS in sync. Both libraries are new dependencies; a lighter option is hand-written asserts plus pytest property tests. (No sources were fetched for pandera or pydantic this session.)

### Gaps
- Could not open developer.themoviedb.org/docs/rate-limiting to get the current official number.
- No sources gathered on pandera vs pydantic performance or on `requests-cache`. The recommendations above are prior knowledge.

## Sharing: Open Graph / Twitter cards and build-time OG images

### Takeaway
Add static OG and Twitter meta tags to the three generated pages, pointing to a PNG made at build time. Matplotlib or Pillow in the existing Python pipeline can render it from `stats.json` (e.g. "N films in 2026 · top genre ·…"), so there's no headless browser and no npm. Use absolute URLs, about 1200×630, under 5 MB.

### Cited Findings
- OGP's four required properties are `og:title`, `og:type`, `og:image`, `og:url` — [specification.website: Open Graph](https://specification.website/spec/foundations/open-graph.md) (secondary summary of ogp.me)
- X card markup: `twitter:card` = `summary_large_image`. X falls back to OG tags when Twitter-specific tags are missing — [X developer: Cards markup](https://developer.x.com/cards/markup); [DEV: Why X cards need their own tags](https://dev.to/evvytools/why-twitterx-cards-need-their-own-meta-tags-separate-from-open-graph-33hg)
- Image ratio guidance conflicts: about 1.91:1 (1200×628, ≤5 MB) vs about 2:1 vs 16:9, with center-cropping when off-ratio. Below 300×157, X downgrades to a small `summary` card — [Screenhance: X card dimensions 2026](https://screenhance.com/blog/twitter-card-dimensions-2026); [DEV: OG image sizes 2026](https://dev.to/grabbit/open-graph-image-sizes-and-dimensions-the-complete-2026-guide-1k16)

### Inferences
- A 1200×630 image with the key content centered in a safe area survives the 1.91:1 to 2:1 crops.
- Generate it in Python (Pillow or matplotlib with the self-hosted font files, so it matches the site) into `docs/static/og/dashboard.png`, and add a cache-busting query string tied to the build date. Social scrapers cache aggressively.
- The 1080×1920 canvas image is for stories and fits a different use. Don't reuse it as `og:image`, because a 9:16 image gets badly cropped.
- Add `og:image:alt` / `twitter:image:alt` for accessibility (OGP property; prior knowledge).

### Gaps
- Could not fetch ogp.me or X's official image-size page. Dimensions come from secondary 2026 guides that disagree.
