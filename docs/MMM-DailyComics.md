# MMM-DailyComics - Product Requirements Document

## Overview

`MMM-DailyComics` is a MagicMirror² module that displays **The Funny Papers**:
the latest available daily comic strip from **any number of configured
feeds (RSS 2.0 / Atom / JSON Feed)**, laid out like a newspaper comics page.

Each feed renders as its own tile in a configurable multi-column CSS grid
(`columns`, default 2). Every tile shows its own nameplate above its strip, and
the grid scrolls vertically when the page is taller than the panel.

RSS feeds are cross-origin, so the front end never fetches them directly:
`node_helper.js` fetches and parses each feed independently, then pushes a plain
record per feed over the MagicMirror socket. The front end never receives raw
feed HTML.

## Context (this repository)

- Family MagicMirror² dashboard (MagicMirror v2.38), light high-contrast,
  touch-friendly theme.
- Modules live in `modules/*`; each is a **separate git repo** (`acamann/...`)
  and is ignored by this repository. This PRD lives in the parent repo's
  `docs/`.
- User config lives in `config/config.js`; feed URLs belong in
  `config/config.env` as `${...}` placeholders - never hardcode URLs.
- Module CSS uses the `--theme-*` tokens defined in `config/custom.css`.
- Page navigation is `MMM-pages` + `MMM-page-indicator`; their page counts must
  always match.

## Goals

- [ ] Show the latest available strip from every configured RSS feed, each in
      its own tile with its own name.
- [ ] Newspaper-style layout: fixed header, then a scrollable grid with a
      configurable number of columns (default 2).
- [ ] Handle variable strip heights naturally (wide weekday strips, tall
      Sunday strips) with no cropping or stretching.
- [ ] Work with common comic-feed shapes: RSS 2.0 (`enclosure`,
      `media:content`, `media:thumbnail`, `<img>` inside `description` /
      `content:encoded`), Atom (`content` / `summary` containing `<img>`), and
      JSON Feed v1 (`image` field, `<img>` in `content_html`; the full
      `content_html` text becomes a caption rendered underneath the strip).
