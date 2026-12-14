// ENTSO-E Transparency Platform: the official, documented European source.
// For the Irish single market (SEM: Ireland + Northern Ireland) it gives actual total
// load (A65) and actual generation per fuel type (A75), usually an hour or two behind.
// Needs a free security token: ENTSOE_TOKEN.
//
// Docs: https://transparency.entsoe.eu/content/static_content/Static%20content/web%20api/Guide.html

export const SEM = '10Y1001A1001A59C'; // Ireland SEM bidding zone

// Production types (psrType) grouped the way the page shows them.
export const FUELS = {
  B19: 'wind', B18: 'wind',          // wind onshore, offshore
  B16: 'solar',
  B04: 'gas', B03: 'gas',            // fossil gas, coal-derived gas
  B05: 'coal', B02: 'coal',          // hard coal, lignite
  B06: 'oil',
  B08: 'peat',                       // fossil peat
  B01: 'biomass', B17: 'biomass',    // biomass, waste
  B10: 'hydro', B11: 'hydro', B12: 'hydro', // pumped storage, run of river, reservoir
  B25: 'storage',                    // energy storage (batteries)
  B14: 'nuclear',
  B15: 'other', B20: 'other', B09: 'other', B13: 'other',
};

const ymdhm = (d) => d.toISOString().slice(0, 16).replace(/[-:T]/g, '');

export function buildUrl(base, token, params, from, to) {
  const q = new URLSearchParams({ securityToken: token, ...params, periodStart: ymdhm(from), periodEnd: ymdhm(to) });
  return `${base}?${q}`;
}

const DUR = { PT15M: 15, PT30M: 30, PT60M: 60, P1D: 1440 };

// Small, forgiving XML reading: ENTSO-E documents are flat and regular.
const all = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const one = (xml, tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1]?.trim() ?? null;

// Returns { error } for acknowledgement documents (no data, bad token), else
// { series: [{ psrType, inbound, points: [[iso, MW], ...] }] }.
// Handles curve type A03 (a point holds until the next listed position).
export function parseTimeSeries(xml) {
  if (/<Acknowledgement_MarketDocument/.test(xml)) {
    const text = one(xml, 'text') || 'no data';
    return { error: text, noData: /no matching data/i.test(text) };
  }
  const series = [];
  for (const ts of all(xml, 'TimeSeries')) {
    const psrType = one(ts, 'psrType');
    // In A75, consumption (e.g. pumped storage pumping) comes as inBiddingZone-less series with outBiddingZone set
    const inbound = !/<outBiddingZone_Domain\.mRID/.test(ts) || /<inBiddingZone_Domain\.mRID/.test(ts);
    const curveA03 = one(ts, 'curveType') === 'A03';
    const points = [];
    for (const period of all(ts, 'Period')) {
      const start = Date.parse(one(period, 'start'));
      const end = Date.parse(one(period, 'end'));
      const step = (DUR[one(period, 'resolution')] || 60) * 60000;
      const raw = all(period, 'Point').map((p) => [Number(one(p, 'position')), Number(one(p, 'quantity'))])
        .filter(([pos, q]) => Number.isFinite(pos) && Number.isFinite(q)).sort((a, b) => a[0] - b[0]);
      if (curveA03) {
        const n = Math.round((end - start) / step);
        for (let i = 0; i < raw.length; i++) {
          const until = i + 1 < raw.length ? raw[i + 1][0] : n + 1;
          for (let pos = raw[i][0]; pos < until; pos++) points.push([new Date(start + (pos - 1) * step).toISOString(), raw[i][1]]);
        }
      } else {
        for (const [pos, q] of raw) points.push([new Date(start + (pos - 1) * step).toISOString(), q]);
      }
    }
    series.push({ psrType, inbound, points });
  }
  return { series };
}

async function fetchDoc(fetchText, url) {
  const xml = await fetchText(url);
  const doc = parseTimeSeries(xml);
  if (doc.error && !doc.noData) throw new Error(`ENTSO-E: ${doc.error}`);
  return doc.series || [];
}

// Last ~26 h of load and generation by fuel for the SEM.
// fetchText(url) -> Promise<string> is injected so tests can feed sample documents.
export async function fetchSem({ base = 'https://web-api.tp.entsoe.eu/api', token, fetchText, now = new Date() }) {
  const to = new Date(Math.ceil(now.getTime() / 900000) * 900000);
  const from = new Date(to.getTime() - 26 * 3600000);

  const loadSeries = await fetchDoc(fetchText, buildUrl(base, token,
    { documentType: 'A65', processType: 'A16', outBiddingZone_Domain: SEM }, from, to));
  const load = (loadSeries[0]?.points || []).sort((a, b) => a[0].localeCompare(b[0]));
  const gen = await fetchGeneration({ base, token, fetchText, from, to });
  return { load, gen };
}

// Actual generation by fuel (A75) for the SEM between two instants: { fuel: [[iso, MW], ...] }.
export async function fetchGeneration({ base = 'https://web-api.tp.entsoe.eu/api', token, fetchText, from, to }) {
  const genSeries = await fetchDoc(fetchText, buildUrl(base, token,
    { documentType: 'A75', processType: 'A16', in_Domain: SEM }, from, to));
  const byFuel = {};
  for (const s of genSeries) {
    if (!s.inbound) continue; // skip consumption (pumping, charging)
    const fuel = FUELS[s.psrType] || 'other';
    const m = (byFuel[fuel] ||= new Map());
    for (const [t, v] of s.points) m.set(t, (m.get(t) || 0) + v);
  }
  return Object.fromEntries(Object.entries(byFuel).map(([k, m]) => [k, [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))]));
}

// The latest timestamp for which every regularly reported fuel has a value: a consistent mix.
// ENTSO-E sends some small fuels ("other") only now and then; waiting for those held the mix
// hours behind. A fuel in fewer than half the timestamps counts as 0 when it's missing
// (the same rule as the past-days archive, archive.js).
export function latestMix(gen) {
  const fuels = Object.keys(gen).filter((f) => gen[f].length);
  if (!fuels.length) return null;
  const sets = fuels.map((f) => new Map(gen[f]));
  const times = [...new Set(fuels.flatMap((f) => gen[f].map((p) => p[0])))].sort().reverse();
  const regular = sets.filter((m) => m.size * 2 >= times.length);
  for (const t of times) {
    if (regular.every((m) => m.has(t))) {
      const mix = Object.fromEntries(fuels.map((f, i) => [f, Math.round(sets[i].get(t) ?? 0)]));
      return { t, mix, total: Object.values(mix).reduce((a, b) => a + b, 0) };
    }
  }
  return null;
}
