# randomka — design spec

How the app works inside. For what it does, see [README.md](README.md); for what is next, see [ROADMAP.md](ROADMAP.md).

## 1. Constraints and decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | Android Chrome, installable PWA | Android supports the Web Share Target API |
| Hosting | GitHub Pages, public repo | Free. The list is allowed to be public |
| Data source of truth | `public/data/places.json` in the repo | Shared by everyone, versioned, no backend |
| Editing | The app opens a prefilled GitHub issue; a GitHub Action validates it and commits `places.json` | Free, no secrets on the device; anyone with a GitHub account can propose changes |
| Map | MapLibre GL JS + OpenFreeMap tiles (`https://tiles.openfreemap.org/styles/liberty` light, `/styles/dark` dark) | Free, no API key, no usage limits |
| Geocoding in the app | Nominatim (OSM) from the browser, which allows CORS | Free, no key |
| Backend | None. No Cloudflare Worker and no server | 100% free |
| Scope | Warsaw metro area | Map bounds and geocoding are restricted to a Warsaw metro-area bbox |
| UI language | Polish by default, English selectable in Settings | Strings live in `src/i18n.ts` (`pl` and `en`) |

Warsaw metro-area bbox (used everywhere): `south 51.98, west 20.40, north 52.55, east 21.36`.
Map center: `[21.0122, 52.2297]` (lng, lat), zoom 12. `maxBounds` = bbox padded by 0.03°.

## 2. Tech stack

- Vite + Preact + TypeScript (`@preact/preset-vite`)
- `maplibre-gl`
- `vite-plugin-pwa` (generateSW) + `@vite-pwa/assets-generator` (PNG icons from `public/icon.svg`)
- No CSS framework: a single `src/styles.css` using CSS variables
- State: Preact signals (`@preact/signals`), no other state library
- Node ≥ 20 for scripts (built-in `fetch`, no extra dependencies)

## 3. Data model (`public/data/places.json`)

```ts
interface PlacesFile {
  version: 1;
  categories: Category[];
  places: Place[];
}

interface Category {
  id: string;        // slug, e.g. "italian"
  name: string;      // "Włoskie i pizza"
  emoji: string;     // "🍕"
  color: string;     // hex, used for map pins and chips
  kind?: 'food' | 'activity'; // used by the date combo; new categories must set it
}

interface Place {
  id: string;              // slug of name + 4 random chars, stable
  name: string;
  category: string;        // Category.id
  tags: string[];          // free-form, lowercase: "date", "summer", "winter", "rainy-day", "cheap", "outdoor"...
  lat: number;
  lng: number;
  address?: string;
  district?: string;       // Warsaw dzielnica, e.g. "Śródmieście"
  googleUrl?: string;      // the original Google Maps URL (`?cid=` or share link)
  googlePlaceId?: string;  // optional, makes Google links more exact
  price?: 1 | 2 | 3 | 4;   // per person: 1 cheap <40 zł, 2 mid 40–80, 3 pricey 80–150, 4 very pricey 150+
  description?: string;    // what to order or do
  notes?: string;
  hours?: string;          // OSM opening_hours syntax
  setting?: 'indoor' | 'outdoor' | 'both'; // overrides the category default
  seasons?: ('summer' | 'winter')[];
  revisitMonths?: 1 | 3 | 6 | 12 | 24; // break after a visit: not drawn again for N months (museums)
  photo?: { url: string; page: string; credit: string }; // Wikimedia Commons thumbnail
  group?: string;          // id of a PlaceGroup; hand-maintained, never sent in issues
  visits: string[];        // ISO dates 'YYYY-MM-DD', newest first
  addedAt: string;         // ISO datetime
  ratings?: Record<string, { rating: 1 | 2 | 3 | 4 | 5; note?: string }>; // per person, keyed by display name
  addedBy?: string;        // display name of whoever added it
}
```

