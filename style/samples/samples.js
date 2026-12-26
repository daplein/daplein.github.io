// Every sample is one function that returns a 16:9 frame. render.sh turns them into PNGs.
const FONTS = {
  poppins:   {name:'Poppins', head:'Poppins', note:'What you use now'},
  outfit:    {name:'Outfit', head:'Outfit', fit:1.08, note:'Clean, a bit lighter'},
  jakarta:   {name:'Plus Jakarta Sans', head:'Plus Jakarta Sans', fit:.98, note:'Clean, more refined'},
  montserrat:{name:'Montserrat', head:'Montserrat', fit:.94, note:'Wide and strong'},
  gabarito:  {name:'Gabarito', head:'Gabarito', body:'Figtree', fit:1.08, note:'Your website now, with Figtree'},
  fredoka:   {name:'Fredoka', head:'Fredoka', hw:700, fit:1.06, note:'Round and playful'},
  baloo:     {name:'Baloo 2', head:'Baloo 2', fit:1.12, lh:.98, note:'Round and chunky'},
  anton:     {name:'Anton', head:'Anton', body:'Poppins', hw:400, fit:1.3, lh:1.12, note:'Like EPIC SWELL, with Poppins'},
};
const LOOKS = {clean:'Clean white', label:'Colour label', outline:'Outline'};
const ACCENTS = {yellow:['Yellow','#ffcf4a'], orange:['Orange','#ff7a4d'], blue:['Light blue','#7cc4cf'], sand:['Sand','#f3dfb0']};
const COLOURS = {'Deep sea':'#0c2f3f',Sea:'#1c7c8c',Shallows:'#7cc4cf',Sand:'#f3dfb0',Buoy:'#ff7a4d',Gorse:'#ffcf4a',Headland:'#2d7a62',Foam:'#fffaf0'};
const q = new URLSearchParams(location.search);
let font = FONTS[q.get('font')] ? q.get('font') : 'gabarito', look = LOOKS[q.get('look')] ? q.get('look') : 'outline', accent = ACCENTS[q.get('accent')] ? q.get('accent') : 'yellow';
const clear = q.has('clear'), LOGO = '<img class="logo" alt="" src="../../cold-soup/original-logo/svg/cold-soup-white.svg">';
const bg = n => clear ? '' : `<img class="bg" alt="" src="media/${n}.jpg">`;
const T = (pos, big, small='', o={}) => `<div class="t ${o.c||''}" style="${pos};--z:${o.z||8};--y:${o.y||3.2}">${[].concat(big).map((x,i)=>`<div class="b ${o.k===i?'k':''}">${x}</div>`).join('')}${small?`<div class="s">${small}</div>`:''}</div>`;
// The shape of the original arrow
const arrow = s => `<svg class="mk" style="${s}" viewBox="0 2 116 60"><path d="M4.25 8.25C35 6.5 63.5 15.5 78.1 31.1L83.25 18.6 111.5 53.5 69.85 52.9 74.2 40.75C56.5 33 38.5 39.5 24.25 56.25Z" fill="#ff7a4d" stroke="#fffaf0" stroke-width="4" stroke-linejoin="round"/></svg>`;
const ring = s => `<svg class="mk" style="${s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="none" stroke="#fffaf0" stroke-width="10"/><circle cx="50" cy="50" r="45" fill="none" stroke="#ff7a4d" stroke-width="6"/></svg>`;

