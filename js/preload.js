// Képek előtöltése és közös gyorsítótára (Patrik: „törekedjünk arra, hogy mindig jól be legyenek töltve a képek”; az
// Oldalra fújvánál üres helyek maradtak a galériában).
// - loadImage(src): egyszer tölti be a képet, és megjegyzi; ha már betöltött, azonnal rajzolható (újraépítéskor, pl.
//   nyelvváltásnál vagy átméretezésnél nincs újra üres hely, és a projekt újranyitásakor sem).
// - prefetchProject(detail): egy projekt összes képe (és hoverre a videói is), amint a pill fölé ér a kurzor.
// - prefetchAll(list): tétlen időben, egymás után, alacsony prioritással az összes projekt képei (videók nélkül);
//   adatforgalom-kímélő módban és lassú hálózaton nem.
const cache = new Map();
const IMG = /\.(webp|jpe?g|png|gif|avif)(\?|$)/i, VID = /\.(mp4|webm|mov)(\?|$)/i;

export function loadImage(src, tries = 2) {
  let p = cache.get(src);
  if (p) return p;
  const im = new Image();
  im.decoding = 'async';
  p = new Promise((res, rej) => {
    im.onload = () => res(im);
    // hiba (pl. megszakadt kapcsolat): kicsit később újra, legfeljebb kétszer
    im.onerror = () => {
      cache.delete(src);
      if (tries > 0) setTimeout(() => loadImage(src, tries - 1).then(res, rej), 1200);
      else rej(new Error('kép: ' + src));
    };
  });
  p.catch(() => {});
  p.img = im;
  cache.set(src, p);
  im.src = src;
  return p;
}
// a már betöltött kép (vagy null)
export function readyImage(src) {
  const p = cache.get(src);
  return p && p.img.complete && p.img.naturalWidth ? p.img : null;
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
  im.forEach(s => loadImage(s));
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
    loadImage(s).then(() => idle(next), () => idle(next));
  };
  idle(next);
}
