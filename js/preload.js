// Képek előtöltése és közös gyorsítótára (Patrik: „törekedjünk arra, hogy mindig jól be legyenek töltve a képek”; az
// Oldalra fújvánál üres helyek maradtak a galériában).
// - loadImage(src): egyszer tölti be a képet, és megjegyzi; ha már betöltött, azonnal rajzolható (újraépítéskor, pl.
//   nyelvváltásnál vagy átméretezésnél nincs újra üres hely, és a projekt újranyitásakor sem).
// - prefetchProject(detail): egy projekt összes képe (és hoverre a videói is), amint a pill fölé ér a kurzor.
// - prefetchAll(list): tétlen időben, egymás után, alacsony prioritással az összes projekt képei (videók nélkül);
//   adatforgalom-kímélő módban és lassú hálózaton nem.
// - bitmapOf(src) / readyBitmap(src) / ownBitmap(src, flipY): a háttérszálon dekódolt kép (ImageBitmap), lásd lent.
const cache = new Map();
const IMG = /\.(webp|jpe?g|png|gif|avif)(\?|$)/i, VID = /\.(mp4|webm|mov)(\?|$)/i;

// A kép bájtjai (blob) is megmaradnak: ebből készül a háttérszálon dekódolt változat (bitmapOf), újabb letöltés nélkül.
export function loadImage(src, tries = 2, prio) {
  let p = cache.get(src);
  if (p) return p;
  const im = new Image();
  im.decoding = 'async';
  p = new Promise((res, rej) => {
    // hiba (pl. megszakadt kapcsolat): kicsit később újra, legfeljebb kétszer
    const fail = () => {
      cache.delete(src);
      if (tries > 0) setTimeout(() => loadImage(src, tries - 1, prio).then(res, rej), 1200);
      else rej(new Error('kép: ' + src));
    };
    let req;
    try { req = fetch(src, prio ? { priority: prio } : undefined); } catch (_) { req = Promise.reject(); }
    req.then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(bl => {
      p.blob = bl;
      const u = URL.createObjectURL(bl);
      im.onload = () => { URL.revokeObjectURL(u); res(im); };
      im.onerror = () => { URL.revokeObjectURL(u); fail(); };
      im.src = u;
    }, fail);
  });
  p.catch(() => {});
  p.img = im;
  cache.set(src, p);
  return p;
}
// a már betöltött kép (vagy null)
export function readyImage(src) {
  const p = cache.get(src);
  return p && p.img.complete && p.img.naturalWidth ? p.img : null;
}

/* ---------- Háttérszálon dekódolt képek (optimalizálás) ----------
   A böngésző (Chrome) a betöltött <img>-t csak akkor dekódolja, amikor először rajzoljuk (vászonra vagy textúrába), és
   ezt a fő szálon teszi: egy plakát (1052 × 1500) 10–50 ms. A projekt megnyitásakor minden kép egyszerre rajzolódott,
   ettől akadt a nyitás; a nagyításnál és a pillek képeinél is. Az ImageBitmap a kép bájtjaiból (blob) a háttérszálon
   készül el, és utána a rajzolása már nem dekódol: a kép ugyanaz, csak nem a fő szál dolgozik vele.
   - bitmapOf(src): a vászonra rajzoláshoz; közös gyorsítótárban (a legrégebben használtak kiesnek, ha sok a memória),
     ezért nem szabad megtartani, csak azonnal rajzolni vele.
   - ownBitmap(src, flipY): saját példány (textúrának: flipY = fejjel lefelé, ahogy a WebGL várja; a hívó zárja be).
   Ha a böngésző nem tudja (nincs createImageBitmap, vagy hiba), a sima <img> jön vissza, mint eddig. */
