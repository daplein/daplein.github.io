// Saves past days for the "Past days" view: one JSON file per Irish day plus index.json.
// Runs each morning as a GitHub Action in the site repo (tools/archive-workflow.yml, copied there
// by npm run publish-site); also by hand:
//   ENTSOE_TOKEN=... ARCHIVE_DIR=out node tools/archive-day.mjs [YYYY-MM-DD ...]
// With no dates it (re)builds the last 3 days that are missing or incomplete, never
// earlier than ARCHIVE_START: the archive starts there, with no backfill.
//
// Sources: ENTSO-E generation by fuel; Elexon (links to Britain, no key); demand from the
// Worker's own 5-minute EirGrid record, which only reaches back 7 days.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fetchGeneration } from '../entsoe.js';
import { summariseDay, dayBounds, addDays, dublinDate, isComplete, score, indexEntry } from '../archive.js';

const ARCHIVE_START = process.env.ARCHIVE_START || '2026-12-14';
const DIR = path.resolve(process.env.ARCHIVE_DIR || 'history');
const WORKER = (process.env.WORKER || 'https://ireland-grid-live.game-scores.workers.dev').replace(/\/$/, '');
const TOKEN = process.env.ENTSOE_TOKEN;

async function get(url, as = 'text') {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'ireland-grid-live archive' } });
      // ENTSO-E reports problems as XML with a non-2xx status: return the body so the parser can read it.
      if (!r.ok && !(as === 'text' && /xml/.test(r.headers.get('content-type') || ''))) throw new Error(`HTTP ${r.status}`);
      return as === 'json' ? await r.json() : await r.text();
    } catch (e) { last = e; await new Promise((res) => setTimeout(res, 2000 * (i + 1))); }
  }
  throw last;
}

const ELEXON_LINKS = { INTEW: 'EWIC', INTGRNL: 'Greenlink', INTIRL: 'Moyle' };

// Net flow over the three links, positive = into Ireland (Elexon's sign is from Britain's side).
async function fetchImports(start, end) {
  const z = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
  const url = `https://data.elexon.co.uk/bmrs/api/v1/datasets/FUELINST?publishDateTimeFrom=${z(start)}&publishDateTimeTo=${z(end + 600000)}` +
    Object.keys(ELEXON_LINKS).map((k) => `&fuelType=${k}`).join('') + '&format=json';
  const d = await get(url, 'json');
  const net = new Map();
  for (const r of d.data || []) if (ELEXON_LINKS[r.fuelType]) net.set(r.startTime, (net.get(r.startTime) || 0) - r.generation);
  return [...net.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

let workerHistory; // fetched once per run
async function fetchDemand(start, end) {
  workerHistory ??= await get(`${WORKER}/api/history`, 'json');
  return workerHistory.filter((h) => h.demand != null).map((h) => [h.t, h.demand])
    .filter(([t]) => Date.parse(t) >= start && Date.parse(t) < end);
}

async function buildDay(date) {
  const { start, end } = dayBounds(date);
  const notes = [];
  const attempt = async (name, fn, empty) => { try { return await fn(); } catch (e) { notes.push(`${name}: ${e.message}`); return empty; } };
  const gen = TOKEN
    ? await attempt('ENTSO-E', () => fetchGeneration({ token: TOKEN, fetchText: (u) => get(u), from: new Date(start), to: new Date(end) }), {})
    : (notes.push('ENTSO-E: no ENTSOE_TOKEN'), {});
  const imports = await attempt('Elexon', () => fetchImports(start, end), []);
  const demand = await attempt('Worker history', () => fetchDemand(start, end), []);
  return { day: summariseDay({ date, gen, demand, imports }), notes };
}

const readJSON = async (f) => { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return null; } };

async function main() {
  await fs.mkdir(DIR, { recursive: true });
  const yesterday = addDays(dublinDate(), -1);
  let dates = process.argv.slice(2);
  if (!dates.length) {
    for (let d = addDays(yesterday, -2); d <= yesterday; d = addDays(d, 1)) if (d >= ARCHIVE_START) dates.push(d);
  }
  for (const date of dates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`not a date: ${date}`);
    const file = path.join(DIR, `${date}.json`);
    const saved = await readJSON(file);
    if (saved && isComplete(saved) && !process.argv.slice(2).length) { console.log(`${date}: complete, kept`); continue; }
    const { day, notes } = await buildDay(date);
    const c = day.coverage, n = day.hours.length;
    const what = `fuel mix ${c.gen}/${n} h, demand ${c.demand}/${n} h, imports ${c.imports}/${n} h${notes.length ? ` (${notes.join('; ')})` : ''}`;
    if (saved && score(saved) >= score(day)) { console.log(`${date}: kept the saved copy; a rebuild had ${what}`); continue; }
    if (!score(day)) { console.log(`${date}: nothing to save (${what})`); continue; }
    await fs.writeFile(file, JSON.stringify(day) + '\n');
    console.log(`${date}: saved, ${what}`);
  }
  // Rebuild the index from every day file.
  const files = (await fs.readdir(DIR)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  const days = [];
  for (const f of files) { const d = await readJSON(path.join(DIR, f)); if (d) days.push(indexEntry(d)); }
  await fs.writeFile(path.join(DIR, 'index.json'), JSON.stringify({ updated: new Date().toISOString(), days }) + '\n');
  console.log(`index: ${days.length} day(s)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
