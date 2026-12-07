# Ferramentas similares: o que oferecem e o que falta ao luquitros/letterboxd

Researched 2026-12-07. Method note: the sandbox could not open letterboxd.com, achriom.com, movieswrapped.com or the vercel.app tools directly (DNS blocked). Facts about those sites come from search-engine summaries and are marked as such. GitHub READMEs were read in full through raw.githubusercontent.com, so those are primary. GitHub star counts come from `gh search repos` on 2026-12-07.

Baseline (what our project already has): totals and runtime, monthly timeline, calendar heatmap per year, films per year, weekday, month, release decade, genres with average rating, directors, actors, languages, countries with a choropleth, rating distribution, average rating per year, you vs TMDB, 5-star poster grid with search, and a 1080x1920 Wrapped PNG that parses any export .zip in the browser. Weekly Action rebuild.

## 1. What do Letterboxd's own Pro/Patron Stats page and the annual Year in Review offer (2024-2026)?

### Takeaway
Letterboxd Pro/Patron gets stats pages for every diary year, for all time and for any list. They include a few things we lack: streaks, "2+ film days", highest rated decades, most watched and highest rated actors and directors, milestone-list progress, and per-list stats. The free annual Year in Review is a short headline summary plus a community round-up. The 2025 edition came out in January 2026 and needed at least 10 dated diary entries.

