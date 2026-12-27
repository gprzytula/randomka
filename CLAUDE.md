# CLAUDE.md

Guidance for Claude Code sessions in this repo.

## What it is

**randomka** is a mobile-first Android PWA for a shared, public list of Warsaw places. It can pick a place at random, show a custom map, and hand off to Google Maps for navigation. It is hosted free on GitHub Pages and has no backend. See `DESIGN.md` for the full spec and `ROADMAP.md` for planned work (open items only: delete an item when it is done).

## Commands

Needs Node 22.18 or newer, even (LTS) versions only: Vitest skips odd ones, and `scripts/fetch-hours.mjs` imports TypeScript directly. Run `npm ci` first.

- `npm run dev`: Vite dev server on port 5173
- `npm run build`: `tsc --noEmit` + `vite build`. It must pass before pushing
- `npm test`: Vitest unit tests in `tests/` (pure logic, `scripts/apply-change.mjs`, `places.json` structure; data-quality checks such as hours, tag labels and secrets run locally only, not when `CI` is set). Must pass before pushing; the deploy runs them before the build
- `npm run icons`: regenerate PWA PNG icons from `public/icon.svg`
- `npm run transit`: refetch metro/SKM/rail lines from OSM into `public/data/transit.json` (`scripts/fetch-transit.mjs`)
- `npm run sync`: add places from a Google Maps shared list (`scripts/sync-maps-list.mjs`, see `docs/MAPS-LIST-SYNC.md`)

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml` (~1 min).

## Stack and layout

Vite + Preact + TypeScript, `@preact/signals`, `maplibre-gl` (lazy-loaded; its worker is loaded via `?worker&url` + `setWorkerUrl`), OpenFreeMap tiles, `vite-plugin-pwa` (generateSW, autoUpdate).

```
src/
  state.ts        signals: data, filters, selection, location, settings, modes, route
  draw.ts         draw state: kind, distance, mood, pool, hidden-today, reveal + startDraw/skipRoll/notToday/closeReveal
  duel.ts         "We dwoje": five cards, two people swipe, the match (overlay on `#/random/duel`)
  i18n.ts         all UI strings (pl + en)
  data/           load.ts (places.json), drafts.ts (changes not sent yet), issue.ts (prefilled issue), pending.ts (sent, not live yet), issueStatus.ts (was it applied or rejected), repo.ts (issue address), settings.ts
  lib/            filter, random, geo, links, nominatim, share, price, maplibre, cluster (map clustering), invite (share image card + text), inviteCard (canvas), tags, memories (stamps, anniversaries, districts), groups (places that count as one in the draw), districts + transit (lazy map overlay data loaders)
  components/     RandomView (home), DrawReveal, Duel, Memories, HomeSetup, MapView, ListView, AddPlace, PlaceSheet, PlacePhoto, Settings, Icon, Mascot, ...
public/data/places.json   the data
tests/            Vitest tests (node env, own `vitest.config.ts`, type-checked by `tsc` through `tsconfig.json`)
scripts/          apply-change.mjs (issue Action), sync-maps-list.mjs, fetch-hours.mjs (opening hours from OSM)
docs/             MAPS-LIST-SYNC.md, README art: banner.svg, mascot/, screenshots/
```

Hash routes: `#/random` (default, home) `#/random/draw` (full-screen reveal) `#/random/duel` (swipe-to-decide overlay) `#/map` `#/list` (both also `/filters`) `#/add` `#/settings` `#/settings/categories` `#/settings/home` `#/stats` (Wspomnienia) `#/changes` (changes to send) `#/place/<id>`. `leaveOverlay()` in `state.ts` is the one guarded way to close the sheet or reveal (back when we pushed it, else replaceState).

- A new outside address the app fetches or loads must be added to the policy in `csp.ts` (the built page blocks all others).

## Data rules (important)

