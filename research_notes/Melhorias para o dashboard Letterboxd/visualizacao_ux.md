# Visualization and UX/storytelling ideas for a Letterboxd analytics dashboard and "Wrapped" card

Research date: 2026-12-07. Method note: web *search* worked, but page *fetch* was blocked for most hosts in this session (newsroom.spotify.com, datawrapper.de, nngroup.com, blog.duolingo.com and others failed DNS). Findings below therefore rest on search-result snippets of the cited pages. Where only a headline was visible, that is flagged. Items marked "Inference" are design reasoning, not sourced fact.

## 1. Which chart forms suit film-diary data better than bars?

### Takeaway
For ratings, the strongest move is to show individual films as dots (beeswarm or strip plot) rather than a histogram. A personal diary usually has 30–500 films a year, which is the range where beeswarms work best. Bars are still the right default for ranked categorical lists (genres, directors), because position and length are the most accurately read visual encodings.

### Cited Findings
- Beeswarms keep every observation visible. Sources say they work best for small-to-medium datasets, roughly 20–500 points, with a "sweet spot" of 30–200 points per category. Thousands of values call for a histogram instead. — [Flourish: What is a beeswarm plot?](https://flourish.studio/blog/what-is-a-beeswarm-plot/); [Domo: Beeswarm plot](https://www.domo.com/learn/charts/beeswarm-plot-chart)
- A beeswarm can put a categorical variable on one axis (e.g. genre or year) and a numeric one on the other, giving one swarm per group. — [Flourish](https://flourish.studio/blog/what-is-a-beeswarm-plot/)
- For non-technical audiences, a histogram or bar chart can be clearer than a beeswarm. — [Domo](https://www.domo.com/learn/charts/beeswarm-plot-chart)
- Nathan Yau (FlowingData) calls the histogram his favorite chart but "unintuitive for many". He built an interactive beeswarm to compare distributions as an alternative (2017, paywalled; fragment only). — [FlowingData](https://flowingdata.com/2017/10/03/how-i-made-that-interactive-beeswarm-chart-to-compare-distributions/)
- "Beeswarms instead of histograms" is a long-standing R-community argument for small n. — [R-bloggers](https://www.r-bloggers.com/beeswarms-instead-of-histograms/)
- NN/g: 2D position and length are the preattentive attributes that map naturally onto quantity and support quick comparisons. Area and angle are also preattentive, but people judge them less accurately. NN/g recommends that dashboard overviews use styles that work with preattentive processing. — [NN/g: Dashboards and preattentive processing](https://www.nngroup.com/articles/dashboards-preattentive/) (snippet only); [NN/g video](https://www.nngroup.com/videos/data-visualizations-dashboards/)

### Inferences (chart-by-chart recommendations for this dataset)
- **Ratings beeswarm/strip plot:** one dot per film on a 0.5–5 scale, jittered, colored by year or decade, with a hover tooltip showing the poster and title. This replaces or complements the rating histogram. With half-star ratings the data are discrete, so a dot plot stacked per rating value (a Wilkinson dot plot) works too. Each dot then becomes a clickable film.
- **"You vs TMDB" slope or dumbbell chart:** two columns (your rating ×2 on a 10-point scale vs TMDB vote_average), with a line per film. Color lines by the sign of the difference and label the 5–10 largest gaps. A scatter of your rating against TMDB with a y=x diagonal is the all-films version. Points far above the line are "hidden gems you loved", points far below are "overrated for you". This turns the current two lists into one picture.
- **Release year vs watch date scatter:** x is the watch date, y is the release year. Horizontal bands show catalogue phases (a "classics binge"), and points near the diagonal are new releases. A derived "watch gap" metric (watch year minus release year) can be shown as a distribution, a median per year, and a share of new releases (gap ≤ 1).
- **Small multiples by genre over time:** a grid of tiny line or area charts (films per year for each of the top 8 genres) with a shared y-axis. This is better than a streamgraph for reading values. A streamgraph is attractive for the Wrapped/hero visual but distorts baselines, so keep it decorative.
- **Radial calendar:** visually striking for a share card (a 365-day ring), but harder to read than the existing GitHub-style heatmap. Best used only in Wrapped.
- **Actor/director network:** a force-directed graph quickly becomes a hairball. A bipartite "director → actors you've seen in their films" chart, or a ranked list with mini-bars and drill-down, is more useful. If a network is used, keep it to the top 30 people and edges weighted by shared films.
- **Rating per year:** show the average with a confidence band or n-labels (see section 6) instead of a bare line.
- **Lists (directors, actors, countries):** keep horizontal bars, which are the most accurate encoding per NN/g, but add avatar or poster thumbnails and "+N films" drill-down.

### Gaps
- Could not fetch Datawrapper's or FlowingData's own guidance on slope/dumbbell charts or streamgraph pitfalls (host blocked or paywalled). The streamgraph and network-graph claims above are standard dataviz knowledge, not sourced here.

## 2. Storytelling patterns from Wrapped-style products (2023–2026)

### Takeaway
The 2025–2026 industry trend moved from "your top N" to (a) identity labels and archetypes, (b) social comparison (percentiles, twins, leaderboards), and (c) interactive or gamified slides (quizzes, parties). Letterboxd's own recap stays stat-centric and Pro-gated.

### Cited Findings
**Spotify Wrapped 2025 (launched 3 Dec 2025)**
- New features included Wrapped Party, Clubs, and a Fan Leaderboard. Audiobooks appeared for the first time. — [Spotify Newsroom 2025 Wrapped tag](https://newsroom.spotify.com/tag/2025-wrapped); [KTVU](https://www.ktvu.com/news/spotify-wrapped-2025-when-release-taylor-swift-bad-bunny)
- A "Top Song Quiz" asks users to guess their own top track, an interactive reveal. — [KTVU](https://www.ktvu.com/news/spotify-wrapped-2025-when-release-taylor-swift-bad-bunny)
- **Listening Age:** compares the release years of your most-played tracks with listeners your age, based on the "reminiscence bump". Eligibility requires 5 streams within a 5-year release-date band. Users got wildly varying ages and the results went viral. — [Spotify Newsroom listening-age](https://newsroom.spotify.com/tag/listening-age/); [NME](https://www.nme.com/news/music/fans-react-to-bizarre-spotify-wrapped-listening-ages-3915411); [Axios](https://www.axios.com/2025/12/03/spotify-wrapped-2025-new-features)
- **Clubs:** descriptors roll up into 6 Clubs. A score per club is computed from streams, and the user is assigned to the highest-scoring one, plus a role within the club (e.g. "Broadcaster", "Specialist") based on standout behavior relative to other club members. — [Spotify Newsroom: Wrapped clubs overview](https://newsroom.spotify.com/2025-12-03/wrapped-clubs-overview/); [Axios](https://www.axios.com/2025/12/03/spotify-wrapped-2025-new-features)

**Spotify Wrapped 2026 (launched 2 Dec 2026)**
- New features reported: Sound Status, Listening Place, **Audio Twin** (matches you with a listener of similar taste, 18+), **Time Machine**, **"Your Year as a Book"** (a generated book-style title for your year), **Intro Track** (first song of the year), **Listening Receipts** (detail behind rankings), and artist trading cards (headline only). Wrapped Party now works asynchronously. Listening Age, Top Song Journey and Top 5 Genres returned. — [Engadget](https://engadget.com/2333246/spotify-wrapped-2026-will-reveal-an-audio-twin-that-shares-your-musical-tastes); [9to5Mac](https://9to5mac.com/2026/12/02/spotify-wrapped-2026/); [Digital Trends](https://digitaltrends.com/home-theater/spotify-wrapped-2026-is-here-with-new-ways-to-explore-share-and-compare-your-music-taste); [APH Networks](https://aphnetworks.com/news/32595-spotify-wrapped-2026-adds-audio-twins-artist-trading-cards-time-machine) (snippet-level; details not verified on primary newsroom)

**Letterboxd Year in Review**
- The 2025 Year in Review went live on 2 Jan 2026. Personal recaps show films logged, reviews, hours watched, most-watched day of the week, and longest film. They require ≥10 diary entries in the year and are Pro-only. — [AcademicJobs news](https://www.academicjobs.com/global-news/letterboxd-wrapped-2025-takes-over-social-media-movie-stats-viral-trends-33); [The Tab](https://thetab.com/filmshrine/2026/01/02/it-can-be-confusing-so-heres-how-to-see-your-letterboxd-wrapped-for-2025/) (secondary sources)
- The community-wide review presents "awards" (highest-rated films, highest-rated romance, most-watched actors). The 2024 edition reportedly had about 45 categories. — [TheWrap](https://www.thewrap.com/creative-content/movies/chainsaw-man-sinners-letterboxd-highest-rated-films); [Letterboxd 2024](https://letterboxd.com/2024/)

**Strava Year in Sport 2025**
- In-app only, available 8 Dec 2025 to 23 Jan 2026. Requires ≥3 activities, and in 2025 a subscription (Ars Technica: "behind an $80 paywall"). There is no single export of the whole reel, so users save slides individually. — [Strava Support](https://support.strava.com/hc/en-us/articles/22067973274509-Your-Year-in-Sport); [Ars via Harvard tagteam](https://tagteam.harvard.edu/hub_feeds/3415/feed_items/17132945/content)
- One user (Tantek Çelik) felt the 2025 recap was lighter than 2024, with several items dropped. — [tantek.com](https://tantek.com/2026/002/t1/find-export-strava-year-in-sport)

**Apple Music Replay 2025 (launched 2 Dec 2025)**
- New behavior-based sections: **Discovery** (new artists), **Loyalty** (artists you return to every year), **Comebacks** (artists returning to rotation). **Milestone badges** mark things like minute thresholds or being a top listener of an artist. "Replay All Time" offers lifetime stats any time. — [TechCrunch](https://techcrunch.com/2025/12/02/apple-musics-replay-2025-is-here); [Engadget](https://www.engadget.com/entertainment/music/apple-music-replay-2025-is-here-to-highlight-your-unimpeachable-music-taste-151224318.html); [MacRumors](https://www.macrumors.com/2025/12/02/apple-music-replay-2025-fully-available/)

**Duolingo Year in Review**
- Duolingo found learners loved sharing comparison stats (their XP percentile). It added behavior-based "learning style" personalities as a second shareable item, which "significantly boosted share rates". — [Duolingo blog: Year in Review behind the scenes](https://blog.duolingo.com/year-in-review-behind-the-scenes) (snippet)
- The 2025 recap shows how you compare with other learners (e.g. "top 0.1% of Spanish learners"). The final slide is a share card, and sharing earned 100 gems. — [Android Authority](https://www.androidauthority.com/duolingo-year-in-review-2025-3621782)

**Goodreads Year in Books 2025**
- Requires 2–3 books with 2025 finish dates (sources conflict). Past years are reachable by editing the year in the URL. No redesign details were found. — [Goodreads blog](https://www.goodreads.com/blog/show/3064); [Russh](https://www.russh.com/goodreads-year-in-books-wrapped-2025/)

### Inferences (mapping to the film dashboard)
- **Multi-slide Wrapped:** ~8–12 slides, each with one number and one sentence. Suggested slides: intro ("First film of the year: X", like Spotify's Intro Track), total films/hours, peak month, top genre, "Film Age" (median release year vs watch year, a "Listening Age" analog), most-loved director, the biggest disagreement with the audience, the 5-star list, archetype, year-over-year comparison, and a final summary card. The final summary card is the one most likely to be shared.
- **Archetypes without a community:** Spotify-Clubs-style scoring can be done locally. Compute scores like Classicist (share pre-1980), New-Release Chaser (gap ≤ 1 yr), World Cinema Explorer (non-English share, country count), Auteurist (top-5 directors share), Contrarian (mean |you − TMDB|), Generous/Harsh Critic (mean rating vs TMDB), Binger (max films in one day/week). Assign the top-scoring archetype and a secondary "role". Sources show the label is the share driver, not its rigor.
- **Percentiles without a community:** a static site has no other users, so compare against (a) your own past years ("your 3rd busiest year of 9"), (b) TMDB popularity ("62% of your films had < 1,000 TMDB votes" signals obscurity), or (c) published Letterboxd aggregates. Avoid fake percentiles.
- **Apple-style Loyalty / Discovery / Comebacks** translate directly: new directors discovered this year, directors watched in ≥3 years ("loyalty"), and directors returning after a gap.
- **Milestones:** "1,000th film logged on DATE", "100 hours of Kubrick". These are cheap to compute and good as insight cards.
- **Year-over-year deltas:** "+23 films vs 2025", with arrow and color, shown on KPIs and in Wrapped.
- Letterboxd gates its recap at ≥10 diary entries. A similar minimum threshold for slides (e.g. hide "top director" if every director has 1 film) avoids weak stats.

### Gaps
- No primary access to Spotify's "How your Wrapped is made" or Duolingo's behind-the-scenes post (fetch blocked), so there are no exact share-rate numbers.
- The exact list of Spotify's six Clubs was not found.
- No Letterboxd 2026 Year in Review exists yet as of 2026-12-07 (historically released early January).
- No 2026 info was found for Strava, Apple Music, or Goodreads recaps.

## 3. Filters and interactivity that matter

### Takeaway
No source in this session specifically addressed filtering. The sourced principle is progressive disclosure: overview first, then detail on demand. Patterns below are inferences.

### Cited Findings
- A common dashboard pattern (practitioner guidance, not NN/g research) is a few top-level KPIs (4–6), with click-through to details and advanced filters behind a "More filters" toggle. — [UX Pilot: dashboard design principles](https://uxpilot.ai/blogs/dashboard-design-principles); [Idealogic](https://idealogic.io/blog/dashboard-design)
- Apple's "Replay All Time" shows the demand for both an all-time view and a year view. — [Engadget](https://www.engadget.com/entertainment/music/apple-music-replay-2025-is-here-to-highlight-your-unimpeachable-music-taste-151224318.html)

### Inferences
- **Global year selector** (All time / 2026 / 2025 / …) as a sticky segmented control, stored in the URL query string (`?year=2025&genre=horror`) so filtered views are shareable and linkable. GitHub Pages supports this client-side.
- **Cross-filtering:** clicking a bar (genre, decade, country, director) filters all other panels and the poster grid. Show the active filters as removable chips. This is the highest-value interaction for a single-user dataset.
- **Drill-down to film lists:** every aggregate (bar, heatmap cell, histogram bin) should open a drawer or bottom sheet with the poster list. "Show me the 14 films behind this number" builds trust.
- **Compare mode:** pick two years and show mirrored bars or a dumbbell per category, plus KPI deltas.
- **Poster grid:** filter by rating (not only 5 stars), sort by rating, TMDB delta, or date, and include rewatch badges.
- **Keyboard and URL accessibility:** filters as real `<button>`/`<select>` elements, not only chart clicks.

### Gaps
- No primary-source research on cross-filter usability was retrievable (NN/g fetch blocked).

## 4. Mobile-first layout and progressive disclosure for many small lists

### Takeaway
Lead with a hero sentence and 4–6 KPIs, then collapse the long tail of lists into tabs or accordions with "top 5 + show more". Position and length encodings (bars) survive small screens best.

### Cited Findings
- Limit the top-level view to roughly 4–6 KPIs and use progressive disclosure for the rest (practitioner advice). — [UX Pilot](https://uxpilot.ai/blogs/dashboard-design-principles)
- Progressive disclosure defers advanced or rarely used features to a secondary screen, making apps easier to learn and less error-prone (NN/g definition as quoted by secondary sources). — [Qlik community](https://community.qlik.com/qlik-blogpost/3059); [The Next Web](https://thenextweb.com/news/a-designers-guide-to-creating-effective-dashboards)
- Position and length beat area and angle for quick comparisons, which argues against pies and bubbles on small screens. — [NN/g](https://www.nngroup.com/articles/dashboards-preattentive/)

### Inferences
- **Structure:** hero ("You watched 312 films in 2026, 41 more than 2025") → KPI row (horizontally scrollable on mobile) → auto insights carousel → sections (Time, Taste, People, Places, Ratings) as anchor-linked or collapsible blocks.
- **The ~8 horizontal-bar lists** (weekday, month, decade, genre, director, actor, language, country) can be merged into one "Top lists" card with a segmented tab control, showing the top 5 and an expand option. A "small multiples of sparkbars" grid also works on desktop.
- **Heatmap on mobile:** rotate to a vertical layout (weeks as rows) or show one year with horizontal scroll. On mobile, replace the tooltip with tap-to-pin.
- **The choropleth** is heavy (plotly) and small countries vanish. On mobile, use a ranked country list with flags, and lazy-load the map below the fold.
- Lazy-render charts with IntersectionObserver to keep a static page fast.

### Gaps
- No sourced mobile-dashboard studies were retrieved this session.

## 5. Shareability: card formats, alt text, headlines, design trends

### Takeaway
Produce at least three formats: 1080×1920 story (already exists), 1080×1080 or 1080×1350 square/portrait for feeds, and 1200×630 OG image for link previews. Add `twitter:card=summary_large_image`. Recap products drive sharing with one identity line plus one comparison number, and the final summary slide is the share target.

### Cited Findings
- 1200×630 (1.91:1) is the de facto OG size across Facebook, LinkedIn (1200×627), Slack, Discord, WhatsApp, and iMessage. The Open Graph protocol does not mandate a size. — [Screenhance OG guide 2026](https://screenhance.com/blog/og-image-size-guide); [Krumzi](https://www.krumzi.com/blog/open-graph-image-sizes-for-social-media-the-complete-2025-guide)
- The X/Twitter large-card exact size is disputed (1200×628, 1200×675 16:9, or 2:1), and no official spec was found. 1200×630 renders fine. `twitter:card` must be `summary_large_image`, otherwise a small thumbnail is shown. The og:image must be an absolute https URL. — [Screenhance](https://screenhance.com/blog/og-image-size-guide); [frontendchecklist](https://frontendchecklist.io/rules/seo/og-image-size); [dev.to 2026 guide](https://dev.to/grabbit/open-graph-image-sizes-and-dimensions-the-complete-2026-guide-1k16)
- Strava provides no single export of the full reel, and users save slides one by one. This friction was noted by users. — [Strava Support (JP)](https://support.strava.com/ja/articles/15401959-%E3%81%82%E3%81%AA%E3%81%9F%E3%81%AEyear-in-sport)
- Duolingo: comparison stats and personality labels are what people share, and personality labels "significantly boosted share rates". It also incentivized sharing (gems). — [Duolingo blog](https://blog.duolingo.com/year-in-review-behind-the-scenes); [Android Authority](https://www.androidauthority.com/duolingo-year-in-review-2025-3621782)
- Spotify 2026's "Your Year as a Book" (a generated title) and 2025's Listening Age show the "dynamic headline" pattern: a single, slightly absurd, personalized phrase. — [9to5Mac](https://9to5mac.com/2026/12/02/spotify-wrapped-2026/); [NME](https://www.nme.com/news/music/fans-react-to-bizarre-spotify-wrapped-listening-ages-3915411)

### Inferences
- **Dynamic headline templates:** rule-based, no LLM needed. Examples: "Your 2026 was a {top genre} year", "Your film age is {median release year}", "You and the critics disagreed most on {film}", "{N} films directed by {director}. Obsessed?" Pick from a template pool based on which stat is most extreme relative to your other years.
- **Card designs:** a poster mosaic of the top 9–12 films as background (the Letterboxd/Goodreads-style "cover grid" is instantly recognizable), one giant number, and a footer with handle and URL. Offer variants such as "Top 4" (like the Letterboxd profile favorites) or the ratings beeswarm.
- **Use the Web Share API** (`navigator.share({files})`) on mobile so the PNG goes straight to Instagram Stories. Fall back to download. Offer "download all slides as ZIP" to avoid the Strava friction.
- **Alt text:** generate it from the same data, e.g. "Wrapped 2026: 312 films, peak month October (41 films), top genre Horror, top director Carpenter". Set it on the `<img>` and give it as copyable text for social posts.
- **Static OG image:** pre-render per year during the build (e.g. `og-2026.png`) and set it in meta tags per year page, since GitHub Pages cannot render on demand.
- **Safe zones:** keep text out of the top ~250 px and bottom ~250 px of 1080×1920 stories, where Instagram/TikTok UI overlays sit. This is common platform guidance, not sourced in this session.

### Gaps
- No sourced 2026 design-trend survey for share cards. The Instagram Stories safe-zone values are unverified here.

## 6. Pitfalls: bulk-imported dates, small samples, color accessibility

### Takeaway
Three correctness risks matter most: (1) diary dates that are import dates, not watch dates, which create false spikes in monthly, heatmap and weekday charts; (2) averages from tiny n, so use shrinkage (Bayesian average) and show n; and (3) categorical palettes on dark backgrounds, so limit to ~7 colors, check 3:1 contrast against the background and between neighbors, and label directly.

### Cited Findings
**Bulk-imported dates**
- In Letterboxd imports the WatchedDate column is optional, and each date creates a diary entry for that day. Films imported without dates are "watched" but not diary-dated. Letterboxd stores calendar dates, not timestamps. — [Letterboxd: Importing your data](https://letterboxd.com/about/importing-data/); [Letterboxd importing](https://letterboxd.com/about/importing/)
- In the analogous Trakt importer, files without per-film dates cause all films to be imported "for the same day and time (time of import)". — [trakt–letterboxd import README](https://github.com/jensb89/trakt---letterboxd-import)
- A one-day shift around midnight due to time zones was reported in a Trakt/Letterboxd migration. Letterboxd reportedly called it a fixed bug. — [Trakt forums](https://forums.trakt.tv/t/issue-with-letterboxd-import/41685)

**Small samples**
- The Bayesian (IMDb-style) weighted rating is W = (v/(v+m))·R + (m/(v+m))·C. R is the item mean, v its count, C the global mean, and m a prior weight (IMDb's historical Top 250 used m = 25,000). Small-n items are pulled toward C. IMDb's current formula is undisclosed. — [IMDb help](https://help.imdb.com/article/imdb/track-movies-tv/faq-for-imdb-ratings/G67Y87TFYYP6TWAV); [Wikipedia: Bayesian average](https://en.wikipedia.com/wiki/Bayesian_average); [Evan Miller: Bayesian Average Ratings](https://evanmiller.org/bayesian-average-ratings.html)

**Color accessibility**
- Colorblind-safe categorical palettes are scarce. The EU data-viz guide notes a single safe palette of at most 4 colors in its tool and suggests 7 as a good maximum number of categories. — [data.europa.eu: accessible colour palettes](https://data.europa.eu/apps/data-visualisation-guide/accessible-colour-palettes); [data.europa.eu: colour for categories](https://data.europa.eu/apps/data-visualisation-guide/colour-for-categories)
- Datawrapper recolors chart elements in dark mode to keep contrast high, and runs an automatic colorblind check that flags too-similar colors. It warns that colorblind simulations "aren't 100% correct". — [data.europa.eu dark mode (citing Datawrapper)](https://data.europa.eu/apps/data-visualisation-guide/dark-mode); [Datawrapper colorblind check](https://www.datawrapper.de/blog/colorblind-check); [Datawrapper colorblindness part 2](https://www.datawrapper.de/blog/colorblindness-part2)
- WCAG 1.4.11 (non-text contrast) requires 3:1 for graphics needed to understand content (4.5:1 for text). Colors can each pass 3:1 against the background yet be indistinguishable where they touch (stacked areas, crossing lines). — [Smashing Magazine, Feb 2024](https://www.smashingmagazine.com/2024/02/accessibility-standards-empower-better-chart-visual-design); [Access*Ability newsletter](https://buttondown.com/access-ability/archive/accessible-color-choices-are-about-so-much-more/)
- Okabe-Ito is the best-known colorblind-friendly qualitative scheme. Colorblind-friendly design does not mean avoiding color. — [arXiv 2107.02270](https://arxiv.org/html/2107.02270v3)
- No source tested Okabe-Ito on dark backgrounds. Its contrast against the specific background must be computed. — (gap noted by search)

### Inferences
- **Detect import spikes:** flag any day with more than k entries (e.g. >8) or any day that matches the account-creation/import date. Exclude these from monthly, weekday and heatmap charts by default (toggle "include bulk-logged"), and annotate them ("312 films logged on 2019-03-02: probably an import"). The "record month" KPI and "years active" should also exclude them. Using `Date` (log date) vs `Watched Date` columns in the export can help distinguish them.
- **Small n:** for average rating per year, genre, director, or country, show n next to the value. Hide or grey out groups with n < 5. Rank "favorite director" by Bayesian average with m ≈ 3–5 and C = your overall mean, not by raw mean (otherwise a director with one 5-star film wins). Add error bars or a light confidence band to the rating-per-year line.
- **The TMDB comparison** should use the TMDB vote_count to ignore films with very few votes (e.g. < 50), since their vote_average is noise.
- **Palette on #14181c-like dark backgrounds:** keep Letterboxd green (#00E054) for the "you"/primary series only. For categories, use a ≤7-color palette checked for ≥3:1 against the background, and prefer direct labels over legends. For more than 7 categories, rank, highlight the top few, and grey out the rest ("Other"). The Wrapped user-selectable accent needs a contrast check against text placed on it.
- **Heatmap scale:** use a sequential single-hue ramp (dark → green) with a visible zero distinct from the background, and quantile or log bins so one bulk day does not wash out the scale.
- **Choropleth:** country counts are highly skewed toward the US. Use log or quantile classes, and consider showing share instead of raw count.

### Gaps
- Could not verify via the Letterboxd export docs exactly which column (`Date` vs `Watched Date`) is populated for imported entries. Verify in the user's own CSV.
- No contrast measurements were sourced for specific palettes on the dashboard's dark background. Compute them locally (e.g. with a WCAG contrast script).
