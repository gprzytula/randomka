<p align="center">
  <img src="docs/banner.svg" alt="randomka: two smiling dice in front of the Warsaw skyline. Gdzie dziś?" width="800">
</p>

<p align="center">
  <b>Can't decide where to go tonight? Let a blushing little die pick for you.</b><br>
  Our favourite Warsaw spots in a small, soft app for your phone. No account, no ads.
</p>

<p align="center">
  <a href="https://gprzytula.github.io/randomka/"><b>🎲 Open the app</b></a>
  &nbsp;·&nbsp;
  <a href="#-install-it-on-your-phone">📱 Install it</a>
  &nbsp;·&nbsp;
  <a href="#-add-a-place">💌 Add a place</a>
</p>

<p align="center">
  <img src="docs/mascot/idle.svg" alt="" width="64" height="64">
  <img src="docs/mascot/rolling.svg" alt="" width="64" height="64">
  <img src="docs/mascot/happy.svg" alt="" width="64" height="64">
  <img src="docs/mascot/confused.svg" alt="" width="64" height="64">
  <img src="docs/mascot/sleepy.svg" alt="" width="64" height="64">
</p>

<p align="center"><sub><b>random</b> + <b>-ka</b> = <i>randomka</i>, which sounds a lot like <i>randka</i>, Polish for a date 💕</sub></p>

---

## 👀 A peek inside

<table align="center">
  <tr>
    <td align="center"><img src="docs/screenshots/home.png" alt="Home screen with the die mascot, a few questions and the big draw button" width="240"></td>
    <td align="center"><img src="docs/screenshots/draw.png" alt="A drawn place on a full-screen card" width="240"></td>
    <td align="center"><img src="docs/screenshots/duel.png" alt="Swiping a place card in the two-person mode" width="240"></td>
  </tr>
  <tr>
    <td align="center"><b>Gdzie dziś?</b><br>food, activity or a whole date</td>
    <td align="center"><b>Ta-da!</b><br>the die rolls and picks a place</td>
    <td align="center"><b>We dwoje</b><br>you both swipe, it finds the match</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/map.png" alt="Map of Warsaw with emoji pins and pastel clusters" width="240"></td>
    <td align="center"><img src="docs/screenshots/memories.png" alt="Memories screen with a stamp for every visit" width="240"></td>
    <td align="center"><img src="docs/screenshots/dark.png" alt="The app in dark mode" width="240"></td>
  </tr>
  <tr>
    <td align="center"><b>Map</b><br>every place is an emoji pin</td>
    <td align="center"><b>Memories</b><br>a stamp for every visit</td>
    <td align="center"><b>Night mode</b><br>for late cravings</td>
  </tr>
</table>

<p align="center"><sub>The app speaks Polish, or English if you switch it in the settings. The visits in the Memories picture are made up.</sub></p>

## 🎲 What the die can do

### <img src="docs/mascot/rolling.svg" alt="" width="32" height="32"> Pick for you

| | |
|---|---|
| 🍜 **Food, activity or date** | A date is a place to eat plus something to do within 1.5 km, with an optional third stop: dessert or a bar. |
| 💸 **Three small questions** | What, how much and how far. Or skip them all and just roll. |
| ✨ **Moods** | "It's been a while", "something new" or "close to home". |
| ☔ **Weather and season** | When it rains, it picks places indoors. |
| 🙈 **Not today** | Hides a place until tomorrow and rolls again. |
| 📳 **Shake to roll** | Shake the phone like a real die (turn it on in the settings). |

### <img src="docs/mascot/happy.svg" alt="" width="32" height="32"> Get you two out of the house

| | |
|---|---|
| 💞 **We dwoje** | Five places, one phone, two people. Swipe in turns and see what you both like. |
| 💌 **Invitation** | Send the plan as a cute picture card with a Google Maps link. |
| 🧭 **Take me there** | Drive, walk or take public transport, with one tap. |
| 😍 **We've been there!** | Mark the visit and leave a quick reaction. |
| 📮 **Memories** | A stamp per visit, badges for Warsaw's districts, and "a year ago we were at…". |

### <img src="docs/mascot/idle.svg" alt="" width="32" height="32"> Keep your places tidy

| | |
|---|---|
| 🗺️ **Map** | All places as emoji pins, with what's near you. |
| 🔍 **List and filters** | One-tap quick filters (food, activities, open now, cheap, up to 2 km), plus category, price, distance, tags, district and "open now". |
| ⭐ **Your own stars** | Each person rates a place separately. |
| 🌙 **Cozy settings** | Polish or English. Light or dark follows your phone. |

## 📱 Install it on your phone

On Android, in Chrome:

1. Open **https://gprzytula.github.io/randomka/**.
2. Tap the **⋮** menu, then **Add to Home screen** or **Install app**.
3. Open randomka from your home screen and roll! 🎲

Updates arrive by themselves.

## 💌 Add a place

**From Google Maps:** open a place, tap **Share** and choose **randomka**. Check the spot, pick a category and save.

**In the app:** tap **Dodaj** and paste a Maps link or type a name.

New places, visits and ratings are saved on your phone first. To share them with everyone:

1. Tap the "… do wysłania" (to send) pill, then **Wyślij na GitHub**.
2. On the GitHub page that opens, press **Submit new issue**. You need an approved GitHub account for this.

A small robot checks the changes and updates the app in about a minute. It only takes changes from approved accounts and ignores everyone else. It accepts new places and new ratings, up to 20 at a time. Other changes, such as visits, edits and changing a saved rating, need the owner's approval unless you are a collaborator.

> [!NOTE]
> The list is public, and so is everything you send to it. Your home point never leaves your phone.

## 🔧 Under the lid

<img align="right" src="docs/mascot/sleepy.svg" alt="" width="96" height="96">

A static [Preact](https://preactjs.com) app on GitHub Pages, with maps from [MapLibre](https://maplibre.org) and [OpenFreeMap](https://openfreemap.org). There is no server, no database and no API key. All places live in one file, [`places.json`](public/data/places.json).

```sh
npm ci           # install the packages
npm run dev      # start it on http://localhost:5173
npm run build    # type-check and build into dist/
npm test         # run the unit tests (Vitest)
```

You need [Node.js](https://nodejs.org) 22.18 or newer, an even (LTS) version. Read more in:

- [DESIGN.md](DESIGN.md): how it all works
- [ROADMAP.md](ROADMAP.md): what is next
- [Syncing a Google Maps list](docs/MAPS-LIST-SYNC.md): add many places at once

<p align="center"><sub>Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors</sub></p>

<p align="center">
  <img src="docs/mascot/happy.svg" alt="" width="64" height="64">
</p>

<p align="center"><sub>Miłej randki! · Have a lovely date ♡</sub></p>