Optional `groups[]` (`{id, name, type: 'chain' | 'activity', emoji?}`) makes several places count as one in the draw: `chain` = one business with several locations (UKI UKI), `activity` = one activity at different venues (ice rinks). A group is effective only while 2+ current places reference it; otherwise they act as ungrouped. Hand-maintained like `photo`: not diffed, stripped from `add-place`, rejected by the server (`lib/groups.ts`). Optional `modes[]` holds shared draw presets (see 4.2). `public/data/districts.json` holds simplified district boundaries (© OpenStreetMap contributors, ODbL) for the map overlay.

## 4. App architecture

```
src/
  main.tsx              mount + SW registration (vite-plugin-pwa virtual:pwa-register, autoUpdate)
  App.tsx               layout, tab routing, global state wiring
  i18n.ts               all UI strings
  types.ts              interfaces above
  state.ts              signals: data, filters, selectedPlaceId, userLocation, settings, modes (localStorage), route; leaveOverlay()
  draw.ts               draw state (kind, max distance, mood, hidden today, pool) and the reveal: startDraw, skipRoll, notToday, closeReveal
  duel.ts               "We dwoje" state: cards, votes per person, result, restart
  data/
    load.ts             loadPlaces(): fetch BASE_URL+'data/places.json' (no-cache); state.ts applies sent and draft ops
    drafts.ts           localStorage `randomka.drafts.v1`: ops saved on this phone and not sent yet (never expire)
    issue.ts, repo.ts   build the prefilled issue URL (title `[randomka] …`, one `randomka-change` block); repo constants
    pending.ts          localStorage `randomka.pending.v1`: sent ops re-applied until the deployed file reflects them (max 3 days, or 15 min after the issue was applied)
    settings.ts         localStorage: { name }
  lib/
    filter.ts           applyFilters(places, filters, userLocation) → sorted list
    random.ts           weightedPick(places, userLocation, excludeIds) → Place; pickCombo
    morph.ts            card-to-sheet view transition helper
    links.ts            googlePlaceLink, googleDriveLink, googleWalkLink, googleComboLink, jakdojadeLink
    geo.ts              haversineKm, inWarsaw(lat,lng)
    nominatim.ts        search(query) restricted to bbox; returns candidates incl. district
    share.ts            parseShare(params) → { name?, address?, url? }
    invite.ts           invite(places): shares the image card (inviteCard.ts) + text, else text only, else clipboard
    memories.ts         stamps, anniversaries (±7 days, year boundary, Feb 29), district badges
  components/
    TopBar.tsx          brand + mini mascot, search box, filter toggle, settings (map and list tabs only)
    BottomSheet.tsx     shared sheet: scrim, drag and flick, Escape, fixed footer
    QuickFilters.tsx    one-tap filter chips under the search box (kind, open now, cheap, 2 km, diet)
    FilterSheet.tsx     filters as a bottom sheet with a live "Pokaż N miejsc" button
    OutboxPill.tsx, OutboxSheet.tsx  "N zmian do wysłania" and the list of changes to send
    NamePrompt.tsx      asks for a name in place on the first rating
    MapView.tsx         MapLibre map, category-colored emoji pins, user-location dot, tap pin → PlaceSheet
    ListView.tsx        cards sorted by current sort, distance shown when location known
    RandomView.tsx      home: mascot, Food/Activity/Date switch, three question rows, "More", pinned "Losuj!" button
    DrawReveal.tsx      full-screen reveal (rolling → landing, confetti, "Idziemy!" + "Zaproś", "Losuj dalej", "Nie dziś")
    Duel.tsx            "We dwoje" overlay: intro, swipe cards, hand-off, result
    Memories.tsx        #/stats: anniversaries, stamp book, district badges, collapsed numbers
    HomeSetup.tsx       #/settings/home: pick the home point (device-local)
    Icon.tsx, Mascot.tsx  inline SVG icon set and the die mascot
    PlaceSheet.tsx      bottom sheet: view mode (details, Prowadź, Byliśmy!, my rating) and edit mode
    AddPlace.tsx        three-step add flow (find, confirm on PickMap, category)
    Settings.tsx        display name, changes to send, export JSON
    Categories.tsx      categories editor (#/settings/categories)
    TabBar.tsx          Random | Map | List | Add
```

