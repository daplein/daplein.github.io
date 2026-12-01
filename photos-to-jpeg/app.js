'use strict';

const JPEG = new Set(['jpg', 'jpeg', 'jpe']);
const CONVERT = new Set(['heic', 'heif', 'hif', 'png', 'webp', 'avif', 'gif', 'bmp', 'tif', 'tiff']);
const VIDEO = new Set(['mov', 'mp4', 'm4v', 'avi', '3gp', 'mkv']);
const QUALITY = 0.92;

const $ = (id) => document.getElementById(id);
let busy = false;
let downloadUrl = null;

// ---- Reading what the user gave us ----------------------------------------

function splitName(path) {
  const base = path.split('/').pop();
  const i = base.lastIndexOf('.');
  return i > 0
    ? { base, stem: base.slice(0, i), ext: base.slice(i + 1).toLowerCase() }
    : { base, stem: base, ext: '' };
}

function isJunk(path) {
  const base = path.split('/').pop();
  return base.startsWith('._') || base === '.DS_Store' || base.toLowerCase() === 'thumbs.db' ||
    path.split('/').includes('__MACOSX');
}

function entry(path, read, mtime) {
  return { path, ...splitName(path), read, mtime };
}

function isZip(file) {
  return splitName(file.name).ext === 'zip';
}

/** Photos inside a zip are extracted; videos and other files are only listed. */
async function fromZip(file) {
  const u8 = new Uint8Array(await file.arrayBuffer());
  const listed = [];
  const files = await new Promise((resolve, reject) => {
    fflate.unzip(u8, {
      filter: (f) => {
        if (f.name.endsWith('/') || isJunk(f.name)) return false;
        const { ext } = splitName(f.name);
        const photo = JPEG.has(ext) || CONVERT.has(ext);
        if (!photo) listed.push(f.name);
        return photo;
      },
    }, (err, out) => (err ? reject(new Error(`Couldn't open ${file.name}: ${err.message}`)) : resolve(out)));
  });
  const entries = Object.entries(files).map(([name, data]) => entry(name, async () => data, null));
  for (const name of listed) entries.push(entry(name, null, null));
  return entries;
}

async function fromFiles(list) {
  const entries = [];
  for (const { file, path } of list) {
    if (isJunk(path)) continue;
    if (isZip(file)) entries.push(...(await fromZip(file)));
    else entries.push(entry(path, async () => new Uint8Array(await file.arrayBuffer()), file.lastModified));
  }
  return entries;
}

/** Name for the download: the folder or zip name if there is just one. */
function outputName(list) {
  const tops = new Set(list.map(({ path }) => path.split('/')[0]));
  if (tops.size === 1) {
    const [top] = tops;
    const single = list.length === 1 ? list[0] : null;
    if (single && isZip(single.file)) return splitName(top).stem;
    if (!single) return top;
  }
  return 'Photos';
}

async function walkEntry(e, prefix, out) {
  if (e.isFile) {
    const file = await new Promise((res, rej) => e.file(res, rej));
    out.push({ file, path: prefix + e.name });
  } else if (e.isDirectory) {
    const reader = e.createReader();
    for (;;) {
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const child of batch) await walkEntry(child, prefix + e.name + '/', out);
    }
  }
}

// ---- Converting -----------------------------------------------------------

function workerCount() {
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile || (navigator.deviceMemory && navigator.deviceMemory <= 4)) return 1;
  return Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
}

function ownBuffer(u8) {
  return u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength ? u8.buffer : u8.slice().buffer;
}

function callWorker(slot, msg, transfer) {
  return new Promise((resolve) => {
    const w = slot.worker;
    w.onmessage = (e) => resolve(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      slot.worker = new Worker('worker.js'); // replace a crashed worker (e.g. out of memory)
      resolve({ error: 'ran out of memory or crashed' });
    };
    w.postMessage(msg, transfer);
  });
}

function safeDate(ms) {
  const d = new Date(ms || Date.now());
  return d.getFullYear() >= 1980 ? d : new Date();
}

