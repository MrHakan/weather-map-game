# Weather Map Game · Hava Haritası Oyunu

Learn to read a surface pressure chart by working on one. You drag lows and highs, draw missing fronts from
station reports, time a passage behind a gale and find the gap between two thunderstorms. In Turkish and English.

**Play: https://mrhakan.github.io/weather-map-game/** (works offline after the first visit, and installs on a phone)

![The home chart: the isobars round one low are the menu](docs/home.webp)

> Educational game with a simplified weather model. Not a flight or voyage briefing.

## What is in it

| | |
|---|---|
| **Course** | Six short lessons: pressure, wind, station reports, fronts, the life of a low, weather round a low. Each rule is learnt by moving the weather yourself, then checked with questions. |
| **Practice** | Twelve skills, each with its own question generator. Every question comes with a chart made for it; a mixed round asks more of what you find hard. |
| **Missions** | *Passage*: when to sail and which way round the gale. *Flight*: a gap in the squall line and a level without ice. *Forecast*: tomorrow's weather in three towns. Every chart number is a new situation, and your score is compared with the best plan the game's own solver found. |
| **Chart of the day** | Five questions, one try each, the same for everyone. |
| **Live chart** | Real pressure (Open-Meteo) with the next 48 hours, and real METARs. Draw your own fronts on it. |
| **Sandbox** | Build a situation, let time run, share it as a link. |

Any chart can be bent to 3D: the sheet takes the shape of the pressure, so lows become bowls and highs become hills.

| | |
|---|---|
| ![Planning a passage round a gale](docs/voyage.webp) | ![Finding a front in the station reports](docs/draw.webp) |
| ![The chart bent to the shape of the pressure](docs/tilt.webp) | |

Pick **Pilot**, **Mariner** or **Curious** to get units you are used to (kt and ft, kt and Beaufort, km/h and m).

## Run

```sh
npm ci
npm run dev           # http://localhost:5173/weather-map-game/
npm test              # unit tests: model, generators, missions, course, texts
npm run build         # typecheck + production build in dist/
npm run test:browser  # browser flows against dist/ (BROWSER_EXECUTABLE_PATH=… for a local Chrome)
```

`npm run test:browser -- voyage flight` runs single flows. `npm run land` rebuilds the coastlines and
`npm run icons` the app icons. The METAR proxy deploys with `cd worker && npx wrangler deploy`.

## How it works

```text
src/sim/     the weather: pressure, isobars, wind, fronts, cyclone life, point weather (no DOM, unit-tested)
src/chart/   drawing: canvas chart, camera, wind streaks, pencil shading, the WebGL sheet
src/game/    questions, course, missions and their solvers, daily chart, sandbox, saved progress
src/pages/   one file per screen
src/ui/      panel, controls, units, routing
src/i18n/    every visible text, in en.json and tr.json
```

- **Stack:** Vite, React, TypeScript, zustand, d3-geo. The 3D sheet is plain WebGL 2.
- **Map:** Lambert conformal conic (standard parallels 35° and 65° N), in kilometres. Natural Earth 1:10m coast.
- **Pressure:** bell-shaped highs and lows round 1013 hPa, plus a shallow trough under each front, so the isobars
  kink there. Isobars every 4 hPa by marching squares.
- **Lows** live one continuous life from stationary front to dissipation. The five textbook stages are key frames.
- **Wind:** geostrophic wind from the pressure gradient, slowed and turned towards low pressure near the surface
  (about 10° over sea, 30° over land).
- **Point weather:** a teaching model of a frontal wave. The zone a point is in sets cloud, rain and visibility.
- **Everything is seeded:** the same number gives the same chart. Generators reject charts where the answer would be
  a matter of opinion, and the tests check the answers against the model.
- **Colour means something:** red for warm fronts, lows and danger, blue for cold fronts and highs, violet for
  occlusions, green for rain, yellow for fog. The interface itself is ink only.
- **Live data:** 425 points in one request, kept for 30 minutes in the browser. METARs come through `worker/`, a small
  Cloudflare Worker, because aviationweather.gov sends no CORS headers. Nothing is stored in the repo.

## Sources

FAA Aviation Weather Handbook (FAA-H-8083-28B), FAA Pilot's Handbook of Aeronautical Knowledge ch. 12, Bowditch
(*The American Practical Navigator*), MGM *Havacılık Meteorolojisi* and glossary, MGM and Met Office Beaufort scales,
EASA SERA.5001. Coastlines: Natural Earth. Live data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) and NOAA
Aviation Weather Center. The Legend in the game lists them with the sections used.

## Owner

MrHakan · MIT License