- [ ] Fetch every feed together once daily at a fixed local time (`refreshAt`, default 06:00) — not on a rolling interval — so the page updates coherently once a day and never flips mid-day. (Issue: parent repo #10.)
- [ ] Keep each feed's last good strip visible when its refresh fails, with a
      subtle per-tile stale indicator.
- [ ] Match the dashboard's light, high-contrast styling.

## Non-goals

- Tap-to-zoom / lightbox / reader view.
- Older-strip archive or infinite scroll (only the latest strip per feed).
- Per-feed refresh intervals, a settings/reorder UI, horizontal scrolling or a
  carousel.
- Image proxying or hotlink workarounds. Evaluate only if a real feed blocks
  direct image loading.
- Persistence of strips or scroll position across MagicMirror restarts
  (in-memory only).
- Multiple module instances.

## Configuration

```js
{
  module: "MMM-DailyComics",
  position: "fullscreen_below",
  config: {
    animationSpeed: 0,
    header: "The Funny Papers",
    columns: 2, // NEW: number of strip columns, default 2
    refreshAt: "06:00", // daily fetch time, local (node_helper machine)
    feeds: [
      { title: "Peanuts", url: "${COMIC_PEANUTS}" },
      { title: "Another Comic", url: "${COMIC_ANOTHER}" }
      // ...any number of feeds
    ],
    archives: [
      { title: "xkcd", manifest: "config/xkcd-kid-friendly.json" }
      // ...any number of curated archives (served manifests, see F12)
    ]
  }
}
```

`config/config.env`:

```dotenv
# RSS feeds for MMM-DailyComics
COMIC_PEANUTS=https://example.com/comic.rss
COMIC_ANOTHER=https://example.com/another.rss
```

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `columns` | `2` | Number of strip columns. Must be a positive integer; invalid values (`0`, negative, non-numeric) fall back to `2`, fractional values are floored to at least `1`. Drives the grid via a CSS custom property. |
| `feeds` | `[]` | **Any number** of `{ title?, url, showTitle?, showOnlyToday?, halfWidth? }` entries, each rendered as its own tile in config order. `title` overrides the feed's own title; `showTitle: false` hides that tile's nameplate; `showOnlyToday: true` shows the strip only when it was published today (helper stamps `publishedToday` on each comic), otherwise a "No new … today" placeholder — e.g. for a Sundays-only strip; `halfWidth: true` renders the tile at half a normal tile's width (internally doubled grid units) — for taller/portrait strips. |
| `archives` | `[]` | **Any number** of `{ title?, manifest, showTitle? }` entries, each rendered as its own tile after the RSS feeds. `manifest` is a served-manifest JSON file (path relative to the MagicMirror root or absolute) holding a curated comic pool; one strip per archive rotates daily by local date (F12). |
| `refreshAt` | `"06:00"` | Local time of day (`"HH:MM"` 24-hour, on the `node_helper` machine) for the once-daily fetch of every feed. Invalid/missing values fall back to `"06:00"`. Replaces the former `updateInterval` (ms) option entirely — remove it from deployed configs. |
| `header` | `""` (`"The Funny Papers"` in our deployed config) | Page header, rendered fixed above the scrolling strips. Empty hides it. |
| `showTitle` | `true` | Show each strip's nameplate above its strip (per-feed `feeds[].showTitle` overrides this). |
| `showDate` | `false` | Show the strip's publish date under its name. |
| `animationSpeed` | `0` | MagicMirror's fade-in speed; `0` is instant. |

## Functional Requirements

| # | Requirement |
| --- | --- |
| F1 | The helper fetches every configured feed on start (startup/catch-up), then once daily at the next local `refreshAt`. Feeds that publish less often than daily, or later than `refreshAt`, keep showing their latest strip until the next daily fetch. |
| F2 | Parses RSS 2.0 and Atom per feed, and selects the newest item by `pubDate` / `updated` / `dc:date`, falling back to the first item. Always show the latest available strip - never blank a tile just because it is not from today. |
| F3 | Extracts the strip image in preference order: `<enclosure type="image/*">` → `media:content` → `media:thumbnail` → first `<img src>` in `content:encoded` / `description` / Atom `content`. JSON Feed: item `image` → first `<img>` in `content_html` / `summary`, with the full `content_html` text (tags stripped, entities decoded) returned as `caption` for rendering underneath the strip. |
| F4 | Resolves relative image URLs against the feed URL and accepts only `http:` / `https:`. |
| F5 | Sends per-feed `COMIC_DATA { feedIndex, updatedAt, comic: { title, itemTitle, imageUrl, link, date } }` to the front end. |
| F6 | On fetch/parse failure sends per-feed `COMIC_ERROR { feedIndex, message, comic }`, keeps that feed's last good comic visible (if any), and marks it stale. One feed's failure never blocks or blanks the others. |
| F7 | If an item has no extractable image, show the item's title as text instead of a broken image. |
| F8 | Client-side image load failure shows "Comic unavailable" in that tile only. |
| F9 | Never inject feed HTML into the page: build DOM with `textContent` and a validated `img.src` only. |
| F10 | Render tiles in config order regardless of the order in which feeds finish loading. |
| F11 | A missing/invalid feed URL (including an unsubstituted `${...}`) surfaces as that tile's error state, not a global failure or crash. |
| F12 | Archive mode: for each `archives[]` entry the helper re-reads its served manifest on every refresh, validates entries (`parseArchive.js`: integer `num`, non-empty title, http(s) image), and serves `comics[localDayNumber % count]` — deterministic per local calendar day, no stored state. The tile shows the archive nameplate, the strip's own title, and the manifest attribution (`creator · license`, e.g. xkcd CC BY-NC 2.5). A missing/invalid manifest (or none configured) is that tile's error state with last-good pick kept stale, exactly like F6/F11; RSS tiles are unaffected. Replacing the manifest file (extended curated pool) takes effect at the next daily refresh. |

## Technical Requirements

| # | Requirement |
| --- | --- |
| T1 | Uses Node 22 global `fetch` (no `node-fetch`), with a 15 s timeout, redirects allowed, and a descriptive `User-Agent`. |
| T2 | Only runtime dependency: `fast-xml-parser` (no transitive dependencies). |
| T3 | Socket notifications: `COMIC_INIT` → per feed `COMIC_DATA` / `COMIC_ERROR`, each carrying `feedIndex`. |
| T4 | Self-rescheduling `setTimeout` (not `setInterval`) to the next local `refreshAt`, cleared in `stop()`. Next-occurrence math is pure local wall-clock (`schedule.js`), so DST 23 h/25 h days still fire at the configured time. |
| T5 | Missing/invalid feed URLs surface as per-tile error states, not crashes. |
| T6 | Keeps the last successful result **per feed** in memory across failed refreshes. |
| T7 | `parseFeed.js` is unchanged; the existing parser test suite stays green. |

## UI / Layout

- The module fills the workspace below the header: the outer wrapper is
  `overflow: hidden`, the header is fixed, and only the strip grid scrolls
  (`min-height: 0; overflow-y: auto; touch-action: pan-y`).
- CSS grid: `grid-template-columns: repeat(var(--comic-columns), minmax(0, 1fr))`
  with `align-items: start`, so each tile sizes to its content and rows are as
  tall as their tallest tile.
- Each tile: left-aligned nameplate (name + optional date), then the image.
- Image: `width: 100%; height: auto` - natural aspect ratio, no cropping or
  stretching.
- Floating circular up/down arrow buttons hover over the strip area. The down
  arrow shows only while content remains below the fold; the up arrow only
  after scrolling down. Tapping scrolls about one viewport. Both hide when
  everything fits. Buttons are real `<button type="button">` elements with
  accessible labels and >= 44px touch targets.
- Scroll position is preserved across re-renders (refresh timer, one feed
  arriving after another).
- `referrerpolicy="no-referrer"` on images to reduce hotlink rejection.
- States per tile: loading, image, no-image fallback, error, stale (subtle
  label).
- Colors from `--theme-bg`, `--theme-text-primary`, `--theme-text-muted`,
  `--theme-border`.

## Files

```
modules/MMM-DailyComics/          (own git repo, master)
├── MMM-DailyComics.js           # Module.register, per-feed DOM, socket handling
├── node_helper.js               # fetch all feeds, parse, per-feed cache, schedule
├── MMM-DailyComics.css          # panel, scroll area, grid, tile, arrows, states
├── schedule.js                  # pure refreshAt parsing / next-occurrence math
├── parseArchive.js              # served-manifest validation + daily pick (archive mode)
├── package.json                 # fast-xml-parser
├── README.md                    # install, config, options
└── test/
    ├── parseFeed.test.js        # node:test
    ├── schedule.test.js         # node:test (refreshAt / next occurrence)
    ├── archive.test.js          # node:test (manifest validation / daily pick)
    └── fixtures/                # rss2-enclosure.xml, atom-content.xml, ...
```

## Page Integration

- `MMM-DailyComics` is page 5 of 5 in `MMM-pages.modules`.
- `MMM-page-indicator.pages` stays `5`.
- Add the module entry to `config/config.js` (`fullscreen_below`) and the
  `COMIC_*` URLs to `config/config.env`.
- Update `AGENT.md`: page list and the Key Module Reference entry.
- Restart: `pm2 restart magicmirror` (module files are not watched).

## Acceptance Criteria

- [ ] One feed still works (regression), now under "The Funny Papers".
- [ ] 3+ feeds each render as their own tile in config order, with
      left-aligned names directly above their strips.
- [ ] `columns` defaults to 2; 1 and 3 re-lay the grid; invalid values fall
      back to 2 without breaking the page.
- [ ] Tall Sunday strips and short weekday strips render uncropped at natural
      aspect ratio; rows are not forced to a uniform height.
- [ ] When content overflows, swiping vertically scrolls only the strip area;
      the header and sidebar nav stay fixed and fully visible.
- [ ] The down arrow shows while content remains below the fold, hides at the
      bottom, and scrolls down ~one viewport.
- [ ] The up arrow appears only after scrolling down, hides at the top, and
      scrolls up ~one viewport.
- [ ] Neither arrow shows when everything fits.
- [ ] Arrow visibility is correct after images load and after a refresh; a
      refresh while scrolled down does not reset scroll to the top.
- [ ] One bad feed leaves the others working; the bad tile keeps its last good
      strip (stale) or shows its error.
- [ ] Deployed feeds (in order) are Calvin & Hobbes, Peanuts, Garfield,
      Zits, then Family Circus and The Far Side in the bottom row at half
      width (`halfWidth: true` — taller/portrait strips; Far Side is JSON
      Feed with its `content_html` caption centered underneath). FoxTrot is
      removed until a daily feed is available. xkcd is served from the
      curated kid-friendly archive (`archives[]` →
      `config/xkcd-kid-friendly.json`, regenerated by `export-archive` in
      acamann/xkcd-kid-friendly; parent issue #6) instead of the live RSS
      feed — the tile rotates daily through the human-approved pool and
      shows the strip title + CC BY-NC 2.5 attribution.
- [ ] A `showOnlyToday` feed shows its strip only on its publish date and a
      "No new … today" placeholder on other days (generic option, exercised
      by unit tests; not used by a deployed feed right now).
- [ ] One feed's image 404 shows "Comic unavailable" in that tile only.
- [ ] Feed URLs remain `${...}` placeholders in `config.js`.
- [ ] Deployed config uses `refreshAt: "06:00"`; no `updateInterval` remains in config, defaults, or README (issue #10).
- [ ] Startup fetches immediately; the following fetch is scheduled for the next local `refreshAt` and repeats daily in one round for all feeds.
- [ ] Archive tile: shows one deterministic strip per local date from the
      served manifest, with the strip's own title and attribution line;
      replacing the manifest file changes the pool at the next refresh;
      a missing/invalid manifest errors only that tile.
- [ ] `npm test` in the module passes (parser + scheduling + archive suites).
- [ ] Verified manually on the mirror (1 feed, several feeds, bad feed,
      `columns` 1/2/3, swipe + both arrows).

## Testing

- Unit (`node:test` + fixtures): RSS 2.0 enclosure, Atom content `<img>`, CDATA
  description, relative image URL, item without image, malformed XML, JSON Feed
  (`content_html` caption); plus
  `schedule.js` next-occurrence cases (before/after/exactly-at, invalid values,
  midnight, DST transition days).
- Manual: several real feeds, wrong URL, unreachable image, columns values,
  scrolling and arrows, page switching.
