# randomka — design spec

🎲 Gdzie dziś? Our Warsaw spots, picked at random 💕

Repo: https://github.com/gprzytula/randomka · Pages: https://gprzytula.github.io/randomka/

A mobile-first PWA for a shared, public list of places in Warsaw (restaurants, date spots,
summer/winter activities). Installed on Android; hosted for free on GitHub Pages.

## 1. Constraints and decisions

| Topic | Decision | Why |
|---|---|---|
| Platform | Android Chrome, installable PWA | Android supports the Web Share Target API |
| Hosting | GitHub Pages, public repo | Free. The list is allowed to be public |
| Data source of truth | `public/data/places.json` in the repo | Shared by everyone, versioned, no backend |
| Editing | The app opens a prefilled GitHub issue; a GitHub Action validates it and commits `places.json` | Free, no secrets on the device; anyone with a GitHub account can propose changes |
| Map | MapLibre GL JS + OpenFreeMap tiles (`https://tiles.openfreemap.org/styles/liberty` light, `/styles/dark` dark) | Free, no API key, no usage limits |
| Geocoding in the app | Nominatim (OSM) from the browser, which allows CORS | Free, no key |
| One-time import | Node script: Google Takeout CSVs → Google Places API Text Search (New) if a key is set, otherwise Nominatim | About 100 places stays within the free monthly cap. A key is optional |
| Backend | None. No Cloudflare Worker and no server | 100% free |
| Scope | Warsaw metro area | Map bounds and geocoding are restricted to a Warsaw metro-area bbox |
| UI language | Polish by default, English selectable in Settings (language select). Strings live in `src/i18n.ts` (`pl` and `en` dictionaries) | |

Warsaw metro-area bbox (used everywhere): `south 51.98, west 20.40, north 52.55, east 21.36`.
Map center: `[21.0122, 52.2297]` (lng, lat), zoom 12. `maxBounds` = bbox padded by 0.03°.

## 2. Tech stack

- Vite + Preact + TypeScript (`@preact/preset-vite`)
- `maplibre-gl`
- `vite-plugin-pwa` (generateSW) + `@vite-pwa/assets-generator` (PNG icons from `public/icon.svg`)
- No CSS framework: a single `src/styles.css` using CSS variables
- No state library: Preact signals (`@preact/signals`) or plain hooks
- Node ≥ 20 for scripts (uses built-in `fetch`; no extra dependencies for the import script)

## 3. Data model (`public/data/places.json`)

```ts
interface PlacesFile {
  version: 1;
  categories: Category[];
  places: Place[];
}

interface Category {
  id: string;        // slug, e.g. "restaurants"
  name: string;      // "Restaurants"
  emoji: string;     // "🍝"
  color: string;     // hex, used for map pins and chips
  kind?: 'food' | 'activity'; // used by the date combo; new categories must set it
}

type Status = 'want' | 'visited' | 'favorite' | 'nope';

interface Place {
  id: string;              // slug of name + 4 random chars, stable
  name: string;
  category: string;        // Category.id
  tags: string[];          // free-form, lowercase: "date", "summer", "winter", "rainy-day", "cheap", "outdoor"...
  lat: number;
  lng: number;
  address?: string;
  district?: string;       // Warsaw dzielnica, e.g. "Śródmieście"
  googleUrl?: string;      // the original Google Maps URL (Takeout or share link)
  googlePlaceId?: string;  // from Places API, when known
  status: Status;          // default 'want'
  rating?: 1 | 2 | 3 | 4 | 5;
  price?: 1 | 2 | 3 | 4;   // per person: 1 cheap <40 zł, 2 mid 40–80, 3 pricey 80–150, 4 very pricey 150+
  notes?: string;
  visits: string[];        // ISO dates 'YYYY-MM-DD', newest first
  addedAt: string;         // ISO datetime
  addedBy?: string;        // GitHub login of whoever added it
}
```

The live file has 10 categories (`asian`, `italian`, `burgers`, `georgian`, `cafes`, `bars`, `other`, `dates`, `activities`, `outdoor`), imported from the owner's Google Maps lists.

## 4. App architecture

