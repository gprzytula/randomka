# randomka: what is next

Only open work lives here; finished items are in the git history. Everything must stay 100% free: no paid APIs, no backend, no token on the device.

**Goal:** open the app, tap once, get a place you are happy to go to. It should feel soft, playful and quick.

Size: S / M / L.

- [ ] **Real Android check** (S). Install, share target, shake, vibration, offline, and the full issue → Action → deploy path.
- [ ] **Opening hours** (M). 49 of 130 places have hours; places without them stay in "Otwarte teraz" and are marked. Fill in the rest with `scripts/fetch-hours.mjs` and Google Maps, outside a holiday week.
- [ ] **Two better descriptions** (S). PURI Piaseczno and Villa Mamma are still generic.
- [ ] **Photo per place** (L). 3 places have a Wikimedia photo. Few restaurants have a free one.
- [ ] **Offline map** (L). A Warsaw PMTiles extract served from Pages. It adds a large file to the public repo and needs a second map style.

## Rules for new work

- Open to drawn place in 2 taps and under 5 seconds.
- A visit or reaction takes 1–2 taps and never leaves the app.
- No visible control leads to a guaranteed empty result.
- Text contrast is at least 4.5:1 in both themes.
