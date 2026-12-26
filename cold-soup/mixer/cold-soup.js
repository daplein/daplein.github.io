// Cold Soup: builds any version of the bowl from swappable pieces.
//
//   ColdSoup.svg({ season: 'winter', rider: 'foiler', wing: 0.3, swell: 0.8, temp: 6, background: 'season', size: 256 })
//
// Everything is optional. temp is the air temperature in °C and picks the clothes. wing and swell go from 0 to 1 (for the biker, swell is the mountain's height). Returns SVG text.
//   ColdSoup.svg(ColdSoup.forConditions({ wind: 18, gust: 28, waves: 1, temp: 10, date: '2026-12-23' }).options)
// picks the picture from the day's wind and waves.
// Under 50 px it switches by itself to a simpler drawing. The bowl's shape never changes.
{
  const P = globalThis.COLD_SOUP_PARTS;

  const SEASONS = {
    spring:  { name: 'Spring', hill: ['#7fb89a', '#2d7a62', 'gorse'], colour: '#c3e3da', bowl: '#fffaf0', stripe: '#4d9270', sea: ['#1c7c8c', '#125f70'], wave: ['#1f93a3', '#0c4a5c'], bits: ['gorse', 'daisy', 'gorse', 'daisy'] },
    summer:  { name: 'Summer', hill: ['#6fa592', '#2d7a62', 'gorse'], colour: '#ffd977', bowl: '#fffaf0', stripe: '#ff7a4d', sea: ['#1c7c8c', '#125f70'], wave: ['#1f93a3', '#0c4a5c'], sun: true },
    autumn:  { name: 'Autumn', hill: ['#a8794a', '#6e5a34', 'leafRed'], colour: '#f3b98a', bowl: '#fffaf0', stripe: '#d9562c', sea: ['#3f8783', '#23525c'], wave: ['#3f8783', '#173c48'], bits: ['leafRed', 'leafGold', 'leafGold', 'leafRed'] },
    winter:  { name: 'Winter', hill: ['#6f93a8', '#e8f1f4', 'snow'], colour: '#8db9cc', bowl: '#fffaf0', stripe: '#24506b', sea: ['#2f86a3', '#1b5876'], wave: ['#2f86a3', '#123f5a'], snow: true, hat: 'bobbleHat' },
    patrick: { name: "St Patrick's Day", hill: ['#8cc0a0', '#4d9b74', 'shamrockLight'], colour: '#d7ecc8', bowl: '#2d7a62', stripe: '#ffcf4a', sea: ['#1c7c8c', '#125f70'], wave: ['#1f93a3', '#0c4a5c'], bits: ['shamrock', 'shamrockLight', 'shamrockLight', 'shamrock'], hat: 'topHat' }
  };
  const RIDERS = { foiler: 'Wing foiler', sup: 'Paddle boarder', efoiler: 'E-foiler', biker: 'E-mountain biker', paddler: 'Paddle surfer', classic: 'Cold Soup wave', supsurfer: 'Paddle surfer on the wave', snowboarder: 'Snowboarder' };
  const FLAT = ['sup', 'efoiler']; // always on flat water, so they ignore swell
  const BACKGROUNDS = { season: 'Season colour', sky: 'Sky', sunset: 'Sunset', coast: 'Wicklow coast', storm: 'Storm', none: 'None' };

  // The picture is a square in the bowl's own coordinates: rim at y 545, centre at x 450.5.
  const BOX = [36.7, 7.1, 827.6, 827.6];
  const SEA = 'translate(63.4 3.1) scale(6.4516)'; // the water and foiler are drawn on a 120-wide grid
  const n = v => +v.toFixed(2);
  const mix = (a, b, t) => a + (b - a) * t;
  let made = 0;

  function water(swell, small, [back, front]) {
    const a = swell * (small ? 0.95 : 1.33), y = v => n(79 - (79 - v) * a), f = v => n(79 - (79 - v) * Math.min(1, 0.45 + a * 0.55));
    const lines = small || a < 0.45 ? '' :
      `<g fill="none" stroke="#7fd0d2" stroke-width="1.700" stroke-linecap="round"><path d="M83 ${y(46.5)}C75 ${y(49)} 70 ${y(59)} 61 ${y(67.5)}"/><path d="M94 ${y(52)}C87 ${y(55)} 83 ${y(64)} 76 ${y(71)}"/></g>`;
    return {
      back: `<g transform="${SEA}"><path fill="${back}" d="M13.300 85C24 80 36 ${y(77)} 47 ${y(71.5)}C62 ${y(64)} 70 ${y(40)} 86 ${y(40)}C98 ${y(40)} 104 ${y(60)} 106.700 85Z"/>${lines}</g>`,
      front: `<g transform="${SEA}"><path fill="${front}" d="M13.300 85C20 ${f(77)} 28 ${f(74)} 38 ${f(74)}C52 ${f(74)} 60 ${f(77.5)} 74 ${f(76.5)}C86 ${f(75.5)} 93 ${f(71.5)} 99 ${f(74)}C103 ${f(76)} 105 80 106.700 85Z"/></g>`,
      line: f(75.5), a
    };
  }

  // ---- Clothes, from the air temperature in °C. Change the numbers here.
  const WARMTH = { shortsOnWater: 22, shortWetsuit: 20, shortsOnLand: 20, longSleeves: 12, bootsAndGloves: 8 };
  const TYPICAL = { spring: 12, summer: 20, autumn: 14, winter: 6, patrick: 10 }; // used when no temperature is given
  function outfit(rider, temp) {
    const t = WARMTH;
    if (rider === 'biker') return temp >= t.shortsOnLand ? 'tshirt' : temp >= t.longSleeves ? 'sleeves' : 'cold';
    if (rider === 'sup') return temp >= t.shortsOnLand ? 'tshirt' : temp >= t.bootsAndGloves ? 'full' : 'cold';
    return temp >= t.shortsOnWater ? 'tshirt' : temp >= t.shortWetsuit ? 'short' : temp >= t.bootsAndGloves ? 'full' : 'cold';
  }
  const dressed = (rider, temp) => ({ ...P.riders[rider], ...P.riders[rider].wear[outfit(rider, temp)] });
  const HAS_CLOTHES = ['foiler', 'sup', 'efoiler', 'biker']; // the paddle surfer is a silhouette
  function clothes(o) {
    const c = clean(o);
    if (!HAS_CLOTHES.includes(c.rider)) return '';
    return { tshirt: 'shorts and a T-shirt', short: 'a short wetsuit', full: 'a full wetsuit', sleeves: 'shorts and a long-sleeved jersey',
      cold: c.rider === 'biker' ? 'a jacket and long trousers' : 'a full wetsuit with boots and gloves' }[outfit(c.rider, c.temp)];
  }

  // Hats follow the tilt of the head: over hair for everyone, higher up on the biker's full-face helmet.
  const HAT_AT = {
    bobbleHat: { from: '-348 -306', head: 'translate(570 172) rotate(10) scale(2)', surfer: 'translate(348 297) scale(.680)' },
    topHat: { from: '-350 -291', head: 'translate(570 164) rotate(10) scale(1.620)', helmet: 'translate(570 150) rotate(9) scale(2.350 2)', surfer: 'translate(348 296) scale(.620)' }
  };
  // A woolly hat stretched over the full-face helmet, sitting just above the goggles.
  const HELMET_BEANIE = '<path fill="#ff7a4d" d="M508 148C508 110 538 86 574 88C612 90 636 122 630 164Z"/><path fill="none" stroke="#e0602f" stroke-width="5" stroke-linecap="round" d="M544 106C536 114 532 124 531 134M572 100V134M601 106C608 116 611 128 610 142"/><path fill="none" stroke="#fffaf0" stroke-width="22" stroke-linecap="round" d="M508 146C546 136 594 141 630 162"/><circle cx="577" cy="82" r="17" fill="#fffaf0"/>';
  const wearHat = (s, on = 'head') => s.hat === 'bobbleHat' && on === 'helmet' ? HELMET_BEANIE : s.hat ? `<g transform="${HAT_AT[s.hat][on]} translate(${HAT_AT[s.hat].from})">${P[s.hat]}</g>` : '';

  function foiler(wing, w, s, temp) {
    const body = P.wingRider[outfit('foiler', temp)];
    const k = mix(0.62, 1.62, wing), a = Math.min(w.a, 1.33);
    const right = -1.5 + 0.088 * (806 + 442 * k), left = Math.max(0, right - 116); // keep a big wing inside the picture
    return `<g transform="${SEA}"><svg width="130" height="${w.line}" overflow="hidden"><g transform="translate(${n(-1.5 - left)} ${n(14.5 + 2.5 * (1 - Math.min(a, 1)))}) scale(.088) rotate(${n(-8 * a)} 640 500)">` +
      `${P.grip}<g transform="translate(806 150) scale(${n(k / 1.4)}) translate(-806 -150)">${P.wingFlying}</g>${s.hat ? `${body.replace(P.helmet, P.hair)}<g transform="rotate(3 640 500)">${wearHat(s)}</g>` : body}</g></svg></g>`;
  }
  const surfer = s => `<path fill="${s.surfer || '#0c2f3f'}" fill-rule="evenodd" d="${P.surfer}"/>${wearHat(s, 'surfer')}`;
  const paddler = (w, s) => `<g transform="translate(${n(150 - 25 * w.a)} ${n(-14 - 62 * w.a)}) rotate(${n(-7 * w.a)} 290 520)">${surfer(s)}</g>`;

  // The flat-water riders: each has a back, a head that can swap hats, and a front.
  function figure(rider, s, small, temp) {
    const f = dressed(rider, temp), hat = small ? '' : wearHat(s);
    return `<g transform="translate(${f.x} ${f.y}) scale(${f.k})">${f.back}${f.head}${hat ? f.hatted + hat : f.plain}${f.headEnd}${f.front}</g>`;
  }
  // The mountain for the biker: height 0 is a flat trail, 1 a big steep hill. Same edges as the bowl's rim.
  function mountain(height, s, small, temp) {
    const [far, near, bit] = s.hill, X = 425, deg = 17 * height, top = n(478 - 262 * height), Yc = 508 - 72 * height;
    const y = x => n(Yc - (x - X) * Math.tan(deg * Math.PI / 180)), p = v => n(545 - (545 - top) * v);
    const peak = `<path fill="${far}" d="M250 545C400 ${p(.12)} 520 ${p(.55)} 612 ${p(.95)}C632 ${p(1.02)} 652 ${p(1.02)} 668 ${p(.93)}C700 ${p(.7)} 738 ${p(.3)} 753 545Z"/>` +
      (height < .3 ? '' : `<path fill="${s.snow ? '#fffaf0' : '#d9d3c2'}" d="M571 ${p(.78)}C586 ${p(.84)} 600 ${p(.9)} 612 ${p(.95)}C632 ${p(1.02)} 652 ${p(1.02)} 668 ${p(.93)}C678 ${p(.86)} 688 ${p(.79)} 697 ${p(.71)}L676 ${p(.76)}L660 ${p(.66)}L640 ${p(.77)}L618 ${p(.68)}L600 ${p(.79)}Z"/>`);
    const edge = `C165 ${n(y(230) + 14)} 205 ${y(205)} 250 ${y(250)}L600 ${y(600)}C670 ${y(662)} 728 ${n(y(640) + 22)} 753 545`;
    const ground = `<path fill="${near}" d="M148 545${edge}Z"/><path fill="none" stroke="#c79a62" stroke-width="13" stroke-linecap="round" d="M196 ${n(y(196) + 9)}L250 ${n(y(250) + 5)}L600 ${n(y(600) + 5)}L640 ${n(y(640) + 8)}"/>`;
    const rock = (x, k) => `<path fill="#9aa7ad" transform="translate(${x} ${n(y(x) + 4)}) rotate(${n(-deg)}) scale(${k})" d="M-26 6L-20 -14L-4 -24L16 -18L27 6Z"/>`;
    const plants = [[330, 30, .55], [480, 38, .7], [560, 62, .55], [640, 58, .75], [690, 90, .55]].filter(([x, d]) => y(x) + d < 522)
      .map(([x, d, k]) => `<g transform="translate(${x} ${n(y(x) + d)}) scale(${k})">${bit === 'snow' ? '<path fill="#1f5c4c" d="M0 -46L26 2H-26ZM-5 0H5V14H-5Z"/>' : P.bits[bit]}</g>`).join('');
    const f = dressed('biker', temp), place = art => `<g transform="translate(${X} ${n(Yc + 2)}) rotate(${n(-deg)}) scale(.68)">${art}</g>`;
    const hat = small ? '' : wearHat(s, 'helmet');
    return peak + ground + (small ? '' : rock(655, .9) + plants) +
      place(f.back + f.head + (hat ? f.hatted + hat : f.plain) + f.headEnd + f.front + (small ? '' : f.splash));
  }

  // Snowy peaks and a snowboarder in the air above them. swell is the height of the mountains.
  function snowPeaks(height, s, small) {
    const top = n(150 + 130 * (1 - height)), y = v => n(545 - (545 - top) * v), f = P.riders.snowboarder, art = f.wear.cold, hat = small ? '' : wearHat(s);
    const tree = (x, v, k) => `<path fill="#1f5c4c" transform="translate(${x} ${y(v)}) scale(${k})" d="M0 -58L20 -22H11L30 14H-30L-11 -22H-20ZM-5 14H5V26H-5Z"/>`;
    return `<path fill="#7fa9b5" d="M190 545L330 ${y(.5)}L392 ${y(.36)}L470 545Z"/><path fill="#fffaf0" d="M330 ${y(.5)}L392 ${y(.36)}L366 ${y(.33)}L346 ${y(.38)}L322 ${y(.31)}L300 ${y(.38)}L280 ${y(.33)}Z"/>` +
      `<path fill="#2f6678" d="M330 545L566 ${y(.8)}L606 ${y(.88)}L640 ${y(.8)}L753 545Z"/><path fill="#fffaf0" d="M470 ${y(.47)}L566 ${y(.8)}L606 ${y(.88)}L640 ${y(.8)}L694 ${y(.42)}L664 ${y(.5)}L640 ${y(.4)}L606 ${y(.54)}L574 ${y(.4)}L540 ${y(.52)}L512 ${y(.4)}Z"/><path fill="#bcd9df" d="M606 ${y(.88)}L640 ${y(.8)}L694 ${y(.42)}L664 ${y(.5)}L640 ${y(.4)}L622 ${y(.48)}Z"/>` +
      `<path fill="#fffaf0" d="M148 545C190 ${y(.1)} 260 ${y(.08)} 330 ${y(.12)}C430 ${y(.17)} 520 ${y(.1)} 590 ${y(.2)}C650 ${y(.28)} 726 ${y(.2)} 753 545Z"/><path fill="none" stroke="#bcd9df" stroke-width="8" stroke-linecap="round" d="M250 ${y(.05)}C330 ${y(.04)} 400 ${y(.09)} 470 ${y(.07)}M560 ${y(.08)}C610 ${y(.12)} 650 ${y(.13)} 690 ${y(.1)}"/>` +
      (small ? '' : tree(214, .12, .8) + tree(252, .13, 1) + tree(676, .25, .9)) +
      `<g transform="translate(${f.x - 30} ${f.y + 24}) rotate(24) scale(${f.k})">${art.back}${f.head}${hat ? f.hatted + hat : f.plain}${f.headEnd}${art.front}</g>` +
      (small ? '' : `<g fill="#fffaf0"><circle cx="560" cy="452" r="9"/><circle cx="584" cy="470" r="6"/><circle cx="546" cy="474" r="6"/><circle cx="574" cy="434" r="5"/><circle cx="604" cy="450" r="5"/></g>`);
  }
  // The paddle surfer on the breaking wave, drawn like the other riders.
  function supsurfer(s, small) {
    const f = P.riders.supsurfer, art = f.wear.tshirt, hat = small ? '' : wearHat(s);
    return `<g transform="translate(${f.x} ${f.y}) rotate(-9) scale(${f.k})">${art.back}${f.head}${hat ? f.hatted + hat : f.plain}${f.headEnd}${art.front}</g>`;
  }

  const wave = (s, id, small) => `<path fill="url(#${id}w)" d="${P.wave}"/>` + (small ? '' :
    `<path fill="none" stroke="#fffaf0" stroke-width="13" stroke-linecap="round" d="M314 268C362 190 422 152 502 152C560 152 612 180 652 224"/><path fill="none" stroke="#7fd0d2" stroke-width="9" stroke-linecap="round" d="M452 214C520 250 540 320 520 390C504 440 470 480 420 508M560 220C620 290 632 380 602 470M646 290C682 360 688 430 676 500"/>${s.snow ? P.snowcap : ''}`);

  // Where flowers, leaves, snow and the sun go, so they stay clear of the rider and wing.
  const SPOTS = {
    foiler:  [[150, 170, 1.15, -14], [225, 95, .85, 24], [118, 290, .8, -30], [806, 360, .9, 20]],
    paddler: [[190, 210, 1.15, -14], [265, 140, .85, 24], [720, 200, 1.1, 20], [650, 125, .8, -30]],
    classic: [[190, 250, 1.15, -14], [250, 184, .8, 24], [160, 340, .75, -24], [770, 226, 1, 20]]
  };
  const SUN = { foiler: [165, 190, 72], paddler: [640, 215, 88], classic: [318, 300, 118] };
  const SNOW = {
    foiler:  [[130, 180, 1], [215, 110, .8], [110, 310, .9], [290, 60, .9], [800, 380, 1], [825, 290, .7], [170, 430, .7], [390, 90, .6]],
    paddler: [[170, 190, 1], [260, 120, .8], [130, 330, .9], [420, 90, .8], [700, 170, 1], [770, 300, .8], [620, 90, .7], [230, 380, .6]],
    classic: [[150, 190, 1], [226, 226, .8], [140, 310, .9], [270, 150, .9], [740, 170, 1], [790, 280, .8], [170, 420, .7], [660, 110, .7]]
  };
  const around = (s, rider, background) =>
    (s.sun && background !== 'storm' ? `<circle cx="${SUN[rider][0]}" cy="${SUN[rider][1]}" r="${SUN[rider][2]}" fill="#fff3cf"/>` : '') +
    (s.snow ? SNOW[rider].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${P.bits.snow}</g>`).join('') : '') +
    (s.bits ? SPOTS[rider].map(([x, y, k, r], i) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">${P.bits[s.bits[i]]}</g>`).join('') : '');

  for (const t of [SPOTS, SUN, SNOW]) for (const r of [...FLAT, 'biker']) t[r] = t.paddler;
  for (const r of [...FLAT, 'biker']) SUN[r] = [716, 196, 76];
  SPOTS.biker = [[130, 300, 1.15, -14], [600, 95, .85, 24], [760, 230, 1.1, 20], [690, 130, .8, -30]];
  SNOW.biker = [[110, 250, 1], [140, 130, .8], [100, 390, .9], [470, 60, .8], [700, 130, 1], [780, 270, .8], [600, 110, .7], [150, 330, .6]];

  for (const t of [SPOTS, SUN, SNOW]) { t.supsurfer = t.classic; t.snowboarder = t.biker; }
  SUN.snowboarder = [205, 190, 76];

  const FILL = 'M36 6H865V836H36Z';
  const sky = (id, top, low) => `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".62" stop-color="${low}"/></linearGradient>`;
  function backdrop(kind, s, id) {
    if (kind === 'none') return ['', ''];
    if (kind === 'sunset') return [sky(id, '#e98a7a', '#ffd9a0'), `<path fill="url(#${id}s)" d="${FILL}"/>`];
    if (kind === 'coast') return [sky(id, '#7cc4cf', '#fbe3b4'), `<path fill="url(#${id}s)" d="${FILL}"/><path fill="#a9cbbd" d="M36 500C90 470 130 440 180 390C204 366 216 336 240 324C270 336 286 372 326 392C430 440 540 480 660 500Z"/><path fill="#6fa592" d="M440 502C580 450 740 430 865 380V502Z"/><path fill="#3a9aa6" d="M36 498H865V836H36Z"/><path fill="none" stroke="#bfe3df" stroke-width="7" stroke-linecap="round" opacity=".7" d="M60 640q22 -9 44 0t44 0M770 600q18 -9 36 0t36 0M740 770q22 -9 44 0t44 0M90 790q22 -9 44 0t44 0"/>`];
    return ['', `<path fill="${{ season: s.colour, sky: '#8fd0d3', storm: '#8ba3ad' }[kind]}" d="${FILL}"/>`];
  }

  function bowl(season, s, id, small) {
    const paint = small ? `<path fill="${s.stripe}" d="M120 592H780V654H120Z"/>` : P.bands[season];
    return `<path fill="${s.bowl}" d="${P.bowl}"/><g clip-path="url(#${id}b)">${paint}<path fill="#0c2f3f" opacity=".13" d="M560 540H790V800H450C590 740 604 640 560 540Z"/></g>`;
  }

  const DEFAULTS = { season: 'summer', rider: 'foiler', wing: 0.5, swell: 0.75, background: 'season' };
  const pick = (table, v, d) => Object.hasOwn(table, v) ? v : d;
  const unit = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(1, Math.max(0, +v)) : d;
  function clean(o = {}) {
    const season = pick(SEASONS, o.season, DEFAULTS.season), temp = Number.isFinite(+o.temp) && o.temp !== null && o.temp !== '' ? Math.min(35, Math.max(-10, +o.temp)) : TYPICAL[season];
    return { season, temp, rider: pick(RIDERS, o.rider, DEFAULTS.rider), wing: unit(o.wing, DEFAULTS.wing), swell: unit(o.swell, DEFAULTS.swell), background: pick(BACKGROUNDS, o.background, DEFAULTS.background) };
  }

  function describe(o) {
    const c = clean(o), sea = c.swell < .12 ? 'flat water' : c.swell < .5 ? 'a small swell' : 'a big swell';
    return `${SEASONS[c.season].name} bowl: ` + (c.rider === 'classic' || c.rider === 'supsurfer' ? 'a paddle surfer on a breaking wave' : c.rider === 'snowboarder' ? 'a snowboarder in the air above snowy mountains'
      : c.rider === 'paddler' ? `a paddle surfer on ${sea}` : c.rider === 'biker' ? `an e-mountain biker in a full-face helmet ${c.swell < .12 ? 'on a flat trail' : c.swell < .5 ? 'riding down a small hill' : 'riding down a big mountain'}` : FLAT.includes(c.rider) ? `${{ sup: 'a paddle boarder standing tall', efoiler: 'an e-foiler' }[c.rider]} on flat water` : `a wing foiler with a ${c.wing < .33 ? 'small' : c.wing < .7 ? 'medium' : 'big'} wing on ${sea}`);
  }

  const describeAll = o => describe(o) + (clothes(o) ? `, wearing ${clothes(o)}` : '');

  function svg(options = {}) {
    const c = clean(options), s = { ...SEASONS[c.season], surfer: options.surfer }, id = `cs${++made}`;
    const size = Number(options.size) > 0 ? Number(options.size) : 512, small = options.simple ?? size < 50, corner = options.corner ?? 0.24;
    const w = water(FLAT.includes(c.rider) ? 0 : c.swell, small, s.sea), [defs, back] = backdrop(c.background, s, id);
    const scene = c.rider === 'classic' ? wave(s, id, small) + surfer(small ? { surfer: s.surfer } : s)
      : c.rider === 'supsurfer' ? `<path fill="${s.wave[1]}" d="M148 545C190 520 260 514 330 512H737C746 522 750 532 753 545Z"/>` + wave(s, id, small) + supsurfer(s, small)
      : c.rider === 'snowboarder' ? snowPeaks(c.swell, s, small)
      : c.rider === 'biker' ? mountain(c.swell, s, small, c.temp)
      : FLAT.includes(c.rider) ? w.back + figure(c.rider, s, small, c.temp) + w.front
      : c.rider === 'paddler' ? w.back + paddler(w, small ? { surfer: s.surfer } : s) + w.front
      : small ? w.back + `<g transform="${SEA}"><g transform="translate(${n(52 + 4 * (1 - c.wing))} ${n(33 + 8 * (1 - c.swell))}) rotate(-12) scale(${n(mix(.44, .76, c.wing))})">${P.wingFront}</g></g>` + w.front
      : w.back + foiler(c.wing, w, s, c.temp) + w.front;
    // living: flat soup underneath, and everything above it can sink and rise (see the home page's CSS).
    const flat = options.living && water(0, false, s.sea);
    const living = art => `<g clip-path="url(#${id}r)"><g class="flat">${flat.back}${flat.front}<g class="swirl" fill="none" stroke="#7fd0d2" stroke-width="7" stroke-linecap="round"><path d="M300 516C360 502 520 502 590 517"/><path d="M360 531C420 521 500 522 548 532"/></g></g><g class="rise">${art}</g></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${options.tight ? Math.round(size * 753 / 829) : size}" viewBox="${(options.tight ? [36, 40, 829, 753] : BOX).join(' ')}" role="img" aria-label="${describeAll(c)}">` +
      `<defs>${defs}<linearGradient id="${id}w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s.wave[0]}"/><stop offset="1" stop-color="${s.wave[1]}"/></linearGradient>` +
      `<clipPath id="${id}b"><path d="${P.bowl}"/></clipPath>${options.living ? `<clipPath id="${id}r"><path d="M-100 -200H1000V546H-100Z"/></clipPath>` : ''}<clipPath id="${id}c"><rect x="${BOX[0]}" y="${BOX[1]}" width="${BOX[2]}" height="${BOX[3]}" rx="${n(BOX[2] * corner)}"/></clipPath></defs>` +
      `<g clip-path="url(#${id}c)">${back}${small || options.decor === false ? '' : around(s, c.rider, c.background)}${options.living ? living(scene) : scene}${bowl(c.season, s, id, small)}</g></svg>`;
  }

  // ---- Conditions to picture. Wind in knots, waves in metres, date as 'YYYY-MM-DD'.
  // The wind limits are Wing Alert's own (config/settings.yaml). Change the choices here.
  const RULES = { minWind: 10, maxWind: 40, maxGust: 45, smallestWingAt: 30, bigWaves: 2, surfWaves: 0.5, paddleWind: 15 };
  const FLAT_DAYS = ['sup', 'efoiler', 'biker']; // take turns, a different one each day

  function seasonOf(date) {
    const [, m, d] = date.split('-').map(Number);
    return m === 3 && d === 17 ? 'patrick' : ['winter', 'spring', 'summer', 'autumn'][Math.floor((m % 12) / 3)];
  }

  // foilable: false when the wind doesn't suit any spot. Returns { options, why }; pass options to svg().
  function forConditions({ wind, gust = wind, waves = 0, temp, foilable = true, date }) {
    const R = RULES, day = Math.floor(Date.parse(date) / 864e5), swell = n(Math.min(1, Math.max(0, waves / R.bigWaves)));
    const make = (rider, why, more) => ({ options: clean({ season: seasonOf(date), temp, rider, swell, wing: .5, background: 'season', ...more }), why });
    if (wind > R.maxWind || gust > R.maxGust) return make('biker', 'Too windy to be on the water, so take the bike.', { background: 'storm', swell: .75 });
    if (foilable && wind >= R.minWind) {
      const wing = n(Math.min(1, Math.max(0, (R.smallestWingAt - wind) / (R.smallestWingAt - R.minWind))));
      return make('foiler', wing > .7 ? 'Light wind, so the really big wing.' : wing < .33 ? 'Strong wind, so the small wing.' : 'Good wind for the medium wing.', { wing });
    }
    const start = wind >= R.minWind ? "The wind doesn't suit any spot" : 'Not enough wind to foil';
    if (wind > R.paddleWind) return make('biker', `${start}, and it's too windy to paddle, so take the bike.`, { swell: .75 });
    if (waves >= R.surfWaves) return make('paddler', `${start}, but there are waves to paddle surf.`);
    const rider = FLAT_DAYS[((day % 3) + 3) % 3];
    return make(rider, `${start} and the water is flat: ${{ sup: 'a paddle boarding day', efoiler: 'an e-foil day', biker: 'a mountain bike day' }[rider]}.`, { swell: rider === 'biker' ? .75 : 0 });
  }

  globalThis.ColdSoup = { svg, clothes, outfit, WARMTH, TYPICAL, HAS_CLOTHES, forConditions, seasonOf, RULES, describe: describeAll, clean, SEASONS, RIDERS, FLAT, BACKGROUNDS, DEFAULTS };
}
