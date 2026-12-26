// Cold Soup scenery: the Wicklow coast behind the bowl, by season, weather and time of day.
//
//   ColdSoup.scene({ season: 'winter', sky: 'snow', time: 'day', wind: 12, waves: 0.6 })   the background, as SVG text
//   ColdSoup.surprise()    a made-up but believable day: { season, sky, time, wind, waves, temp, rider }
//   ColdSoup.dayBowl(day)  the matching bowl, with no background of its own
{
  const C = globalThis.ColdSoup, n = v => +v.toFixed(1);
  const SKIES = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Storm', snow: 'Snow' };
  const TIMES = { day: 'Day', sunset: 'Sunset', night: 'Night' };

  // far hill, middle hill, headland, headland in shade
  const LAND = {
    spring: ['#a9cfbd', '#7fb89a', '#3b8a68', '#2d7059'], summer: ['#a9cbbd', '#6fa592', '#2d7a62', '#1f5c4c'],
    autumn: ['#c4b79d', '#b98d5c', '#9a5f33', '#74452a'], winter: ['#c3d5dd', '#a9c1cb', '#e8f1f4', '#bfd2da'],
    patrick: ['#a5d3b5', '#6cb389', '#2f8a5f', '#23704c']
  };
  const CLEAR = { spring: ['#8fd0d3', '#f4efc4'], summer: ['#68c3d3', '#ffe3a1'], autumn: ['#8fbcc0', '#f8cf9b'], winter: ['#9cc9dc', '#f3e6d8'], patrick: ['#8fd0d3', '#e6f0c8'] };
  const SKY = { cloudy: ['#a3c0c7', '#e6e3d2'], rain: ['#8eabb3', '#c5d0cb'], storm: ['#3a505b', '#6f868c'], snow: ['#a5becb', '#e8eff1'] };
  const SEA = { clear: ['#3a9aa6', '#0f5a6c'], cloudy: ['#4a8f9a', '#175465'], rain: ['#477e8a', '#1b4a59'], storm: ['#39636f', '#122f3b'], snow: ['#5591a5', '#1b5068'] };

  // Mix a colour towards night.
  const dim = (c, t) => '#' + [1, 3, 5].map((i, k) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - t) + [8, 28, 42][k] * t).toString(16).padStart(2, '0')).join('');
  const dark = o => o.time === 'night' || o.sky === 'storm'; // light lettering on these
  const skyColours = o => o.time === 'night' ? (o.sky === 'clear' ? ['#0b2233', '#2f6075'] : ['#14262f', '#3b5560'])
    : o.time === 'sunset' && o.sky !== 'storm' ? (o.sky === 'clear' ? ['#ea9080', '#ffdca4'] : ['#cf918a', '#f1cba6'])
    : o.sky === 'clear' ? CLEAR[o.season] : SKY[o.sky];

  // The same "random" places every time, so the scene doesn't jump about.
  const spread = (count, seed) => { let s = seed; const next = () => (s = (s * 16807) % 2147483647) / 2147483647; return Array.from({ length: count }, () => [next(), next(), next()]); };
  const cloud = (x, y, k, c) => `<path fill="${c}" transform="translate(${x} ${y}) scale(${k})" d="M-110 30C-138 30 -146 -4 -116 -10C-116 -42 -70 -52 -52 -28C-38 -64 26 -64 38 -26C62 -46 104 -30 100 -4C130 -2 128 30 102 30Z"/>`;

  function clouds(o) {
    if (o.sky === 'clear') return o.season === 'summer' || o.time === 'night' ? '' : `<g class="drift">${cloud(560, 120, .7, '#fffaf0')}${cloud(1330, 90, .8, '#fffaf0')}</g>`;
    const c = o.sky === 'storm' ? ['#2b3d47', '#33474f'] : o.time === 'night' ? ['#2a3f4a', '#334b57'] : o.sky === 'rain' ? ['#75939c', '#86a2aa'] : ['#f3f1e6', '#dfe5df'];
    return `<g class="drift">${cloud(140, 60, 1.5, c[1])}${cloud(620, 70, 1.3, c[0])}${cloud(860, 190, .9, c[1])}${cloud(1090, 50, 1.6, c[1])}${cloud(1370, 150, 1.2, c[0])}</g>`;
  }
  function light(o) {
    if (o.time === 'night') return (o.sky !== 'clear' ? '' : spread(46, 77).map(([x, y, r]) => `<circle cx="${n(x * 1440)}" cy="${n(y * 390)}" r="${n(1.2 + r * 1.8)}" fill="#fff3cf"/>`).join('')) +
      (['storm', 'rain'].includes(o.sky) ? '' : '<path fill="#fff3cf" transform="translate(212 164) scale(.78)" d="M700 96A58 58 0 1 0 756 178A70 70 0 0 1 700 96Z"/>');
    if (['storm', 'rain', 'snow'].includes(o.sky)) return '';
    return o.time === 'sunset' ? '<circle cx="650" cy="462" r="84" fill="#fff0c2"/>' : o.season === 'summer' ? '<circle cx="768" cy="268" r="60" fill="#fff3cf"/>' : '<circle cx="768" cy="290" r="56" fill="#fff3cf"/>';
  }
  const rainbow = o => o.season === 'patrick' && o.time === 'day' && o.sky !== 'storm'
    ? `<g fill="none" stroke-width="15" opacity=".75">${['#e0405a', '#ff7a4d', '#ffcf4a', '#4d9b74', '#1c7c8c', '#6a5a9c'].map((c, i) => `<path stroke="${c}" d="M${720 + i * 15} 520A${370 - i * 15} ${300 - i * 15} 0 0 1 ${1460 - i * 15} 520"/>`).join('')}</g>` : '';

  function land(o, id) {
    const [far, mid, near, shade] = LAND[o.season].map(c => o.time === 'night' ? dim(c, .62) : c);
    const extra = { winter: '<path fill="#fffaf0" transform="translate(376 0)" d="M300 400C340 384 356 350 384 336C414 352 430 392 480 412L446 404L424 416L398 392L376 412L350 394L328 408Z"/>',
      spring: spread(26, 5).map(([x, y, r]) => { const X = 1200 + x * 240; return `<circle cx="${n(X)}" cy="${n(462 - (X - 1200) * .11 + y * 30)}" r="${n(4 + r * 4)}" fill="#ffcf4a"/>`; }).join('') }[o.season] || '';
    return `<path fill="${far}" d="M0 500C130 478 250 452 370 462C480 440 580 432 676 400C716 384 732 350 760 336C790 352 806 392 856 412C976 452 1076 470 1236 500Z"/>${o.season === 'winter' ? extra : ''}` +
      `<path fill="${mid}" d="M620 505C760 470 860 440 1000 452C1160 462 1280 420 1440 400V510H620Z"/>` +
      `<path fill="url(#${id}s)" d="M0 495H1440V800H0Z"/>` + (o.time !== 'night' && ['clear', 'cloudy'].includes(o.sky) ? '<path fill="#fff3cf" opacity=".5" d="M560 508H740L712 516H584ZM584 528H724L704 535H604ZM600 548H700L684 554H618Z"/>' : '') +
      `<path fill="${near}" d="M1130 510C1160 470 1190 440 1240 432C1300 420 1370 400 1440 392V520H1130Z"/><path fill="${shade}" d="M1130 510C1190 490 1300 500 1440 470V520H1130Z"/>${o.season === 'spring' ? extra : ''}` +
      '<path fill="#fffaf0" d="M1300 418L1308 300H1340L1348 418Z"/><path fill="#d9d3c2" d="M1326 300H1340L1348 418H1330Z"/><path fill="#ff7a4d" d="M1304.700 350H1343.300L1345.600 378H1302.700Z"/><path fill="#0c2f3f" d="M1302 292H1346V300H1302ZM1310 274H1338V292H1310ZM1308 274L1324 258L1340 274Z"/><path fill="#fffaf0" d="M1354 384H1412V416H1354Z"/>' +
      `<path fill="${o.season === 'winter' ? '#fffaf0' : '#0c2f3f'}" d="M1350 384L1362 368H1404L1416 384Z"/>`;
  }
  // Three small turbines out at sea. More wind, faster blades (animated by the page's CSS: .rotor and --turn).
  const turn = wind => n(Math.max(1.4, Math.min(16, 90 / Math.max(1, wind))));
  function turbines(o) {
    // They stand in front of the far hill, which is pale all day, whatever the weather, and dark at night.
    const c = o.time === 'night' ? '#c3d5da' : ['rain', 'storm'].includes(o.sky) ? '#3f6673' : o.time === 'sunset' ? '#7d5f6b' : '#557f8a';
    return `<g class="mills" fill="${c}" style="--turn:${turn(o.wind)}s">` + [[405, .8, 10], [480, .9, 50], [560, 1, 85]].map(([x, k, a]) =>
      `<g transform="translate(${x} ${n(503 - 47 * k)}) scale(${k})"><path d="M-1.300 0H1.300L2.200 47H-2.200Z"/><g transform="rotate(${a})"><g class="rotor">${[0, 120, 240].map(b => `<path d="M0 0L-2.600 -4L0 -29L2.600 -4Z" transform="rotate(${b})"/>`).join('')}</g></g><circle r="3"/></g>`).join('') + '</g>';
  }
  // Bigger waves: taller, closer and with white tops.
  function sea(o) {
    const h = 7 + Math.min(3, o.waves) * 9, c = dark(o) ? '#9fc4cb' : '#bfe3df';
    const swell = o.waves < .8 ? '' : [560, 640, 725].map((y, i) => `<path fill="#0c2f3f" opacity="${n(.1 + i * .04)}" d="M-40 ${y}${Array.from({ length: 7 }, (_, k) => `C${-40 + k * 220 + 60} ${n(y - h * 1.5)} ${-40 + k * 220 + 120} ${n(y - h * 1.5)} ${-40 + (k + 1) * 220} ${y}`).join('')}V800H-40Z"/>`).join('');
    const crests = spread(Math.round(6 + o.waves * 5), 31).map(([x, y, r]) => `M${n(x * 1380)} ${n(535 + y * 235)}q${n(18 + r * 14)} ${n(-h)} ${n(44 + r * 20)} 0t${n(44 + r * 20)} 0`).join('');
    return swell + `<path fill="none" stroke="${o.waves > 1.4 ? '#fffaf0' : c}" stroke-width="4" stroke-linecap="round" opacity=".7" d="${crests}"/>`;
  }
  function weather(o) {
    const slant = Math.min(60, o.wind * 1.4);
    if (o.sky === 'snow') return [1, 2].map(k => `<g class="snow s${k}" fill="#fffaf0">${spread(46, 10 * k + 3).map(([x, y, r]) => { const at = `cx="${n(x * 1440)}" r="${n(2.500 + r * 4)}"`; return `<circle ${at} cy="${n(y * 800)}"/><circle ${at} cy="${n(y * 800 - 800)}"/>`; }).join('')}</g>`).join('');
    if (o.sky === 'rain' || o.sky === 'storm') return `<g class="rain" fill="none" stroke="#dcebee" stroke-width="3" stroke-linecap="round" opacity=".55"><path d="${spread(o.sky === 'storm' ? 80 : 55, 19).map(([x, y]) => [0, -800].map(d => `M${n(x * 1500)} ${n(y * 800 + d)}l${n(-slant * .5)} 34`).join('')).join('')}"/></g>`;
    return '';
  }
  const wind = o => o.wind < 22 ? '' : `<g class="gust" fill="none" stroke="#fffaf0" stroke-width="5" stroke-linecap="round" opacity=".55"><path d="M720 262H850C890 262 890 212 858 214C840 216 840 236 856 238M700 296H800M900 330H1040C1072 330 1072 292 1046 294"/></g>`;
  const beam = (o, id) => dark(o) ? `<path fill="url(#${id}b)" d="M1310 283L640 190V350Z"/><path fill="#ffcf4a" d="M1313 277H1335V291H1313Z"/>` : '';

  let made = 0;
  function scene(options) {
    const id = `sc${++made}`;
    const o = { season: 'summer', sky: 'clear', time: 'day', wind: 8, waves: .5, ...options }, [top, low] = skyColours(o), [s1, s2] = SEA[o.sky].map(c => o.time === 'night' ? dim(c, .5) : c);
    return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice"><defs>` +
      `<linearGradient id="${id}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".62" stop-color="${low}"/></linearGradient>` +
      `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s1}"/><stop offset="1" stop-color="${s2}"/></linearGradient><linearGradient id="${id}b"><stop offset=".15" stop-color="#fff3cf" stop-opacity="0"/><stop offset="1" stop-color="#fff3cf" stop-opacity=".55"/></linearGradient></defs>` +
      `<path fill="url(#${id}k)" d="M0 0H1440V800H0Z"/>${light(o)}${rainbow(o)}${clouds(o)}` +
      (o.sky === 'storm' ? '<path fill="#ffcf4a" transform="translate(300 118) scale(.78)" d="M596 150L556 244H590L570 330L640 218H604L630 150Z"/>' : '') +
      land(o, id) + turbines(o) + beam(o, id) + sea(o) + wind(o) + weather(o) + '</svg>';
  }

  // ---- A made-up day. Weather, temperature, wind and rider always make sense together.
  const LIKELY = {
    spring: { sky: ['clear', 'clear', 'cloudy', 'rain'], temp: [8, 17] }, summer: { sky: ['clear', 'clear', 'clear', 'cloudy', 'rain'], temp: [16, 26] },
    autumn: { sky: ['clear', 'cloudy', 'rain', 'storm'], temp: [8, 17] }, winter: { sky: ['clear', 'snow', 'snow', 'storm', 'cloudy'], temp: [1, 9] },
    patrick: { sky: ['clear', 'cloudy', 'rain'], temp: [6, 14] }
  };
  function surprise(not = {}, random = Math.random) {
    const any = a => a[Math.floor(random() * a.length)], between = (a, b) => a + (b - a) * random();
    const season = any(Object.keys(LIKELY).filter(s => s !== not.season)), sky = any(LIKELY[season].sky), [cold, warm] = LIKELY[season].temp;
    const wind = Math.round(sky === 'storm' ? between(30, 46) : between(3, 30)), waves = n(Math.max(0, wind / 18 + between(-.4, .5)));
    const time = sky === 'storm' ? 'day' : any(['day', 'day', 'day', 'sunset', 'night'].filter(t => t !== 'sunset' || ['clear', 'cloudy'].includes(sky)));
    const riders = wind > C.RULES.maxWind ? ['biker', 'classic'] : wind >= C.RULES.minWind ? ['foiler', 'foiler', 'biker', ...(waves >= .5 ? ['paddler', 'classic'] : [])] : ['sup', 'efoiler', 'biker', ...(waves >= .5 ? ['paddler'] : [])];
    const other = riders.filter(r => r !== not.rider);
    return { season, sky, time, wind, waves, temp: Math.round(sky === 'snow' ? between(0, 3) : between(cold, warm)), rider: any(other.length ? other : riders) };
  }
  // The bowl for a day. Without a rider, the weather rules choose one.
  function dayOptions({ season, wind, gust, waves, temp, foilable, rider, date }) {
    const picked = C.forConditions({ wind, gust, waves, temp, foilable, date: date || '2026-07-01' });
    if (!rider) return { ...picked.options, background: 'none' };
    const R = C.RULES;
    return C.clean({ season, rider, temp, background: 'none', swell: rider === 'biker' ? .75 : Math.min(1, waves / R.bigWaves), wing: Math.min(1, Math.max(0, (R.smallestWingAt - wind) / (R.smallestWingAt - R.minWind))) });
  }
  const dayBowl = (day, more) => C.svg({ ...dayOptions(day), size: 800, corner: 0, decor: false, tight: true, surfer: dark(day) ? '#8fd3da' : undefined, ...more });
  const SEASON_WORD = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter', patrick: "St Patrick's" };
  const SKY_WORD = { clear: 'clear', cloudy: 'cloudy', rain: 'rainy', storm: 'stormy', snow: 'snowy' };
  const sayDay = d => { const t = `${SKY_WORD[d.sky]} ${SEASON_WORD[d.season]} ${d.season === 'patrick' && d.time === 'day' ? 'Day' : d.time}`; return `${t[0].toUpperCase()}${t.slice(1)}, ${d.temp}°, ${d.wind} knots`; };
  Object.assign(C, { scene, surprise, dayOptions, dayBowl, sayDay, SKIES, TIMES, isDark: dark });
}
