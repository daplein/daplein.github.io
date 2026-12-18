/* Ireland Grid Live: front end. Fetches /api/live every minute and draws everything.
   The data comes from the same server locally (node server.js), and from the Cloudflare
   Worker on the published site; ?api=http://localhost:8787 points at another one.
   The map is our own SVG (outline from Natural Earth, farms from OpenStreetMap):
   no tiles, no map library, so it loads instantly and looks the same on a video stream. */
import { WIDTH, HEIGHT, project } from './projection.js';

(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('en-IE', { maximumFractionDigits: d, minimumFractionDigits: d }));
  const tz = 'Europe/Dublin';
  const WORKER = 'https://ireland-grid-live.game-scores.workers.dev';
  const API = (new URLSearchParams(location.search).get('api') ?? (location.hostname.endsWith('github.io') ? WORKER : '')).replace(/\/$/, '');
  const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }) : '—');
  const agoOf = (iso) => {
    if (!iso) return 'never';
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
  };
  const P = (lat, lon) => project(lon, lat).map((v) => v.toFixed(1)).join(',');
  const xy = (lat, lon) => project(lon, lat).map((v) => v.toFixed(1));

  // ------------------------------------------------------------------ map (SVG)

  const svg = $('#map');
  const g = (id) => svg.querySelector(`#${id}`);
  const layerOn = (kind) => !g({ solar: 'solar', planned: 'planned', plant: 'plants', stab: 'stabilisers', dc: 'datacentres', dcArea: 'datacentres' }[kind] || 'farms').classList.contains('hidden');
  const tip = $('#mapTip');

  // Approximate cable routes: converter station -> landfall -> landfall -> converter station.
  const LINKS = {
    EWIC: { name: 'East–West', to: 'Wales', path: [[53.52, -6.45], [53.53, -6.08], [53.42, -4.6], [53.33, -3.43], [53.22, -3.05]] },
    Greenlink: { name: 'Greenlink', to: 'Wales', path: [[52.27, -6.98], [52.18, -6.83], [51.85, -5.9], [51.65, -5.06], [51.68, -4.99]] },
    Moyle: { name: 'Moyle', to: 'Scotland', path: [[54.82, -5.73], [54.85, -5.68], [55.0, -5.2], [55.07, -4.98]] },
  };
  // Being built: Knockraha (Co. Cork) to Brittany. Runs off the bottom of the map.
  const CELTIC = [[51.95, -8.3], [51.93, -7.84], [51.6, -7.6], [51.2, -7.2]];
  // Offshore wind farms with consent or seabed rights, none built yet. Locations approximate.
  const PLANNED_OFFSHORE = [
    // project websites checked 13 Dec 2026; none found for Dublin Array or Arklow Bank phase 2
    { name: 'Oriel', mw: 375, lat: 53.92, lon: -6.08, links: { website: 'https://www.orielwindfarm.ie/' } },
    { name: 'North Irish Sea Array', mw: 500, lat: 53.66, lon: -5.97, links: { website: 'https://www.northirishseaarray.ie/' } },
    { name: 'Dublin Array', mw: 824, lat: 53.22, lon: -5.9 },
    { name: 'Codling Wind Park', mw: 1300, lat: 53.07, lon: -5.78, links: { website: 'https://codlingwindpark.ie/' } },
    { name: 'Arklow Bank phase 2', mw: 800, lat: 52.66, lon: -5.9 },
  ];

  // Power stations: a round badge in the fuel's colour with a white pictogram, sized by capacity.
  const PLANT_FUEL = {
    gas: ['Gas', '#ef8a5a'], coal: ['Coal', '#8d7b6b'], oil: ['Oil', '#b56576'], peat: ['Peat', '#a0785a'],
    biomass: ['Biomass', '#7cb342'], waste: ['Waste to energy', '#9575cd'], hydro: ['Hydro', '#29a3d6'],
    pumped: ['Pumped storage', '#1e6fb8'], storage: ['Batteries', '#ab47bc'], nuclear: ['Nuclear', '#f06292'], other: ['Other', '#78909c'],
  };
  // pictograms in a 10-unit box around (0,0): [path, 'fill' | 'stroke']
  const WAVE = (y) => `M-4,${y}q1,-1.3 2,0t2,0t2,0t2,0`;
  const FACTORY = ['M-4,3.6V-0.6L-1.6,0.9V-0.6L0.8,0.9V-4H3V3.6Z', 'fill'];
  const GLYPH = {
    gas: [['M0,-4.3C1.6,-2.5 3.2,-0.8 3.2,1.3A3.2,3.2 0 0 1 -3.2,1.3C-3.2,-0.4 -2,-1.6 -1.3,-2.7C-1,-1.4 -0.4,-0.8 0.4,-0.6C0.9,-1.8 0.6,-3.1 0,-4.3Z', 'fill']],
    oil: [['M0,-4.3C1.8,-1.8 3,-0.2 3,1.3A3,3 0 0 1 -3,1.3C-3,-0.2 -1.8,-1.8 0,-4.3Z', 'fill']],
    coal: [FACTORY], peat: [FACTORY],
    biomass: [['M-3.2,3.4C-3.7,-1.6 0,-3.9 3.9,-3.9C3.9,0.4 1.4,3.5 -3.2,3.4Z', 'fill'], ['M-3.2,3.4L1.2,-1', 'vein']],
    waste: [['M-2.7,-2L-2.1,3.6H2.1L2.7,-2M-3.8,-2.3H3.8M-1.2,-3.8H1.2M-0.9,-0.4V2M0.9,-0.4V2', 'stroke']],
    hydro: [[`${WAVE(-1.4)}${WAVE(1.8)}`, 'stroke']],
    pumped: [['M0,-4.2V1.2M-1.9,-2.3L0,-4.2L1.9,-2.3', 'stroke'], [WAVE(3), 'stroke']],
    storage: [['M-3.8,-2.3H2.8V2.3H-3.8ZM2.8,-0.9H3.9V0.9H2.8', 'stroke'], ['M-0.1,-1.8L-1.7,0.3H-0.4L-0.8,1.9L0.9,-0.4H-0.4Z', 'fill']],
    nuclear: [['M0,0m-1.4,0a1.4,1.4 0 1 0 2.8,0a1.4,1.4 0 1 0 -2.8,0', 'fill']],
    other: [['M0,0m-1.6,0a1.6,1.6 0 1 0 3.2,0a1.6,1.6 0 1 0 -3.2,0', 'stroke']],
  };
  const badgeR = (mw) => 3.4 + Math.sqrt(mw || 4) * 0.22;
  function plantSVG(p, i) {
    const R = badgeR(p.mw), k = (R / 6.6).toFixed(3);
    const [, colour] = PLANT_FUEL[p.fuel] || PLANT_FUEL.other;
    const glyph = (GLYPH[p.fuel] || GLYPH.other).map(([d, mode]) => `<path class="g-${mode}" d="${d}"/>`).join('');
    return `<g class="plant f-${p.fuel}${p.status === 'closed' ? ' closed' : ''}" data-i="${i}" transform="translate(${xy(p.lat, p.lon).join(',')})">
      <line class="leader" x1="0" y1="0" x2="0" y2="0"/>
      <g class="off"><g class="sz"><circle class="badge" r="${R.toFixed(2)}" style="--c:${colour}"/><g class="glyph" transform="scale(${k})">${glyph}</g></g></g></g>`;
  }

  // Grid stabilisers (synchronous condensers): a flywheel, sized by the inertia it gives the grid.
  // In service: it turns at a steady pace, because the real machines spin in step with the grid's 50 Hz all the time.
  // Being built or contracted: dashed and still.
  const STAB_STATUS = { service: 'In service', building: 'Being built', contracted: 'Contracted' };
  const stabR = (mws) => 3.6 + Math.sqrt(mws || 2000) * 0.09;
  function stabSVG(s, i) {
    const R = stabR(s.mws), hub = R * 0.28;
    const spokes = [0, 120, 240].map((a) => `<line x1="0" y1="${(-hub).toFixed(2)}" x2="0" y2="${(-R * 0.78).toFixed(2)}" transform="rotate(${a})"/>`).join('');
    return `<g class="stab${s.status === 'service' ? '' : ' planned'}" data-i="${i}" transform="translate(${xy(s.lat, s.lon).join(',')})">
      <line class="leader" x1="0" y1="0" x2="0" y2="0"/>
      <g class="off"><g class="sz"><circle class="disc" r="${R.toFixed(2)}"/><g class="wheel">
        <circle class="rim" r="${(R * 0.78).toFixed(2)}"/>${spokes}<circle class="hub" r="${hub.toFixed(2)}"/>
      </g></g></g></g>`;
  }

  // Data centres: a square badge with server-rack lines, sized by building footprint (OSM has no power
  // figures for them). Being built: dashed.
  let dcUsage = null; // CSO total for the Republic's data centres, from datacentres.json
  const dcR = (m2) => 3 + Math.sqrt(m2 || 1000) * 0.012;
  function dcSVG(d, i) {
    const R = dcR(d.m2), k = R / 6;
    const rack = [-2.2, 0, 2.2].map((y) => `M-3,${y}H1.6M2.6,${y}h0.4`).join('');
    return `<g class="dc${d.building === 'construction' ? ' planned' : ''}" data-i="${i}" transform="translate(${xy(d.lat, d.lon).join(',')})">
      <line class="leader" x1="0" y1="0" x2="0" y2="0"/>
      <g class="off"><g class="sz"><rect class="box" x="${(-R).toFixed(2)}" y="${(-R).toFixed(2)}" width="${(2 * R).toFixed(2)}" height="${(2 * R).toFixed(2)}" rx="${(R * 0.25).toFixed(2)}"/>
        <path class="glyph rack" d="${rack}" transform="scale(${k.toFixed(3)})"/></g></g></g>`;
  }

  // Zoomed out, the data centres in a named area (datacentres.json areas) show as one numbered badge,
  // sized by how many sites it holds. Three steps: right out, Dublin is one badge (a level-0 area);
  // from DC_AREAS_AT its four areas show; from DC_SPLIT_AT each site shows on its own.
  // Data centres are never nudged apart, so they stay put as you zoom.
  const DC_AREAS_AT = 3.5, DC_SPLIT_AT = 9;
  function dcAreaSVG(a, i) {
    const R = 4.2 + Math.sqrt(a.sites) * 1.3, fs = R * (a.sites > 9 ? 0.95 : 1.1);
    return `<g class="dc dcArea" data-a="${i}" transform="translate(${xy(a.lat, a.lon).join(',')})">
      <g class="sz"><rect class="box" x="${(-R).toFixed(2)}" y="${(-R).toFixed(2)}" width="${(2 * R).toFixed(2)}" height="${(2 * R).toFixed(2)}" rx="${(R * 0.25).toFixed(2)}"/>
        <text class="count" y="${(fs * 0.36).toFixed(2)}" font-size="${fs.toFixed(2)}">${a.sites}</text></g></g>`;
  }
  let dcSplit = null;
  function updateDcZoom(z) {
    const step = z < DC_AREAS_AT ? 0 : z < DC_SPLIT_AT ? 1 : 2;
    if (step === dcSplit) return;
    let any = false;
    for (const h of hoverables) {
      if (h.kind === 'dcArea') {
        any = true;
        h.off = h.f.level === 0 ? step !== 0 : h.f.parent != null ? step !== 1 : step === 2;
      } else if (h.kind === 'dc' && h.f.area != null) h.off = step !== 2;
      else continue;
      h.el.style.display = h.off ? 'none' : '';
    }
    if (!any) return; // map data not loaded yet
    dcSplit = step;
    if (pinned?.off || current?.off) close();
  }

  // Stations and stabilisers that overlap on screen are nudged apart (bigger ones move less), with a thin
  // line back to where each really is. Runs on every zoom or pan; ~80 badges, cheap.
  const BADGE_R = { plant: (f) => badgeR(f.mw), stab: (f) => stabR(f.mws) };
  function spreadPlants() {
    const items = hoverables.filter((h) => BADGE_R[h.kind] && layerOn(h.kind));
    if (!items.length) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const ppu = rect.width / view.w; // screen px per map unit
    const s = parseFloat(svg.style.getPropertyValue('--s')) || 1;
    const pts = items.map((h) => ({ h, x: (h.p[0] - view.x) * ppu, y: (h.p[1] - view.y) * ppu, ox: 0, oy: 0, r: BADGE_R[h.kind](h.f) * s * ppu + 1.5 }));
    const vis = pts.filter((q) => q.x > -60 && q.y > -60 && q.x < rect.width + 60 && q.y < rect.height + 60);
    for (let it = 0; it < 60; it++) {
      let moved = false;
      for (let i = 0; i < vis.length; i++) {
        for (let j = i + 1; j < vis.length; j++) {
          const a = vis[i], b = vis[j];
          let dx = b.x + b.ox - a.x - a.ox, dy = b.y + b.oy - a.y - a.oy, d = Math.hypot(dx, dy);
          const min = a.r + b.r;
          if (d >= min) continue;
          if (d < 0.01) { const ang = (i + j) * 2.39996; dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
          const push = (min - d) * 0.6, ux = dx / d, uy = dy / d, wa = b.r / min, wb = a.r / min;
          a.ox -= ux * push * wa; a.oy -= uy * push * wa;
          b.ox += ux * push * wb; b.oy += uy * push * wb;
          moved = true;
        }
      }
      if (!moved) break;
    }
    for (const q of pts) {
      const off = Math.hypot(q.ox, q.oy) > 2;
      const dx = off ? q.ox / ppu : 0, dy = off ? q.oy / ppu : 0;
      q.h.d = off ? [dx, dy] : null;
      const el = q.h.el;
      if (!el) continue;
      el.querySelector('.off').setAttribute('transform', `translate(${dx.toFixed(3)},${dy.toFixed(3)})`);
      const ln = el.querySelector('.leader');
      ln.setAttribute('x2', dx.toFixed(3)); ln.setAttribute('y2', dy.toFixed(3));
      el.classList.toggle('moved', off);
      el.classList.toggle("tiny", q.r - 1.5 < 4.5); // too small for a pictogram: plain dot
    }
  }

  // Turbine and panel icons, drawn around (0,0) = the farm's location.
  const towerH = (mw) => 5 + Math.sqrt(mw || 3) * 0.85;
  const BLADE = 'M0,0 L-0.9,-1.2 L0,-10 L0.9,-1.2 Z'; // one blade, 10 units long, scaled per farm
  function turbineSVG(f, cls, tipText) {
    const h = towerH(f.mw), r = h * 0.62, k = r / 10;
    return `<g class="${cls}" transform="translate(${xy(f.lat, f.lon).join(',')})"${tipText ? ` data-tip="${esc(tipText)}"` : ''}>
      <g class="sz"><line class="tower" x1="0" y1="0" x2="0" y2="${(-h).toFixed(1)}"/>
      <g transform="translate(0,${(-h).toFixed(1)}) scale(${k.toFixed(3)})"><g class="rotor">
        <path d="${BLADE}"/><path d="${BLADE}" transform="rotate(120)"/><path d="${BLADE}" transform="rotate(240)"/><circle r="1.4"/>
      </g></g></g></g>`;
  }
  function panelSVG(f, tipText) {
    // sized by capacity like the turbines, with a floor so small farms stay visible
    const s = 3.4 + Math.sqrt(f.mw || 4) * 0.5;
    const box = `x="${(-s).toFixed(1)}" y="${(-s * 0.62).toFixed(1)}" width="${(2 * s).toFixed(1)}" height="${(1.24 * s).toFixed(1)}" rx="0.6"`;
    return `<g class="solar" transform="translate(${xy(f.lat, f.lon).join(',')})">
      <g class="sz"><g transform="skewX(-18)">
        <rect class="halo" ${box}/>
        <rect class="panel" x="${(-s).toFixed(1)}" y="${(-s * 0.62).toFixed(1)}" width="${(2 * s).toFixed(1)}" height="${(1.24 * s).toFixed(1)}" rx="0.6"/>
        <path class="cells" d="M${(-s / 3).toFixed(1)},${(-s * 0.62).toFixed(1)}v${(1.24 * s).toFixed(1)}M${(s / 3).toFixed(1)},${(-s * 0.62).toFixed(1)}v${(1.24 * s).toFixed(1)}M${(-s).toFixed(1)},0h${(2 * s).toFixed(1)}"/>
      </g></g></g>`;
  }
  const farmTip = (f, kind) => `${f.name}${f.mw ? ` · ${fmt(f.mw, f.mw < 10 ? 1 : 0)} MW` : ''}${f.operator ? ` · ${f.operator}` : ''}${f.since ? ` · since ${f.since}` : ''}${f.offshore ? ' · offshore' : ''}`;

  let farms = { wind: [], solar: [] };
  let hoverables = [];
  // detailed coastline: fetched the first time the map is zoomed in past FINE_AT, then swapped in
  const FINE_AT = 3;
  let hasFineCoast = false, fineState = 'none'; // none | loading | ready
  function updateCoast(z) {
    if (!hasFineCoast) return;
    if (z >= FINE_AT && fineState === 'none') {
      fineState = 'loading';
      fetch('map-fine.json').then((r) => r.json()).then((fine) => {
        const border = g('land').querySelector('.border');
        border.insertAdjacentHTML('beforebegin', fine.island.map((d) => `<path class="roi coastFine" d="${d}"/>`).join(''));
        fineState = 'ready';
        updateCoast(WIDTH / view.w);
      }).catch(() => { fineState = 'none'; });
    }
    svg.classList.toggle('fineCoast', fineState === 'ready' && z >= FINE_AT);
  }
  const CELL_OF = (cell, f) => `${(Math.round(f.lat / cell) * cell).toFixed(2)},${(Math.round(f.lon / cell) * cell).toFixed(2)}`;

  async function drawBase() {
    const [shapes, wf, sf, pl, st, dcs] = await Promise.all(['map.json', 'wind-farms.json', 'solar-farms.json', 'plants.json', 'stabilisers.json', 'datacentres.json']
      .map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    farms = { wind: wf.farms, solar: sf.farms };
    const plants = pl?.plants || [];
    const stabs = st?.stabilisers || [];
    const dcSites = dcs?.sites || [];
    dcUsage = dcs?.usage || null;
    // biggest drawn last so it sits on top; data-i is the index in plants
    g('plants').innerHTML = plants.map((p, i) => [p, i]).reverse().map(([p, i]) => plantSVG(p, i)).join('');
    g('stabilisers').innerHTML = stabs.map((s, i) => stabSVG(s, i)).join('');
    const dcAreas = dcs?.areas || [];
    g('datacentres').innerHTML = dcSites.map((d, i) => [d, i]).reverse().map(([d, i]) => dcSVG(d, i)).join('')
      + dcAreas.map((a, i) => dcAreaSVG(a, i)).join('');
    g('land').innerHTML =
      shapes.gb.map((d) => `<path class="gb" d="${d}"/>`).join('') +
      (shapes.island // OpenStreetMap coastline (tools/build-coast.mjs)
        ? shapes.island.map((d) => `<path class="roi coastLight" d="${d}"/>`).join('') + `<path class="border" d="${shapes.border || ''}"/>`
        : shapes.ireland.map((d) => `<path class="roi" d="${d}"/>`).join('') + shapes.ni.map((d) => `<path class="ni" d="${d}"/>`).join(''));
    hasFineCoast = !!shapes.island;
    const [cx, cy] = xy(51.5, -7.45);
    g('celtic').innerHTML = `<polyline class="celtic" points="${CELTIC.map((p) => P(...p)).join(' ')}"
      data-tip="Celtic Interconnector (to France): being built, not carrying power yet"/>
      <text class="mapText celticText" x="${cx}" y="${cy}">Celtic · to France · being built</text>`;
    g('planned').innerHTML = PLANNED_OFFSHORE.map((f) => turbineSVG(f, 'turbine planned')).join('');
    // smallest first so big farms sit on top
    g('solar').innerHTML = [...sf.farms].reverse().map((f) => panelSVG(f)).join('');
    g('farms').innerHTML = [...wf.farms].reverse().map((f, i) => turbineSVG(f, `turbine${f.offshore ? ' offshore' : ''}`)
      .replace('<g class="turbine', `<g data-i="${wf.farms.length - 1 - i}" class="turbine`)).join('');
    // everything the hover finder can snap to, with its map position
    hoverables = [
      ...wf.farms.map((f) => ({ kind: 'wind', f, p: project(f.lon, f.lat) })),
      ...sf.farms.map((f) => ({ kind: 'solar', f, p: project(f.lon, f.lat) })),
      ...PLANNED_OFFSHORE.map((f) => ({ kind: 'planned', f, p: project(f.lon, f.lat) })),
      ...plants.map((f, i) => ({ kind: 'plant', f, p: project(f.lon, f.lat), el: g('plants').querySelector(`[data-i="${i}"]`) })),
      ...stabs.map((f, i) => ({ kind: 'stab', f, p: project(f.lon, f.lat), el: g('stabilisers').querySelector(`[data-i="${i}"]`) })),
      ...dcSites.map((f, i) => ({ kind: 'dc', f, p: project(f.lon, f.lat), el: g('datacentres').querySelector(`[data-i="${i}"]`) })),
      ...dcAreas.map((f, i) => ({ kind: 'dcArea', f, p: project(f.lon, f.lat), el: g('datacentres').querySelector(`[data-a="${i}"]`) })),
    ];
    spreadPlants();
    dcSplit = null; updateDcZoom(WIDTH / view.w);
    if (plants.length) $('#plantNote').textContent = `${plants.length} power stations, ${fmt(plants.reduce((a, p) => a + p.mw, 0) / 1000, 1)} GW`;
    if (dcSites.length) {
      const blds = dcSites.reduce((a, d) => a + d.buildings, 0);
      $('#dcNote').textContent = `${dcSites.length} sites, ${blds} buildings`;
    }
    if (stabs.length) {
      const on = stabs.filter((s) => s.status === 'service').length;
      $('#stabNote').textContent = `${stabs.length} sites: ${on} in service, ${stabs.length - on} being built or contracted`;
    }
    const tw = wf.farms.reduce((a, f) => a + (f.mw || 0), 0), ts = sf.farms.reduce((a, f) => a + (f.mw || 0), 0);
    $('#farmNote').textContent = `${wf.farms.length} wind farms (${fmt(tw / 1000, 1)} GW) and ${sf.farms.length} solar farms (${fmt(ts / 1000, 1)} GW)`;
    drawPlaces(shapes).catch((e) => console.warn('places', e));
  }

  // ---- towns, counties and landscape: places.json (tools/build-places.mjs), relief.png (tools/build-relief.mjs).
  // Loaded after the farms so they never hold the map up.
  let places = null; // { counties: [{ name, path }], towns: [{ name, lat, lon, pop }] }
  let labels = []; // town, summit and lake names; placeLabels() shows the ones that fit at this zoom
  const pathCtx = document.createElement('canvas').getContext('2d'); // for "which county is this in"
  const km = (lat1, lon1, lat2, lon2) => {
    const r = Math.PI / 180, a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a));
  };
  async function drawPlaces(shapes) {
    const pl = await fetch('places.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!pl) return;
    const land = [...(shapes.island || [...shapes.ireland, ...shapes.ni]), ...shapes.gb];
    g('relief').innerHTML = `<clipPath id="landClip">${land.map((d) => `<path d="${d}"/>`).join('')}</clipPath>
      <image href="relief.png" x="0" y="0" width="${WIDTH}" height="${HEIGHT}" preserveAspectRatio="none" clip-path="url(#landClip)"/>`;
    g('counties').innerHTML = pl.counties.map((c) => `<path class="county" d="${c.d}"/>`).join('')
      + pl.counties.map((c) => `<text class="countyName" x="${c.label[0]}" y="${c.label[1]}">${esc(c.name)}</text>`).join('');
    const towns = pl.towns.map(([name, lat, lon, pop]) => ({ name, lat, lon, pop }));
    places = { counties: pl.counties.map((c) => ({ name: c.name, path: new Path2D(c.d) })), towns };

    // each label: where, its markup, text width and font size in label units, the zoom it appears at, priority (low first)
    const L = [];
    const label = (cls, x, y, inner, w, fs, minZ, pri, centred) => L.push({ cls, x, y, inner, w, fs, minZ, pri, centred });
    for (const t of towns) {
      // places in a big neighbour's shadow (Tallaght, Swords) wait until you zoom in
      const satellite = t.satellite = towns.some((b) => b.pop >= 5 * t.pop && km(t.lat, t.lon, b.lat, b.lon) < 16);
      const tier = t.pop >= 40000 ? 1 : t.pop >= 12000 ? 2 : 3;
      const fs = [0, 9.5, 8, 7][tier];
      let minZ = t.pop >= 40000 ? 1 : t.pop >= 15000 ? 1.8 : t.pop >= 6000 ? 3 : t.pop >= 2500 ? 5 : 8;
      if (satellite) minZ = Math.max(minZ, 4);
      const [x, y] = project(t.lon, t.lat);
      label(`town t${tier}`, x, y, `<circle r="${tier === 1 ? 1.7 : 1.3}"/><text x="2.8" y="${(fs * 0.35).toFixed(2)}">${esc(t.name)}</text>`,
        2.8 + t.name.length * fs * (tier === 1 ? 0.6 : 0.55), fs, minZ, tier === 1 && minZ === 1 ? 0 : 2 + 1 / t.pop);
    }
    for (const [name, lat, lon, ele] of pl.peaks) {
      const [x, y] = project(lon, lat), text = `${name} ${fmt(ele)} m`;
      label('peak', x, y, `<path class="peakMark" d="M0,-2.4L2.2,1.4H-2.2Z"/><text x="3" y="1.6">${esc(name)} <tspan class="ele">${fmt(ele)} m</tspan></text>`,
        3 + text.length * 6.5 * 0.52, 6.5, 1.6, 1);
    }
    pl.lakes.filter((l) => l.name).forEach((l, i) => label('lakeName', l.label[0], l.label[1], `<text>${esc(l.name)}</text>`,
      l.name.length * 6.5 * 0.5, 6.5, i < 3 ? 1.3 : 2.5, 1, true));
    L.sort((a, b) => a.pri - b.pri);
    const lbl = (cls) => L.map((l, i) => [l, i]).filter(([l]) => l.cls.split(' ')[0] === cls)
      .map(([l, i]) => `<g class="lbl ${l.cls}" data-li="${i}" transform="translate(${l.x.toFixed(1)},${l.y.toFixed(1)})"><g class="sz">${l.inner}</g></g>`).join('');

    g('water').innerHTML = pl.rivers.map((r) => `<path class="river${r.rank <= 8 ? ' big' : ''}" d="${r.d}"/>`).join('')
      + pl.lakes.map((l) => `<path class="lake" d="${l.d}"/>`).join('')
      + lbl('lakeName');
    // summit triangles always show with the landscape; their names only when there's room
    g('peaks').innerHTML = pl.peaks.map(([, lat, lon]) => `<g transform="translate(${xy(lat, lon).join(',')})"><g class="sz"><path class="peakMark" d="M0,-2.4L2.2,1.4H-2.2Z"/></g></g>`).join('')
      + lbl('peak');
    g('places').innerHTML = lbl('town');
    svg.querySelectorAll('.lbl[data-li]').forEach((el) => { L[+el.dataset.li].el = el; el.style.display = 'none'; });
    labels = L;
    placeLabels();
  }

  // Show the most important names that fit on screen without overlapping; runs on every zoom or pan.
  function placeLabels() {
    if (!labels.length) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const z = WIDTH / view.w, ppu = rect.width / view.w;
    const k = (Math.pow(Math.min(z, 8), 0.35) / z) * ppu; // screen px per label unit (labels sit inside .sz)
    const placed = [];
    for (const l of labels) {
      let on = z >= l.minZ;
      if (on) {
        const sx = (l.x - view.x) * ppu, sy = (l.y - view.y) * ppu;
        const x0 = l.centred ? sx - (l.w / 2) * k : sx - 2 * k, x1 = l.centred ? sx + (l.w / 2) * k : sx + l.w * k;
        const box = [x0 - 2, sy - l.fs * 0.6 * k - 1, x1 + 2, sy + l.fs * 0.5 * k + 1];
        on = box[0] >= 0 && box[2] <= rect.width && box[1] >= 0 && box[3] <= rect.height // whole name on screen
          && !placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
        if (on) placed.push(box);
      }
      if (!!l.on !== on) { l.el.style.display = on ? '' : 'none'; l.on = on; }
    }
  }

  // "8 km north-west of Ennis, Co. Clare · 34 km from Limerick" for a hover card
  const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  function whereHTML(f) {
    if (!places || f.lat == null || f.lon == null) return '';
    const [x, y] = project(f.lon, f.lat);
    // inside a county, or within ~1.5 km of one (the simplified borders cut off spits like Poolbeg)
    pathCtx.lineWidth = 3.2;
    const county = places.counties.find((c) => pathCtx.isPointInPath(c.path, x, y)) || places.counties.find((c) => pathCtx.isPointInStroke(c.path, x, y));
    let near = null, big = null, city = null;
    for (const t of places.towns) {
      const d = km(f.lat, f.lon, t.lat, t.lon);
      if (!near || d < near.d) near = { t, d };
      if (t.pop >= 40000 && !t.satellite && (!big || d < big.d)) big = { t, d }; // not suburbs like Tallaght
      if (t.pop >= 100000 && d < 7) city = { t, d, centre: true };
    }
    if (!near) return '';
    const from = (n) => {
      if (n.d < 1.5) return `in ${n.centre ? 'central ' : ''}${esc(n.t.name)}`;
      const ang = Math.atan2((f.lon - n.t.lon) * Math.cos((f.lat * Math.PI) / 180), f.lat - n.t.lat) * 180 / Math.PI;
      return `${fmt(n.d)} km ${COMPASS[(Math.round(ang / 45) + 8) % 8]} of ${esc(n.t.name)}${n.centre ? ' city centre' : ''}`;
    };
    const ref = city || near; // inside a city, say where in it rather than naming a suburb
    let text = county ? `${from(ref)}, Co. ${esc(county.name)}` : `At sea, ${from(ref)}`;
    text = text[0].toUpperCase() + text.slice(1);
    if (big && big.t !== ref.t && big.d < 80) text += ` · ${fmt(big.d)} km from ${esc(big.t.name)}`;
    return `<div class="cardWhere">${text}</div>`;
  }

  // What the hover card shows for each farm; refreshed with the weather.
  const farmLive = new Map(); // farm object -> {pct, mwNow, line}

  // Spin each turbine by its estimated output, light each panel by the sunshine.
  function updateFarms(fw) {
    if (!fw || !farms.wind.length) return;
    svg.querySelectorAll('#farms .turbine').forEach((el) => {
      const f = farms.wind[+el.dataset.i];
      const c = fw.cells[CELL_OF(fw.cell, f)];
      const cf = c?.wf ?? 0;
      const rotor = el.querySelector('.rotor');
      // full output: a turn every 0.7 s; barely turning: every 6 s; below cut-in or storm shutdown: stopped
      rotor.style.animationDuration = `${(0.7 + (1 - cf) * 5.3).toFixed(2)}s`;
      rotor.style.animationPlayState = cf > 0 ? 'running' : 'paused';
      el.style.setProperty('--cf', cf.toFixed(2));
      farmLive.set(f, c ? { pct: cf, mwNow: f.mw ? cf * f.mw : null,
        line: c.ws > 25 ? `Wind ${fmt(c.ws, 1)} m/s at hub height: storm shutdown` : c.ws < 3 ? `Wind ${fmt(c.ws, 1)} m/s at hub height: too light to turn`
          : `Wind ${fmt(c.ws, 1)} m/s at hub height` } : null);
    });
    svg.querySelectorAll('#solar .solar').forEach((el, i) => {
      const f = farms.solar[farms.solar.length - 1 - i];
      const c = fw.cells[CELL_OF(fw.cell, f)];
      const sf = c?.sf ?? 0;
      el.style.setProperty('--sf', sf.toFixed(2));
      el.classList.toggle('night', !c?.day);
      farmLive.set(f, c ? { pct: sf, mwNow: f.mw ? sf * f.mw : null, line: c.day ? `Sunshine ${fmt(c.rad)} W/m²` : 'Night: no output' } : null);
    });
  }

  function drawLinks(links) {
    g('links').innerHTML = Object.entries(LINKS).map(([key, def]) => {
      const mw = links[key]?.mw;
      const known = mw != null && !links[key]?.stale;
      const importing = known && mw > 0; // positive = into Ireland
      const idle = !known || Math.abs(mw) < 5;
      const pts = (importing ? [...def.path].reverse() : def.path).map((p) => P(...p)).join(' ');
      const w = idle ? 1.5 : 1.5 + Math.min(4, Math.abs(mw) / 150);
      const [lx, ly] = project(def.path[2][1], def.path[2][0]);
      const label = !known ? 'no reading' : idle ? 'idle' : `${fmt(Math.abs(mw))} MW ${importing ? 'in' : 'out'}`;
      return `<polyline class="link${idle ? ' idle' : ''}" points="${pts}" style="stroke-width:${w}"
          data-tip="${esc(def.name)} (to ${def.to}): ${esc(label)}"/>
        <text class="mapText linkText" x="${lx.toFixed(1)}" y="${(ly - 7).toFixed(1)}" text-anchor="middle">${esc(def.name)} · ${esc(label)}</text>`;
    }).join('');
  }

  function drawOutages(list) {
    g('outages').innerHTML = list.filter((o) => o.lat != null).map((o) => {
      const r = Math.min(18, 3 + Math.sqrt(Math.max(1, o.customers)) * 0.6);
      return `<g transform="translate(${xy(o.lat, o.lon).join(',')})"><circle class="sz cut ${o.planned ? 'planned' : 'fault'}" r="${r.toFixed(1)}"
        data-tip="${esc(o.area)} · ${o.planned ? 'planned work' : 'fault'} · ${fmt(o.customers)} customers · since ${esc(o.since || '—')} · back ${esc(o.back || 'not given')}"/></g>`;
    }).join('');
  }

  function drawWeather(w) {
    g('weather').innerHTML = !w ? '' : w.points.map((p) => {
      const to = (p.dir + 180) % 360; // the way the wind is blowing
      return `<g transform="translate(${xy(p.lat, p.lon).join(',')})"><g class="sz" data-tip="${esc(p.name)}: wind ${fmt(p.wind)} km/h, gusts ${fmt(p.gust)} · ${fmt(p.temp, 1)}°C · cloud ${fmt(p.cloud)}%">
        <path class="windArrow" d="M0,-7 L4,2 L0,0 L-4,2 Z" transform="rotate(${to})"/>
        <text class="windText" y="13" text-anchor="middle">${fmt(p.wind)}</text></g></g>`;
    }).join('');
  }

  // On phones the layer checkboxes sit in a panel behind a layers button on the map, like map apps do.
  const layersBtn = $('#layersBtn'), layersBox = $('#layers');
  const setLayersOpen = (open) => { layersBox.classList.toggle('open', open); layersBtn.setAttribute('aria-expanded', String(open)); };
  layersBtn.addEventListener('click', (e) => { e.stopPropagation(); setLayersOpen(!layersBox.classList.contains('open')); });
  document.addEventListener('pointerdown', (e) => { if (!layersBox.contains(e.target) && e.target !== layersBtn && !layersBtn.contains(e.target)) setLayersOpen(false); });
  // The long map key starts folded on phones.
  if (matchMedia('(max-width: 640px)').matches) $('#mapKey').open = false;

  // layer toggles
  document.querySelectorAll('[data-layer]').forEach((cb) => cb.addEventListener('change', () => {
    cb.dataset.layer.split(',').forEach((id) => g(id).classList.toggle('hidden', !cb.checked));
    spreadPlants(); // stations and stabilisers only make room for what's shown
  }));

  // ---- zoom and pan: wheel or pinch to zoom, drag to pan, buttons, double-click
  // On phones CSS gives the map a tall box, so the view takes the box's shape and starts framed
  // on the island; on wider screens it shows the whole map, Britain's west coast included.
  const narrow = () => matchMedia('(max-width: 640px)').matches;
  const IRL = [project(-10.7, 55.45), project(-5.35, 51.38)]; // north-west and south-east corners
  const boxAspect = () => (narrow() && svg.clientWidth ? svg.clientHeight / svg.clientWidth : HEIGHT / WIDTH);
  function homeView() {
    if (!narrow()) return { x: 0, y: 0, w: WIDTH, h: HEIGHT };
    const A = boxAspect(), [[x0, y0], [x1, y1]] = IRL;
    let w = (x1 - x0) * 1.06, h = (y1 - y0) * 1.06;
    if (h / w > A) w = h / A; else h = w * A;
    return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
  }
  let HOME = homeView();
  let view = { ...HOME };
  const MAXZ = 160; // deep enough to pull apart stations a couple of hundred metres apart (Poolbeg)
  let applyView = function () {
    svg.setAttribute('viewBox', `${view.x.toFixed(2)} ${view.y.toFixed(2)} ${view.w.toFixed(2)} ${view.h.toFixed(2)}`);
    const z = WIDTH / view.w;
    // icons grow a little as you zoom in, but much less than the map does
    // icons grow a little up to 8x, then stay the same size on screen while the map keeps zooming
    svg.style.setProperty('--s', (Math.pow(Math.min(z, 8), 0.35) / z).toFixed(5));
    svg.classList.toggle('zoomed', z > 1.01);
    updateCoast(z);
    updateDcZoom(z);
    spreadPlants();
    placeLabels();
  };
  function zoomAt(factor, cx, cy) { // cx,cy in map units
    const z = WIDTH / view.w;
    const nz = Math.max(1, Math.min(MAXZ, z * factor));
    const nw = WIDTH / nz, nh = nw * (view.h / view.w);
    view = clampView({ x: cx - ((cx - view.x) * nw) / view.w, y: cy - ((cy - view.y) * nh) / view.h, w: nw, h: nh });
    applyView();
  }
  function clampView(v) {
    v.x = Math.max(-v.w * 0.25, Math.min(WIDTH - v.w * 0.75, v.x));
    v.y = Math.max(-v.h * 0.25, Math.min(HEIGHT - v.h * 0.75, v.y));
    return v;
  }
  const toMap = (clientX, clientY) => {
    const r = svg.getBoundingClientRect();
    return [view.x + ((clientX - r.left) / r.width) * view.w, view.y + ((clientY - r.top) / r.height) * view.h];
  };
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * 0.0015), ...toMap(e.clientX, e.clientY));
  }, { passive: false });
  svg.addEventListener('dblclick', (e) => zoomAt(2, ...toMap(e.clientX, e.clientY)));
  const pointers = new Map();
  let pinchStart = null;
  svg.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    svg.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: WIDTH / view.w };
    }
  });
  svg.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (prev) {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      const r = svg.getBoundingClientRect();
      if (pointers.size === 1) {
        view.x -= ((e.clientX - prev[0]) / r.width) * view.w;
        view.y -= ((e.clientY - prev[1]) / r.height) * view.h;
        clampView(view); applyView();
        svg.classList.add('dragging');
      } else if (pointers.size === 2 && pinchStart) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const target = pinchStart.z * (d / pinchStart.d);
        zoomAt(target / (WIDTH / view.w), ...toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
      }
      if (!pinned) tip.hidden = true; // an open card follows the map instead
      return;
    }
    showTip(e);
  });
  const endPointer = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchStart = null; if (!pointers.size) svg.classList.remove('dragging'); };
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);
  $('#zoomIn').addEventListener('click', () => zoomAt(1.6, view.x + view.w / 2, view.y + view.h / 2));
  $('#zoomOut').addEventListener('click', () => zoomAt(1 / 1.6, view.x + view.w / 2, view.y + view.h / 2));
  $('#zoomHome').addEventListener('click', () => { view = { ...HOME }; applyView(); });
  svg.addEventListener('keydown', (e) => {
    const step = view.w * 0.1;
    const k = { '+': () => zoomAt(1.4, view.x + view.w / 2, view.y + view.h / 2), '=': () => zoomAt(1.4, view.x + view.w / 2, view.y + view.h / 2),
      '-': () => zoomAt(1 / 1.4, view.x + view.w / 2, view.y + view.h / 2), '0': () => { view = { ...HOME }; applyView(); },
      ArrowLeft: () => { view.x -= step; }, ArrowRight: () => { view.x += step; }, ArrowUp: () => { view.y -= step; }, ArrowDown: () => { view.y += step; } }[e.key];
    if (k) { e.preventDefault(); k(); clampView(view); applyView(); }
  });
  applyView();
  // Rotating a phone or resizing across the phone breakpoint changes the box's shape: start again from home.
  window.addEventListener('resize', () => {
    HOME = homeView();
    if (Math.abs(view.h / view.w - boxAspect()) > 0.01) { view = { ...HOME }; applyView(); }
  });

  // ---- hover: snap to the nearest farm within reach, show a card anchored to it.
  // Tap or click keeps it open (phones, or to read it while the turbines spin).
  const SNAP_PX = 22;
  let pinned = null, current = null;
  const posOf = (h) => (h.d ? [h.p[0] + h.d[0], h.p[1] + h.d[1]] : h.p); // drawn position, after any nudge
  function nearest(clientX, clientY) {
    const r = svg.getBoundingClientRect();
    const sx = r.width / view.w, sy = r.height / view.h;
    let best = null, bestD = SNAP_PX;
    for (const h of hoverables) {
      if (!layerOn(h.kind) || h.off) continue;
      const [px, py] = posOf(h);
      const dx = r.left + (px - view.x) * sx - clientX, dy = r.top + (py - view.y) * sy - clientY;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = h; }
    }
    return best;
  }
  // "Wikipedia · Website · About ESB Group · OpenStreetMap", on the card that opens on click
  function linksHTML(f, isPinned) {
    const l = f.links;
    if (!l) return '';
    const lang = l.wiki && /^https:\/\/([a-z-]+)\.wikipedia/.exec(l.wiki)?.[1];
    const a = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
    const items = [
      l.wiki && a(l.wiki, lang && lang !== 'en' ? `Wikipedia (${lang})` : 'Wikipedia'),
      l.website && a(l.website, f.links?.osm ? 'Website' : 'Project website'),
      l.operator && a(l.operator, `About ${decodeURIComponent(l.operator.split('/wiki/')[1] || 'the operator').replace(/_/g, ' ').replace(/ \(.*\)$/, '')}`),
      l.osm && a(l.osm, 'OpenStreetMap'),
      l.source && a(l.source, 'Source'),
    ].filter(Boolean);
    return `<div class="cardLinks">${items.join('<span class="sep">·</span>')}</div>`;
  }
  // A data centre's estimated power: the CSO's total for the Republic, shared out by building footprint.
  function dcUseHTML(f) {
    const u = dcUsage;
    const cso = u && `<a href="${esc(u.source)}" target="_blank" rel="noopener">CSO</a>`;
    if (f.estMW != null && u) {
      const mw = f.estMW < 1 ? 'under 1' : fmt(f.estMW, f.estMW < 10 ? 1 : 0);
      return `<div class="cardLine"><b>≈ ${mw} MW</b>, day and night <span class="estTag">estimate</span></div>
        <div class="cardNote">Nobody publishes each site's use. The ${cso} measured ${fmt(u.mw)} MW on average for all data centres in the Republic (${esc(u.quarter.label)}); this is that total shared out by building footprint, so treat it as a rough guide. Size on the map is the footprint, from OpenStreetMap.</div>`;
    }
    const why = f.country === 'NI' ? 'The CSO figure the estimates come from covers the Republic only.'
      : f.building === 'construction' ? 'Being built, so left out of the estimate.'
      : f.m2 ? '' : 'Only a point on OpenStreetMap, with no building outline to size it by.';
    return `<div class="cardNote">How much power each site uses isn't published.${why ? ` ${why}` : ''}</div>`;
  }
  function cardHTML(h, isPinned = false) {
    const f = h.f;
    if (h.kind === 'planned') {
      return `<div class="cardTitle">${esc(f.name)}</div><div class="cardMeta">Offshore wind · about ${fmt(f.mw)} MW</div>${whereHTML(f)}
        <div class="cardLine">Planned, not built yet. Location approximate.</div>${linksHTML(f, isPinned)}`;
    }
    if (h.kind === 'stab') {
      const when = f.status === 'service' ? f.since && `since ${esc(f.since)}` : f.target && `due ${esc(f.target)}`;
      const meta = ['Grid stabiliser', f.mws ? `${fmt(f.mws)} MWs inertia` : f.mva ? `${fmt(f.mva)} MVA` : null, f.operator && esc(f.operator), when]
        .filter(Boolean).join(' · ');
      const where = { substation: 'Placed at the substation it connects to; the machine itself may be nearby.', town: 'Location approximate.' }[f.where];
      return `<div class="cardTitle">${esc(f.name)}${f.status === 'service' ? '' : ` <span class="cardTag">${esc(STAB_STATUS[f.status] || f.status)}</span>`}</div>
        <div class="cardMeta">${meta}</div>
        <div class="cardLine">A heavy flywheel spinning in step with the grid. It makes no electricity, but steadies frequency and voltage the way big power stations used to, so more wind and solar can run at once.</div>
        ${f.note ? `<div class="cardLine">${esc(f.note)}</div>` : ''}${where ? `<div class="cardNote">${esc(where)}</div>` : ''}${linksHTML(f, isPinned)}`;
    }
    if (h.kind === 'dcArea') {
      const ops = f.operators.map((o) => `${esc(o.name)}${o.sites > 1 ? ` (${o.sites})` : ''}`);
      if (f.unknown) ops.push(`${f.unknown} with the operator not on the map`);
      const est = f.estMW != null && dcUsage
        ? `<div class="cardLine"><b>≈ ${fmt(f.estMW)} MW</b>, day and night <span class="estTag">estimate</span></div>
          <div class="cardNote">The <a href="${esc(dcUsage.source)}" target="_blank" rel="noopener">CSO</a>'s total for the Republic's data centres, shared out by building footprint: a rough guide.</div>`
        : '<div class="cardNote">How much power these use isn\'t published.</div>';
      return `<div class="cardTitle">${esc(f.name)}</div><div class="cardMeta">${f.sites} data centres · ${f.buildings} buildings</div>${f.level === 0 ? '' : whereHTML(f)}
        <div class="cardLine">${ops.join(', ')}</div>${est}
        <button class="cardZoom" type="button">${f.level === 0 ? 'Zoom in to see each area' : 'Zoom in to see each one'}</button>`;
    }
    if (h.kind === 'dc') {
      const meta = ['Data centre', f.operator ? esc(f.operator) : 'operator not on the map', `${f.buildings} building${f.buildings === 1 ? '' : 's'}`, f.m2 ? `buildings cover about ${fmt(f.m2)} m²` : null]
        .filter(Boolean).join(' · ');
      const names = f.names?.length ? `<div class="cardLine">${esc(f.names.slice(0, 8).join(', '))}${f.names.length > 8 ? `, and ${f.names.length - 8} more` : ''}</div>` : '';
      return `<div class="cardTitle">${esc(f.name)}${f.building === 'construction' ? ' <span class="cardTag">being built</span>' : ''}</div><div class="cardMeta">${meta}</div>${whereHTML(f)}${names}
        ${f.note ? `<div class="cardLine">${esc(f.note)}</div>` : ''}${dcUseHTML(f)}${linksHTML(f, isPinned)}`;
    }
    if (h.kind === 'plant') {
      const [fuel, colour] = PLANT_FUEL[f.fuel] || PLANT_FUEL.other;
      const meta = [`<span class="cardFuel" style="background:${colour}"></span>${esc(fuel)}`, `${fmt(f.mw, f.mw < 10 ? 1 : 0)} MW`, f.operator && esc(f.operator), f.since && `since ${esc(String(f.since).slice(0, 4))}`]
        .filter(Boolean).join(' · ');
      const what = f.note || { storage: 'Charges when power is plentiful, discharges to balance the grid.', pumped: 'Pumps water uphill when power is cheap and generates at peaks.' }[f.fuel];
      return `<div class="cardTitle">${esc(f.name)}${f.status === 'closed' ? ' <span class="cardTag">closed</span>' : ''}</div><div class="cardMeta">${meta}</div>${whereHTML(f)}
        ${what ? `<div class="cardLine">${esc(what)}</div>` : ''}
        ${f.status === 'closed' ? '' : '<div class="cardNote">Live output for each station isn\'t public in real time yet.</div>'}${linksHTML(f, isPinned)}`;
    }
    const live = farmLive.get(f);
    const kind = h.kind === 'solar' ? 'Solar farm' : f.offshore ? 'Offshore wind farm' : 'Wind farm';
    const meta = [kind, f.mw ? `${fmt(f.mw, f.mw < 10 ? 1 : 0)} MW` : null, f.operator, f.since ? `since ${String(f.since).slice(0, 4)}` : null].filter(Boolean).map(esc).join(' · ');
    const bar = live ? `<div class="cardBar"><span style="width:${Math.round(live.pct * 100)}%;background:${h.kind === 'solar' ? '#ffd54f' : '#3ef0a5'}"></span></div>
      <div class="cardLine"><b>${live.mwNow != null ? `≈ ${fmt(live.mwNow, live.mwNow < 10 ? 1 : 0)} MW` : ''}</b> ${f.mw ? `of ${fmt(f.mw, f.mw < 10 ? 1 : 0)} MW` : ''} (${Math.round(live.pct * 100)}%) · ${esc(live.line)}</div>
      <div class="cardNote"><span class="estTag">estimate</span> from the local weather, not measured.</div>` : '';
    return `<div class="cardTitle">${esc(f.name)}</div><div class="cardMeta">${meta}</div>${whereHTML(f)}${bar}${linksHTML(f, isPinned)}`;
  }
  function placeCard(h) {
    const wrap = svg.parentElement.getBoundingClientRect(), r = svg.getBoundingClientRect();
    const [px, py] = posOf(h);
    const x = r.left - wrap.left + (px - view.x) * (r.width / view.w);
    const y = r.top - wrap.top + (py - view.y) * (r.height / view.h);
    // farm scrolled out of view: hide the card (a pinned one comes back when it's visible again)
    const off = x < r.left - wrap.left || x > r.right - wrap.left || y < r.top - wrap.top || y > r.bottom - wrap.top;
    tip.hidden = off; hl.style.display = off ? 'none' : '';
    if (off) return;
    const w = tip.offsetWidth, ht = tip.offsetHeight;
    // to the right of the farm, flipping left or below when it would leave the map
    let left = x + 16, top = y - ht / 2;
    if (left + w > wrap.width - 6) left = x - 16 - w;
    top = Math.max(6, Math.min(wrap.height - ht - 6, top));
    tip.style.left = `${Math.max(6, left)}px`;
    tip.style.top = `${top}px`;
    hl.setAttribute('transform', `translate(${px.toFixed(2)},${py.toFixed(2)})`);
    hl.style.display = '';
  }
  // highlight ring: positioned group, scaled circle inside (a CSS scale would override the position)
  const NS = 'http://www.w3.org/2000/svg';
  const hl = document.createElementNS(NS, 'g');
  const ring = document.createElementNS(NS, 'circle');
  ring.setAttribute('class', 'hoverRing sz'); ring.setAttribute('r', '9');
  hl.appendChild(ring); hl.style.display = 'none';
  svg.appendChild(hl);
  // Pointing at something shows just its name in a small tag the mouse passes through.
  // Clicking (or tapping) opens the full card, which stays until its ×, Esc, or a click on empty map.
  // pinned: a farm, station or stabiliser (hoverable), or { text, at: [x, y] in map units } for
  // links, power cuts and wind arrows, which have a one-line description only.
  const CLOSE = '<button class="cardClose" type="button" aria-label="Close">×</button>';
  const isPlain = (p) => p && !p.f;
  const cutAt = (e) => e.target.closest('#outages [data-tip]'); // right on a power cut: it wins over nearby farms
  function tagHTML(h) {
    const f = h.f;
    const size = h.kind === 'dcArea' ? ` · ${f.sites} data centres` : f.mw ? ` · ${fmt(f.mw, f.mw < 10 ? 1 : 0)} MW` : '';
    return `<div class="tagName">${esc(f.name)}${size}</div><div class="tagHint">Click for details</div>`;
  }
  function show(h) { // hover: name tag
    current = h;
    tip.className = 'mapTip plain';
    tip.innerHTML = tagHTML(h);
    placeCard(h);
  }
  function open(h) { // click: full card
    pinned = h; current = h;
    tip.className = 'mapTip pinned';
    tip.innerHTML = cardHTML(h, true) + CLOSE;
    placeCard(h);
  }
  function placeAt(x, y) { // a box position inside the map frame, kept on the map
    const box = svg.parentElement.getBoundingClientRect();
    tip.style.left = `${Math.max(6, Math.min(x + 14, box.width - tip.offsetWidth - 6))}px`;
    tip.style.top = `${Math.max(6, Math.min(y + 14, box.height - tip.offsetHeight - 6))}px`;
  }
  function placePlain(p) {
    const wrap = svg.parentElement.getBoundingClientRect(), r = svg.getBoundingClientRect();
    placeAt(r.left - wrap.left + (p.at[0] - view.x) * (r.width / view.w), r.top - wrap.top + (p.at[1] - view.y) * (r.height / view.h));
  }
  function openPlain(text, e) {
    pinned = { text, at: toMap(e.clientX, e.clientY) }; current = null;
    hl.style.display = 'none';
    tip.className = 'mapTip pinned';
    tip.innerHTML = `<div class="cardLine">${esc(text)}</div>${CLOSE}`;
    tip.hidden = false;
    placePlain(pinned);
  }
  function hide() { current = null; tip.hidden = true; hl.style.display = 'none'; }
  function close() { pinned = null; hide(); }
  function showTip(e) {
    if (pinned) return; // a card is open: leave it be
    const h = !cutAt(e) && nearest(e.clientX, e.clientY);
    if (h) { if (h !== current) show(h); return; }
    // not near a farm: plain labels on links, power cuts and wind arrows
    const el = e.target.closest('[data-tip]');
    if (!el) { hide(); return; }
    current = null; hl.style.display = 'none';
    const box = svg.parentElement.getBoundingClientRect();
    tip.className = 'mapTip plain';
    tip.innerHTML = `<div class="cardLine">${esc(el.dataset.tip)}</div>`;
    tip.hidden = false;
    placeAt(e.clientX - box.left, e.clientY - box.top);
  }
  let downAt = null;
  svg.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
  svg.addEventListener('click', (e) => {
    if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return; // was a drag
    const h = !cutAt(e) && nearest(e.clientX, e.clientY);
    if (h) { if (h !== pinned) open(h); return; }
    const el = e.target.closest('[data-tip]');
    if (el) openPlain(el.dataset.tip, e); else if (pinned) close();
  });
  tip.addEventListener('click', (e) => {
    if (e.target.closest('.cardClose')) close();
    if (e.target.closest('.cardZoom') && pinned?.kind === 'dcArea') { // centre on the area, just past the split
      const [cx, cy] = pinned.p, nz = Math.max(pinned.f.level === 0 ? DC_AREAS_AT * 1.5 : DC_SPLIT_AT * 1.7, WIDTH / view.w);
      const w = WIDTH / nz, hh = w * (view.h / view.w);
      close();
      view = clampView({ x: cx - w / 2, y: cy - hh / 2, w, h: hh });
      applyView();
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pinned) close(); });
  svg.addEventListener('pointerleave', () => { if (!pinned) hide(); });
  // keep an open card attached while zooming or dragging
  const _apply = applyView;
  applyView = function () { _apply(); if (isPlain(pinned)) placePlain(pinned); else if (pinned) placeCard(pinned); else if (current) hide(); };

  document.querySelectorAll('.year').forEach((el) => { el.textContent = new Date().getFullYear(); });
  const baseReady = drawBase().catch((e) => console.warn('map', e));

  // ------------------------------------------------------------------ charts (tiny SVG line charts)

  function lineChart(el, series, opts = {}) {
    const W = el.clientWidth || 600, H = el.classList.contains('small') ? 200 : 260, P = { l: 56, r: 10, t: 10, b: 24 };
    const pts = series.flatMap((s) => s.points.filter((p) => p[1] != null));
    if (!pts.length) { el.innerHTML = `<div class="empty">${esc(opts.empty || 'No data yet')}</div>`; return; }
    const now = Date.now();
    const x0 = opts.x0 ?? now - 24 * 3600000;
    // opts.past: a fixed window in the past (a saved day), with no "now" line.
    const x1 = opts.past ? opts.x1 : Math.max(now, opts.x1 ?? Math.min(now + 12 * 3600000, Math.max(...pts.map((p) => Date.parse(p[0])))));
    let y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    if (opts.zero) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
    const minSpan = opts.minSpan ?? 10;
    if (y1 - y0 < minSpan) { const mid = (y0 + y1) / 2; y0 = mid - minSpan / 2; y1 = mid + minSpan / 2; if (opts.floor0 && y0 < 0) { y1 -= y0; y0 = 0; } }
    const pad = (y1 - y0) * 0.08; y0 -= opts.zero && y0 === 0 ? 0 : pad; y1 += pad;
    if (y0 < 0 && pts.every((p) => p[1] >= 0)) y0 = 0; // don't dip below zero for all-positive data
    const X = (t) => P.l + ((Date.parse(t) - x0) / (x1 - x0)) * (W - P.l - P.r);
    const Y = (v) => H - P.b - ((v - y0) / (y1 - y0)) * (H - P.t - P.b);
    const ticks = 4, grid = [];
    for (let i = 0; i <= ticks; i++) {
      const v = y0 + ((y1 - y0) * i) / ticks;
      grid.push(`<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(opts.yfmt ? opts.yfmt(v) : fmt(v))}</text>`);
    }
    const xt = [];
    const step = 6 * 3600000;
    for (let t = opts.past ? x0 : Math.ceil(x0 / step) * step; t <= x1; t += step) { // a past day: from its local midnight
      const iso = new Date(t).toISOString();
      xt.push(`<text x="${X(iso)}" y="${H - 6}" text-anchor="middle">${timeOf(iso)}</text>`);
    }
    const nowX = X(new Date(now).toISOString());
    const paths = series.map((s) => {
      let d = '', pen = false;
      for (const [t, v] of s.points) {
        const tt = Date.parse(t);
        if (v == null || tt < x0 || tt > x1) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`; pen = true;
      }
      const live = s.points.filter(([t, v]) => v != null && Date.parse(t) >= x0 && Date.parse(t) <= x1);
      const dots = live.length < 4 ? live.map(([t, v]) => `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.5" fill="${s.color}"/>`).join('') : '';
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dashed ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>${dots}`;
    }).join('');
    const zero = opts.zero && y0 < 0 ? `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="#93a4b5" stroke-width="1"/>` : '';
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="${esc(opts.label || 'chart')}">
      <g class="grid axis">${grid.join('')}</g><g class="axis">${xt.join('')}</g>${zero}
      ${opts.past ? '' : `<line x1="${nowX}" x2="${nowX}" y1="${P.t}" y2="${H - P.b}" stroke="#93a4b5" stroke-dasharray="2 3"/>`}
      ${paths}</svg>
      <div class="legend">${series.filter((s) => s.points.some((p) => p[1] != null)).map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
  }

  // ------------------------------------------------------------------ render

  const GW = (mw) => (mw == null ? null : mw / 1000);
  const srcNote = (x) => `${x.src}, ${timeOf(x.t)}`;

  // Colours and names for every band in the flow diagram.
  const FUEL_STYLE = {
    wind: ['Wind', '#2bb673'], solar: ['Solar', '#ffd54f'], gas: ['Gas', '#ef8a5a'], gasOther: ['Gas and other', '#c98a6b'],
    coal: ['Coal', '#8d7b6b'], oil: ['Oil', '#b56576'], peat: ['Peat', '#a0785a'], biomass: ['Biomass and waste', '#9ccc65'],
    hydro: ['Hydro', '#4fc3f7'], storage: ['Batteries', '#ba68c8'], nuclear: ['Nuclear', '#f06292'], other: ['Other', '#90a4ae'],
  };
  const IMPORT_COLOUR = '#a78bfa', USED_COLOUR = '#7f93a6', EXPORT_COLOUR = '#c4b5fd';
  // Who uses it: an estimate splitting "Used on the island" (usage.json, tools/build-usage.mjs).
  const USE_STYLE = {
    homes: ['Homes', 'Homes', '#4dd0e1'],
    business: ['Businesses and industry', 'Business', '#7f93a6'],
    dc: ['Data centres', 'Data centres', '#7986cb'],
  };
  let usage = null, lastFlow;
  fetch('usage.json').then((r) => (r.ok ? r.json() : null)).then((u) => { usage = u; if (u && lastFlow !== undefined) drawFlow(lastFlow); }).catch(() => {});
  // homes on the island (MW) for the half-hour holding instant t, from the standard home-meter shape
  function homesAt(t) {
    const day = usage && new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
    const shape = usage?.shapes[usage.days[day]];
    if (!shape) return null;
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)).split(':').map(Number);
    let i = h * 2 + (m >= 30 ? 1 : 0);
    // clock-change days: 46 half-hours in spring (01:00–02:00 doesn't happen), 50 in autumn (01:00–02:00 twice)
    if (shape.length === 46 && h >= 2) i -= 2;
    if (shape.length === 50 && h >= 2) i += 2;
    return shape[Math.min(i, shape.length - 1)];
  }
  // Replace the one "Used on the island" band with homes, data centres and the rest. All estimates;
  // their total is still the measured figure. Left as one band if the pieces don't fit.
  function withUses(flow) {
    const used = flow?.uses.find((u) => u.id === 'used');
    const homes = used && homesAt(flow.at);
    const dc = usage?.dataCentres?.mw;
    if (homes == null || !dc) return flow;
    const rest = used.mw - homes - dc;
    if (rest < used.mw * 0.1) return flow;
    const parts = [{ id: 'homes', mw: homes, est: true }, { id: 'business', mw: Math.round(rest), est: true }, { id: 'dc', mw: dc, est: true }];
    return { ...flow, uses: flow.uses.flatMap((u) => (u.id === 'used' ? parts : [u])), usedMW: used.mw };
  }
  function bandStyle(n) {
    if (USE_STYLE[n.id]) return { label: USE_STYLE[n.id][0], short: USE_STYLE[n.id][1], colour: USE_STYLE[n.id][2] };
    if (n.id.startsWith('imp:')) return { label: 'From Britain', colour: IMPORT_COLOUR };
    if (n.id.startsWith('exp:')) return { label: 'To Britain', colour: EXPORT_COLOUR };
    if (n.id === 'used') return { label: 'Used on the island', colour: USED_COLOUR };
    const [label, colour] = FUEL_STYLE[n.id] || [n.id, FUEL_STYLE.other[1]];
    return { label, colour };
  }

  // ---- the flow diagram (a Sankey): sources -> the island -> where it goes
  function drawFlow(flow) {
    lastFlow = flow;
    flow = withUses(flow);
    const el = $('#flow');
    if (!flow) {
      el.innerHTML = '<div class="empty">Waiting for demand figures from EirGrid or ENTSO-E…</div>';
      $('#flowNote').textContent = '';
      return;
    }
    const W = Math.max(300, el.clientWidth || 360);
    const NODE = 8, GAP = 6, MIN = 2;
    // label columns sized to the longest label (about 6.4 px per character at 12 px)
    const narrow = W < 420;
    const textW = (str) => str.length * 6.4 + 10;
    const lblOf = (n) => `${n.est ? '≈ ' : ''}${bandStyle(n).label} ${Math.round((n.mw / flow.total) * 100)}%`;
    const rLblOf = (n) => `${n.est ? '≈ ' : ''}${narrow ? (n.id === 'used' ? 'Used here' : bandStyle(n).short || bandStyle(n).label) : bandStyle(n).label}`;
    const LBL = Math.min(W * 0.42, Math.max(...flow.sources.map((n) => textW(lblOf(n)))));
    const RLBL = Math.min(W * 0.32, Math.max(...flow.uses.map((n) => Math.max(textW(rLblOf(n)), textW('0.0 GW · 100%')))));
    const H = Math.max(240, 40 + flow.sources.length * 28);
    const top = 30, usable = H - top - 8;
    const k = (usable - GAP * Math.max(0, flow.sources.length - 1)) / flow.total; // px per MW
    const xL = LBL, xM = W / 2 - NODE / 2, xR = W - RLBL - NODE;
    const midH = flow.total * k, midY = top + (usable - midH) / 2;

    let y = top;
    const L = flow.sources.map((n) => { const h = Math.max(MIN, n.mw * k); const o = { ...n, y, h, ...bandStyle(n) }; y += h + GAP; return o; });
    const rGapTotal = GAP * Math.max(0, flow.uses.length - 1);
    let ry = top + (usable - (flow.total * k + rGapTotal)) / 2;
    const R = flow.uses.map((n) => { const h = Math.max(MIN, n.mw * k); const o = { ...n, y: ry, h, ...bandStyle(n) }; ry += h + GAP; return o; });

    const ribbon = (x0, y0, h0, x1, y1, h1) => {
      const c = (x0 + x1) / 2;
      return `M${x0},${y0} C${c},${y0} ${c},${y1} ${x1},${y1} L${x1},${y1 + h1} C${c},${y1 + h1} ${c},${y0 + h0} ${x0},${y0 + h0} Z`;
    };
    const pct = (mw) => Math.round((mw / flow.total) * 100);
    const USE_TIP = {
      homes: ', estimated from the retail market\'s standard half-hourly profile for home meters (RMDS), scaled to the yearly totals for homes from the CSO and the Utility Regulator',
      dc: `, the CSO's measured average for data centres in the Republic (${usage?.dataCentres?.quarter || 'latest quarter'}); they draw about the same day and night`,
      business: ', what\'s left of the island\'s use after homes and data centres: shops, offices, factories, farms, public services, and what\'s lost on the wires',
    };
    const tipOf = (n) => `${n.label}: ${n.est ? '≈ ' : ''}${fmt(n.mw)} MW (${pct(n.mw)}%)${n.detail ? ` over ${n.detail}` : ''}${n.src === 'estimate' ? ', estimated from the weather at each farm' : n.src === 'rest' ? ", what's left of demand after wind, solar and imports" : USE_TIP[n.id] || ''}`;

    // Estimated bands are hatched with a dashed outline; measured ones are solid.
    const hatchOf = new Map();
    for (const n of [...L, ...R]) if (n.est && !hatchOf.has(n.colour)) hatchOf.set(n.colour, `hatch${hatchOf.size}`);
    const defs = [...hatchOf].map(([c, id]) => `<pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="${c}" fill-opacity=".18"/><rect width="2.5" height="6" fill="${c}"/></pattern>`).join('');
    const fillOf = (n) => (n.est ? `url(#${hatchOf.get(n.colour)})` : n.colour);
    const estAttr = (n) => (n.est ? ` stroke="${n.colour}" class="est"` : '');

    let mY = midY, parts = defs ? `<defs>${defs}</defs>` : '';
    for (const n of L) {
      const h = n.mw * k;
      parts += `<path class="ribbon${n.est ? ' est' : ''}" d="${ribbon(xL + NODE, n.y, n.h, xM, mY, h)}" fill="${fillOf(n)}"${n.est ? ` stroke="${n.colour}"` : ''}><title>${esc(tipOf(n))}</title></path>`;
      mY += h;
    }
    let oY = midY;
    for (const n of R) {
      const h = n.mw * k;
      parts += `<path class="ribbon${n.est ? ' est' : ''}" d="${ribbon(xM + NODE, oY, h, xR, n.y, n.h)}" fill="${fillOf(n)}"${n.est ? ` stroke="${n.colour}"` : ''}><title>${esc(tipOf(n))}</title></path>`;
      oY += h;
    }
    // labels, nudged apart so small bands don't overlap
    const spread = (nodes, gap) => {
      const ys = nodes.map((n) => n.y + n.h / 2);
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
      return ys;
    };
    const ly = spread(L, 15), ry2 = spread(R, 30);
    const nodes = L.map((n, i) => `<rect x="${xL}" y="${n.y}" width="${NODE}" height="${n.h}" rx="2" fill="${fillOf(n)}"${estAttr(n)}/>
        <text class="flowLbl${n.est ? ' est' : ''}" x="${xL - 6}" y="${ly[i] + 4}" text-anchor="end">${n.est ? '≈ ' : ''}${esc(n.label)} <tspan class="flowPct">${pct(n.mw)}%</tspan></text>`).join('') +
      R.map((n, i) => `<rect x="${xR}" y="${n.y}" width="${NODE}" height="${n.h}" rx="2" fill="${fillOf(n)}"${estAttr(n)}/>
        <text class="flowLbl${n.est ? ' est' : ''}" x="${xR + NODE + 6}" y="${ry2[i] - 3}">${esc(rLblOf(n))}<tspan class="flowPct" x="${xR + NODE + 6}" dy="15">${fmt(n.mw / 1000, 1)} GW · ${pct(n.mw)}%</tspan></text>`).join('') +
      `<rect x="${xM}" y="${midY}" width="${NODE}" height="${midH}" rx="2" fill="#e8eef4"/>
       <text class="flowHead" x="${W / 2}" y="${top - 12}" text-anchor="middle">Island of Ireland · ${fmt(flow.total / 1000, 1)} GW</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="Where the island's electricity comes from and where it goes">${parts}${nodes}</svg>`;

    const est = flow.sources.some((n) => n.est);
    const split = flow.uses.some((n) => n.id === 'homes');
    const imp = flow.importMW, exp = flow.exportMW;
    $('#flowNote').textContent = [
      `${fmt((flow.total - imp) / 1000, 1)} GW made on the island${imp ? `, ${fmt(imp / 1000, 1)} GW imported` : ''}${exp ? `, ${fmt(exp / 1000, 1)} GW exported` : ''} over the links to Britain.`,
      flow.basis.startsWith('ENTSO-E') ? `Mix from ENTSO-E as of ${timeOf(flow.at)}; links from Elexon, live.`
        : est ? 'Hatched bands marked ≈ are estimates, not measured: wind and solar are worked out from the weather at each farm, and "Gas and other" is what\'s left of demand. Solid bands are measured. ENTSO-E\'s fuel mix replaces the estimates once it\'s switched on.' : '',
      split ? `Who uses it is an estimate too: nobody measures it live. Homes follow the standard half-hourly profile for home meters, scaled to a year's use by homes on the island (CSO ${usage.republic.year}, Utility Regulator ${usage.northernIreland.year}); data centres are the CSO's average for ${usage.dataCentres.quarter}; businesses and industry are the rest, losses on the wires included.` : '',
    ].filter(Boolean).join(' ');
  }

  // ---- the slim header: four numbers
  function stat(label, value, unit, sub, cls = '') {
    return `<div class="stat ${cls}"><div class="statK">${esc(label)}</div><div class="statV">${value}<small>${esc(unit)}</small></div>${sub ? `<div class="statS">${sub}</div>` : ''}</div>`;
  }

  // ---- grid vitals that used to be tiles, now under the 24-hour chart
  function vitals(lt) {
    const v = [];
    if (lt.frequency) v.push(`Frequency <b>${fmt(lt.frequency.v, 3)} Hz</b>`);
    if (lt.price) v.push(`Imbalance price <b>€${fmt(lt.price.v)}/MWh</b> <span class="muted">(half-hour to ${timeOf(lt.price.t)})</span>`);
    if (lt.co2Intensity) v.push(`Carbon <b>${fmt(lt.co2Intensity.v)} g/kWh</b>`);
    else if (lt.co2Emissions) v.push(`CO₂ <b>${fmt(lt.co2Emissions.v)} t/h</b> <span class="muted">(${timeOf(lt.co2Emissions.t)})</span>`);
    if (lt.snsp) v.push(`Non-synchronous share <b>${fmt(lt.snsp.v)}%</b>`);
    $('#vitals').innerHTML = v.join('<span class="sep">·</span>');
  }

  function render(L_, history) {
    // Readings older than an hour are not "now": treat them as missing.
    const lt = Object.fromEntries(Object.entries(L_.latest).map(([k, v]) => [k, v && !v.stale ? v : null]));
    if (L_.links.net?.stale) L_.links.net = null;
    $('#updated').textContent = `updated ${timeOf(L_.now)} · refreshes every minute`;

    const demand = lt.demand?.v, wind = lt.wind?.v, net = L_.links.net?.mw;
    const ni = L_.outages.NIE, esb = L_.outages.ESB;
    const windShare = wind != null && demand ? Math.round((wind / demand) * 100) : null;

    // Summary sentence
    const bits = [];
    if (demand != null) bits.push(`The island is using <b>${fmt(GW(demand), 1)} GW</b>`);
    if (windShare != null) bits.push(`wind is covering <b>${windShare}%</b> of it`);
    if (net != null) bits.push(Math.abs(net) < 20 ? 'the links to Britain are roughly balanced' : `<b>${fmt(Math.abs(net))} MW</b> is ${net > 0 ? 'coming in from' : 'going out to'} Britain`);
    // joined by hand: the bits themselves can hold commas ("1,231 MW")
    let sum = bits.length ? `${bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits.at(-1)}` : bits[0]}. ` : '';
    // Data centres draw about the same all day, so the CSO's average is a fair guess for "now".
    const dcLine = () => (dcUsage && demand ? `Data centres use roughly <b>${fmt(GW(dcUsage.mw), 1)} GW</b> of the ${fmt(GW(demand), 1)} GW, day and night (${Math.round((dcUsage.mw / demand) * 100)}% right now) <span class="estTag">estimate</span>. ` : '');
    sum += ni ? `In Northern Ireland, <b>${fmt(ni.off)} customers</b> are without power in ${fmt(ni.cuts)} unplanned ${ni.cuts === 1 ? 'cut' : 'cuts'}.` : '';
    if (!esb) sum += ' Republic of Ireland power cuts aren\'t shown yet.';
    const head = sum;
    $('#summary').innerHTML = head;
    baseReady.then(() => { // datacentres.json comes with the map
      const at = head.indexOf('In Northern Ireland') >= 0 ? head.indexOf('In Northern Ireland') : head.length;
      $('#summary').innerHTML = head.slice(0, at) + dcLine() + head.slice(at);
    });

    // Header strip
    const flow = L_.flow;
    const windBand = flow?.sources.find((n) => n.id === 'wind');
    // A measured wind reading is the same figure as the summary sentence. The flow's wind band can be
    // hours older (ENTSO-E's fuel mix lags its wind series), so it's only the fallback.
    const windMeasured = windShare != null;
    const windEst = !windMeasured && !!windBand?.est;
    const windPct = windMeasured ? windShare : windBand ? Math.round((windBand.mw / flow.total) * 100) : null;
    // Each figure says where it comes from: a source and time when measured, an "estimate" tag when not.
    const src = (name, t) => `<span class="statSrc">${esc(name)}${t ? `, ${timeOf(t)}` : ''}</span>`;
    const estTag = '<span class="estTag">estimate</span>';
    const nieAt = L_.sources.find((s) => s.id === 'outages.NIE')?.updated;
    const windSub = windMeasured ? `${fmt(GW(wind), 1)} GW · ${src(lt.wind.src, lt.wind.t)}`
      : !windBand ? ''
      : windEst ? `≈ ${fmt(GW(windBand.mw), 1)} GW · ${estTag} from the weather at each farm`
      : `${fmt(GW(windBand.mw), 1)} GW · ${src(windBand.src || 'ENTSO-E', flow.at)}`;
    $('#tiles').innerHTML = [
      stat('Using now', demand != null ? fmt(GW(demand), 1) : '—', 'GW', lt.demand ? src(lt.demand.src, lt.demand.t) : ''),
      stat('From wind', windPct != null ? `${windEst ? '≈ ' : ''}${windPct}` : '—', '%', windSub, `wind${windEst ? ' est' : ''}`),
      net == null ? stat('Links to Britain', '—', '', '')
        : stat(net >= 0 ? 'From Britain' : 'To Britain', fmt(Math.abs(net) / 1000, 2), 'GW', `over 3 undersea links · ${src('Elexon', L_.links.net.t)}`, 'links'),
      stat('Without power', fmt(ni?.off), '', `${fmt(ni?.cuts)} cuts · Northern Ireland only · ${src('NIE Networks', nieAt)}`, 'cuts'),
    ].join('');
    drawFlow(flow);
    vitals(lt);


    // Map
    drawOutages(L_.outages.list);
    drawLinks(L_.links);
    drawWeather(L_.weatherNow);
    baseReady.then(() => updateFarms(L_.farmWeather));

    // Warnings
    const ws = [...(L_.warnings.ie || []).map((w) => ({ ...w, src: 'Met Éireann' })), ...(L_.warnings.ni || []).map((w) => ({ ...w, src: 'Met Office' }))];
    // Shown as published (the Met Éireann and Met Office licences ask for that); expired ones dropped.
    const when = (t) => new Date(t).toLocaleString('en-IE', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit' });
    const live = ws.filter((w) => !w.expiry || Date.parse(w.expiry) > Date.now());
    $('#warnings').innerHTML = live.length ? live.map((w) => `<div class="warn ${esc(String(w.level).toLowerCase())}">
        <div class="h">${esc(w.headline || `${w.level} ${w.type} warning`)}</div>
        ${w.description && w.description !== w.headline ? `<div class="d">${esc(w.description)}</div>` : ''}
        <div class="a">${esc(w.areas.join(', '))}${w.onset ? ` · from ${esc(when(w.onset))}` : ''}${w.expiry ? ` until ${esc(when(w.expiry))}` : ''}</div>
        <div class="a">${[w.severity && `Severity: ${esc(w.severity)}`, w.certainty && `certainty: ${esc(w.certainty)}`, w.issued && `issued ${esc(when(w.issued))}`].filter(Boolean).join(' · ')}
          · ${w.link ? `<a href="${esc(w.link)}" rel="noopener">${esc(w.src)}</a>` : esc(w.src)}</div></div>`).join('')
      : '<p class="ok">No weather warnings in force from Met Éireann or the Met Office (Northern Ireland).</p>';

    // Gaps
    const missing = [];
    if (!esb) missing.push('<b>Republic of Ireland power cuts.</b> ESB Networks\' feed needs a key and a captcha; it needs their agreement.');
    const eir = L_.sources.find((s) => s.id === 'eirgrid');
    if (eir?.note) missing.push(`<b>Some EirGrid series are empty right now.</b> ${esc(eir.note.replace('No data from EirGrid right now for: ', ''))}. Their own dashboard shows the same gaps.`);
    missing.push('<b>Output of each power station and wind farm.</b> Not public in real time like Britain\'s Elexon data; ENTSO-E has large units with a delay (free token).');
    missing.push('<b>Output of each wind farm.</b> The map shows where they are and their size (OpenStreetMap), not what each is making now.');
    const ent = L_.sources.find((s) => s.id === 'entsoe');
    if (ent?.needsKey) missing.push('<b>Fuel mix, and a backup for demand and wind.</b> Comes from ENTSO-E once a free token is added (see the README).');
    else if (!L_.mix) missing.push('<b>Fuel mix.</b> ENTSO-E hasn\'t published recent figures for the Irish market yet.');
    $('#gaps').innerHTML = missing.map((m) => `<li>${m}</li>`).join('');

    // Charts
    const S = L_.series;
    const pick = (name, field) => (S[name] ? (field ? S[name][field] : Object.values(S[name])[0]) || [] : []);
    const hasData = (pts) => pts.some((p) => p[1] != null && Date.parse(p[0]) <= Date.now());
    const either = (a, b) => (hasData(a) ? a : b);
    lineChart($('#chartDemand'), [
      { name: hasData(pick('demand')) ? 'Demand' : 'Demand (ENTSO-E)', color: '#4fa3ff', points: either(pick('demand'), pick('entsoe', 'load')) },
      { name: 'Demand forecast', color: '#4fa3ff', dashed: true, width: 1.5, points: pick('demandForecast') },
      { name: 'Generation', color: '#e8eef4', width: 1.5, points: pick('generation') },
      { name: hasData(pick('wind')) ? 'Wind' : 'Wind (ENTSO-E)', color: '#2bb673', points: either(pick('wind'), pick('entsoe', 'wind')) },
      { name: hasData(pick('solar')) ? 'Solar' : 'Solar (ENTSO-E)', color: '#ffd54f', points: either(pick('solar'), pick('entsoe', 'solar')) },
    ], { yfmt: (v) => `${fmt(v / 1000, 1)} GW`, label: 'Demand and generation, last 24 hours', empty: 'No grid data from EirGrid or ENTSO-E yet' });

    lineChart($('#chartLinks'), [
      { name: 'East–West', color: '#a78bfa', points: pick('links', 'EWIC') },
      { name: 'Greenlink', color: '#2bb673', points: pick('links', 'Greenlink') },
      { name: 'Moyle', color: '#f2a93b', points: pick('links', 'Moyle') },
      { name: 'Net', color: '#e8eef4', width: 1.5, dashed: true, points: pick('links', 'net') },
    ], { zero: true, x1: Date.now(), yfmt: (v) => `${fmt(v)} MW`, label: 'Interconnector flows' });

    const hist = (history || []).map((h) => [h.t, h.niOff]);
    $('#histNote').textContent = history?.length
      ? `Recording since ${new Date(history[0].t).toLocaleString('en-IE', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. NIE doesn't publish a history, so this server saves a reading every 5 minutes.`
      : 'NIE doesn\'t publish a history, so this server saves a reading every 5 minutes. The first one arrives shortly after start-up.';
    lineChart($('#chartHistory'), [{ name: 'Customers off (unplanned)', color: '#ef5350', points: hist }],
      { x1: Date.now(), zero: true, minSpan: 100, label: 'Customers without power', empty: 'Collecting readings…' });

    // Table
    const list = L_.outages.list;
    $('#cutCount').textContent = `(${list.length})`;
    $('#cuts tbody').innerHTML = list.length ? list.map((o) => `<tr>
        <td>${esc(o.area)}</td><td><span class="tag ${o.planned ? 'planned' : 'fault'}">${o.planned ? 'Planned' : 'Fault'}</span></td>
        <td class="num">${fmt(o.customers)}</td><td>${esc(o.since || '—')}</td><td>${esc(o.back || 'Not given')}</td><td>${esc(o.operator)}</td></tr>`).join('')
      : '<tr><td colspan="6" class="muted">No power cuts reported.</td></tr>';

    // Sources
    $('#sources').innerHTML = L_.sources.map((s) => `<li class="${s.error ? 'err' : s.needsKey ? 'key' : ''}"><span class="st"></span>${esc(s.label)}
        <span class="muted">${s.error ? `error: ${esc(s.error)}` : s.needsKey ? 'not connected' : `updated ${agoOf(s.updated)}`}</span>
        ${s.note ? `<span class="n">${esc(s.note)}</span>` : ''}</li>`).join('');
  }

  // ------------------------------------------------------------------ past days
  // history/index.json and history/<date>.json sit next to the page: saved each morning by
  // tools/archive-day.mjs (a GitHub Action in the site repo). Hourly figures per Irish day.
  const past = { days: [], sel: null, cache: {} };
  const PAST_ORDER = ['wind', 'solar', 'hydro', 'biomass', 'gas', 'oil', 'coal', 'peat', 'storage', 'nuclear', 'other'];
  const fuelRank = (f) => (PAST_ORDER.includes(f) ? PAST_ORDER.indexOf(f) : PAST_ORDER.length);
  const dayName = (date, long) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IE',
    long ? { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' } : { timeZone: 'UTC', weekday: 'short', day: 'numeric' });
  const GWh = (mwh) => `${fmt(mwh / 1000, Math.abs(mwh) < 10000 ? 1 : 0)} GWh`;
  const fuelsOf = (totals) => Object.entries(totals.genMWh).filter(([, v]) => v > 0).sort((a, b) => fuelRank(a[0]) - fuelRank(b[0]));

  function drawPastBars() {
    const el = $('#pastBars');
    const days = past.days.slice(-30);
    if (!days.length) { el.innerHTML = ''; return; }
    const W = el.clientWidth || 600, H = 130, TOP = 16, BASE = H - 20;
    const height = (t) => fuelsOf(t).reduce((a, [, v]) => a + v, 0) + Math.max(0, t.importsMWh || 0);
    const max = Math.max(1, ...days.map((d) => height(d.totals)));
    const slot = Math.min(64, W / days.length), bw = Math.max(6, slot - 10);
    const bars = days.map((d, i) => {
      const x = i * slot + (slot - bw) / 2;
      const k = (BASE - TOP) / max;
      let y = BASE;
      const seg = (mwh, colour) => { const h = mwh * k; y -= h; return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${colour}"/>`; };
      const rects = fuelsOf(d.totals).map(([f, v]) => seg(v, (FUEL_STYLE[f] || FUEL_STYLE.other)[1])).join('')
        + (d.totals.importsMWh > 0 ? seg(d.totals.importsMWh, IMPORT_COLOUR) : '');
      const tip = `${dayName(d.date, true)}${d.totals.windPct != null ? `: wind ${d.totals.windPct}%` : ''}`;
      return `<g class="bar${d.date === past.sel ? ' sel' : ''}" data-date="${d.date}" role="button" tabindex="0" aria-label="${esc(tip)}"><title>${esc(tip)}</title>
        <rect class="hit" x="${(i * slot + 2).toFixed(1)}" y="2" width="${(slot - 4).toFixed(1)}" height="${H - 4}" rx="5" fill="transparent"/>${rects}
        ${d.totals.windPct != null ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle">${d.totals.windPct}%</text>` : ''}
        <text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(dayName(d.date))}</text></g>`;
    }).join('');
    el.innerHTML = `<svg viewBox="0 0 ${Math.max(W, days.length * slot)} ${H}" style="height:${H}px" role="group" aria-label="Energy by fuel for each saved day; the percentage is wind's share">${bars}</svg>`;
  }

  async function showDay(date) {
    past.sel = date;
    drawPastBars();
    const i = past.days.findIndex((d) => d.date === date);
    $('#pastNav').hidden = false;
    $('#pastDay').textContent = dayName(date, true);
    $('#pastPrev').disabled = i <= 0;
    $('#pastNext').disabled = i >= past.days.length - 1;
    const day = past.cache[date] ??= await fetch(`history/${date}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (past.sel !== date) return; // another day was picked meanwhile
    if (!day) { $('#pastSum').textContent = 'Couldn\'t load this day.'; $('#chartPast').innerHTML = ''; return; }

    const t = day.totals, n = day.hours.length, c = day.coverage;
    const fuels = fuelsOf(t);
    const parts = [];
    if (t.windPct != null) parts.push(`Wind made <b>${t.windPct}%</b> of the island's electricity, counting imports.`);
    const made = [...fuels].sort((a, b) => b[1] - a[1]).map(([f, v]) => `${(FUEL_STYLE[f] || [f])[0].toLowerCase()} ${GWh(v)}`);
    if (made.length) parts.push(`${made.join(', ').replace(/^./, (ch) => ch.toUpperCase())}.`);
    if (c.imports) parts.push(t.importsMWh >= 0 ? `${GWh(t.importsMWh)} came in from Britain.` : `${GWh(-t.importsMWh)} went out to Britain.`);
    if (t.peakDemand) parts.push(`Demand peaked at ${fmt(t.peakDemand.mw / 1000, 1)} GW at ${timeOf(t.peakDemand.t)}.`);
    const gaps = [['the fuel mix', c.gen], ['demand', c.demand], ['the links to Britain', c.imports]].filter(([, k]) => k < n);
    if (gaps.length) parts.push(`<span class="muted">Partly recorded: ${gaps.map(([what, k]) => `${what} for ${k} of ${n} hours`).join(', ')}.</span>`);
    $('#pastSum').innerHTML = parts.join(' ');

    const H1 = 3600000, x0 = Date.parse(day.hours[0].t), x1 = Date.parse(day.hours[n - 1].t) + H1;
    const at = (f) => day.hours.map((h) => [h.t, f(h)]);
    lineChart($('#chartPast'), [
      { name: 'Demand', color: '#4fa3ff', points: at((h) => h.demand) },
      ...fuels.map(([f]) => ({ name: (FUEL_STYLE[f] || [f])[0], color: (FUEL_STYLE[f] || FUEL_STYLE.other)[1], points: at((h) => h.gen?.[f] ?? null) })),
      { name: 'From Britain', color: IMPORT_COLOUR, dashed: true, width: 1.5, points: at((h) => h.imports) },
    ], { past: true, x0, x1, zero: true, yfmt: (v) => `${fmt(v / 1000, 1)} GW`, label: `Electricity on ${dayName(date, true)}, hour by hour`, empty: 'No readings saved for this day' });
  }

  async function loadPast() {
    const idx = await fetch('history/index.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    past.days = idx?.days || [];
    $('#chartPast').hidden = !past.days.length; // no blank chart space before the first day
    if (!past.days.length) {
      $('#pastNote').textContent = 'Each day is saved the next morning, hour by hour. The first one, 14 December, appears on 15 December.';
      return;
    }
    $('#pastNote').textContent = `Saved each morning, hour by hour, since ${dayName(past.days[0].date, true)}: fuel mix from ENTSO-E, links to Britain from Elexon, demand from EirGrid. Pick a day.`;
    showDay(past.days[past.days.length - 1].date);
  }

  $('#pastBars').addEventListener('click', (e) => { const g = e.target.closest('.bar'); if (g) showDay(g.dataset.date); });
  $('#pastBars').addEventListener('keydown', (e) => { const g = e.target.closest('.bar'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showDay(g.dataset.date); } });
  const step = (k) => { const i = past.days.findIndex((d) => d.date === past.sel) + k; if (past.days[i]) showDay(past.days[i].date); };
  $('#pastPrev').addEventListener('click', () => step(-1));
  $('#pastNext').addEventListener('click', () => step(1));
  loadPast();

  async function refresh() {
    try {
      const [live, history] = await Promise.all([
        fetch(`${API}/api/live`).then((r) => r.json()),
        fetch(`${API}/api/history`).then((r) => r.json()),
      ]);
      render(live, history);
    } catch (e) {
      $('#updated').textContent = `couldn't reach the server (${e.message})`;
    }
  }

  refresh();
  setInterval(refresh, 60000);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { refresh(); if (past.sel) showDay(past.sel); }, 300); });
})();