```
src/
  main.tsx              mount + SW registration (vite-plugin-pwa virtual:pwa-register, autoUpdate)
  App.tsx               layout, tab routing, global state wiring
  i18n.ts               all UI strings
  types.ts              interfaces above
  state.ts              signals: data, filters, selectedPlaceId, userLocation, settings, modes (localStorage), route; leaveOverlay()
  draw.ts               draw state (kind, max distance, hidden today, pool) and the reveal: startDraw, skipRoll, notToday, closeReveal
  data/
    load.ts             loadPlaces(): fetch BASE_URL+'data/places.json' (no-cache), then re-apply pending ops
    issue.ts, repo.ts   build the prefilled issue URL (title `[randomka] …`, one `randomka-change` block); repo constants
    pending.ts          localStorage `randomka.pending.v1`: submitted ops re-applied until the deployed file reflects them (max 3 days)
    settings.ts         localStorage: { name } (old token/owner/repo fields are dropped on load)
  lib/
    filter.ts           applyFilters(places, filters, userLocation) → sorted list
    random.ts           weightedPick(places, userLocation, excludeIds) → Place; pickCombo
    morph.ts            card-to-sheet view transition helper
    links.ts            googlePlaceLink, googleDriveLink, googleWalkLink, googleComboLink, jakdojadeLink
    geo.ts              haversineKm, inWarsaw(lat,lng)
    nominatim.ts        search(query) restricted to bbox; returns candidates incl. district
    share.ts            parseShare(params) → { name?, address?, url? }
  components/
    TopBar.tsx          brand + mini mascot, search box, filter toggle, settings (map and list tabs only)
    FilterPanel.tsx     category chips, tag chips, price chips, status chips, district select, sort select, "open filters" count badge
    MapView.tsx         MapLibre map, category-colored emoji pins, user-location dot, tap pin → PlaceSheet
    ListView.tsx        cards sorted by current sort, distance shown when location known
    RandomView.tsx      home: mascot, Food/Activity/Date switch, three question rows, "More", pinned "Losuj!" button
    DrawReveal.tsx      full-screen reveal (rolling → landing, confetti, "Idziemy!", "Losuj dalej", "Nie dziś")
    Icon.tsx, Mascot.tsx  inline SVG icon set and the die mascot
    PlaceSheet.tsx      bottom sheet: details, nav buttons, status, rating, notes, tags, "Visited today", Delete
    AddPlace.tsx        add flow (manual or from share target)
    Settings.tsx        display name, categories editor, pending changes, export JSON
    TabBar.tsx          Random | Map | List | Add
```

### 4.1 Routing
Hash routes: `#/random` (default, the home screen), `#/random/draw` (the reveal), `#/map`, `#/list`, `#/add`, `#/settings`, `#/stats`, `#/place/<id>`.
Filters are shared by Map, List and Random. The map is mounted (and maplibre loaded) only after the map tab is first shown.
Starting a draw pushes `#/random/draw`; a redraw does not push. Android back closes the reveal. Opening details pushes `#/place/<id>` over the reveal, and closing the sheet returns to it. Loading or going forward to `#/random/draw` without a reveal goes to `#/random`.

### 4.2 Loading and saving (GitHub issues)
- Read: `fetch(BASE_URL + 'data/places.json', {cache:'no-cache'})`, then pending ops are re-applied on top.
- Write: `commit(message, fn)` applies `fn` optimistically, `diffToOps(before, after)` turns the change into ops
  (`add-place`, `update-place`, `delete-place`, `rate`, `set-categories`, `set-modes`) and the app opens
  `issues/new?title=[randomka] …&body=…` (body: one description line + one `randomka-change` JSON block).
  If the URL exceeds ~7000 chars the body goes to the clipboard and the form asks the user to paste it.
- The user needs a GitHub account and must press "Submit new issue". An Action validates the issue and commits
  `places.json`; edits, deletes and category changes from non-collaborators wait for maintainer approval.
- Pending ops live in localStorage (`randomka.pending.v1`) and are dropped once the loaded file reflects them or after 3 days.
  Settings shows a count with a "clear pending" button. If no matching issue is found, a "not sent yet" notice offers Send (same ref) and Discard.
- Modes: device-local unless `places.json` already has a `modes` key (then `set-modes` via issue).

### 4.3 Filtering and sorting
Filters: `text` (name/notes/address/tags, case- and diacritic-insensitive, `normalize('NFD')`),
`categories[]` (OR), `tags[]` (AND), `prices[]` (OR; empty = any, and a non-empty list excludes places with no price), `statuses[]` (OR, default = all except `nope`), `district`.
Sort: `distance` (when location is known, otherwise falls back), `rating`, `name`, `recent` (addedAt), `lastVisited`.
Location: `navigator.geolocation.watchPosition`, started after the user taps the "📍 near me" button
(no permission prompt on load).

### 4.4 Random pick (weighted)
Candidates = currently filtered places, minus `nope`, minus ids already shown in this reroll session.
`weight = statusW * ratingW * distanceW * recencyW`
- statusW: want 3, favorite 2, visited 1
- ratingW: no rating 1, otherwise `0.6 + 0.2*rating` (1★=0.8 … 5★=1.6)
- distanceW: `1 / (1 + km/3)` if location known, otherwise 1
- recencyW: 0.2 if visited in the last 14 days, otherwise 1

