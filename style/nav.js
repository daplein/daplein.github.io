// The bar at the top of every style page: back to the overview, and across to the other pages.
// Add it with <script src="../nav.js"></script> just after <body>. A new page only needs a line here and a card in index.html.
(() => {
  const base = new URL('.', document.currentScript.src).href;
  const PAGES = [['Videos', 'samples/index.html#in-videos'], ['Opening', 'resolve/render.html?play&kind=intro&text=Wing%20foiling%7Cat%20Buckroney&sub=17%20December%202026&date=2026-12-17&spot=buckroney'], ['Logos', 'samples/index.html#logo-set'], ['Map', 'samples/index.html#map-web'],
    ['Page parts', 'web/index.html'], ['Palette', 'web/palette.html'], ['Icons', 'icons/index.html'], ['App page', 'web/layout-app.html'], ['Diagrams', 'mermaid/index.html']];
  const nav = document.createElement('nav'); nav.className = 'cs-nav'; nav.setAttribute('aria-label', 'Style pages');
  nav.innerHTML = `<style>.cs-nav{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:4px;height:48px;padding:0 14px;overflow-x:auto;background:#0b2430;font:600 15px/1 Figtree,system-ui,sans-serif;white-space:nowrap}.cs-nav a{color:#fffaf0;text-decoration:none;padding:9px 11px;border-radius:8px}.cs-nav a:hover{background:#ffffff1c}.cs-nav .back{background:#ffcf4a;color:#0c2f3f;margin-right:8px;font-weight:700}.cs-nav .back:hover{background:#ffdc7a}.cs-nav [aria-current]{color:#ffcf4a}</style><a class="back" href="${base}index.html">← Overview</a>` + PAGES.map(([n, u]) => `<a href="${base}${u}">${n}</a>`).join('');
  document.body.prepend(nav);
  const mark = () => nav.querySelectorAll('a:not(.back)').forEach(a => { const u = new URL(a.href), here = u.pathname === location.pathname && (!u.hash || u.hash === location.hash); here ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  mark(); addEventListener('hashchange', mark);
  // the visitor counter goes at the end, so the rest of the page has to be there first
  const count = () => { const s = document.createElement('script'); s.src = base + 'counter.js'; document.head.append(s); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', count) : count();
})();
