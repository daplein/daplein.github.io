// Keeps "Latest videos" on the home page in step with the Cold Soup YouTube channel.
// Compares the page with the channel's public feed (no key needed), so it also puts the
// list right again if index.html is regenerated with older videos. Shorts are left out.
// A video already on the page keeps its title and picture; new ones use YouTube's.
// Run from the root of the site: node .github/latest-videos/update.mjs
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const CHANNEL = 'UC_J3Og93sX50qqBAHgOWgiA';
const FEED = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL}`;
const COUNT = 3;
const PAGE = 'index.html';

const picture = id => `home/v-${id}.webp`;
const decode = s => s.replace(/&(lt|gt|quot|apos|#39|amp);/g, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", amp: '&' })[e]);
const encode = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function get(url) {
  let problem;
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) await new Promise(done => setTimeout(done, attempt * 5000));
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return res;
      problem = `HTTP ${res.status}`;
      if (res.status === 404 && url !== FEED) break; // no picture at this size
    } catch (error) { problem = error.message; }
  }
  throw new Error(`${url}: ${problem}`);
}

// The feed is newest first.
function readFeed(xml) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, entry]) => ({
    id: entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1],
    title: decode(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').trim(),
    short: /<link rel="alternate" href="[^"]*\/shorts\//.test(entry),
  })).filter(video => video.id && video.title);
}

async function savePicture(id) {
  let res;
  try { res = await get(`https://i.ytimg.com/vi_webp/${id}/maxresdefault.webp`); }
  catch { res = await get(`https://i.ytimg.com/vi_webp/${id}/mqdefault.webp`); } // smaller, always there
  writeFileSync(picture(id), Buffer.from(await res.arrayBuffer()));
}

const html = readFileSync(PAGE, 'utf8');
const block = html.match(/(<div class="g3 films">)([\s\S]*?)(<\/div>)/);
if (!block) throw new Error(`${PAGE}: the "Latest videos" list wasn't found`);
const shown = [...block[2].matchAll(/<a class="film" href="[^"]*[?&]v=([\w-]{11})">[\s\S]*?<\/a>/g)].map(([card, id]) => ({ id, card }));

let feed;
try { feed = readFeed(await (await get(FEED)).text()); }
catch (error) {
  // YouTube's feed drops out now and then: leave the page as it is until the next run.
  console.log(`::warning::YouTube's feed couldn't be read, so the page was left alone. ${error.message}`);
  process.exit(0);
}
if (!feed.length) throw new Error('The YouTube feed has no videos in it. Has its format changed?');

// The feed holds 15 entries. If Shorts fill it up, older videos already on the page stay.
const inFeed = new Set(feed.map(video => video.id));
const latest = [...feed.filter(video => !video.short), ...shown.filter(video => !inFeed.has(video.id))].slice(0, COUNT);

for (const { id } of latest) if (!existsSync(picture(id))) await savePicture(id);

const cards = latest.map(({ id, title }) => shown.find(video => video.id === id)?.card
  ?? `<a class="film" href="https://www.youtube.com/watch?v=${id}"><img src="${picture(id)}" alt=""><b>${encode(title)}</b></a>`).join('');

if (cards === block[2]) console.log('Already up to date.');
else {
  const updated = html.replace(block[0], () => block[1] + cards + block[3]);
  writeFileSync(PAGE, updated);
  for (const { id } of shown) if (!updated.includes(picture(id))) rmSync(picture(id), { force: true });
  console.log(`Updated: ${latest.map(video => video.id).join(', ')}`);
}
