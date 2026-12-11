# Weather Map Game · Hava Haritası Oyunu

Learn to read a surface pressure chart by playing: isobars, highs and lows, wind, fronts, station plots,
cloud base and the life of a mid-latitude low. Pick a role — **Pilot**, **Mariner** or **Curious** — and the
game uses that role's units (kt/ft, kt/Beaufort, km/h). Turkish and English.

Play: https://mrhakan.github.io/weather-map-game/

Educational game, not a flight or voyage briefing. The weather model is simplified.

## Chapters

| # | Chapter | Learn | Play |
|---|---|---|---|
| 1 | Pressure lab | Drag an L and an H; isobars, wind and a 3D "pressure surface" update live | Draw the surface wind at a point (10° over sea, 10–45° over land) |
| 2 | Front detective | Tap fronts and station plots; cloud base by the FAA PHAK and MGM rules | Seven questions: front types, motion, pressure tendency, weather, warm sector |
| 3 | Life of a cyclone | Five stages of a frontal low on a slider | Put five shuffled charts in order |
| 4 | Role task | Briefing for the chosen role | **Pilot:** route and altitude through a cold front with Cb cells, VFR/IFR (SERA.5001), icing and a cross-section. **Mariner:** route and departure time across Biscay ahead of a moving gale (Beaufort, sea fog, squalls). **Curious:** 24-hour forecast for three Turkish towns |
| 5 | Today's chart | The real chart for now: isobars from Open-Meteo, METAR station plots, an "old data" warning after 2 h | Find the deepest low |
| – | Sandbox | Add and drag highs and lows, change depth and size, give a low its fronts, run time and read the weather at any point | No score |

## Run

```sh
npm ci
npm run dev           # http://localhost:5173/weather-map-game/
npm test              # unit tests: model, scenarios, i18n parity, no hard-coded UI text
npm run build         # typecheck + production build in dist/
npm run test:browser  # Playwright flow test against dist/ (BROWSER_EXECUTABLE_PATH=… to use a local Chrome)
```

The METAR proxy deploys with `cd worker && npx wrangler deploy` (Cloudflare account needed).

`scripts/build-land.ts` regenerates `src/map2d/land.json` (Natural Earth 50 m land, pre-projected).

## How it works

- **Stack:** Vite, React, TypeScript, three.js via @react-three/fiber and drei, zustand (settings in
  localStorage), i18next, d3-geo.
- **Map:** Lambert conformal conic (standard parallels 35° and 65° N) over the North Atlantic, Europe and
  Turkey, in kilometres.
- **Pressure model:** bell-shaped highs and lows added to 1013 hPa, plus a shallow trough along each front so
  the isobars kink there. Isobars every 4 hPa by marching squares.
- **Wind:** geostrophic wind from the pressure gradient, slowed and turned towards low pressure near the
  surface (about 10° over sea, 30° over land).
- **Cloud base:** FAA PHAK (spread ÷ 4.4 °F per 1000 ft, ≈ 2.5 °C) and MGM (spread × 1000 ft ÷ 3 °C). The role
  picks a default (pilots see both); Settings can override it.
- **Point weather:** a teaching model of a frontal wave (FAA-H-8083-28B ch. 11): the zone (ahead of the warm
  front, warm sector, cold front …) sets cloud layers, precipitation and visibility; Cu base from the spread.
- **Live data (chapter 5):** the browser asks Open-Meteo for 425 points (300 km grid) in one request and caches
  the answer for 30 minutes. METAR comes through `worker/`, a small Cloudflare Worker that only forwards
  aviationweather.gov (which has no CORS) with a 10-minute edge cache. No scheduled jobs and no data in the repo.
- **Text:** every string lives in `src/i18n/en.json` and `tr.json`; a unit test fails on literal text in JSX
  and on missing or mismatched keys.

## Sources

FAA Aviation Weather Handbook (FAA-H-8083-28B), FAA Pilot's Handbook of Aeronautical Knowledge ch. 12,
MGM *Havacılık Meteorolojisi* and glossary, MGM and Met Office Beaufort scales. Coastlines: Natural Earth.
EASA SERA.5001 (VMC minima). Live data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) and NOAA Aviation
Weather Center METAR. The in-game Sources page lists them with the sections used.

## Owner

MrHakan · MIT License