async function convert(list) {
  const entries = await fromFiles(list);
  const name = outputName(list);

  const photos = entries.filter((e) => JPEG.has(e.ext) || CONVERT.has(e.ext));
  const photoStems = new Set(photos.map((e) => e.stem.toLowerCase()));
  const videos = entries.filter((e) => VIDEO.has(e.ext));
  const live = videos.filter((e) => photoStems.has(e.stem.toLowerCase()));
  const otherVideos = videos.filter((e) => !photoStems.has(e.stem.toLowerCase()));
  const others = entries.filter((e) => !photos.includes(e) && !VIDEO.has(e.ext));

  if (!photos.length) throw new Error('No photos found in what you dropped.');

  // Unique names in the zip (IMG_1.heic and IMG_1.jpg would both become IMG_1.jpg).
  const used = new Set();
  for (const p of photos) {
    let n = 1, out = `${p.stem}.jpg`;
    while (used.has(out.toLowerCase())) out = `${p.stem}-${++n}.jpg`;
    used.add(out.toLowerCase());
    p.outName = out;
  }

  const parts = [];
  let zipDone;
  const zipFinished = new Promise((res, rej) => (zipDone = { res, rej }));
  const zip = new fflate.Zip((err, chunk, final) => {
    if (err) return zipDone.rej(err);
    parts.push(chunk);
    if (final) zipDone.res();
  });
  const addToZip = (fileName, data, date) => {
    const f = new fflate.ZipPassThrough(fileName);
    f.mtime = date;
    zip.add(f);
    f.push(data, true);
  };

  let done = 0, converted = 0, kept = 0;
  const failed = [];
  const progress = () => {
    $('bar').max = photos.length;
    $('bar').value = done;
    $('phase').textContent = `Converting… ${done} of ${photos.length} photos`;
  };
  progress();

  const slots = Array.from({ length: workerCount() }, () => ({ worker: new Worker('worker.js') }));
  let next = 0;
  await Promise.all(slots.map(async (slot) => {
    while (next < photos.length) {
      const p = photos[next++];
      try {
        const data = await p.read();
        p.read = null; // let the memory go
        // Go by what the file really is: phones often save JPEGs named .HEIC.
        if (PhotoMeta.sniff(data) === 'jpeg') {
          const exif = PhotoMeta.jpegExif(data);
          const date = (exif && PhotoMeta.exifDate(exif)) || safeDate(p.mtime);
          addToZip(p.outName, data, date);
          kept++;
        } else {
          const buf = ownBuffer(data);
          const r = await callWorker(slot, { id: next, ext: p.ext, buffer: buf, quality: QUALITY }, [buf]);
          if (r.error) throw new Error(r.error);
          addToZip(p.outName, new Uint8Array(r.jpeg), r.date ? new Date(r.date) : safeDate(p.mtime));
          converted++;
        }
      } catch (e) {
        failed.push(`${p.path}: ${e.message}`);
      }
      done++;
      progress();
    }
  }));
  slots.forEach((s) => s.worker.terminate());

  $('phase').textContent = 'Making the zip…';
  zip.end();
  await zipFinished;
  const blob = new Blob(parts, { type: 'application/zip' });
  return { name: `${name} - JPEG.zip`, blob, converted, kept, failed, live, otherVideos, others };
}

// ---- Page -----------------------------------------------------------------

function list(title, items, cls = '') {
  if (!items.length) return '';
  const li = items.map((s) => `<li>${s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</li>`).join('');
  return `<details${cls === 'err' ? ' open' : ''}><summary class="${cls}">${title}</summary><ul>${li}</ul></details>`;
}

function mb(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

async function start(list_) {
  if (busy || !list_.length) return;
  busy = true;
  $('pickFolder').disabled = $('pickFiles').disabled = true;
  $('status').hidden = false;
  $('done').hidden = true;
  $('summary').textContent = '';
  $('details').innerHTML = '';
  $('phase').textContent = 'Reading files…';
  $('bar').removeAttribute('value');
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  try {
    const r = await convert(list_);
    const total = r.converted + r.kept;
    $('bar').max = 1; $('bar').value = 1;
    $('phase').innerHTML = `<b class="ok">Done: ${total} JPEG${total === 1 ? '' : 's'}</b> (${mb(r.blob.size)})`;
    const bits = [];
    if (r.converted) bits.push(`${r.converted} converted`);
    if (r.kept) bits.push(`${r.kept} already JPEG, kept as is`);
    if (r.live.length) bits.push(`${r.live.length} Live Photo video${r.live.length === 1 ? '' : 's'} left out`);
    $('summary').textContent = bits.join(' · ');
    $('details').innerHTML =
      list(`${r.failed.length} couldn't be converted`, r.failed, 'err') +
      list(`${r.otherVideos.length} other video${r.otherVideos.length === 1 ? '' : 's'} left out`, r.otherVideos.map((e) => e.path), 'warn') +
      list(`${r.others.length} other file${r.others.length === 1 ? '' : 's'} ignored`, r.others.map((e) => e.path));
    downloadUrl = URL.createObjectURL(r.blob);
    const a = $('download');
    a.href = downloadUrl;
    a.download = r.name;
    a.textContent = `Download “${r.name}”`;
    $('done').hidden = false;
    a.click();
  } catch (e) {
    $('bar').max = 1; $('bar').value = 0;
    $('phase').innerHTML = '<b class="err">Something went wrong</b>';
    $('summary').textContent = e.message || String(e);
    $('done').hidden = false;
    $('download').hidden = true;
  } finally {
    busy = false;
    $('pickFolder').disabled = $('pickFiles').disabled = false;
  }
}

$('pickFolder').onclick = () => $('folderInput').click();
$('pickFiles').onclick = () => $('filesInput').click();
$('again').onclick = () => { $('status').hidden = true; $('download').hidden = false; };

$('folderInput').onchange = (e) => {
  const files = [...e.target.files].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  e.target.value = '';
  start(files);
};
$('filesInput').onchange = (e) => {
  const files = [...e.target.files].map((file) => ({ file, path: file.name }));
  e.target.value = '';
  start(files);
};

const drop = $('drop');
['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => {
  e.preventDefault();
  drop.classList.add('over');
}));
['dragleave', 'drop'].forEach((t) => document.addEventListener(t, (e) => {
  e.preventDefault();
  if (t === 'drop' || e.relatedTarget === null) drop.classList.remove('over');
}));
document.addEventListener('drop', async (e) => {
  if (busy) return;
  // Grab the entries now: the drop data is gone after the first await.
  const roots = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  const plain = [...e.dataTransfer.files];
  let files = [];
  if (roots.length) {
    for (const r of roots) await walkEntry(r, '', files);
  } else {
    files = plain.map((file) => ({ file, path: file.name }));
  }
  start(files);
});

window.addEventListener('beforeunload', (e) => { if (busy) e.preventDefault(); });
