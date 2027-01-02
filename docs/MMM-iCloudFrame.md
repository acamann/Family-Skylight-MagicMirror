# MMM-iCloudFrame — Product Requirements Document

## Overview

`MMM-iCloudFrame` is a MagicMirror² module that acts as a **digital picture
frame** while the mirror is idle by day: a centered, matted photo from a
configured iCloud account's **Favorites** album, filling the screen. It
replaces "blank panel all afternoon" with the family's favorited photos.
Any touch dismisses it straight back to the dashboard page last viewed.

It is driven entirely by `MMM-ScreenSleep` (parent issue #12): ScreenSleep
owns the idle state machine and broadcasts `MMM_SCREENSLEEP_STATE_CHANGED`;
this module shows only in its `screensaver` state (deployed: day idle
≥ 10 min) and hides on `awake`/`off`. Overnight power-off (5 min,
22:00–06:00) and the 06:45 scheduled wake remain ScreenSleep's, untouched.

Module lives in its own repo: `modules/MMM-iCloudFrame` (private,
`acamann/MMM-iCloudFrame`).

## Goals

- After 10 minutes idle by day, fill the screen with one random Favorited
  photo, centered in a mat, aspect ratio preserved (no crop/stretch).
- Rotate on a dwell interval (deployed 90 s), preloading the next photo so
  advances never flash blank; shuffle-bag order (no repeat until the pool
  cycles — the shown-this-cycle set is journaled to disk, so a helper
  restart resumes the bag instead of reshuffling shown photos back in).
- Fetch photos **on demand** — never bulk-sync the library. Trial
  measurements on the household account: >6,900 Favorites, >20 GB at
  originals / >6.6 GB medium-only vs ~5.3 GB free on the Pi, so bulk sync
  is infeasible; one medium JPEG (~2048px, ~1 MB) downloads in ~0.7 s.
- Any touch dismisses instantly to the most-recently-viewed page + nav
  dock (pages never change underneath; ScreenSleep's capture listener
  handles the tap, the overlay suppresses the synthetic follow-on click).
- On expired iCloud sign-in (~2-month sessions), show a **subtle pill**
  alongside the picture with the concrete fix steps, keep showing the
  last fetched photo, and recover automatically once renewed.

## Non-goals

- Bulk/offline mirroring of the library or the whole Favorites album.
- Showing dashboard chrome (clock, captions) over the frame.
- Entering credentials on the mirror touchscreen (sign-in is a terminal
  flow by design — no password typing on a hallway screen).
- Replacing ScreenSleep's night behaviour or scheduled wake.

## Configuration

```js
{
  module: "MMM-iCloudFrame",
  position: "fullscreen_above",
  config: {
    slideInterval: 90 * 1000,
    album: "Favorites",
    user: "${ICLOUD_USER}",
    password: "${ICLOUD_PASSWORD}",
    keepLastFiles: 1,
    catalogueRefreshHours: 168,
    authFixHint: "On a computer: ssh mirrorpi, then cd ~/MagicMirror/modules/MMM-iCloudFrame && ./scripts/login.sh, then enter the code shown on a family Apple device."
  }
}
```

Credentials live in `config/config.env` (`ICLOUD_USER`, `ICLOUD_PASSWORD`
— the real Apple ID password, not app-specific), substituted as above;
the helper also honours a module-local `.env` as fallback. Must appear in
`MMM-pages`' `fixed` array, or page changes hide it mid-frame. Its git
remote is private, so it is also in `updatenotification`'s `ignoreModules`
(same reason as MMM-ScreenSleep).

## Behaviour

### Catalogue (weekly, background)

A persistent Python helper (pyicloud, module-local venv) enumerates the
Favorites album at startup into `(asset_id, filename)` tuples — never
8,000 live asset objects on a RAM-tight Pi — and fetches an asset by
index on demand (one small query, ~0.3 s measured even deep in the
album). Enumeration takes ~29 photos/s (~4.5 min for the household's
8,059 favorites, measured); `node_helper` restarts the helper every
`catalogueRefreshHours`
(deployed weekly — un-favoriting is rare, so a newly favorited photo may
take up to a week to appear, and an un-favorited one may linger that long;
accepted trade-off). The catalogue (ids + count) is also written to
`tmp/catalogue.json` for diagnostics. On each rebuild the helper replays
`tmp/fetch-history.jsonl` (one `{id}` line per successful fetch, truncated
when a shuffle cycle completes) and pending = catalogue minus
already-shown, so restarts, the weekly refresh, and pm2/watcher restarts do
not bring shown photos back early; newly favorited photos join pending and
un-favorited ones drop out.

### Fetch (on demand, preloaded)

Each advance asks the helper for the next shuffle-bag photo; it downloads
the `medium` derivative (JPEG, ~2048px) into `media/rolling/` and prunes
to `keepLastFiles`. The browser preloads via `new Image()` and swaps only
on load, mid-dwell, so latency is invisible. Failure keeps the current
frame up; with no frame yet, a small in-mat message explains the state
("Preparing photos…" / sign-in needed / unavailable) and retries sooner.

### Rolling fallback

While the helper builds its catalogue or a fetch fails, `node_helper`
serves the rolling folder itself. Only the last fetched file is retained
by default (`keepLastFiles: 1`, deployed and module default): an outage
then shows one stuck photo — deliberately. Retaining the last 24 (the
original default) let a latched helper error masquerade as a plausible
slideshow of recent photos for days (parent issue #16); one stuck frame
makes a dead helper obvious at a glance, and the logs/history below say
exactly when it started. From the `error` and `auth_failed` states
`node_helper` still asks the helper on every advance (Python rate-limits
auth retries to 60 s), and a fetch failure followed by a successful
reconnect leaves the helper state `ok`, so a transient network failure
costs at most one fallback frame and then recovers — no state latches.

### Display history (knowability)

Which photos have actually been on screen is now answerable:

- The Python helper logs every successful fetch (`fetched <file>
  (<asset_id>)`, forwarded to pm2) and journals the asset id to
  `tmp/fetch-history.jsonl` (also the shuffle-bag persistence above).
- `node_helper` logs every photo it serves, tagged `via helper` or
  `via rolling`.
- The front-end confirms each photo it actually swaps in with a
  `DISPLAYED` socket notification; `node_helper` logs it and appends
  `{ts, path, asset_id, source, status}` to `tmp/display-history.jsonl`.

All three live in pm2 logs / the module `tmp/` folder (gitignored,
Pi-local) — never committed.

### Auth failure indication + recovery

When the session needs interactive sign-in, the helper reports
`auth_failed`; the front-end shows a subtle bottom-left pill
(title + fix steps from `authFixHint`). The pill is informational, not a
button: any touch dismisses the frame by design. Recovery is automatic:
`scripts/login.sh` in a terminal renews the session cookies, and the
helper's next retry (rate-limited to 60 s) reconnects and clears the pill.

### Manual trigger

Five quick taps on the dock gesture zone (MMM-ParentMode's
`screensaverGesture` binding, both parent states) fire
`MMM_SCREENSLEEP_SHOW_SCREENSAVER`, which ScreenSleep turns into the same
`screensaver` broadcast — the frame shows immediately instead of waiting
out the idle timeout. Any touch then dismisses as usual.

### Touch dismissal

ScreenSleep's capture-phase listener sees the tap first, exits the
screensaver state, and broadcasts `awake`; this module hides. Its own
handlers `preventDefault` the touch/click and swallow clicks for 500 ms
after deactivation so the synthetic follow-on event cannot activate an
AnyList row underneath. `stopPropagation` is deliberately never used on
document capture — ScreenSleep's listener must still run.

## Architecture

```
MMM-ScreenSleep ──MMM_SCREENSLEEP_STATE_CHANGED──▶ MMM-iCloudFrame (browser)
        ▲  capture-phase activity (touch dismisses)        │  ▲
        │                                                   │  │ STATUS/PHOTO
        └───────────────────────────────────────────────────┘  │
                                              node_helper ──stdio JSON lines──▶ python/helper.py (pyicloud)
```

- **Frontend** (`MMM-iCloudFrame.js`): overlay show/hide, dwell timer,
  preload-and-swap, pill/message rendering, click suppression.
- **node_helper** (`node_helper.js`): spawns/supervises the helper
  (backoff restart, weekly catalogue refresh), owns the rolling folder
  fallback, relays status.
- **Python helper** (`python/helper.py`): session + catalogue + shuffle
  bag + one-photo downloads; `--login` mode for interactive sign-in.
  Credentials via env (from `config.js` placeholders), module `.env`, or
  parent `config/config.env`, in that precedence. Cookies live in
  `tmp/pyicloud/` and are bearer-equivalent — treat the Pi filesystem
  accordingly. Repeated failed logins can lock the Apple ID (`-20209`);
  the login script says so and the helper never loops attempts.

## Placement

`fullscreen_above` (above every page, full-bleed backdrop incl. over the
nav dock — first tap dismisses). The region is `pointer-events: none` in
`config/custom.css`; the module root re-enables pointer events on itself
only while active and is `display: none` otherwise. Mat: `--theme-bg` +
`--theme-border` with a local soft backdrop/shadow (no mat tokens exist in
the theme yet).

## Verification

Automated (no account/network needed):

```bash
cd modules/MMM-iCloudFrame && npm test        # vitest + jsdom harness
cd modules/MMM-iCloudFrame/python && python -m unittest test_helper -v
```

On the Pi after deployment: confirm catalogue builds (`pm2 logs`, helper
progress every 500 assets), frame appears after 10 min day idle, touch
returns to the last page, 22:00 powers off within a tick of the night
timeout, 06:45 wakes. Expired-session path: rename `tmp/pyicloud` away,
restart, confirm pill + rolling cycling, run `scripts/login.sh`, confirm
auto-recovery.

## Open questions

- Portrait EXIF orientation in Chromium across the pool (trial sample was
  `upper-left`; the viewer relies on the browser's default
  `image-orientation` handling — spot-check during first catalogue cycle).
- Live favorite/unfavorite prune test with the account holder (≤1 week
  staleness is the accepted behaviour either way).
- Whether `sleepList`-style hooks on third-party display modules would
  have sufficed — deliberately not pursued: `MMM-ImagesPhotos` suspends
  rotation without hiding its DOM, and the bulk-sync pairing cannot fit
  this pool on this Pi (see issue #12 trial findings).
