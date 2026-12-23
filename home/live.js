// Live data for the home page: Wing Alert, Open-Meteo and Ireland Grid Live.
// Each source is optional: a missing one comes back as null and the page carries on without it.
(() => {
  const WING = 'https://daplein.github.io/wing-alert/days/';
  const GRID = 'https://ireland-grid-live.game-scores.workers.dev/api/live';
  const AT = 'latitude=52.8831&longitude=-6.0575&timezone=Europe%2FDublin'; // Brittas Bay
  const AIR = `https://api.open-meteo.com/v1/forecast?${AT}&forecast_days=1&wind_speed_unit=kn&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m&daily=sunrise,sunset`;
  const SEA = `https://marine-api.open-meteo.com/v1/marine?${AT}&forecast_days=1&current=wave_height`;

  const get = async (url, kind) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r[kind]();
  };
  const number = x => typeof x === 'number' && Number.isFinite(x);

  // Wing Alert's summary file for the day (its spec, FR-23.4).
  function readSummary(j) {
    const b = j.best;
    if (b === null) return { foilable: false };
    if (!b?.name || ![b.wind_min, b.wind_max, b.gust].every(number)) throw new Error('unexpected Wing Alert summary');
    return { foilable: true, spot: b.name, start: b.start, end: b.end, low: b.wind_min, high: b.wind_max, direction: b.direction, gust: b.gust };
  }
  // Without that file, the day page: its "Best spot" line, or "Nothing rideable".
  function readWing(html) {
    const best = new DOMParser().parseFromString(html, 'text/html').querySelector('.best');
    if (!best) return null;
    if (best.classList.contains('none')) return { foilable: false };
    const m = best.textContent.replace(/\s+/g, ' ').match(/(\d\d:\d\d)–(\d\d:\d\d) · (\d+)(?:–(\d+))? kn ([NESW]+), gusts (\d+)/), spot = best.querySelector('a')?.textContent.trim();
    if (!m || !spot) return null;
    const low = +m[3], high = +(m[4] ?? m[3]);
    return { foilable: true, spot, start: m[1], end: m[2], low, high, direction: m[5], gust: +m[6] };
  }
  const skyOf = code => code >= 95 ? 'storm' : [71, 73, 75, 77, 85, 86].includes(code) ? 'snow' : code >= 51 ? 'rain' : code >= 2 ? 'cloudy' : 'clear';
  function readAir(j) {
    const c = j.current, d = j.daily;
    if (![c?.temperature_2m, c?.weather_code, c?.wind_speed_10m, c?.wind_gusts_10m].every(number) || !d?.sunset?.[0]) return null;
    return { temp: Math.round(c.temperature_2m), sky: skyOf(c.weather_code), wind: Math.round(c.wind_speed_10m), gust: Math.round(c.wind_gusts_10m), sunrise: d.sunrise[0].slice(11), sunset: d.sunset[0].slice(11) };
  }
  const readSea = j => number(j.current?.wave_height) ? Math.round(j.current.wave_height * 10) / 10 : null;
  function readGrid(j) {
    const w = j.latest?.wind, d = j.latest?.demand;
    if (!number(w?.v) || !number(d?.v) || d.v <= 0 || w.stale || d.stale) return null;
    return { share: Math.round(w.v / d.v * 100), wind: w.v, demand: d.v, at: w.t };
  }

  const wing = date => get(`${WING}${date}.json`, 'json').then(readSummary)
    .catch(() => get(`${WING}${date}.html`, 'text').then(readWing));

  async function load(date) {
    const safe = p => p.catch(() => null);
    const [best, air, waves, grid] = await Promise.all([
      safe(wing(date)), safe(get(AIR, 'json').then(readAir)),
      safe(get(SEA, 'json').then(readSea)), safe(get(GRID, 'json').then(readGrid)),
    ]);
    return { date, wing: best, air, waves, grid };
  }
  globalThis.ColdSoupLive = { load, readSummary, readWing, readAir, readGrid };
})();
