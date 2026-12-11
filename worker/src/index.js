// METAR proxy for the weather map game (Chapter 5, "today's chart").
//
// aviationweather.gov does not send CORS headers, so the browser cannot read it directly.
// This worker fetches one fixed list of stations, trims the fields the game needs and keeps
// the answer in the edge cache for 10 minutes. No cron, no storage: it only runs when a
// player opens the chapter.
const STATIONS = [
  'LTFM', 'LTAC', 'LTBJ', 'LTAI', 'LTCG', 'LTCE', 'LTAJ', 'LGAV', 'LGTS', 'LBSF', 'LROP', 'LYBE', 'LHBP', 'LOWW', 'LKPR',
  'EPWA', 'EDDB', 'EDDF', 'EDDH', 'EDDM', 'EKCH', 'ESSA', 'ENGM', 'ENBR', 'ENTC', 'EFHK', 'EETN', 'EVRA', 'EYVI', 'EHAM',
  'EBBR', 'LFPG', 'LFBD', 'LFML', 'LFRB', 'LEMD', 'LEBL', 'LECO', 'LPPT', 'LPLA', 'GCLP', 'GMMN', 'DAAG', 'DTTA', 'LIRF',
  'LIMC', 'LICC', 'LMML', 'LCLK', 'LLBG', 'HECA', 'EGLL', 'EGPF', 'EGPB', 'EGNX', 'EIDW', 'EINN', 'BIKF', 'EKVG', 'UGTB',
  'UBBB', 'LDZA', 'LWSK', 'LUKK',
];
const SOURCE = `https://aviationweather.gov/api/data/metar?ids=${STATIONS.join(',')}&format=json`;
const UA = 'weather-map-game (github.com/MrHakan/weather-map-game)';
const TTL = 600;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function trim(m) {
  return {
    id: m.icaoId,
    name: m.name,
    lat: m.lat,
    lon: m.lon,
    time: m.obsTime,
    t: num(m.temp),
    td: num(m.dewp),
    wdir: num(m.wdir), // null when variable ("VRB")
    wspd: num(m.wspd),
    p: num(m.altim),
    raw: m.rawOb,
  };
}

async function fresh() {
  let res = await fetch(SOURCE, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  // the source sometimes answers 502 once; one retry is enough
  if (res.status >= 500) res = await fetch(SOURCE, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`aviationweather ${res.status}`);
  const list = await res.json();
  return list.filter((m) => m && m.icaoId && typeof m.lat === 'number').map(trim);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    if (url.pathname !== '/metar') {
      return new Response('weather-map-game METAR proxy: GET /metar', { status: 404, headers: CORS });
    }
    const cache = caches.default;
    const key = new Request(`${url.origin}/metar`);
    const hit = await cache.match(key);
    if (hit) return hit;
    try {
      const body = JSON.stringify({ fetched: new Date().toISOString(), source: 'NOAA Aviation Weather Center', stations: await fresh() });
      const res = new Response(body, {
        headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${TTL}` },
      });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) {
      return new Response(JSON.stringify({ error: String(e) }), { status: 502, headers: { ...CORS, 'Content-Type': 'application/json' } });
    }
  },
};
