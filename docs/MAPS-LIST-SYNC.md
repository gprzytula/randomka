# Syncing a Google Maps shared list

`scripts/sync-maps-list.mjs` turns the JSON that Google Maps returns for a shared list
(`maps.app.goo.gl/...`) into new entries in `public/data/places.json`.

## 1. Get the getlist JSON

**DevTools (Network):**

1. Open the shared list in desktop Chrome and let it load fully.
2. Open DevTools (F12) -> Network tab, reload the page (Ctrl+R).
3. Filter by `getlist`. Click the request (URL contains `/maps/preview/entitylist/getlist`).
4. Open the **Response** tab, right-click -> *Copy response* (or *Save as...*), and save it
   to a file **outside the repo**, e.g. `C:\Users\you\Downloads\list.json`.
   A leading `)]}'` line is fine; the script strips it.

**Console snippet (alternative)** - run on the list page after it loaded; it re-fetches the
getlist request from the performance log and downloads it:

```js
(async () => {
  const url = performance.getEntriesByType('resource')
    .map((e) => e.name).find((n) => n.includes('entitylist/getlist'));
  if (!url) return console.error('getlist request not found - reload the page and retry');
  const text = await (await fetch(url)).text();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = 'list.json';
  a.click();
})();
```

Format used: the items are in `d[0][8]`; per item `x[2]` name, `x[3]` note,
`x[1][4]` address, `x[1][5][2]`/`[3]` lat/lng, `x[1][6][1]` CID.

## 2. Run

```
npm run sync -- C:\path\to\list.json --category cafes            # dry run (default)
npm run sync -- C:\path\to\list.json --category cafes --write    # update places.json
```

- `--category <id>` (required): an existing category id from `places.json`.
- `--write`: actually write. Without it nothing is modified. When writing, the district
  is looked up per new place via Nominatim (1 req/s); `--no-district` skips that.
- New places: `id = slug(name)-xxxx`, `status: "want"`, `visits: []`, `addedAt` now,
  `googleUrl = https://maps.google.com/?cid=<CID>`, the list note becomes `notes`.
- Skipped and reported: duplicates (normalized name **or** `googleUrl` already present,
  also within the list), places outside the Warsaw bbox, items without name/coordinates.
- `price` and `tags` are not set; add them afterwards (see CLAUDE.md data rules).

Never commit the downloaded JSON (public repo; keep it outside the repo). Review
`git diff public/data/places.json` before committing.
