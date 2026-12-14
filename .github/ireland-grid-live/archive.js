// Past days: one file per Irish calendar day (Europe/Dublin), with hourly averages and the
// day's totals. tools/archive-day.mjs fetches the readings and writes the files; the
// page reads them from history/ next to itself. Pure functions here, so tests can feed them.
//
// Day file:  { date, tz, hours: [{ t, demand, imports, gen: { fuel: MW } | null }], coverage, totals }
//   t        start of the hour (UTC ISO). A day has 23, 24 or 25 hours (clock changes).
//   demand   average MW over the hour (EirGrid, from the Worker's 5-minute record)
//   imports  average net MW over the links to Britain, positive = into Ireland (Elexon)
//   gen      average MW by fuel (ENTSO-E); null when that hour isn't fully reported
// Index file (index.json): { days: [{ date, hours, coverage, totals }] }, newest last.

export const TZ = 'Europe/Dublin';
const HOUR = 3600000;
const iso = (t) => new Date(t).toISOString();

// Dublin's offset from UTC at an instant, in minutes (0 in winter, 60 in summer).
function offsetMin(t) {
  const name = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, timeZoneName: 'shortOffset' })
    .formatToParts(new Date(t)).find((p) => p.type === 'timeZoneName').value; // "GMT" or "GMT+1"
  const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(name);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
}

// Local midnight of a YYYY-MM-DD date, as a UTC timestamp. Ireland changes clocks at
// 01:00 UTC, so the offset at 00:00 UTC is the one in force at local midnight.
function midnight(y, m, d) {
  const u = Date.UTC(y, m - 1, d);
  return u - offsetMin(u) * 60000;
}

export function dayBounds(date) {
  const [y, m, d] = date.split('-').map(Number);
  return { start: midnight(y, m, d), end: midnight(y, m, d + 1) };
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Today's date in Ireland, YYYY-MM-DD.
export const dublinDate = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(t));

// Average the readings that fall in each hour: [MW | null] per hour.
function hourly(points, start, n) {
  const acc = Array.from({ length: n }, () => [0, 0]);
  for (const [t, v] of points || []) {
    if (v == null || !Number.isFinite(v)) continue;
    const i = Math.floor((Date.parse(t) - start) / HOUR);
    if (i < 0 || i >= n) continue;
    acc[i][0] += v; acc[i][1] += 1;
  }
  return acc.map(([s, c]) => (c ? Math.round(s / c) : null));
}

const sum = (xs) => xs.reduce((a, v) => a + (v ?? 0), 0);

// gen: { fuel: [[iso, MW]] }, demand and imports: [[iso, MW]].
export function summariseDay({ date, gen = {}, demand = [], imports = [] }) {
  const { start, end } = dayBounds(date);
  const n = Math.round((end - start) / HOUR);
  const genH = Object.fromEntries(Object.entries(gen).map(([f, pts]) => [f, hourly(pts, start, n)]));
  // ENTSO-E reports some small fuels only now and then. A fuel that shows up in at least
  // half the hours must be there for an hour to count; the others count as 0 when absent.
  const fuels = Object.keys(genH).filter((f) => genH[f].some((v) => v != null));
  const regular = fuels.filter((f) => genH[f].filter((v) => v != null).length * 2 >= n);
  const demandH = hourly(demand, start, n), importsH = hourly(imports, start, n);

  const hours = Array.from({ length: n }, (_, i) => {
    const ok = regular.length && regular.every((f) => genH[f][i] != null);
    return {
      t: iso(start + i * HOUR),
      demand: demandH[i],
      imports: importsH[i],
      gen: ok ? Object.fromEntries(fuels.map((f) => [f, genH[f][i] ?? 0])) : null,
    };
  });

  const withGen = hours.filter((h) => h.gen);
  const coverage = {
    gen: withGen.length,
    demand: demandH.filter((v) => v != null).length,
    imports: importsH.filter((v) => v != null).length,
  };
  // Hourly MW averages summed over hours = MWh.
  const genMWh = Object.fromEntries(fuels.map((f) => [f, Math.round(sum(withGen.map((h) => h.gen[f])))]));
  let peak = null;
  for (const h of hours) if (h.demand != null && (!peak || h.demand > peak.mw)) peak = { t: h.t, mw: h.demand };
  // Wind's share of everything the island had to use (made here plus imported), over the
  // hours where both are known.
  const both = withGen.filter((h) => h.imports != null);
  const supply = sum(both.map((h) => sum(Object.values(h.gen)) + Math.max(0, h.imports)));
  const windPct = supply ? Math.round((100 * sum(both.map((h) => h.gen.wind ?? 0))) / supply) : null;

  return {
    date, tz: TZ, hours, coverage,
    totals: {
      genMWh,
      importsMWh: Math.round(sum(importsH)),
      demandMWh: Math.round(sum(demandH)),
      peakDemand: peak,
      windPct,
    },
  };
}

// A day is complete when every hour has the fuel mix and nearly every hour has demand and imports.
export function isComplete(day) {
  const n = day.hours.length, c = day.coverage;
  return c.gen === n && c.demand >= n - 1 && c.imports >= n - 1;
}

// A rebuilt day replaces a saved one only if it knows more.
export const score = (day) => day.coverage.gen + day.coverage.demand + day.coverage.imports;

export function indexEntry(day) {
  return { date: day.date, hours: day.hours.length, coverage: day.coverage, totals: day.totals };
}