"What are we drawing from?" panel (between the hero and the button), bound to the same global `filters` signal as the list and map:
- Category chips in a horizontally scrolling row: "Everything" (active when `categories` is empty, clears it) + one chip per category (toggle).
- Price chips: "Any price" + 4 levels shown as "zł" … "zł zł zł zł" (toggle, `filters.prices`).
- "In the pool: N places" = filtered places minus `nope`. At 0 the button is disabled and the "none" hint is shown.
- If text, tags or district are active, a note "List filters are active too · Clear" (Clear resets only text, tags and district).
- **Modes**: named presets `{id, name, categories[], prices[], tags[]}` in localStorage `randomka.modes.v1` (device-local, none seeded). Tapping a mode sets categories/prices/tags and clears text and district; a mode is highlighted when the filters match it exactly. "＋ Save as mode" appears when categories, prices or tags are set and no mode matches; it opens an inline name input (default name built from the selection, e.g. "Asian · Pricey") with Save/Cancel. An "Edit" toggle shows ✕ on each mode to delete it.

**Draw screen** (`RandomView`, no top bar): a segmented control Food / Activity / Date (`drawKind`, persisted `randomka.drawKind`), then three chip rows: "Na co?" (categories of the current kind), "Za ile?" (price), "Jak daleko?" (`drawMaxKm`: any / 2 / 5 / 10 km, not persisted, needs the location). "More" holds modes, diet, open now, weather, season, "hidden today" and history. The "Losuj!" button is pinned above the tab bar with the pool count; an empty pool disables it and offers "Wyczyść filtry".
Pool (`draw.ts`): filtered places → kind → distance → not hidden today (`randomka.notToday.v1`, valid for one local day) → weather/season context.
**Reveal** (`DrawReveal`, z-index 15): the die rolls for 1.1 s (tap skips; none with reduced motion), then lands with a vibration, spring-in card and confetti. Actions: "Idziemy!" (Maps route; for a date, via the food place to the activity), "Losuj dalej", "Nie dziś" (hides the shown places until tomorrow and draws again). The rest of the app is `inert` while it is open. Shake works on the home screen and in the reveal.
**Date** kind: pick a food place + an activity where `haversine ≤ 1.5 km`.
A place's kind is its category's `kind` (`food` | `activity`); without it, tag `food` → food, else activity.
Each side is drawn from the filtered pool if the pool has places of that kind, otherwise from all non-`nope`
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

Add screen:
1. Fields: Name, Category (select), Tags (chip input with suggestions from existing tags).
2. Location: auto-run `nominatim.search(address || name)` → list of up to 5 candidates inside Warsaw
   (display name + district). Tapping one sets lat/lng/address/district.
   Fallback "📍 Pick on map": a small map where tapping sets the location.
3. A Google link field (prefilled from the share).
4. Save → `commit(add)` → navigate to the place.
Duplicate guard: warn if the same `googleUrl`, or the same normalized name within 150 m, already exists.

Nominatim: `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=pl&bounded=1&viewbox={west},{north},{east},{south}&q=...`.
District = `address.city_district ?? address.suburb ?? address.borough`. Debounce 1 s and never send more than 1 req/s
(usage policy).

### 4.7 PlaceSheet (detail)
Header: emoji, name, category chip, district, distance.
Buttons row: **Drive** (primary), Walk, Transit (Jakdojade), Open in Maps.
Status segmented control: Want to go · Visited · Favorite · Nope.
Rating: 5 tappable stars (tap the current star again to clear).
Price: 4 segments "zł" … "zł zł zł zł" (aria-label = level name; tap the active one to clear), saved through the same `updatePlace` path as rating (`price: …` commit). Price also shows as "zł zł" in the PlaceCard and Random result meta lines when set.
"✅ Visited today" → prepends today's date to `visits` and sets status `visited` if it was `want`.
Text fields (notes, description, hours, own rating note) save only on an explicit Save tap; unsaved drafts are kept in memory. Notes textarea, tags chip editor, visits list, Delete (confirm dialog).
Each change is one `commit` call (one issue).