### Cited Findings
- Pro includes "personalized all-time and annual stats pages". You need at least ten diary entries in a year to get a Year in Review page (Pro only) or the January summary email. — [Letterboxd About/FAQ](https://letterboxd.com/about/faq/) (search summary)
- Stats exist per diary year, for all time and **for any list**. The all-time view has many of the annual breakdowns plus yearly totals and **average rating by release year**. Most-watched films, actors and directors were extended to also show **highest rated** ones. — [Letterboxd Pro page](https://letterboxd.com/about/pro/), [Journal: All-time](https://letterboxd.com/journal/all-time/) (search summary)
- The Letterboxd welcome page lists the stats as: overview by week/year, highest rated decades, most watched and highest rated actors and directors, **progress against milestone lists**, and genre, language and country breakdowns. — [Letterboxd Welcome](https://letterboxd.com/welcome/) (search summary)
- Public all-time stats pages show a **"Longest Streak" counted in weeks** and the **number of days with 2+ films**. Letterboxd announced both in March 2023 ("The longest streak you've watched at least one film per week" and "The number of days you have watched 2+ films"). — [Letterboxd on X, 2023](https://twitter.com/letterboxd/status/1640524715956768768), [example stats page](https://letterboxd.com/komodos/stats/)
- Year stats also include published lists by week and an activity-by-day chart. — same X post / search summary
- **2025 Year in Review**: the personalized summary has "some headline stats". Only films with a watched date in the Diary count, and the minimum is ten. The summary and the community round-up came out on different dates: around 2026-01-02 and 2026-01-12. — [2025 YIR FAQ](https://letterboxd.com/journal/2025-letterboxd-year-in-review-faq/), [2025 Year in Review](https://letterboxd.com/journal/2025-year-in-review/)
- The 2025 community round-up added a "Festival Faves" category and awards such as the most-rewatched film (Superman), highest-rated films and most-watched stars. — [2025 Year in Review](https://letterboxd.com/journal/2025-year-in-review/), [TheWrap](https://www.thewrap.com/creative-content/movies/chainsaw-man-sinners-letterboxd-highest-rated-films)
- User-shared recaps show headline numbers: films logged, films reviewed, hours watched, most-watched actor and director, most-watched day of week. — [cmrosens blog, 2025-12-12](https://cmrosens.com/2025/12/12/letterboxd-wrapped-2025/)

### Inferences
- Official features we lack: **highest rated** actors, directors and decades (we only rank by count), **week-based streaks**, **2+ film days**, **milestone-list progress** (for example a "1001 Movies" checklist), **per-list stats**, **reviews/likes/lists counts**, and **average rating by release year** (we have average by watch year).
- The 10-entry minimum and "only dated diary entries count" are rules our Wrapped could show, to explain why numbers differ from the official ones.

### Gaps
- No primary source lists the exact current section layout of the Pro annual page (letterboxd.com is blocked here). The 2024 YIR page could not be fetched.

## 2. Popular third-party and open-source Letterboxd tools, and what makes each unique

### Takeaway
The closest competitor is **valiice/letterboxd-year-in-film**: a no-build static site that reads the export in the browser and covers almost everything we do, plus "highs and lows", streaks and gaps, watchlist aging, review stats, tags, and keyless metadata. Other tools stand out with **friend/profile comparison**, **obscurity scores**, **collaborative-filtering recommendations**, **RSS auto-sync** and **personality/archetype labels**.

### Cited Findings (tools, feature by feature)
- **valiice/letterboxd-year-in-film** ([repo](https://github.com/valiice/letterboxd-year-in-film), [site](https://valiice.github.io/letterboxd-year-in-film/)). It is a static site with no build step and runs fully in the browser. Per-year or all-time views. Features: diary entries, reviews, likes, hours. First and last film of the year, films per week. **Calendar heatmap with streaks, biggest day and longest gap**. Genres, countries and languages **sortable by most watched or highest rated**. Pies for **premieres vs older, rewatches, reviewed**. **Highs and lows: highest/lowest rated, most popular/most obscure, newest/oldest, longest/shortest**. "Taste vs the crowd". **Most rewatched films**, **diary tags**, **review stats**, **watchlist aging**, cast and crew. With a TMDB key it adds composers, cinematographers and producers. Without a key it uses Cinemeta. Lookups are cached in the browser. It has unit tests (`node tests/run.js`) and a `dev.html` fixture.
- **michaellambgelo/letterboxd-viewer** ([repo](https://github.com/michaellambgelo/letterboxd-viewer)). Same architecture as ours: GitHub Pages plus a cron Python pipeline. It **merges the export with the public Letterboxd RSS feed** so new diary entries appear without re-exporting. Extras: stat cards (unique titles, rewatches), year selector across all charts, **most rewatched**, **recent activity**, **watchlist panel** (count, oldest/newest add, recently added), **4 favourite films from profile.csv**, **all lists with tags**, **tag cloud**, a **Rewatches page** (films logged more than once, seen before the diary, watched with no diary entry) and a guestbook.
- **gitkeniwo/letterboxd-stats** (`uvx letterboxd-wrapped`, [repo](https://github.com/gitkeniwo/letterboxd-stats)). Streamlit app: upload the ZIP, enrich from TMDB. Features: **transactional imports**, **incremental, resumable TMDB enrichment**, **movie-first matching with a confidence check and automatic TV fallback**, **an unresolved-film queue for manual TMDB-ID correction** that survives later imports, and placeholder cards for missing posters.
- **Obscuriboxd** ([repo](https://github.com/bassiarmaan/obscuriboxd), [site](https://www.obscuriboxd.com/)). Takes a username. **Obscurity score 0-100** from Letterboxd watch counts, shown as a dial, with personas: "Crowd Favorite", "Balanced Viewer", "Deep Cuts Connoisseur". Also a mainstream-to-obscure spectrum, **most obscure / most mainstream films**, and **mood analysis**.
- **Letterboxd Top 4 Analyzer** ([site](https://letterboxdtop4.com/)). Scores your 4 favourites: **Obscurity Index 0-100**, a **cinephile archetype**, a "roast" and a share card. — search summary
- **Letterboxd Stats Analyser / "unwrapped"** ([site](https://letterboxd-unwrapped.vercel.app/)). Parses the export in the browser. Covers watch time, ratings, genres, actors, **personality** and **watchlist**. — search summary
- **10015.io Letterboxd Wrapped** ([site](https://10015.io/tools/letterboxd-wrapped)). Reads the export in the browser and makes story cards: films, average rating, top-rated, favourite decade, **rewatches, reviews**, **busiest month, "movie night of the week", longest streak**. — search summary
- **Movies Wrapped** ([site](https://movieswrapped.com/en)) and **Atrium** ([site](https://atriumlibrary.com/tools/letterboxd-stats)). Both are export-based wrapped/stats tools. — search summary only
- **TrickyO99/letterboxd-compare** ([repo](https://github.com/TrickyO99/letterboxd-compare), [live](https://compare.odtriki.com)). Two usernames: **films both watched** with a ratings face-off table and **scatter plot**, plus **films on both watchlists**. Poster grid filterable by decade, genre and rating. Uses headless-Chromium scraping. Also **vn-ki/letterboxd-compare** (23★, Rust): what one user has seen that the other hasn't ([repo](https://github.com/vn-ki/letterboxd-compare)). Also PaulLocksley/Letterboxd-Analysis, a "compatibility checker" (from the gh search description).
- **sdl60660/letterboxd_recommendations** (408★, [repo](https://github.com/sdl60660/letterboxd_recommendations), [live](https://letterboxd.samlearner.com)). **Collaborative-filtering recommendations** from scraped ratings. The model ignores genre and cast; it uses rating patterns only. Has a Kaggle dataset.
- **Letterboxd Toolkit** (Firefox extension, Amirjaz, [AMO](https://addons.mozilla.org/nb-NO/firefox/addon/letterboxd-toolkit/)). Stats cover the **crew and studios** behind favourites and films rated **higher and lower than the community**. It also shows the **friends' average rating and distribution** on film pages. — search summary
- **Letterboxd-Extras** extension ([repo](https://github.com/duncanlang/Letterboxd-Extras)). Shows IMDb, RT, Metacritic, MAL, CinemaScore and other ratings, **TSPDT top-1000 and Sight & Sound top-250 rankings**, MPA rating, budget and box office.
- **mBaratta96/letterboxd_stats** (PyPI `letterboxd_stats`, [repo](https://github.com/mBaratta96/letterboxd_stats)). Terminal tool: **search a director or actor and see which of their films you have seen**, diary/watchlist/rating analysis, **list mean rating weighted by runtime**.
- **Param-Raval/letterboxd-stats** (22★, Streamlit, [repo](https://github.com/Param-Raval/letterboxd-stats)) and **AtulkrishnanMU/letterboxdstats** ([app](https://letterboxdstats.streamlit.app/)). Pro-like charts from a username by scraping. **d4min/letterboxd-wrapped** ([repo](https://github.com/d4min/letterboxd-wrapped)): username in, "cinematic personality", shareable graphics.
- **GoodbyteCo/Letterboxd-Watchlist-Picker** (83★, [repo](https://github.com/GoodbyteCo/Letterboxd-Watchlist-Picker)). **Picks a random film from your watchlist or any list.**
- Sync tools (ecosystem, not stats): Trakt to/from Letterboxd ([bbeesley/trakt-to-letterboxd](https://github.com/bbeesley/trakt-to-letterboxd) 130★, [jensb89 import](https://github.com/jensb89/trakt---letterboxd-import) 112★), Jellyfin/Emby to diary ([Jellyscribe](https://github.com/builtbyproxy/Jellyscribe), [emboxd](https://github.com/computer-geek64/emboxd)), Plex to CSV ([plex2letterboxd](https://github.com/mtimkovich/plex2letterboxd)), lists to Radarr ([letterboxd-list-radarr](https://github.com/screeny05/letterboxd-list-radarr) 545★).
- Self-hosted trackers with stats: **Movary** (795★, [repo](https://github.com/leepeuker/movary)), with most-watched actors, directors, genres, languages and years, Letterboxd/Trakt/Netflix import, Plex/Jellyfin scrobbling and Mastodon cross-posting. **Scrob** (635★, [repo](https://github.com/ellite/scrob)) syncs across many providers.
- Scraper library: **letterboxdpy** (184★, [repo](https://github.com/nmcassa/letterboxdpy)). List scraper: [L-Dot/Letterboxd-list-scraper](https://github.com/L-Dot/Letterboxd-list-scraper).

### Inferences
- Features we lack that appear in more than one third-party tool, so worth prioritising: **rewatch stats** (valiice, lambgelo, 10015), **streaks and longest gap/biggest day** (valiice, 10015, official), **highs and lows / obscurity** (valiice, Obscuriboxd, Top4), **watchlist analysis** (valiice, lambgelo, unwrapped, compare), **review/tag stats** (valiice, lambgelo), **personality/archetype label** (Obscuriboxd, Top4, unwrapped, d4min), **friend comparison** (3+ repos).
- Cheap wins for our stack: obscurity can use TMDB `popularity`/`vote_count`, which we could cache alongside `vote_average`. Watchlist, reviews, likes and tags are already in the export ZIP (watchlist.csv, reviews.csv, likes/, lists/). Rewatches come from the diary.csv `Rewatch` column. RSS merge (lambgelo) fits our weekly Action well.
- Comparison and recommendations need scraping or a backend. With a static site, a feasible version is "upload two exports" for comparison, or content-based recommendations from the watchlist plus top directors and genres.
- gitkeniwo's manual-match queue and TV fallback address a real enrichment-quality problem our TMDB cache probably has too.

### Gaps
- Could not verify the feature lists of unwrapped, Movies Wrapped, Atrium, letterboxdstats.app or Sherlemious beyond search snippets.
- No Reddit r/Letterboxd threads surfaced in search. Community sentiment is undocumented here.

## 3. What do Trakt, Serializd, Spotify Wrapped and similar products include that would translate well?

### Takeaway
Trakt's YIR is the richest "tracker" analogue: first and last play, hourly and per-week patterns, studios and networks, a country map, highest rated, list progress. Spotify Wrapped 2025 pushed **gamified, social and identity features**: a listening "age", "clubs" (archetypes), quizzes, a multiplayer party, top albums and play counts. Serializd's YIR could not be documented.

### Cited Findings
- **Trakt YIR** (VIP): totals, **first and last play of the year**, **hourly breakdown**, plays per week, month and weekday, most plays, genres, TV networks, **movie studios**, country maps, highest rated. All-time adds plays per year and month, **list progress** and all ratings. — [Trakt Medium "Year in Review"](https://trakt.medium.com/year-in-review-5c6ac98f0d3c), [Trakt forum All-Time Stats](https://forums.trakt.tv/t/all-time-stats/19086)
- Trakt also has **Month in Review**. — [Trakt forum](https://forums.trakt.tv/t/month-in-review/43746)
- Users said the Trakt 2025 YIR got thinner: one combined hours graph, and genre units that mix hours and plays. — [Trakt forum 2025 feedback](https://forums.trakt.tv/t/year-in-review-2025-feedback/92282) (user reports). A third-party piece says it covered first and last plays, top time-spent titles, habits, **streaks**, genres and favourites. — [achriom](https://www.achriom.com/blog/trakt-year-in-review/) (search summary)
- Trakt's 2026 roadmap: V3 becomes the default for VIP, and Month/Year in Review pages are being reworked. — [Trakt changelog June 2026](https://roadmap.trakt.tv/changelog/rocket-trakt-product-update-may-2026)
- **Spotify Wrapped 2025** (launched 2025-12-03): **Top Song Quiz**, **Top Artist Sprint**, **Top Albums**, **Listening Age**, **Wrapped Clubs** (one of six listening styles), **Wrapped Party** (live multiplayer with friends), play counts for top songs, and an AI "Listening Archive" of daily listening. — [Axios](https://www.axios.com/2025/12/03/spotify-wrapped-2025-new-features), [TechCrunch](https://techcrunch.com/2025/12/03/spotifys-2025-wrapped-becomes-a-multiplayer-experience), [Spotify newsroom](https://newsroom.spotify.com/2025-12-03/2025-wrapped-user-experience/)
- Plex publishes a yearly "Rewind" recap, and Netflix a recap guide. — [Plex Rewind 2025](https://www.plex.tv/blog/2025-plex-rewind/), [Netflix Tudum](https://www.netflix.com/tudum/articles/end-of-year-recap-spoilers-2025)

### Inferences
- Ideas that would translate to film: "**Film age**" (median release year of what you watched; Spotify's Listening Age), "**cinephile club/archetype**" (Clubs, Obscuriboxd), a "**guess your top director/film**" quiz in the Wrapped flow, **first and last film of the year**, **studios / production companies** (TMDB has them), **month in review**, **list/milestone progress**, and a multi-slide story (several PNGs) instead of one 1080x1920 card.
- An hourly breakdown is not possible: Letterboxd exports have dates without times.

### Gaps
- Serializd year-in-review content: nothing found.
- Could not confirm whether Trakt YIR is still VIP-only in 2026.

## 4. Table stakes vs. differentiators

### Takeaway
Our project already covers nearly all table stakes and some differentiators (world map, TMDB comparison, Pages + Action, browser ZIP parsing). Missing table stakes: **rewatches, streaks, reviews/likes counts, first/last film, highest-rated (not just most-watched) people and decades**. The best differentiators to add are **highs and lows / obscurity, watchlist analysis, export comparison of two users, archetype labels, list/milestone progress, RSS freshness**.

### Cited Findings (feature matrix; Y = present; "ours" = luquitros/letterboxd)
| Feature | LB Pro | valiice | lambgelo | 10015 | Obscuriboxd | Trakt YIR | Spotify | ours |
|---|---|---|---|---|---|---|---|---|
| Totals, hours, per-year/month/weekday | Y | Y | Y | Y | partial | Y | n/a | Y |
| Calendar heatmap | — | Y | Y | — | — | — | — | Y |
| Genres/countries/languages | Y | Y | — | — | Y | Y | — | Y |
| Highest-rated (not just most-watched) people/decades | Y | Y (sortable) | — | — | — | Y | — | partial (genre avg only) |
| Streaks / 2+ film days / longest gap / biggest day | Y | Y | — | Y | — | Y (3rd-party claim) | — | **no** |
| Rewatches / most rewatched | — | Y | Y | Y | — | — | play counts | **no** |
| First & last film of year | — | Y | — | — | — | Y | — | **no** |
| Highs & lows (longest/shortest, oldest/newest, obscure/popular) | — | Y | — | — | Y | — | — | **no** |
| Taste vs crowd | Y (Toolkit) | Y | — | — | — | — | — | Y |
| Watchlist analysis/aging | — | Y | Y | — | — | — | — | **no** |
| Reviews / likes / tags stats | Y (counts) | Y | Y | Y | — | — | — | **no** |
| Lists / milestone progress | Y | — | Y (lists) | — | — | Y | — | **no** |
| World map | — | Y | — | — | — | Y | — | Y |
| Crew beyond director (composer, DoP), studios | Toolkit | Y | — | — | — | studios | — | **no** |
| Persona / archetype / score | — | — | — | — | Y | — | Clubs, Age | **no** |
| Shareable story card | YIR email | — | — | Y | — | — | Y | Y (1 slide) |
| Compare with a friend | — | — | — | — | — | — | Party | **no** |
| Recommendations | — | — | — | — | — | — | — | **no** |
| Auto-refresh without re-export (RSS) | n/a | — | Y | — | — | n/a | n/a | **no** |
Sources: rows built from the findings and links in sections 1-3 above.

### Inferences
- Table stakes (in 3+ tools): totals and hours, time breakdowns, genres/countries/languages, rating distribution, top directors and actors, shareable card, rewatches, streaks.
- Differentiators: obscurity/persona, friend comparison, recommendations, RSS sync, milestone lists, watchlist aging, manual enrichment-fix UI, keyless metadata (Cinemeta).
- Our current differentiators to keep: the choropleth, TMDB-vs-you, a zero-backend Wrapped that works for any user's ZIP, and a weekly CI rebuild.

### Gaps
- The matrix relies partly on search summaries for LB Pro, 10015 and Trakt. Cells marked "—" mean "not documented in sources I read", not a confirmed absence.
