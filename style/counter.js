// The website's visitor counter (visitors.js, from daplein/site-visitors), at the bottom of every style page.
// nav.js loads this; index.html, which has no bar, loads it itself. It only counts on the real website.
(() => {
  const opening = document.querySelector('.ctl'), p = document.createElement('p');
  p.id = 'site-visitors';
  p.style.cssText = opening ? 'flex-basis:100%;margin:0;text-align:center;color:#a9c4cb;font:500 14px/1.3 Figtree,sans-serif'
    : 'text-align:center;color:var(--muted,#48616c);font:15px/1.5 Figtree,sans-serif;margin:28px 0';
  (opening || document.querySelector('main') || document.body).append(p);
  if (location.hostname !== 'daplein.github.io') return;
  const s = document.createElement('script'); s.src = '/visitors.js'; document.head.append(s);
})();
