# randomka: what is next

Only open work lives here; finished items are in the git history. Everything must stay 100% free: no paid APIs, no backend, no token on the device.

**Goal:** open the app, tap once, get a place you are happy to go to. It should feel soft, playful and quick.

Size: S / M / L.

- [ ] **Real Android check** (S). Install, share target, shake, vibration, offline, and the full issue → Action → deploy path.
- [ ] **Opening hours: fill in** (S). 42 of 160 places have hours; the rest stay in "Otwarte teraz" and are marked. Sources were compared on 23 December 2026. Nothing may be copied before 7 January 2027 (holiday hours).
  - **OpenStreetMap first.** A dry run over the 118 places without hours found 58 complete weeks, 14 unusable ones (mostly a missing closed day) and 46 without a match. From 7 January: `node scripts/fetch-hours.mjs <report.json> --fresh`, review the matches, move wrong ones to `rejected` in the report, then run it again with `--write` and without `--fresh`.
  - **Official websites next**, for the rejected and unmatched places. In a sample of 10, 7 sites gave a full week. Where OSM had hours too, 4 of 6 agreed; the site wins when they differ. Only 2 of the 7 use schema.org data, so read the pages by hand.
  - **Check by hand:** Bibenda and HULAKULA (OSM differs from their sites), Siwy Dym (odd OSM value), Ogród BUW and Pałac w Wilanowie (probably seasonal), Arcade Bee (may be the mall's hours).
  - **Not used:** directories and restaurant guides (they contradict each other) and Google Maps (its terms do not allow automated copying; not tested).
- [ ] **Photo per place** (L). 2 of 160 places have a Wikimedia photo. Few restaurants have a free one.
- [ ] **Offline map** (L). A Warsaw PMTiles extract served from Pages. It adds a large file to the public repo and needs a second map style.

## Rules for new work

- Open to drawn place in 2 taps and under 5 seconds.
- A visit or reaction takes 1–2 taps and never leaves the app.
- No visible control leads to a guaranteed empty result.
- Text contrast is at least 4.5:1 in both themes.
