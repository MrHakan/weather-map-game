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

Planned: role tasks (flight plan / passage plan / town forecast) and a "today's chart" chapter built from
Open-Meteo and METAR data collected by a GitHub Actions cron job (aviationweather.gov does not allow
browser CORS).

## Run

```sh
npm ci
npm run dev           # http://localhost:5173/weather-map-game/
npm test              # unit tests: model, scenarios, i18n parity, no hard-coded UI text
npm run build         # typecheck + production build in dist/
npm run test:browser  # Playwright flow test against dist/ (BROWSER_EXECUTABLE_PATH=… to use a local Chrome)
```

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
- **Text:** every string lives in `src/i18n/en.json` and `tr.json`; a unit test fails on literal text in JSX
  and on missing or mismatched keys.

## Sources

FAA Aviation Weather Handbook (FAA-H-8083-28B), FAA Pilot's Handbook of Aeronautical Knowledge ch. 12,
MGM *Havacılık Meteorolojisi* and glossary, MGM and Met Office Beaufort scales. Coastlines: Natural Earth.
The in-game Sources page lists them with the sections used.

## Owner

MrHakan · MIT License