// The land rises in steps, lighter towards the top, lit from the left. RELIEF is made by ../map/make.py
const mix = (a,b,t) => '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
const hills = () => RELIEF.map((l,i)=>{ const d=l.r.map(r=>'M'+r.map(c=>c.join()).join('L')+'Z').join(''); return `<path d="${d}" transform="translate(5 6)" fill="#0c2f3f" fill-opacity=".2" fill-rule="evenodd"/><path d="${d}" fill="${mix('#2d7a62','#86ad74',(i+1)/RELIEF.length)}" fill-rule="evenodd"/>`; }).join('');
// The sea deepens in steps away from the shore. The steps follow the coast; they are not real depths.
const sea = () => '<rect width="1600" height="900" fill="#155a6b"/>'+[[620,'#186a7b'],[340,'#1c7c8c'],[150,'#4099a7'],[56,'#7cc4cf']].map(([w,c])=>`<path d="${MAP.coast}L-60,-445L-60,1305Z" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`).join('');
const locator = () => { const [x0,y0,x1,y1]=IRELAND.box, w=x1-x0, m=w*.05; return `<svg style="position:absolute;right:4cqw;top:4cqw;height:17cqw" viewBox="${x0-m} ${y0-m} ${w+2*m} ${y1-y0+2*m}"><path d="${IRELAND.d}" fill="#f3dfb0"/><circle cx="${IRELAND.dot[0]}" cy="${IRELAND.dot[1]}" r="${w*.06}" fill="#ff7a4d" stroke="#0c2f3f" stroke-width="${w*.018}"/></svg>`; };

const FRAMES = {
  title:  s => bg('arklow',s)+T('right:5cqw;bottom:7cqw;align-items:flex-end',['Arklow to','Buckroney'],'Wing foil downwinder',{z:7.6,k:1}),
  speed:  s => bg('speed',s)+T('left:5cqw;bottom:6cqw',`<span class="kmh">${q.get('speed')||SPEED[0]}</span> km/h`,'',{z:6.4}),
  madeit: s => bg('celebrate',s)+T('bottom:5cqw','We made it!','',{c:'c',z:9,k:0}),
  fit:    s => bg('dpd-box',s)+T('bottom:5cqw','Will it fit?','',{c:'c',z:7.4}),
  nope:   s => bg('dpd-nope',s)+(q.get('marks')==='0'?'':ring('left:47.7cqw;top:30.5cqw;width:15cqw')+arrow('left:24.5cqw;top:21cqw;width:22cqw'))+(q.get('word')==='0'?'':T('left:8cqw;top:6cqw','Nope.','',{z:10,k:0})),
  tracked:s => bg('tracked',s)+T('left:5cqw;bottom:6cqw','Filmed in 360','The camera follows by itself',{z:6}),
  thArklow:()=> bg('speed',1)+T('right:3.5cqw;top:23cqw;align-items:flex-end',['33 km/h','downwind!'],'',{z:7.6,k:0})+LOGO,
  thDpd:  () => bg('dpd-box',1)+T('left:3cqw;top:7cqw',['Will','it fit?'],'',{z:9.6,k:1})+arrow('left:16.5cqw;top:35cqw;width:19cqw')+LOGO,
  thMade: () => bg('celebrate',1)+T('left:3.5cqw;bottom:4cqw','Arklow to Buckroney','',{z:7.2,k:0})+LOGO,
  map(){ const p=+(q.get('t')??1), a=MAP.start, b=MAP.end;
    return `<svg class="bg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">${sea()}<path d="${MAP.coast}L-60,-445L-60,1305Z" fill="#2d7a62" stroke="#f3dfb0" stroke-width="9" stroke-linejoin="round"/>${hills()}<path id="trk" d="${MAP.track}" fill="none" stroke="#fffaf0" stroke-width="13" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="${p} 2"/><path d="${MAP.track}" fill="none" stroke="#ff7a4d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="${p} 2"/>${[a].concat(p>=1?[b]:[]).map(c=>`<circle cx="${c[0]}" cy="${c[1]}" r="15" fill="#ffcf4a" stroke="#0c2f3f" stroke-width="6"/>`).join('')}</svg>${locator()}
    <div class="pl" style="right:${100-a[0]/16+2.4}cqw;top:${a[1]/16-1.7}cqw">Arklow</div>${p>=1?`<div class="pl" style="right:${100-b[0]/16+6}cqw;top:${b[1]/16-3.4}cqw">Buckroney</div>`:''}
    ${T('right:4cqw;bottom:5cqw;align-items:flex-end',['Arklow to','Buckroney'],'Wing foil downwinder',{z:6,y:2.6,k:1})}<div style="position:absolute;left:1.2cqw;bottom:1cqw;font:500 1.1cqw/1 var(--body)">© OpenStreetMap contributors · Heights: Copernicus EU-DEM</div>`; },
  site: () => `<div class="nav"><b>Cold Soup</b><span>Videos</span><span>Wing Alert</span><span>Apps</span></div><div class="copy"><div>Cold Soup</div><p>Wing foiling, juggling, mountain biking and small apps from the Wicklow coast.</p><span class="cta">Watch the latest video</span></div><img alt="" src="../../cold-soup/bowls/summer.svg">`,
};
const logo = kind => `<svg class="big ${kind}" viewBox="0 0 805 806" fill="#fff"><defs><clipPath id="wl${kind}"><rect x="0" y="0" width="805" height="477"/></clipPath><mask id="dr${kind}"><circle class="draw" cx="401" cy="403" r="347" fill="none" stroke="#fff" stroke-width="40" pathLength="1" transform="rotate(-90 401 403)"/></mask></defs><g mask="url(#dr${kind})">${LOGO_PARTS.ring}</g><g class="bowl">${LOGO_PARTS.bowl}</g><g clip-path="url(#wl${kind})"><g class="wave">${LOGO_PARTS.wave}</g><g class="surfer">${LOGO_PARTS.surfer}</g></g></svg>`;
const ANIMS = {
  'Logo builds itself: ring, bowl, wave, then the surfer rides in': () => bg('arklow')+'<i class="dim"></i>'+logo('build'),
  'Logo rocks like a boat, then settles': () => bg('speed')+'<i class="dim"></i>'+logo('rock'),
  'Title rises line by line': () => `<div class="rise">${FRAMES.title(1)}</div>`,
};
const cap = {title:'Opening title',speed:'Speed caption',madeit:'Ending',fit:'Caption',nope:'Arrow, circle and punchline',tracked:'Caption with a second line'};
const frame = (id, still) => `<div class="f ${look} ${id==='site'?'site':''}" data-id="${id}">${FRAMES[id](still)}</div>`;
const vars = f => { const o=FONTS[f]; return {'--head':`"${o.head}"`,'--body':`"${o.body||o.head}"`,'--hw':o.hw||800,'--fit':o.fit||1,'--lh':o.lh||1.08}; };
const apply = (el, f) => Object.entries(vars(f)).forEach(([k,v])=>el.style.setProperty(k,v));
const $ = i => document.getElementById(i);

