// Photo metadata helpers: read EXIF + colour profile from HEIC files,
// read the date from EXIF, and put EXIF + colour profile into a JPEG.
// Plain script: loaded by the page (<script>) and by the worker (importScripts).

(function (root) {
  'use strict';

  const fourcc = (u8, p) => String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);

  // ---- HEIC / HEIF (ISO base media file format) ---------------------------

  function* boxes(u8, start, end) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let p = start;
    while (p + 8 <= end) {
      let size = dv.getUint32(p);
      const type = fourcc(u8, p + 4);
      let header = 8;
      if (size === 1) {
        size = Number(dv.getBigUint64(p + 8));
        header = 16;
      } else if (size === 0) {
        size = end - p;
      }
      if (size < header || p + size > end) return;
      yield { type, start: p, body: p + header, end: p + size };
      p += size;
    }
  }

  function readUint(dv, p, n) {
    if (n === 0) return 0;
    if (n === 2) return dv.getUint16(p);
    if (n === 4) return dv.getUint32(p);
    if (n === 8) return Number(dv.getBigUint64(p));
    throw new Error('bad int size ' + n);
  }

  /** Returns { exif: Uint8Array|null (TIFF data), icc: Uint8Array|null } from a HEIC file. */
  function readHeifMeta(u8) {
    const out = { exif: null, icc: null };
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const meta = [...boxes(u8, 0, u8.length)].find((b) => b.type === 'meta');
    if (!meta) return out;

    let primary = null;
    const itemTypes = new Map(); // id -> type
    const locations = new Map(); // id -> { method, extents: [[offset, length]] }
    let ipco = [];
    const ipma = new Map(); // id -> [property index]
    let idat = null;

    for (const b of boxes(u8, meta.body + 4, meta.end)) {
      const v = u8[b.body];
      let p = b.body + 4;
      if (b.type === 'pitm') {
        primary = v === 0 ? dv.getUint16(p) : dv.getUint32(p);
      } else if (b.type === 'iinf') {
        p += v === 0 ? 2 : 4;
        for (const infe of boxes(u8, p, b.end)) {
          if (infe.type !== 'infe') continue;
          const iv = u8[infe.body];
          let q = infe.body + 4;
          if (iv < 2) continue;
          const id = iv === 2 ? dv.getUint16(q) : dv.getUint32(q);
          q += (iv === 2 ? 2 : 4) + 2;
          itemTypes.set(id, fourcc(u8, q));
        }
      } else if (b.type === 'iloc') {
        const offSize = u8[p] >> 4, lenSize = u8[p] & 15;
        const baseSize = u8[p + 1] >> 4, idxSize = v >= 1 ? u8[p + 1] & 15 : 0;
        p += 2;
        const count = v < 2 ? dv.getUint16(p) : dv.getUint32(p);
        p += v < 2 ? 2 : 4;
        for (let i = 0; i < count; i++) {
          const id = v < 2 ? dv.getUint16(p) : dv.getUint32(p);
          p += v < 2 ? 2 : 4;
          let method = 0;
          if (v >= 1) { method = dv.getUint16(p) & 15; p += 2; }
          p += 2; // data_reference_index
          const base = readUint(dv, p, baseSize); p += baseSize;
          const n = dv.getUint16(p); p += 2;
          const extents = [];
          for (let e = 0; e < n; e++) {
            p += idxSize;
            const off = readUint(dv, p, offSize); p += offSize;
            const len = readUint(dv, p, lenSize); p += lenSize;
            extents.push([base + off, len]);
          }
          locations.set(id, { method, extents });
        }
      } else if (b.type === 'iprp') {
        for (const c of boxes(u8, b.body, b.end)) {
          if (c.type === 'ipco') ipco = [...boxes(u8, c.body, c.end)];
          if (c.type === 'ipma') {
            const mv = u8[c.body], flags = u8[c.body + 3];
            let q = c.body + 4;
            const n = dv.getUint32(q); q += 4;
            for (let i = 0; i < n; i++) {
              const id = mv < 1 ? dv.getUint16(q) : dv.getUint32(q);
              q += mv < 1 ? 2 : 4;
              const k = u8[q++];
              const props = [];
              for (let j = 0; j < k; j++) {
                if (flags & 1) { props.push(dv.getUint16(q) & 0x7fff); q += 2; }
                else { props.push(u8[q] & 0x7f); q += 1; }
              }
              ipma.set(id, props);
            }
          }
        }
      } else if (b.type === 'idat') {
        idat = b.body;
      }
    }

    // Colour profile attached to the primary image.
    const props = (primary != null && ipma.get(primary)) || [];
    for (const idx of props) {
      const box = ipco[idx - 1];
      if (box && box.type === 'colr') {
        const kind = fourcc(u8, box.body);
        if (kind === 'prof' || kind === 'rICC') {
          out.icc = u8.slice(box.body + 4, box.end);
          break;
        }
      }
    }

    // EXIF item.
    for (const [id, type] of itemTypes) {
      if (type !== 'Exif') continue;
      const loc = locations.get(id);
      if (!loc || loc.method > 1) continue;
      const base = loc.method === 1 ? idat : 0;
      if (base == null) continue;
      const parts = loc.extents.map(([o, l]) => u8.subarray(base + o, base + o + l));
      const data = concat(parts);
      if (data.length < 8) continue;
      const skip = new DataView(data.buffer, data.byteOffset).getUint32(0);
      const tiff = data.subarray(4 + skip);
      if (isTiff(tiff)) { out.exif = tiff.slice(); break; }
    }
    return out;
  }

  function concat(parts) {
    if (parts.length === 1) return parts[0];
    const n = parts.reduce((a, p) => a + p.length, 0);
    const r = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { r.set(p, o); o += p.length; }
    return r;
  }

  // ---- EXIF (TIFF structure) ----------------------------------------------

  function isTiff(t) {
    return t.length >= 8 && ((t[0] === 0x49 && t[1] === 0x49) || (t[0] === 0x4d && t[1] === 0x4d));
  }

  function tiffReader(t) {
    const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
    const le = t[0] === 0x49;
    return {
      dv,
      u16: (p) => dv.getUint16(p, le),
      u32: (p) => dv.getUint32(p, le),
      set16: (p, v) => dv.setUint16(p, v, le),
    };
  }

  function findTag(t, r, ifd, tag) {
    if (ifd + 2 > t.length) return -1;
    const n = r.u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > t.length) return -1;
      if (r.u16(e) === tag) return e;
    }
    return -1;
  }

  /** Copy of the TIFF data with Orientation set to 1 (pixels are already upright). */
  function uprightExif(tiff) {
    const t = tiff.slice();
    const r = tiffReader(t);
    const e = findTag(t, r, r.u32(4), 0x0112);
    if (e >= 0 && r.u16(e + 2) === 3) r.set16(e + 8, 1);
    return t;
  }

  /** Date the photo was taken (DateTimeOriginal, else DateTime), as a local Date, or null. */
  function exifDate(tiff) {
    try {
      const r = tiffReader(tiff);
      const ifd0 = r.u32(4);
      const ascii = (e) => {
        const n = r.u32(e + 4), off = n <= 4 ? e + 8 : r.u32(e + 8);
        return String.fromCharCode(...tiff.subarray(off, off + Math.min(n, 19)));
      };
      let s = null;
      const exifPtr = findTag(tiff, r, ifd0, 0x8769);
      if (exifPtr >= 0) {
        const e = findTag(tiff, r, r.u32(exifPtr + 8), 0x9003);
        if (e >= 0) s = ascii(e);
      }
      if (!s) {
        const e = findTag(tiff, r, ifd0, 0x0132);
        if (e >= 0) s = ascii(e);
      }
      const m = s && s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
      if (!m) return null;
      const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
      return isNaN(d) || d.getFullYear() < 1980 ? null : d;
    } catch {
      return null;
    }
  }

  // ---- JPEG ---------------------------------------------------------------

  /** EXIF TIFF data from a JPEG file, or null. */
  function jpegExif(u8) {
    if (u8[0] !== 0xff || u8[1] !== 0xd8) return null;
    let p = 2;
    while (p + 4 <= u8.length && u8[p] === 0xff) {
      const m = u8[p + 1];
      if (m === 0xda || m === 0xd9) break;
      const len = (u8[p + 2] << 8) | u8[p + 3];
      if (m === 0xe1 && fourcc(u8, p + 4) === 'Exif') return u8.subarray(p + 10, p + 2 + len);
      p += 2 + len;
    }
    return null;
  }

  function segment(marker, payload) {
    const s = new Uint8Array(4 + payload.length);
    s[0] = 0xff; s[1] = marker;
    s[2] = (payload.length + 2) >> 8; s[3] = (payload.length + 2) & 255;
    s.set(payload, 4);
    return s;
  }

  /** New JPEG = encoder output with its APP0-APP2 replaced by our EXIF and colour profile. */
  function injectJpegMeta(jpeg, exif, icc) {
    if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
    const parts = [jpeg.subarray(0, 2)];
    const enc = new TextEncoder();
    if (exif) {
      const payload = concat([enc.encode('Exif\0\0'), uprightExif(exif)]);
      if (payload.length <= 65533) parts.push(segment(0xe1, payload));
    }
    if (icc && icc.length) {
      const max = 65519, n = Math.ceil(icc.length / max);
      if (n < 256) {
        for (let i = 0; i < n; i++) {
          const head = concat([enc.encode('ICC_PROFILE\0'), new Uint8Array([i + 1, n])]);
          parts.push(segment(0xe2, concat([head, icc.subarray(i * max, (i + 1) * max)])));
        }
      }
    }
    let p = 2;
    while (p + 4 <= jpeg.length && jpeg[p] === 0xff && jpeg[p + 1] >= 0xe0 && jpeg[p + 1] <= 0xe2) {
      p += 2 + ((jpeg[p + 2] << 8) | jpeg[p + 3]);
    }
    parts.push(jpeg.subarray(p));
    return concat(parts);
  }

  /** What a file really is, from its first bytes: 'jpeg', 'heif', 'avif' or 'other'. */
  function sniff(u8) {
    if (u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'jpeg';
    if (u8.length > 16 && fourcc(u8, 4) === 'ftyp') {
      const end = Math.min(u8.length, new DataView(u8.buffer, u8.byteOffset).getUint32(0));
      const brands = [fourcc(u8, 8)];
      for (let p = 16; p + 4 <= end; p += 4) brands.push(fourcc(u8, p));
      const heif = brands.some((b) => ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'].includes(b));
      if (!heif && brands.some((b) => b === 'avif' || b === 'avis')) return 'avif';
      return 'heif';
    }
    return 'other';
  }

  root.PhotoMeta = { readHeifMeta, exifDate, jpegExif, injectJpegMeta, sniff };
})(typeof self !== 'undefined' ? self : this);
