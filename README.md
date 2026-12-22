# randomka

🎲 Gdzie dziś? Our Warsaw spots, picked at random 💕

The name is wordplay: **random** + **-ka**, which sounds like *randka* (Polish for a date).

Repo: https://github.com/gprzytula/randomka · Live app: https://gprzytula.github.io/randomka/

A shared, public list of places in Warsaw: restaurants, date spots, and summer or winter activities. It is a mobile-first PWA with no backend. The data lives in `public/data/places.json` in this repo, and the app proposes changes to it through GitHub issues. Hosting is GitHub Pages, so it costs nothing to run.

## Features

- The app is in Polish, with English available in Settings
- Categories with emoji and colour, plus free-form tags (`date`, `summer`, `rainy-day`, …)
- "Surprise me" random pick, weighted by status, rating, distance and recency. Optional "date combo" (food + activity within 1.5 km)
- "We dwoje": five places, each person swipes on one phone, the app shows what you both like. "Zaproś" shares the plan as text. Moods in the draw (long ago, something new, near home; the home point stays on the phone). "Wspomnienia": a stamp per visit, district badges, "a year ago"
- Map of places (MapLibre + OpenFreeMap, no API key), with a "near me" button
- List view with filters (category, tag, status, district) and sorting
- One-tap navigation: Drive, Walk, public transport (Jakdojade), or open in Google Maps
- Per-place status (want / visited / favorite / nope), 1–5 star rating, notes, visit dates
- Add places manually or by sharing a link from the Google Maps app (Android share target)
- Import from Google Takeout with a one-time Node script

## One-time setup

1. Create a **public** GitHub repository (https://github.com/gprzytula/randomka) and push this project to its `main` branch.
2. In the repo go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the "Deploy to GitHub Pages" workflow manually). The site will be at `https://gprzytula.github.io/randomka/`.

## Installing on Android

1. Open the Pages URL in Chrome.
2. Tap the menu (⋮) → **Add to Home screen** (or **Install app**).

The app then opens full-screen from the home screen.

## Editing the list

No token or setup is needed. Visits, ratings, edits and new places are saved on your phone right away. When you are ready:

1. Tap "N zmian do wysłania" and then "Wyślij na GitHub".
2. On the GitHub page that opens, press **Submit new issue** (you need a GitHub account).

A GitHub Action checks the changes, commits them to `places.json` and redeploys the site in about a minute. New places and ratings are accepted from anyone. Everything else, visits included, is applied at once only for collaborators (Settings → Collaborators); from other people it waits for the `approved` label.

## Importing from Google Takeout

The import script converts your Google Maps saved lists into `public/data/places.json`. It runs on your computer, not in the browser.

1. Go to [takeout.google.com](https://takeout.google.com), click **Deselect all**, and select **Saved**.
2. Export, then unzip the archive. The lists are in `Takeout/Saved/*.csv`. Each file becomes a category, named after the file.
3. From the project folder, run a dry run first (writes nothing):
   ```sh
   node scripts/import-takeout.mjs "path/to/Takeout/Saved" --dry-run
   ```
4. Run it for real:
   ```sh
   node scripts/import-takeout.mjs "path/to/Takeout/Saved"
   ```
5. Commit and push `public/data/places.json`. Places that could not be located are written to `scripts/unresolved.json`; fix them by hand in the app.

How locations are found:

- **Without an API key:** OpenStreetMap Nominatim search, restricted to the Warsaw area. It is free, but slower (1.1 s per request) and less reliable for business names.
- **With a Google Maps API key:** set `GOOGLE_MAPS_API_KEY` in the environment. The script then uses the Places API (New) Text Search first and falls back to Nominatim. The Places API needs a Google Cloud project with a billing account attached, but about 100 lookups fall well inside the free monthly usage. Create a key restricted to the Places API. The key is never printed.

Re-running the script is safe: places whose Google Maps URL is already in `places.json` are skipped.

## Adding places from Google Maps

On a place in the Google Maps app, tap **Share** and choose **randomka**. The app opens the Add screen with the name, address and link filled in. Pick the category, check the location, and save.

## Local development

Requires Node 20 or newer.

```sh
npm install
npm run dev        # dev server with hot reload
npm run build      # production build into dist/
```

## Data model

`public/data/places.json`:

- `categories[]`: `{ id, name, emoji, color }`
- `places[]`: `{ id, name, category, tags[], lat, lng, address?, district?, googleUrl?, googlePlaceId?, status, rating?, price?, notes?, visits[], addedAt, addedBy? }`
  - `status`: `want` | `visited` | `favorite` | `nope`
  - `rating`: 1–5
  - `price`: 1–4, per person (1 <40 zł, 2 40–80, 3 80–150, 4 150+)
  - `visits`: ISO dates, newest first

Full specification: `DESIGN.md`.
