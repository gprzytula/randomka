# randomka — roadmap

Everything here must stay 100% free (no paid APIs, no backend, no token on the device).

**Goal:** open the app, tap once, get a place you are happy to go to. It should feel soft, playful and quick.

Based on a UX review of the running app at 375 px, light and dark, on 2026-12-22. Phases are in priority order. Size: S / M / L.

## Phase 1: Fix what is broken

- [x] **Squashed draw button** (S). After a draw, the 120 px button shrinks to about 36 px and the weather/season chips collapse to slivers. Children of the `.scroll` flex column need `flex-shrink: 0`.
- [x] **Result lands below the fold** (S). At 375×812 most of the result card is behind the tab bar. Scroll to it now; Phase 2 replaces it with a full reveal.
- [x] **Notes open GitHub while typing** (S). The notes field saves after a 1.5 s pause, which opens a GitHub tab mid-sentence. Save only on an explicit tap.
- [x] **False "submitted" message** (S). The app reports success even if the popup was blocked or the issue was never sent, and shows the change locally for up to 3 days. Say "waiting for you to send it" until the issue is found.
- [x] **Back reopens a closed place** (S). Closing the sheet pushes a new history entry. Closing should go back instead.
- [x] **Location button hidden behind the tab bar** (S). Fix the `.maplibregl-ctrl-bottom-right` offset. Also merge it with "Blisko mnie", so there is one location control.
- [x] **Controls with no data behind them** (S). "Otwarte teraz" always gives 0 results (0 of 138 places have hours), "Bez glutenu" gives 0, "Wegańskie" gives 1, and "Sezon" claims a winter preference while no place has `seasons`. Hide each control until enough places support it.
- [x] **Filter panel stays open** when switching tabs (S).

## Phase 2: Cute look and the draw moment

- [x] **Design tokens** (M). Rounded self-hosted font with Polish characters (e.g. Nunito), a spacing scale, larger radii, one shadow style, shared motion timings.
- [x] **Pastel category colours** (S). Pale tint + dark text instead of white on a saturated colour. White text currently fails 4.5:1 on 7 of 14 categories (worst: Kuchnia świata, 2.27:1). Red text on the dark theme also fails (3.4–3.7:1) and needs a lighter red.
- [x] **Mascot** (M). A small blushing die, as inline SVG, with a few moods: idle, rolling, happy, sleepy (empty list), confused (offline). Use it for loading, empty and error states and for the app icon.
- [x] **One icon set** for navigation and actions (S). Keep emoji for categories only, where they add charm.
- [x] **"Losuj" becomes the home screen** (S). It is the point of the app; the map is a tool.
- [x] **Calmer draw screen** (M). Drop the search bar. Show the mascot, the button and three questions: what / how much / how far. Everything else goes into "Więcej". The date combo becomes a visible "Jedzenie / Atrakcja / Randka" switch.
- [x] **Full-screen reveal** (M). The die rolls, lands and opens into the place card, with a light vibration and a little confetti. Actions: "Idziemy!", "Losuj dalej", "Nie dziś". Tapping skips the animation.
- [x] **Smooth motion** (M). Sheet follows the finger and respects flick speed, card-to-sheet transition, pressed states on every control, cross-fade between tabs. Honour `prefers-reduced-motion`.

## Phase 3: Places that are nice to read and easy to update

- [x] **Place sheet: view first, edit second** (M). It has 28 controls today, two star rows, and sits open in edit mode. Show name, description, price, distance, "Prowadź" and "Byliśmy!". Move editing and delete behind a pencil button.
- [x] **Save instantly, send later** (L). Hearts, visits, ratings and notes save on the phone at once. A small "3 zmiany do wysłania" pill sends them as one GitHub issue (the change format already accepts several ops). There are 0 visits and 0 ratings in the data today, and a GitHub form per tap is a likely reason.
- [x] **One rating** (S). Keep the per-person rating, drop the separate `rating` stars, and ask for a name in place on first use.
- [x] **"Byliśmy!" moment** (S). One tap marks the visit, then asks for a quick reaction (😍 / 🙂 / 😕).
- [x] **Filter bottom sheet** (M). The panel has 87 chips over three screens. Show categories, price and distance first, with a live "Pokaż 24 miejsca" button; tags become searchable.
- [x] **Add in three steps** (M). Paste a link or search → confirm the spot on the map → choose a category. The rest is optional. Do not preselect "Azjatyckie".
- [x] **Settings tidy-up** (S). Move the category editor to its own page and Statystyki out of Settings.

## Phase 4: Made for two

- [x] **Swipe to decide** (L). Draw five places, pass the phone, each person swipes, the app reveals a match. Works on one phone, so it needs no backend.
- [x] **Send an invitation** (S). Share the result through the Android share menu as text + a place link ("Dziś idziemy: … 💕"). The image card is still to come (Phase 5).
- [x] **Memories** (M). Turn Statystyki into a stamp book: a stamp per visit, district badges, "rok temu byliśmy w…".
- [x] **Gentle nudges in the draw** (S). "Dawno nie byliśmy", "coś nowego", "blisko domu" as one-tap moods.

## Phase 5: Richer data and polish

- [x] **Invitation as an image card** (S/M). "Zaproś" shares a 1080×1350 picture drawn on a canvas plus the text; text only where files cannot be shared.
- [x] **Better descriptions** (M). Nearly all places now say what to order or do. Still generic: PURI Piaseczno, Villa Mamma and the places that look closed.
- [ ] **Opening hours** (M). "Otwarte teraz" is back; unknown hours stay and are marked. 49 places have hours. The other places need a second pass outside a holiday week (Google showed Christmas hours; Overpass was overloaded).
- [x] **Polish tag names** (S). Labels in `i18n.ts`, English ids in the data.
- [x] **Seasons, settings and missing prices** (M). 33 places still have no price, because Google shows none (mostly activities). 4 summer places are drawn less often in winter. Kumo's name and address updated; Indigo's dead link removed.
- [x] **Map that starts useful** (S). Opens on central Warsaw or the known location; pastel clusters.
- [ ] **Photo per place** (L). `photo` is supported (Wikimedia link + credit); 3 places have one. Few restaurants have a free photo.
- [ ] **Offline map** (L). A Warsaw PMTiles extract served from Pages. Not started: it adds a large file to the public repo and needs a second map style.
- [x] **Accessibility pass** (S). 44 px targets, visible keyboard focus, focus kept inside the sheet, Escape closes the top layer, `lang` follows the chosen language.
- [ ] **Closed places** (S). Six places that Google marks as permanently closed were deleted. Still to decide: Symbioza (closed at its old address, may have moved to BioBazar) and Indigo (gone from Google Maps).
- [ ] **Real Android check** (S). Install, share target, shake, vibration, offline, and the full issue → Action → deploy path.

## How we know it works

- Open to drawn place in 2 taps and under 5 seconds.
- A visit or reaction takes 1–2 taps and never leaves the app.
- No visible control leads to a guaranteed empty result.
- Text contrast is at least 4.5:1 in both themes.

## Already done

MVP (map, list, random pick, add flow); GitHub write-back through issues + Action; Android share target; clustering; Polish and English; imports of the "jedzenie" and "atrakcje" lists (138 places) and the list sync script; category and price chips; shared and saved modes; date combo with category `kind`; categories editor; weather-aware pick; opening-hours parser and filter; per-person ratings; district overlay; shake to pick; stats; seasonal weighting; dietary chips; draw history.
