# randomka: what is next

Only open work lives here; finished items are in the git history. Everything must stay 100% free: no paid APIs, no backend, no token on the device.

**Goal:** open the app, tap once, get a place you are happy to go to. It should feel soft, playful and quick.

Size: S / M / L.

- [ ] **Real Android check** (S). Install, share target, shake, vibration, offline, and the full issue → Action → deploy path.
- [ ] **Fuller date plan** (M). An optional third stop in the Date draw: dinner → activity → dessert or a bar.
  - A switch on the Date screen, off by default. The third stop comes from `cafes` or `bars`, is within 1.5 km of the activity and is never one of the first two places or their groups.
  - Extend `pickCombo`; when no third stop fits, keep the pair and say so.
  - Show walking times between the stops. Estimate them from the straight-line distance and mark them "ok.": there is no free routing service in the app.
  - Everything that assumes two places must take three: the reveal layout, `googleComboLink` (two waypoints), `inviteText` and the invitation card, "Nie dziś" and the history.
- [ ] **Opening hours from other sources** (M). 42 of 160 places have hours (31 of 96 food, 11 of 64 activities); the rest stay in "Otwarte teraz" and are marked. First check what is possible, then fill in.
  - Compare sources on about 10 places: OpenStreetMap again (`scripts/fetch-hours.mjs`), the places' own websites (many publish hours as schema.org data), other map and restaurant apps, and Google Maps in the browser. For each, note the coverage, how correct it is, and whether it is free and its terms allow this use.
  - Be gentle. An earlier attempt probably timed out because of Google rate limiting (not confirmed). One request at a time with long random pauses, small batches over several days, progress saved so a run can resume, and a full stop at the first 429, timeout or CAPTCHA: no retries and no way around it.
  - `fetch-hours.mjs` needs the same care first: it has no request timeout, retries up to 6 times whatever the error, and `--write` does not check that `parseOpeningHours` can read the value.
  - Only add complete weeks, and do not copy hours in a holiday week (not before 7 January 2027).
- [ ] **Two better descriptions** (S). PURI Piaseczno and Villa Mamma are still generic.
- [ ] **Photo per place** (L). 3 places have a Wikimedia photo. Few restaurants have a free one.
- [ ] **Offline map** (L). A Warsaw PMTiles extract served from Pages. It adds a large file to the public repo and needs a second map style.

## Rules for new work

- Open to drawn place in 2 taps and under 5 seconds.
- A visit or reaction takes 1–2 taps and never leaves the app.
- No visible control leads to a guaranteed empty result.
- Text contrast is at least 4.5:1 in both themes.