- `public/data/places.json` is the single source of truth (`version`, `categories`, `places`). Use a 2-space indent and a trailing newline.
- Category ids live in the `categories` list of that file. Read it for the current ones.
- Each category has a `kind` (`food` | `activity`), which the date combo uses. New categories must set it.
- Place id = `slug(name)` + `-` + 4 random lowercase alphanumeric chars. `visits` = `[]`, `addedAt` is an ISO timestamp.
- `googleUrl` = `https://maps.google.com/?cid=` + decimal CID. The CID is the second hex part of a `0x…:0x…` feature id, converted with `BigInt.asUintN(64, BigInt(...))`. Places added through the app may instead carry a short share link `https://maps.app.goo.gl/<id>` (the Action strips the tracking query; the browser can't resolve it to a CID). Convert those to the CID form when convenient.
- `price` = 1|2|3|4 per person. Take the midpoint of Google's range: <40 zł → 1, <80 → 2, <150 → 3, otherwise 4. Omit the key when unknown and never write `null`.
- Coordinates must be inside the Warsaw metro bbox: south 51.98, west 20.40, north 52.55, east 21.36 (`src/lib/geo.ts` `BBOX`; `scripts/sync-maps-list.mjs` and `scripts/apply-change.mjs` have copies). Keep all three in sync.
- `district` = Warsaw dzielnica.
- `hours` = OSM syntax (`Mo-Fr 12:00-22:00; Sa,Su off`). A day left out means closed, so only add a complete week, and never copy hours in a holiday week.
- `revisitMonths` = optional 1|3|6|12|24: after a visit the place is not drawn again for that many months (museums). Omit the key for no break; never write `null`.
- `groups` (top level) = `[{id, name, type: 'chain'|'activity', emoji?}]` and `place.group` = a group id: places that count as ONE in the random draw (chain: one business with several locations; activity: one activity at different venues). A group only takes effect with 2+ places referencing it. Hand-maintained like `photo`: the app never diffs it and issues cannot set it, but `apply-change`/`sync` must keep it.
- `photo` = `{url, page, credit}`: a hotlinked `upload.wikimedia.org` thumbnail, its Commons page, author + licence. Hand-maintained: issues cannot set it.
- Tag ids are English; their Polish labels are in `src/i18n.ts` (`TAGS_PL`). Add a label for every new tag.
- Check for duplicates by name and `googleUrl` before adding.

## Write path (issues → Action)

The app never holds a token. Changes are saved on the phone first (`src/data/drafts.ts`, `commit()` in `state.ts`); "Wyślij na GitHub" on `#/changes` sends all drafts as one prefilled GitHub issue titled `[randomka] ...` whose body has one ```` ```randomka-change ```` JSON block (`{v:1, by, ops:[...]}`; ops: `add-place`, `update-place`, `delete-place`, `rate`, `visit`, `set-categories`, `set-modes`; max 100 ops). `.github/workflows/apply-change.yml` runs `scripts/apply-change.mjs` (strict validation, `applyChange(file, change, {trusted})`), commits `public/data/places.json` as github-actions[bot], dispatches `deploy.yml`, then comments and closes the issue. Only issues from the accounts in `.github/change-authors.txt` are processed (both the author and whoever triggered the event); the IDs are repeated in the workflow's `if`, and a test checks they match. For these accounts, `add-place` and new ratings are applied right away, up to 20 ops per issue; changing or removing a saved rating, bigger issues and all other ops need author_association OWNER/MEMBER/COLLABORATOR or the `approved` label (mixed issues are all-or-nothing). Rejections close the issue as not planned. One bad op rejects the whole issue, so the client must enforce the server's limits (`src/lib/placeRules.ts` copies its naming rules; keep them in sync). Issue content is untrusted: never interpolate it into shell.

## i18n

Polish is the default; English is selectable in Settings. Every UI string goes in `src/i18n.ts` in both `pl` and `en`. Use the `plural()` helper for counts.

## Privacy (PUBLIC repo)

The home point (`randomka.home.v1`, set at `#/settings/home`) is device-local only: never put it in places.json, drafts, issues, the JSON export, shared text or any request. It is stored only snapped to a ~500 m grid (`coarsePoint`). Workflow actions are pinned to commit SHAs.

Never commit personal data, tokens, Takeout exports, CSVs, `.env` or raw scrape dumps. Keep temporary files outside the repo (`.gitignore` already covers `Takeout/`, `*.csv`, `.env*`, `.claude/`). Before committing data, grep for emails, `ghp_`, `github_pat_` and `AIza`.

## Working style (the owner's instruction)

The main agent does design, review and verification only. Implementation and mechanical data work go to cheaper subagents: Sonnet for feature work, Haiku for simple or mechanical tasks such as scraping or data entry. Verify subagent output (diff, build, data checks) before pushing. End commit messages with the Co-Authored-By trailer the harness provides.

## Verifying UI

`.claude/launch.json` (gitignored) defines `randomka-dev` (`npx vite --port 5173 --strictPort`). Check in the browser pane at a 375 px mobile width, in both light and dark themes. Service-worker registration fails in the pane; that is expected.

## Google Maps data tips

- Google Maps only renders the place panel when the browser pane is visible. Take a screenshot after navigating to force a render, then read the page.
- Price appears as aria-label `Między X zł a Y zł` or as `X–Y zł za osobę`.
- Shared lists (`maps.app.goo.gl/...`): follow `docs/MAPS-LIST-SYNC.md`.
- Nominatim: at most 1 request/s, and send a User-Agent.