### 4.1 Routing
Hash routes: `#/random` (default, the home screen), `#/random/draw` (the reveal), `#/random/duel` (swipe to decide), `#/map`, `#/map/filters`, `#/list`, `#/list/filters`, `#/add`, `#/settings`, `#/settings/categories`, `#/settings/home`, `#/stats` (Wspomnienia), `#/changes`, `#/place/<id>`.
Filters are shared by Map, List and Random. The map is mounted (and maplibre loaded) only after the map tab is first shown.
Starting a draw pushes `#/random/draw`; a redraw does not push. Android back closes the reveal. Opening details pushes `#/place/<id>` over the reveal, and closing the sheet returns to it. Loading or going forward to `#/random/draw` (or `#/random/duel`) without a reveal (duel) goes to `#/random`.

### 4.2 Loading and saving (GitHub issues)
- Read: `raw` = the fetched file; `base` = raw + sent ops (`applyPending`); `data` = base + drafts. `rebuild()` recomputes this without a network call.
- Save: `commit(fn)` applies `fn` to `data` and stores `drafts = diffToOps(base, data)` on the phone. Drafts are always a diff, so an undone or already published change disappears by itself. They never expire.
- Ops: `add-place`, `update-place`, `delete-place`, `rate`, `visit` (one date, so two people's visits merge), `set-categories`, `set-modes`.
- Send: a pill ("3 zmiany do wysłania") opens `#/changes`, which lists the drafts (each removable) and opens one
  `issues/new?title=[randomka] …&body=…` with up to 100 ops (one `randomka-change` block, compact JSON). If the URL exceeds ~7000 chars
  the body goes to the clipboard and the form asks the user to paste it.
- The user needs a GitHub account and must press "Submit new issue". An Action validates the issue and commits `places.json`. An issue is
  all-or-nothing; from non-collaborators, anything other than `add-place` and a new `rate` (so also `visit`, a change to a saved rating, or more than 20 ops) waits for maintainer approval.
- Sent ops move to `randomka.pending.v1`. If no matching issue is found, a "not sent yet" notice offers Send (same ref) and Discard. If the issue is rejected, its ops go back to the drafts and a notice shows the reason.
- Modes: device-local unless `places.json` already has a `modes` key (then `set-modes` via issue).

### 4.3 Filtering and sorting
Filters: `text` (name/notes/address/tags, case- and diacritic-insensitive, `normalize('NFD')`),
`kind` (food | activity: the whole category group; `setFilterKind` drops selected categories of the other kind, and it resets when categories of the other kind get selected elsewhere), `categories[]` (OR), `tags[]` (AND), `diet[]`, `prices[]` (OR; empty = any, and a non-empty list excludes places with no price), `openNow` (places with unknown hours stay), `district`, `maxKm` (ignored until the location is known).
A quick filter row under the search box (`QuickFilters.tsx`, map and list) gives one-tap toggles: Food / Activities, open now, cheap, up to 2 km and diet tags. The draw ignores `kind` (`drawablePlaces`): it picks its own kind.
Sort: `distance` (when location is known, otherwise falls back), `rating`, `name`, `recent` (addedAt), `lastVisited`.
Location: `navigator.geolocation.watchPosition`, started after the user taps the "📍 near me" button
(no permission prompt on load).

### 4.4 Random pick (weighted)
Candidates = the draw pool (below), minus ids already shown in this reroll session.
`weight = ratingW * distanceW * recencyW * contextW` (`lib/random.ts`)
- ratingW: no rating 1, otherwise `0.6 + 0.2 * average of the per-person ratings` (1★=0.8 … 5★=1.6)
- distanceW: `1 / (1 + km/3)` if location known, otherwise 1
- recencyW: 0.2 if visited in the last 14 days, otherwise 1
- contextW: weather and season multiplier (`lib/weather.ts`), when those are on

**Draw screen** (`RandomView`, no top bar): a segmented control Food / Activity / Date (`drawKind`, persisted `randomka.drawKind`), then three chip rows: "Na co?" (categories of the current kind), "Za ile?" (price), "Jak daleko?" (`filters.maxKm`, shared with the map and list: any / 2 / 5 / 10 km, not persisted, needs the location). A fourth row, "Nastrój", has one-tap moods (single select): "Dawno nie byliśmy" (latest visit over 60 days ago), "Coś nowego" (no visits), "Blisko domu" (within 3 km of the home point). The first two only show when they match some but not all places; "Blisko domu" without a home opens `#/settings/home` and turns on after saving. The home point lives only in `localStorage` (`randomka.home.v1`), snapped to a ~500 m grid (`coarsePoint`). "More" holds modes (named presets of categories, prices and tags, `randomka.modes.v1`), diet, open now, weather, season, "hidden today" and history. The "Losuj!" button, with "We dwoje" beside it, is pinned above the tab bar with the pool count; an empty pool disables it and offers "Wyczyść filtry".
Pool (`draw.ts`): filtered places → kind → distance → not hidden today (`randomka.notToday.v1`, valid for one local day) → not on a break → weather/season context. A place with `revisitMonths` rests after its latest visit until that many calendar months later (day clamped to month end; drawable again on that date): it leaves the pool, the date combo's fallback list, the "Dawno nie byliśmy" mood and the mood counts, but stays on the map, list and search, where its sheet says when it returns (`lib/revisit.ts`). Without the field only the 14-day recencyW applies.
**Groups**: `candidates` is the pool above; `drawPool` collapses it to one place per group (the best `weightOf`, so the nearest with a location), so a group has the odds of one place. Filters run first, so only matching locations can stand for it. Visits and breaks are the group's (merged visits, latest `restingUntil`; moods and the 14-day recencyW too). "Nie dziś" and the shown-already list store the shown ids but apply to every member. The date combo pairs from `candidates` (closeness depends on the exact location) and keeps one pair per (food group, activity group).
**Reveal** (`DrawReveal`, z-index 15): the die rolls for 1.1 s (tap skips; none with reduced motion), then lands with a vibration, spring-in card and confetti. A grouped place shows the group's name and emoji and a radio list of its locations (name, address, district, distance, sorted by distance); tapping one swaps the shown place without redrawing (`chooseLocation`). In the date combo and duel cards a count chip ("2 lokalizacje" / "2 miejsca") and the concrete place name replace the list. Actions: "Idziemy!" (Maps route; for a date, via the food place to the activity) next to "Zaproś" (system share of a 1080×1350 image card + text + Maps link(s); text only, then clipboard, as fallbacks), "Losuj dalej", "Nie dziś" (hides the shown places until tomorrow and draws again). The rest of the app is `inert` while it is open. Shake works on the home screen and in the reveal.
**Date** kind: pick a food place + an activity where `haversine ≤ 1.5 km`.
A place's kind is its category's `kind` (`food` | `activity`); without it, tag `food` → food, else activity.
Each side is drawn from the filtered pool if the pool has places of that kind, otherwise from all
places. So selecting "asian" gives an Asian dinner + any nearby activity, and "dates" gives any food + a date
spot. Pairs are weighted by `weight(food) * weight(activity)`; Reroll excludes shown places. If no pair exists, say so.

### 4.5 Links (`lib/links.ts`)
- Open in Google Maps: `googleUrl` if present, otherwise
  `https://www.google.com/maps/search/?api=1&query={enc(name + ', ' + (address ?? 'Warszawa'))}` + `&query_place_id={id}` when known.
- Drive: `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=` +
  (googlePlaceId ? `{enc(name)}&destination_place_id={id}` : address ? `{enc(name + ', ' + address)}` : `{lat},{lng}`).
- Walk: same with `travelmode=walking`.
- Public transport: `https://jakdojade.pl/warszawa/trasa/?tc={lat}:{lng}&tn={enc(name)}`.
All links open with `target="_blank" rel="noopener"`. On Android this hands off to the Google Maps app.

### 4.6 Add flow and Android share target
Manifest `share_target`:
```json
{ "action": "./", "method": "GET", "params": { "title": "title", "text": "text", "url": "url" } }
```
On startup, if `location.search` has `title|text|url`: parse with `parseShare`, `history.replaceState` to
strip the query, and open `#/add` prefilled.

`parseShare`: collect all strings; extract the first `https?://` URL (prefer `maps.app.goo.gl` / `google.*/maps`)
→ `url`. The remaining non-empty lines: the first is `name`, the rest joined is `address`. If `title` is present
and is not a URL, it wins as `name`. Also try to read `@lat,lng` or `!3d<lat>!4d<lng>` from the URL.
Coordinates found that way skip geocoding.

Add screen, three steps (input is kept when moving between them):
1. **Co dodajemy?** One field for a Google Maps link or a name. Coordinates and name are read from long links; a short link has neither, so the app asks for a name. Otherwise `nominatim.search` lists candidates. "Wskaż na mapie" skips the search.
2. **Czy to tutaj?** Map with a movable pin, and the name.
3. **Jaka kategoria?** Nothing is preselected. Price, description, tags and the Google link are optional, under "Więcej".
Save → `commit` → open the place. Links are normalised to a form the server accepts (`lib/googleUrl.ts`).
Duplicate guard: the same normalized name anywhere on the list, or the same `googleUrl`, blocks saving, because the server would reject it.

Nominatim: `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=pl&bounded=1&viewbox={west},{north},{east},{south}&q=...`.
District = `address.city_district ?? address.suburb ?? address.borough`. Debounce 1 s and never send more than 1 req/s
(usage policy).

### 4.7 PlaceSheet (detail)
View mode: emoji, name, category, district, distance, price, description; **Prowadź** and **Byliśmy!**; small Pieszo / Komunikacją / Mapy links; for a grouped place, "Inne lokalizacje" / "Inne miejsca: <group>" rows that switch the sheet to that place (`replaceRoute`, no extra history entry) with a hint that they count as one in the draw; my stars (tap the current star to clear), other people's ratings, notes, tags, visit summary.
"Byliśmy!" adds today's date to `visits` and asks for a reaction: 😍 = 5, 🙂 = 4, 😕 = 2 stars, saved as my rating. "Cofnij" removes the visit. Without a name set, the first rating asks for it in place.
Edit mode (pencil): price, description, notes, my rating note, hours, setting, seasons, break after a visit (`revisitMonths`), tags, visits, Delete (confirm dialog). Text fields save only on an explicit Save tap; unsaved text is kept in memory.

### 4.8 Map
- Clusters are computed in `src/lib/cluster.ts`: a pure, nested hierarchy of levels 8–17 (greedy, 36 px radius, 512 px tiles); level 17 shows every place. Places within 36 px of each other at level 17 get display coordinates on a small ring (at least 44 px apart); the real data is not changed.
- Every node is an HTML marker: a 44 px `button.map-mk` (no transform of its own, so MapLibre can position it) holding a `.map-pin` (category colour + emoji) or a `.map-cluster` (count; pastel `#FFE3E0` with a 2.5 px `#D7263D` border, `#3B2024` / `#FF8E9B` in dark; 38/44/54 px for <10 / 10–24 / 25+). Only nodes in the viewport plus half a screen are mounted.
- The level is `floor(zoom)` (8–17) with a 0.12 margin when zooming out. When it changes, nodes are diffed by id: places fly out of a cluster when it splits and back in when it merges (320 ms, ease-out, interpolated with `setLngLat` in one rAF loop so markers stay glued to the map). No flights with reduced motion or while the map tab is hidden.
- Tapping a cluster fits its members (padding 90/130/60/60) and always zooms at least to the level where it splits; tapping a pin selects the place and opens the PlaceSheet. The selected pin, or the cluster holding it, is scaled up.
- Only filtered places are shown. Without filters it opens on the known location (zoom 13) or central Warsaw (zoom 12). It fits to the filtered set when filters change and returns to the start view when they are cleared (with padding, max zoom 15; capped at zoom 11 when there are more than 20 places, so the first view shows clusters).
- Location: the "Blisko mnie" chip in the top bar is the only control; each tap also centres the map on the user once.

### 4.9 Settings
- Display name (used for ratings and `addedBy`), changes to send, and a count of sent-but-unpublished changes with a clear button.
- Categories editor on its own page: add/rename/emoji/color/delete (delete is blocked while places use it). Wspomnienia (`#/stats`) opens from the home header; "Dom" (`#/settings/home`) sets the home point.
- "Export JSON" (download the current file) and "Reload data".
- Show the app version (build time injected via `define`).

### 4.10 Made for two
**We dwoje** (`#/random/duel`, from the home button; needs a pool of 2+): five distinct places from the pool, avoiding ones from earlier duels. Person 1 swipes (drag, buttons or arrows; right = yes), the phone is handed over, person 2 swipes the same cards shuffled; choices stay hidden until the result. Places liked by both: one is shown (confetti, "Idziemy!", "Zaproś", chips for the others). No match: "Niech kostka zdecyduje" picks among everything liked.

**Wspomnienia**: anniversary card (visits 1+ years ago within ±7 days), a stamp per visit (first 12), badges for the 18 districts (+ "Poza Warszawą"), and a collapsed "W liczbach" with the statistics.

## 5. Visual design
- Mobile-first, max content width 640px. Light theme with automatic dark theme via `prefers-color-scheme`.
- Palette: background `#FBF7F2` (warm cream) / dark `#16130F`; ink `#1F1A15`; accent **Warsaw red** `#D7263D`;
  secondary `#F4B942` (mustard).
- Font: Nunito Variable, self-hosted (`@fontsource-variable/nunito`, only the latin and latin-ext woff2). Body 500, labels and buttons 700, headings 800. Group labels are sentence case, 14 px.
- Tokens in `styles.css`: spacing `--s1..s6` (4–32 px), radii `--r-sm/md/lg/full`, one `--shadow` (+ `--shadow-lg`), motion `--t-fast/med/slow` and `--ease-out/spring`. Accent as text is `--accent-text` (`#C81E35` / dark `#FF8E9B`); filled accent surfaces keep `--accent` with white text. Every text/background pair is ≥ 4.5:1 in both themes.
- Category colours are pastel: `--tint` and `--tint-ink` are derived with `color-mix` from the inline `--c`; map pins get a 3 px border in the full colour.
- Mascot: a red die with a face (`Mascot.tsx`, moods idle / rolling / happy / sleepy / confused), used for loading, empty, error, not-found, the brand and the reveal. Icons: `Icon.tsx` (24 px stroke set). Emoji stay for categories only.
- Bottom tab bar (64px, safe-area inset): Losuj, Mapa, Lista, Dodaj; the active tab's icon sits in a soft pill. Touch targets ≥ 44px.
- Motion: the bottom sheet follows the finger (from the grip, or from the content when scrolled to the top), closes on a 35 % drag or a fast flick, and the scrim fades with it. A card tap morphs its emoji into the sheet's (View Transitions, with a plain fallback). Pressed controls scale to ~.96, tabs fade in, and `prefers-reduced-motion` switches animations off.
- Icon: `public/icon.svg`, the happy mascot tilted -8° on a `#FFE3E0` rounded square. Generate PNGs 64/192/512 + maskable (`npm run icons`).

## 6. PWA
- `vite-plugin-pwa`: `registerType: 'autoUpdate'`. Manifest: name "randomka", short_name "randomka",
  `start_url: './'`, `scope: './'`, `display: 'standalone'`, theme `#FBF7F2`, background `#FBF7F2` (the HTML has light/dark `theme-color` metas), `share_target` as above.
- Workbox runtime caching:
  - `data/places.json` → NetworkFirst
  - `tiles.openfreemap.org` → StaleWhileRevalidate, max 3000 entries, 30 days
  - `api.github.com` and `nominatim` → NetworkOnly
- Vite `base`: `process.env.BASE_PATH ?? '/'`. CI sets it to `/<repo>/`.

## 7. Deploy
`.github/workflows/deploy.yml`: on push to `main` + manual dispatch. Steps: checkout → setup-node 22 (npm cache) →
`npm ci` → `actions/configure-pages` (id: pages) → `npm run build` with `BASE_PATH: ${{ steps.pages.outputs.base_path }}/` →
upload `dist` → `actions/deploy-pages`. Permissions: `pages: write, id-token: write, contents: read`.
Concurrency group `pages`, cancel-in-progress.
