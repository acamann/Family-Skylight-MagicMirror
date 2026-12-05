# MMM-DailyComics - Product Requirements Document

## Overview

`MMM-DailyComics` is a MagicMirror² module that displays the **latest available
daily comic strip** from a configured RSS feed. v1 renders **one feed** as a
single full-panel tile.

The module is built tile-oriented from the start so a later version can show up
to four feeds in a 2×2 grid without reworking the data flow or DOM structure.

RSS feeds are cross-origin, so the front end never fetches them directly:
`node_helper.js` fetches and parses the feed, then pushes a plain record over the
MagicMirror socket. The front end never receives raw feed HTML.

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

- [ ] Show the latest available strip from one RSS feed, full-panel, with the
      comic's title.
- [ ] Work with common comic-feed shapes: RSS 2.0 (`enclosure`,
      `media:content`, `media:thumbnail`, `<img>` inside `description` /
      `content:encoded`) and Atom (`content` / `summary` containing `<img>`).
- [ ] Refresh automatically every 12 hours by default.
- [ ] Keep the last good strip visible when a refresh fails, with a subtle
      stale indicator.
- [ ] Match the dashboard's light, high-contrast styling.

## Non-goals (v1)

- 2×2 tiling / multiple feeds. The layout is reserved for it; see Future.
- Image proxying or hotlink workarounds. Evaluate only if a real feed blocks
  direct image loading.
- Tap-to-zoom / lightbox / reader view.
- Persistence across MagicMirror restarts (in-memory cache only).
- Multiple module instances (v1 assumes one).

## Configuration

```js
{
  module: "MMM-DailyComics",
  position: "fullscreen_below",
  config: {
    animationSpeed: 0,
    updateInterval: 12 * 60 * 60 * 1000, // every 12 hours
    feeds: [
      { title: "Calvin & Hobbes", url: "${COMIC_DAILY_STRIP}" }
    ]
  }
}
```

`config/config.env`:

```dotenv
# RSS feed for MMM-DailyComics
COMIC_DAILY_STRIP=https://example.com/comic.rss
```

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `feeds` | `[]` | Array of `{ title?, url }`. **v1 uses exactly the first entry**; extra entries are ignored with a console warning. `title` overrides the feed's own title. |
| `updateInterval` | `12 * 60 * 60 * 1000` | Milliseconds between refreshes. |
| `header` | `""` | MagicMirror's built-in module header (e.g. `"Comics"`). Empty hides it. |
| `showTitle` | `true` | Show the comic title bar inside the tile. |
| `showDate` | `false` | Show the strip's publish date under the title. |
| `animationSpeed` | `0` | MagicMirror's fade-in speed; `0` is instant. |

## Functional Requirements

| # | Requirement |
| --- | --- |
| F1 | The helper fetches the configured feed on start and then every `updateInterval`. |
| F2 | Parses RSS 2.0 and Atom, and selects the newest item by `pubDate` / `updated` / `dc:date`, falling back to the first item. Always show the latest available strip - never blank the tile just because it is not from today. |
| F3 | Extracts the strip image in preference order: `<enclosure type="image/*">` → `media:content` → `media:thumbnail` → first `<img src>` in `content:encoded` / `description` / Atom `content`. |
| F4 | Resolves relative image URLs against the feed URL and accepts only `http:` / `https:`. |
| F5 | Sends `COMIC_DATA { updatedAt, comic: { title, imageUrl, link, date } }` to the front end. |
| F6 | On fetch/parse failure sends `COMIC_ERROR` with a human-readable message, keeps the last good comic visible (if any), and marks it stale. |
| F7 | If an item has no extractable image, show the item's title as text instead of a broken image. |
| F8 | Client-side image load failure shows "Comic unavailable" in the tile. |
| F9 | Never inject feed HTML into the page: build DOM with `textContent` and a validated `img.src` only. |

## Technical Requirements

| # | Requirement |
| --- | --- |
| T1 | Uses Node 22 global `fetch` (no `node-fetch`), with a 15 s timeout, redirects allowed, and a descriptive `User-Agent`. |
| T2 | Only runtime dependency: `fast-xml-parser` (no transitive dependencies). |
| T3 | Socket notifications: `COMIC_INIT` → `COMIC_DATA` / `COMIC_ERROR`. |
| T4 | Self-rescheduling `setTimeout` (not `setInterval`), cleared in `stop()`. |
| T5 | Missing/invalid `feeds[0].url` surfaces as an error state, not a crash. |
| T6 | Keeps the last successful result per feed in memory across failed refreshes. |

## UI / Layout

- Fills the workspace: `width: 100%; height: 100vh; box-sizing: border-box;
  overflow: hidden` - no scrollbars.
- One tile: title bar (title + optional date), then the image area.
- Image: `max-width: 100%; max-height: 100%; object-fit: contain` so both wide
  daily strips and taller Sunday strips fit.
- Tile uses `min-width: 0; min-height: 0` inside the grid/flex layout so wide
  images cannot blow out the panel.
- `referrerpolicy="no-referrer"` on the image to reduce hotlink rejection.
- States: loading, image, no-image fallback, error, stale (subtle label).
- Grid is single-column for v1 but written so `repeat(2, 1fr)` gives the future
  2×2 layout.
- Colors from `--theme-bg`, `--theme-text-primary`, `--theme-text-muted`,
  `--theme-border`.

## Files

```
modules/MMM-DailyComics/          (own git repo, master)
├── MMM-DailyComics.js           # Module.register, DOM, socket handling
├── node_helper.js               # fetch, parse, cache, schedule
├── MMM-DailyComics.css          # panel, tile, states
├── package.json                 # fast-xml-parser
├── README.md                    # install, config, options
└── test/
    ├── parseFeed.test.js        # node:test
    └── fixtures/                # rss2-enclosure.xml, atom-content.xml, ...
```

## Page Integration

- Add `["MMM-DailyComics"]` to `MMM-pages.modules` (currently 4 pages → 5).
- Bump `MMM-page-indicator.pages` from `4` to `5`.
- Add the module entry to `config/config.js` (`fullscreen_below`) and
  `COMIC_DAILY_STRIP` to `config/config.env`.
- Update `AGENT.md`: page list ("Current pages (5)") and a Key Module Reference
  entry.
- Restart: `pm2 restart magicmirror` (module files are not watched).

## Acceptance Criteria

- [ ] One real feed renders full-panel with its title, no scrolling or overflow.
- [ ] The strip is the newest item in the feed.
- [ ] A bad feed URL shows an error state in the panel without crashing MagicMirror.
- [ ] After a good load, a subsequent failed refresh keeps the old strip visible
      and marks it stale.
- [ ] An image-URL 404 shows "Comic unavailable" instead of a broken-image icon.
- [ ] RSS 2.0 and Atom fixtures both parse; raw feed HTML is never injected.
- [ ] No feed URL is hardcoded in `config/config.js`.
- [ ] The panel is reachable as page 5 and the nav dock shows five page dots.
- [ ] No overlap with the right nav dock.

## Testing

- Unit (`node:test` + fixtures): RSS 2.0 enclosure, Atom content `<img>`, CDATA
  description, relative image URL, item without image, malformed XML.
- Manual: real feed, wrong URL, unreachable image, restart, page switching.

## Future

- Up to four feeds in a 2×2 grid (data model and DOM already tile-shaped).
- Optional server-side image proxy if a chosen feed blocks hotlinking.
- Persist the last good strip across restarts.
- Tap a tile to open the strip's link in a lightbox.