function draw(all) {
  apply(document.documentElement, font);
  document.documentElement.style.setProperty('--ac', ACCENTS[accent][1]);
  if (q.get('sheet')==='colours') { const ids=['thMade','thDpd','thArklow','title']; document.body.className='sheet'; document.body.innerHTML=['label','outline'].map(l=>`<div class="row"><h2>${LOOKS[l]}</h2>${Object.values(ACCENTS).map(([n,c],i)=>`<div><div class="f ${l}" style="--ac:${c}">${FRAMES[ids[i]](1)}</div>${n}</div>`).join('')}</div>`).join('')+`<div class="row"><h2>Same shot</h2>${Object.values(ACCENTS).map(([n,c],i)=>`<div><div class="f ${i%2?'label':'outline'}" style="--ac:${c}">${FRAMES.title(1)}</div>${n}</div>`).join('')}</div>`; return; }
  if (q.has('shot')) { document.body.className='shot'+(clear?' clear':''); document.body.innerHTML=frame(q.get('shot'),1); return; }
  if (q.has('sheet')) { const ids=['thMade','thDpd','map','site'], byFont=q.get('sheet')==='fonts', keys=(q.get('fonts')||Object.keys(FONTS).join()).split(',');
    document.body.className='sheet'; document.body.innerHTML=(byFont?keys:Object.keys(LOOKS)).map(k=>`<div class="row" data-f="${byFont?k:font}"><h2>${byFont?FONTS[k].name:LOOKS[k]}<small>${byFont?FONTS[k].note:''}</small></h2>${(byFont?ids:['thMade','thDpd','thArklow','title']).map(i=>`<div class="f ${byFont?look:k} ${i==='site'?'site':''}">${FRAMES[i](1)}</div>`).join('')}</div>`).join('');
    document.querySelectorAll('.row').forEach(r=>apply(r,r.dataset.f)); return; }
  $('fonts').innerHTML = Object.entries(FONTS).map(([k,o])=>`<button data-font="${k}" aria-pressed="${k===font}" style="font-family:'${o.head}';font-weight:${o.hw||800}">${o.name}</button>`).join('');
  $('looks').innerHTML = Object.entries(LOOKS).map(([k,n])=>`<button data-look="${k}" aria-pressed="${k===look}">${n}</button>`).join('');
  $('accents').innerHTML = Object.entries(ACCENTS).map(([k,[n]])=>`<button data-accent="${k}" aria-pressed="${k===accent}">${n}</button>`).join('');
  $('compare').innerHTML = Object.entries(FONTS).map(([k,o])=>`<button class="opt" data-font="${k}" aria-pressed="${k===font}">${frame('thMade')}<span><b>${o.name}</b> · ${o.note}</span></button>`).join('');
  document.querySelectorAll('#compare .opt').forEach(b=>apply(b,b.dataset.font));
  if (all) {
    $('videos').innerHTML = Object.keys(cap).map(k=>`<div>${frame(k)}<div>${cap[k]}</div></div>`).join('');
    const th=['thArklow','thDpd','thMade']; $('thumbs').innerHTML=th.map(k=>frame(k)).join(''); $('tiny').innerHTML=th.map(k=>frame(k)).join('');
    const bowl = o => ColdSoup.svg({season:'summer', background:'season', size:400, ...o});
    $('logos').innerHTML = [['Paddle surfing', bowl({rider:'supsurfer'})], ['Wing foiling', bowl({rider:'foiler',wing:.5,swell:.6})], ['Mountain biking', bowl({rider:'biker',swell:.6})],
      ['Snowboarding', bowl({rider:'snowboarder'})]].map(([n,h])=>`<div><div style="background:#0c2f3f">${h}</div><div>${n}</div></div>`).join('');
    $('anims').innerHTML = Object.entries(ANIMS).map(([n,f])=>`<div><div class="f ${look}">${f()}</div><div>${n}</div></div>`).join('');
    $('map').innerHTML=frame('map'); $('mapSmall').innerHTML=frame('map'); $('web').innerHTML=frame('site');
    $('sw').innerHTML=Object.entries(COLOURS).map(([n,c])=>`<div style="background:${c};color:${['Deep sea','Sea','Headland'].includes(n)?'#fffaf0':'#0c2f3f'}">${n}<br>${c}</div>`).join('');
  }
  document.querySelectorAll('.f').forEach(e=>{Object.keys(LOOKS).forEach(l=>e.classList.toggle(l,l===look))});
}
document.addEventListener('click', e => { const b=e.target.closest('[data-font],[data-look],[data-accent]'); if(!b) return;
  if(b.dataset.font) font=b.dataset.font; else if(b.dataset.look) look=b.dataset.look; else accent=b.dataset.accent; draw(false); });
draw(true);
// the overview links straight to a section, which only exists once everything is drawn
const jump=()=>location.hash&&document.querySelector(location.hash)?.scrollIntoView(); document.fonts.ready.then(()=>{document.documentElement.style.setProperty('--bar',document.querySelector('.bar').offsetHeight+64+'px'); jump();});
