// A feltöltött zenefájl címkéi (ID3v2: cím, előadó, borítókép), hogy a lejátszó a saját nevével és borítójával mutassa.
// Csak a fájl elejét olvassa; ha nincs ID3 címke (pl. nem MP3), null.
const ss = (b, i) => ((b[i] & 127) << 21) | ((b[i + 1] & 127) << 14) | ((b[i + 2] & 127) << 7) | (b[i + 3] & 127);   // „syncsafe” egész
const u32 = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];

function dec(enc, d) {
  let cs = 'iso-8859-1';
  if (enc === 1) cs = d[0] === 0xfe && d[1] === 0xff ? 'utf-16be' : 'utf-16le';
  else if (enc === 2) cs = 'utf-16be';
  else if (enc === 3) cs = 'utf-8';
  if (enc === 1 && d.length > 1 && ((d[0] === 0xff && d[1] === 0xfe) || (d[0] === 0xfe && d[1] === 0xff))) d = d.subarray(2);
  return new TextDecoder(cs).decode(d).split('\0')[0].trim();
}
// a szöveg vége (0 vagy UTF-16-nál két 0 bájt, páros helyen)
function textEnd(d, q, enc) {
  if (enc === 1 || enc === 2) { for (let i = q; i + 1 < d.length; i += 2) if (!d[i] && !d[i + 1]) return i + 2; return d.length; }
  const i = d.indexOf(0, q); return i < 0 ? d.length : i + 1;
}
function picture(d, ver) {
  const enc = d[0]; let q = 1;
  if (ver === 2) q = 4;                                   // ID3v2.2: 3 betűs formátum (JPG / PNG)
  else { const z = d.indexOf(0, 1); if (z < 0) return null; q = z + 1; }   // MIME-típus
  q += 1;                                                 // a kép fajtája (borító stb.)
  q = textEnd(d, q, enc);                                 // leírás
  const p = d.subarray(q);
  if (p.length < 8) return null;
  // a típust a fájl elejéből vesszük (a címkében gyakran hibás vagy üres)
  const type = p[0] === 0xff && p[1] === 0xd8 ? 'image/jpeg' : p[0] === 0x89 && p[1] === 0x50 ? 'image/png'
    : p[8] === 0x57 && p[9] === 0x45 && p[10] === 0x42 && p[11] === 0x50 ? 'image/webp' : p[0] === 0x47 && p[1] === 0x49 ? 'image/gif' : '';
  return type ? new Blob([p], { type }) : null;
}

export async function readTags(file) {
  try {
    const h = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33) return null;          // „ID3”
    const ver = h[3], flags = h[5], size = ss(h, 6);
    if (ver < 2 || ver > 4 || size > 32e6) return null;
    let b = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
    if (flags & 0x80 && ver < 4) {                                              // „unsynchronisation”: FF 00 → FF
      const o = []; for (let i = 0; i < b.length; i++) { o.push(b[i]); if (b[i] === 0xff && b[i + 1] === 0) i++; }
      b = Uint8Array.from(o);
    }
    let p = 0;
    if (flags & 0x40 && ver > 2) p = ver === 4 ? ss(b, 0) : u32(b, 0) + 4;      // kiterjesztett fejléc
    const idLen = ver === 2 ? 3 : 4, hl = ver === 2 ? 6 : 10, out = {};
    while (p + hl <= b.length) {
      const id = String.fromCharCode(...b.subarray(p, p + idLen));
      if (!/^[A-Z0-9]+$/.test(id)) break;                                       // kitöltés: vége
      const fs = ver === 2 ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5] : ver === 4 ? ss(b, p + 4) : u32(b, p + 4);
      if (fs <= 0 || p + hl + fs > b.length) break;
      let d = b.subarray(p + hl, p + hl + fs);
      const ff = ver > 2 ? b[p + 9] : 0;
      p += hl + fs;
      if (ver === 4 && ff & 0x01) d = d.subarray(4);                            // adathossz-jelző
      if (ff & (ver === 4 ? 0x0c : 0xc0)) continue;                             // tömörített / titkosított: kihagyjuk
      if (id === 'TIT2' || id === 'TT2') out.title = dec(d[0], d.subarray(1));
      else if (id === 'TPE1' || id === 'TP1') out.artist = dec(d[0], d.subarray(1));
      else if ((id === 'APIC' || id === 'PIC') && !out.cover) out.cover = picture(d, ver);
    }
    return out;
  } catch (_) { return null; }
}
