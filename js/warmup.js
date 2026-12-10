// Előmelegítés a betöltő végén (Patrik: „optimalizálni az oldalt anélkül, hogy minőséget vesztünk … akár egy picit
// hosszabb töltés az elején, de az is úgy töltsön, hogy ne akadjon”).
// Az akadások fő oka a shaderek első fordítása volt: egy anyag első rajzolásakor a böngésző lefordítja a programját, és
// addig áll a fő szál (gyengébb gépen, főleg Windowson programonként akár tizedmásodpercekig). Ez eddig szétszórva
// történt: a betöltő vonal-animációja alatt, az első pill-hoveren, a projekt megnyitásakor, görgetés közben (a galéria
// anyagai), és minden újranyitáskor újra (a bezáráskor eldobott anyagokkal a programjuk is törlődött).
// Most mind egyszerre fordul le, a betöltő álló szakaszában (a kész logó kitart, semmi nem mozog, így a várakozás nem
// látszik akadásnak); a textúrák is ekkor kerülnek fel a GPU-ra, és az első rajzolások is ekkor futnak le. A betöltő csak
// ezután ér véget (intro.js: MPIntro.setReady, legfeljebb 10 mp-et vár). A ritkán megjelenő részek anyagaiból
// (projekt-oldal, nagyítás) mintapéldány készül (scene.js warmExtra), ezek sosem dobódnak el, így a programjuk megmarad.
import { renderer, scene, camera, warmExtra, goLive } from './scene.js';

const pause = () => new Promise(r => setTimeout(r, 0));
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const BUDGET = 40;   // ms: ennyi munka után átadjuk a szálat a böngészőnek (a logó áll, de a lap ne legyen „lefagyva”)

export async function warmUp() {
  const t0 = performance.now();
  // a betűk: a pillek felirata a betöltésük után újrarajzolódik, így már a végleges kerül fel a GPU-ra
  if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
  await pause();

  // 1) a programok: minden anyag (a rejtettek is), mintapéldányonként
  const objs = [], mats = new Set();
  const walk = root => root.traverse(o => {
    const m = o.material;
    if (!m) return;
    const ms = Array.isArray(m) ? m : [m];
    if (ms.some(x => !mats.has(x))) { ms.forEach(x => mats.add(x)); objs.push(o); }
  });
  walk(scene); warmExtra.forEach(walk);
  let ts = performance.now();
  for (const o of objs) {
    try { renderer.compile(o, camera); } catch (e) { console.warn('warmup', e); }
    if (performance.now() - ts > BUDGET) { await pause(); ts = performance.now(); }
  }
  const tc = performance.now();

  // 2) a textúrák (pill-feliratok, a hero szövege, borító, …): már most a GPU-ra
  const texs = new Set();
  const addT = t => {
    if (!t || !t.isTexture || t.isRenderTargetTexture || t.isFramebufferTexture || t.isVideoTexture || t.version === 0) return;
    const im = t.image;
    if (!im || !(im.width > 0) || (im.complete === false)) return;
    texs.add(t);
  };
  mats.forEach(m => {
    addT(m.map); addT(m.alphaMap);
    if (m.uniforms) Object.values(m.uniforms).forEach(u => u && addT(u.value));
  });
  ts = performance.now();
  for (const t of texs) {
    try { renderer.initTexture(t); } catch (e) { console.warn('warmup', e); }
    if (performance.now() - ts > BUDGET) { await pause(); ts = performance.now(); }
  }

  // 3) az első rajzolások (a geometriák feltöltése, a render target): még a betöltő alatt, a vászon ilyenkor fekete
  goLive();
  for (let i = 0; i < 3; i++) await frame();
  if (/[?&]perf\b/.test(location.search))
    console.log(`warmup: ${objs.length} anyag, ${renderer.info.programs.length} program ${Math.round(tc - t0)} ms, ${texs.size} textúra, összesen ${Math.round(performance.now() - t0)} ms`);
}