const bmps = new Map();      // src → { p: Promise, b: ImageBitmap | null, bytes, t: utolsó használat }
let bmpBytes = 0;
const BMP_BUDGET = (navigator.deviceMemory && navigator.deviceMemory <= 4) || Math.min(screen.width, screen.height) <= 600 ? 96e6 : 256e6;
const canBitmap = typeof createImageBitmap === 'function';
function decodeOf(src, opt) {
  return loadImage(src).then(im => {
    const e = cache.get(src), bl = e && e.blob;
    if (!canBitmap || !bl) return im;
    return (opt ? createImageBitmap(bl, opt) : createImageBitmap(bl)).catch(() => im);
  });
}
export function bitmapOf(src) {
  let e = bmps.get(src);
  if (e) { e.t = performance.now(); return e.p; }
  e = { b: null, bytes: 0, t: performance.now() };
  e.p = decodeOf(src).then(b => {
    if (typeof ImageBitmap !== 'undefined' && b instanceof ImageBitmap) {
      e.b = b; e.bytes = b.width * b.height * 4; bmpBytes += e.bytes; trimBitmaps();
    } else bmps.delete(src);
    return b;
  }, err => { bmps.delete(src); throw err; });
  bmps.set(src, e);
  return e.p;
}
export function readyBitmap(src) {
  const e = bmps.get(src);
  if (!e || !e.b || !e.b.width) return null;
  e.t = performance.now();
  return e.b;
}
// a fejjel lefelé dekódolást (imageOrientation: 'flipY') nem minden böngésző ismeri: egy 1 × 2-es próbaképpel (fent fehér,
// lent fekete) megnézzük egyszer; ha nem fordít, a textúrák a sima <img>-ből készülnek, mint eddig
const flipOK = !canBitmap ? Promise.resolve(false) : (async () => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 2;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillRect(0, 1, 1, 1);
  const bl = await new Promise(r => c.toBlob(r));
  const b = await createImageBitmap(bl, { imageOrientation: 'flipY' });
  g.clearRect(0, 0, 1, 2); g.drawImage(b, 0, 0); b.close();
  return g.getImageData(0, 0, 1, 1).data[0] < 128;
})().catch(() => false);
export const ownBitmap = (src, flipY) => !flipY ? decodeOf(src) :
  flipOK.then(ok => ok ? decodeOf(src, { imageOrientation: 'flipY' }) : loadImage(src));
// a legrégebben használtak kiesnek (az utóbbi 3 mp-ben használtak nem: azokat épp most rajzolhatják)
function trimBitmaps() {
  if (bmpBytes <= BMP_BUDGET) return;
  const old = performance.now() - 3000;
  const list = [...bmps.entries()].filter(([, e]) => e.b && e.t < old).sort((a, b) => a[1].t - b[1].t);
  for (const [k, e] of list) {
    if (bmpBytes <= BMP_BUDGET) break;
    bmps.delete(k); bmpBytes -= e.bytes;
    try { e.b.close(); } catch (_) {}
  }
}

// egy projekt tartalmában (detail) lévő összes kép- és videó-útvonal, bármilyen mélyen (row, stagger, strip, …)
function assetsOf(d) {
  const im = new Set(), vi = new Set();
  const walk = v => {
    if (!v) return;
    if (typeof v === 'string') { if (IMG.test(v)) im.add(v); else if (VID.test(v)) vi.add(v); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(d);
  return { im: [...im], vi: [...vi] };
}

const fetched = new Set();
export function prefetchProject(d, videos = true) {
  if (!d || saveData()) return;
  const { im, vi } = assetsOf(d);
  im.forEach(s => bitmapOf(s));          // letöltés és dekódolás a háttérszálon: megnyitáskor már csak rajzolni kell
  // a videót a böngésző gyorsítótárába (a lejátszó később onnan kapja); egyszer
  if (videos) vi.forEach(s => {
    if (fetched.has(s)) return;
    fetched.add(s);
    try { fetch(s, { priority: 'low' }).then(r => r.blob()).catch(() => fetched.delete(s)); } catch (_) {}
  });
}

function saveData() {
  const c = navigator.connection;
  return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')));
}
// tétlen időben, egymás után (egyszerre egy kép), hogy ne vegye el a sávszélességet attól, ami épp kell
export function prefetchAll(list) {
  if (saveData()) return;
  const q = [];
  list.forEach(d => assetsOf(d).im.forEach(s => { if (!cache.has(s) && !q.includes(s)) q.push(s); }));
  const idle = window.requestIdleCallback || (f => setTimeout(f, 200));
  const next = () => {
    const s = q.shift();
    if (!s) return;
    if (cache.has(s)) { idle(next); return; }
    loadImage(s, 2, 'low').then(() => idle(next), () => idle(next));
  };
  idle(next);
}
