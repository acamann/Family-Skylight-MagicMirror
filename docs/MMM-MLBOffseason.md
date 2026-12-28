# MMM-MLBOffseason - Product Requirements Document

## Overview

`MMM-MLBOffseason` is a MagicMirror² module that fills the MLB page (page 3)
during the offseason, when `MMM-MLBPlayoffs` has nothing left to update. It is
a standalone module (own repo: `acamann/MMM-MLBOffseason`) that **manually
swaps in for the bracket module each offseason** — the page-3 entry in
`MMM-pages` plus the `disabled` flags on the two config entries are flipped
together, by hand, once per season (parent issue #8). The bracket module is
untouched and stays the postseason view.

The panel has three sections in a two-column layout, all refreshed
together once daily at 06:00 local (`refreshAt`):

Left half (50%):

1. **Fun Brewers fact** — one fact per day from a pre-generated pool
   (`assets/brewers-facts.json`), rotating deterministically by local
   date (top card, soft Brewers-blue background, large type).
2. **Slideshow** — pre-generated key moments from the full finished
   season: local game photos in `assets/images/` (111 photos for
   2026 — every regular-season Brewers win's highlight photo plus 8
   curated postseason story `og:image`s; manifest
   `assets/2026-key-moments.json` produced once by
   `scripts/generate-slideshow-manifest.js`). Each day a random
   selection of `slidesPerDay` (default 4) photos is drawn from the
   pool (seeded by local date, so all clients agree); they
   auto-advance every `slideInterval` (default 30 s); tapping the
   image advances, Pause/Play holds the current slide, dots jump.

Right half (50%):

3. **News digest** — a **single article per day**: the newest Brewers
   item across the configured RSS/Atom feeds, fetched fresh each
   morning. Headline + full article text as published when the feed
   carries it (Brew Crew Ball Atom `<content>`; the MLB feed is
   headline-only), source, and date, in an independently scrollable
   card so the whole article is readable. No AI summaries. A failed
   fetch keeps the last good article, marked `stale`.

## Decisions (parent issue #8, 2026-12-28)

- **Separate module** `MMM-MLBOffseason`, not a `view:` inside
  `MMM-MLBPlayoffs` — the bracket module stays frozen as postseason-only.
- **Slideshow images are local game photos in a pre-generated
  manifest, drawn from a large full-season pool.** The generator
  downloads every regular-season Brewers win's hero highlight photo
  from the MLB Stats API plus each curated postseason story's
  `og:image` (real MLB CDN game-action photos from
  `img.mlbstatic.com`) into `assets/images/`, so the panel serves
  them locally and works offline. Each slide records caption +
  attribution (`MLB copyright` — the exact short line shown on
  screen) + source URL. The helper sends only the day's seeded
  random selection of `slidesPerDay` photos. The manifest parser
  also accepts remote http(s) URLs. A slide whose image fails to
  load falls back to a caption card, so a missing file never blanks
  the panel.
- **No runtime AI.** News shows the feed's headline + article text as
  published. The official MLB Brewers feed carries no body text, so
  the Brew Crew Ball Atom feed (`<content type="html">`) is configured
  alongside it as the full-text source — parser prefers full body
  (`content:encoded` / Atom `content`) over summary/description.
- **Manual seasonal swap**, no auto-detection (v1). Postseason return =
  flip page 3 back to `MMM-MLBPlayoffs` and swap the `disabled` flags.

## Configuration

```js
{
  module: 'MMM-MLBOffseason',
  position: 'fullscreen_below',
  config: {
    animationSpeed: 0,
    header: 'Brewers Offseason',
    subheader: '2026 World Series Champions',
    feeds: [
      {title: 'Brewers News', url: '${BREWERS_NEWS_FEED}'},
      {title: 'Brew Crew Ball', url: '${BREWCREWBALL_RSS}'}
    ],
    refreshAt: '06:00',
    slideInterval: 30 * 1000,
    slidesPerDay: 4
  }
}
```

Options: `feeds` (RSS/Atom, any number), `refreshAt` (daily rollover time),
`slideshowManifest` / `factsManifest` (module-relative paths, defaults in
`assets/`), `slideInterval` (ms), `slidesPerDay` (daily photo selection size), `header` / `subheader`, `showAttribution`,
`animationSpeed`. Feed URLs live in `config/config.env` as
`BREWERS_NEWS_FEED` and `BREWCREWBALL_RSS` (public URLs, no credential —
same pattern as `COMIC_*`).

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | Each day a pseudo-random selection of `slidesPerDay` slides is drawn from the pool, seeded by local date (`pickDailySlides`); auto-advance cycles through them every `slideInterval`. |
| F2 | Tap/click on the slide advances; Pause/Play holds/resumes; dots jump to a slide; counter shows position. |
| F3 | Every slide shows its caption, plus the short `MLB copyright` attribution when `showAttribution` is on. |
| F4 | News digest shows exactly one article: newest item across feeds, with headline, subtitle/dek (article page meta description when available, else feed summary) and byline (author) when provided, full article text rendered in paragraphs when the feed provides it (else flat excerpt), source, and date, in an independently scrollable card. |
| F5 | One fun fact per day, deterministic by local date, with its source line. |
| F6 | All three sections refresh on INIT and daily at `refreshAt`; each section fails independently (last-good article marked stale; missing manifest/facts degrade to a placeholder/hidden card) and never blanks the page. |
| F7 | All feed/manifest text renders via `textContent`; only http(s) image URLs or safe module-relative paths reach the DOM. |

## Technical Requirements

| # | Requirement |
|---|---|
| T1 | `node_helper.js` owns fetching/parsing (RSS via `fast-xml-parser`, manifest/facts file reads); front end talks to it via `INIT` → `OFFSEASON_DATA`. Pure parsers in `parseNews.js` / `parseLocalContent.js` / `schedule.js`, unit-tested with `node:test` (`npm test` in the module). |
| T2 | The slideshow manifest + local images are generated once on a workstation (`npm run generate-slideshow` harvests regular-season win photos from the Stats API and fetches story `og:image`s); runtime never fetches story pages or calls the Stats API for images. |
| T3 | Manifest/facts files are re-read on every refresh, so regenerated content takes effect without code changes or restarts beyond the module deploy. |

## Regenerating the slideshow (next season)

In the module repo: update `SEASON` / `TEAM_ID` and the `STORIES` list
(slug → mlb.com story URL → caption) in
`scripts/generate-slideshow-manifest.js`, run `npm run generate-slideshow`
(harvests the season's win photos and downloads each story's `og:image`
into `assets/images/`), and review the captions/images in
`assets/2026-key-moments.json` before deploying. Facts are hand-edited in
`assets/brewers-facts.json`.

## Open Questions / Future

- Auto-detect bracket vs. offseason from the schedule API (deferred; manual
  swap is predictable).
- In-season view (parent issue #9) may grow out of this module or
  `MMM-MLBPlayoffs`; this module stays offseason-only for now.
