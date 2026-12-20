# randomka — roadmap

Everything here must stay 100% free (no paid APIs, no backend).

## Done

MVP (map, list, random pick, add flow); GitHub write-back (now via issues + Action); Android share target; marker clustering; Polish UI with English option; imports of the "jedzenie" and "atrakcje" lists (138 places); the random-pick panel with category and price chips and saved modes; price levels for 85 places.

## Fixes and tech debt (do first)

- [x] **Date combo is broken.** (Fixed: categories now have a `kind` of `food` or `activity`, and the combo uses it.) `lib/random.ts` treats food as category `restaurants` or tag `food`, but the `restaurants` category no longer exists. Food should be asian/italian/burgers/georgian/cafes/other; the activity should be bars/dates/activities/outdoor. Ideally add a per-category `kind` flag (`food` | `activity`) in `places.json` instead of hard-coded ids.
- [x] **Categories editor in Settings** (add/rename/emoji/color/delete; delete blocked while the category is in use). It is in DESIGN §4.9 but not built. Saves through `commit` (an issue).
- [ ] **Missing price levels.** (12 filled; 16 have no price on Google.) Still open: Kumo To Yaki and Indigo Family Cafe&Art have wrong/stale googleUrl; look up by hand. About 27 food/bar places have none. Fill them manually or with a retry scrape. Kumo To Yaki needs a manual check because the scrape matched the wrong place.
- [x] **WaWa Golf Club has no `googleUrl`** (its CID was redacted in the shared list). Look it up manually.
- [ ] **Untested paths to verify:** install and share target on a real Android phone; the issue-based write path end to end (issue → Action → deploy); offline behaviour of the service worker; light theme.
- [x] **Google Maps list sync script.** The in-browser extraction used for the "jedzenie"/"atrakcje" imports isn't in the repo. Add a helper in `scripts/` (plus docs) that turns a pasted getlist JSON into places, de-duplicated against `places.json`.

## Planned features

- [x] **Weather-aware random pick** (Open-Meteo, free, no key). Rain → indoor only; snow → winter tags get priority; warm evening → outdoor/rooftops. Needs an indoor/outdoor flag per place or per category.
- [x] **"Open now" filter and opening hours.** Pull OSM `opening_hours` via Overpass (free) once into `places.json`, or do a one-time Google Places import within the free tier. Parse with a small `opening_hours` parser.
- [ ] **Offline map.** A Warsaw PMTiles extract (Protomaps) served from Pages and cached by the service worker.
- [x] **Per-person ratings and notes** keyed by display name, so two people can rate separately; show the average.
- [x] **District polygons overlay** and a district filter on the map.
- [x] **Shake the phone to pick** (DeviceMotion).
- [x] **Stats screen:** visited count per category, a heatmap of visited places, a "not visited in a while" list.
- [x] **Shared modes.** Move saved random modes from localStorage into `places.json` so they sync between phones.
- [x] **Seasonal tags** (summer/winter) for activities and a season-aware default in the random pick.

## Ideas / maybe

- [x] Dietary tags (vegan, gluten-free) as filter chips.
- [ ] Photo per place (an OSM/Wikimedia link, not stored in the repo).
- [x] History of random picks ("what we drew last time").