### 4.8 Map
- Places come from a GeoJSON source `places` (properties `id`, `category`, `emoji`, `color`, `nope`) with `cluster: true`, `clusterRadius: 45`, `clusterMaxZoom: 15`. Filter/data changes call `setData`; nothing is recreated. The source and layers are re-added on `style.load` (light/dark switch).
- Clusters are MapLibre layers: `clusters` (red `#D7263D` circle, 2.5 px white stroke, `#16130F` in dark; radius 18/22/28 px for <10 / 10–24 / 25+; opacity 0.92) and `cluster-count` (white 13 px `point_count_abbreviated`, Noto Sans Bold, falls back to Regular). Tapping a cluster eases to the `getClusterExpansionZoom` zoom, centred on it; pointer cursor on hover.
- Unclustered points are HTML markers (category color circle + emoji; status `nope` at 50% opacity). On `sourcedata`/`moveend`/`render` (throttled) `querySourceFeatures('places')` is read and a `Map<id, Marker>` is diffed: markers are added for newly visible ids and removed for ids that are gone.
- Only filtered places are shown. The map re-fits to the filtered set when filters change (with padding, max zoom 15; capped at zoom 11 when there are more than 20 places, so the first view shows clusters).
- Tapping a marker selects the place and opens the PlaceSheet as a bottom sheet over the map.
- Location: the "Blisko mnie" chip in the top bar is the only control; each tap also centres the map on the user once.

### 4.9 Settings
- Display name (used for ratings and `addedBy`) and a pending-changes count with a clear button.
- Categories editor: add/rename/emoji/color/delete (delete is blocked while places use it). Saved through `commit` (an issue).
- "Export JSON" (download the current file) and "Reload data".
- Show the app version (build time injected via `define`).

## 5. Visual design
- Mobile-first, max content width 640px. Light theme with automatic dark theme via `prefers-color-scheme`.
- Palette: background `#FBF7F2` (warm cream) / dark `#16130F`; ink `#1F1A15`; accent **Warsaw red** `#D7263D`;
  secondary `#F4B942` (mustard). Category colors from a fixed 8-color palette.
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

## 7. Import script (`scripts/import-takeout.mjs`)
Usage: `node scripts/import-takeout.mjs <folder-with-takeout-csvs> [--dry-run]`.
Env: `GOOGLE_MAPS_API_KEY` is optional.

1. Read every `*.csv` in the folder. The category name is the file name without extension. Category id = slug.
   Emoji: guess from keywords (restaur/food/jedzenie → 🍝, kaw/coffee → ☕, bar/drink/piwo → 🍻, date/randk → 💕,
   ski/narty/winter/zima/łyżw → ⛷️, summer/lato/kajak/plaż → ☀️, otherwise 📍).
   The color comes from the palette.
2. CSV parser: RFC 4180 (quoted fields, escaped `""`, CRLF), with no dependency. Columns are looked up by header name:
   `Title`, `Note`, `URL`, `Tags`, `Comment`. Skip rows without a Title.
3. Skip a row if `googleUrl` already exists in `places.json` (idempotent re-runs).
4. Resolve the location:
   - With an API key: `POST https://places.googleapis.com/v1/places:searchText`, headers `X-Goog-Api-Key`,
     `X-Goog-FieldMask: places.id,places.displayName,places.formattedAddress,places.location`,
     body `{ textQuery: title, languageCode: 'pl', maxResultCount: 1, locationRestriction: { rectangle: { low:{latitude:S,longitude:W}, high:{latitude:N,longitude:E} } } }`.
   - Without a key, or if Google finds nothing: Nominatim search (same params as the app, `User-Agent: randomka-import/1.0`), 1.1 s between calls.
   - District: Nominatim reverse geocode (`zoom=14&addressdetails=1`), 1.1 s throttle.
5. Note → `notes`, Tags column → `tags` (split on `,`), status `want`, `visits: []`, `addedAt` now.
6. Write the merged `public/data/places.json`. Places that could not be resolved go to `scripts/unresolved.json`.
   Print a summary: added / skipped / unresolved.
`--dry-run` prints the result without writing anything.

Takeout how-to (for the README): takeout.google.com → Deselect all → **Saved** (the lists) → Export → unzip →
`Takeout/Saved/*.csv`.

## 8. Deploy
`.github/workflows/deploy.yml`: on push to `main` + manual dispatch. Steps: checkout → setup-node 22 (npm cache) →
`npm ci` → `actions/configure-pages` (id: pages) → `npm run build` with `BASE_PATH: ${{ steps.pages.outputs.base_path }}/` →
upload `dist` → `actions/deploy-pages`. Permissions: `pages: write, id-token: write, contents: read`.
Concurrency group `pages`, cancel-in-progress.

## 9. Out of scope for the MVP (later)
Per-person ratings, offline vector tiles (PMTiles Warsaw extract), weather-aware random pick (Open-Meteo),
opening hours / "open now", districts polygon overlay.

See ROADMAP.md for the current plan.
