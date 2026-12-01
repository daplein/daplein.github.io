// Converts one picture to JPEG, off the main thread.
// In:  { id, ext, buffer, quality }
// Out: { id, jpeg: ArrayBuffer, date: number|null } or { id, error }
importScripts('meta.js');

let heif = null;
let decoder = null;

function loadHeif() {
  if (!heif) {
    importScripts('vendor/libheif-bundle.js');
    heif = self.libheif();
    decoder = new heif.HeifDecoder();
  }
  return heif;
}

async function encode(canvas, quality) {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return new Uint8Array(await blob.arrayBuffer());
}

function whiteCanvas(w, h) {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  return { canvas, ctx };
}

async function convertHeic(u8, quality) {
  const meta = PhotoMeta.readHeifMeta(u8);
  loadHeif();
  const images = decoder.decode(u8);
  if (!images.length) throw new Error('not a readable HEIC file');
  const img = images.find((i) => i.is_primary()) || images[0];
  try {
    const w = img.get_width(), h = img.get_height();
    const pixels = await new Promise((resolve, reject) => {
      img.display({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }, (d) =>
        d ? resolve(d.data) : reject(new Error('HEIC decoding failed')));
    });
    const imageData = new ImageData(pixels, w, h);
    let canvas;
    if (img.has_alpha_channel()) {
      // Flatten transparency onto white.
      const bmp = await createImageBitmap(imageData, { colorSpaceConversion: 'none' });
      ({ canvas } = whiteCanvas(w, h));
      canvas.getContext('2d').drawImage(bmp, 0, 0);
      bmp.close();
    } else {
      canvas = new OffscreenCanvas(w, h);
      canvas.getContext('2d').putImageData(imageData, 0, 0);
    }
    const jpeg = await encode(canvas, quality);
    canvas.width = canvas.height = 0; // release memory now
    // Pixels are left in the photo's own colour space, so attach its profile.
    const out = PhotoMeta.injectJpegMeta(jpeg, meta.exif, meta.icc);
    const date = meta.exif ? PhotoMeta.exifDate(meta.exif) : null;
    return { jpeg: out, date };
  } finally {
    images.forEach((i) => i.free());
  }
}

async function convertOther(u8, ext, quality) {
  let bmp;
  try {
    bmp = await createImageBitmap(new Blob([u8]), { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`this browser can't read .${ext} files`);
  }
  const { canvas, ctx } = whiteCanvas(bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const jpeg = await encode(canvas, quality);
  canvas.width = canvas.height = 0;
  return { jpeg, date: null };
}

self.onmessage = async ({ data: { id, ext, buffer, quality } }) => {
  try {
    const u8 = new Uint8Array(buffer);
    const r = PhotoMeta.sniff(u8) === 'heif' ? await convertHeic(u8, quality) : await convertOther(u8, ext, quality);
    const out = r.jpeg.buffer.byteLength === r.jpeg.byteLength ? r.jpeg.buffer : r.jpeg.slice().buffer;
    self.postMessage({ id, jpeg: out, date: r.date ? r.date.getTime() : null }, [out]);
  } catch (e) {
    self.postMessage({ id, error: e && e.message ? e.message : String(e) });
  }
};
