// Pill-torony: geometria, címke-textúrák, üveg, hover, görgetés
import { PROJECTS, N, START, S, PW, PH, SP, TOWER_Y, VIEW_N, DETAIL_TEST } from './config.js';
import { prefetchProject, ownBitmap } from './preload.js';
import { renderer, camera, scene, canvas, onLayer, LAYER_BG, LAYER_GLASS, LAYER_TEXT, U, visH } from './scene.js';
import { glassVS, glassFS, glassBackFS } from './shaders/glass.js';
import { damp } from './util.js';
import { stadium, glassSlab, remapUV, faceZ } from './glassgeo.js';
import { pillImageVS, pillImageFS } from './shaders/pillimage.js';
import { pillRise } from './entrance.js';

/* ---------- 3D pill geometria ---------- */
function buildPillGeo() {
  return glassSlab(stadium, PW, PH, S.depth / 100, 72, S.thick / 100);   // perem mérete = Depth, a test = Vastagság
}
let pillGeo = buildPillGeo();
const labelZ = () => faceZ(S.depth / 100, S.thick / 100) + 0.004;   // a felirat kicsivel az előlap előtt
const LW = PW - 0.56, LH = PH - 0.46;
const labelGeo = remapUV(new THREE.ShapeGeometry(stadium(LW, LH), 48));

/* ---------- Felirat (az üveg előlapján, LAYER_TEXT: a Frost nem mossa el, a perem nem töri meg) ----------
   Patrik Figma-terve (pill 440 × 164): középre zárt Nohemi Medium 40 px cím (−2% betűköz, #f2f2f2), alatta 15 px-re
   Nohemi Regular 20 px kategória nagybetűvel (70%-os fehér). A kettő együtt, a betűk magasságára (cap) középre igazítva.
   A méretek a pill magasságához mérve, így minden pillméretnél ugyanaz az arány. */
const TW = 1240, TH = Math.round(TW * LH / LW);
const PX = TH / LH;                                  // pixel / 3D egység a feliratban
const FIG = PH * PX / 164;                           // 1 Figma-pixel a felirat-textúrában
const FONT = "Nohemi, Archivo, 'Helvetica Neue', Arial, sans-serif";
function drawLabel(c, p) {
  const g = c.getContext('2d');
  g.clearRect(0, 0, TW, TH);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const cx = TW / 2, cy = TH / 2;
  let tSize = 40 * FIG;
  g.font = `500 ${tSize}px ${FONT}`;
  if ('letterSpacing' in g) g.letterSpacing = (-0.02 * tSize) + 'px';
  const w = g.measureText(p.name).width, maxW = TW * 0.86;
  if (w > maxW) { tSize *= maxW / w; g.font = `500 ${tSize}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = (-0.02 * tSize) + 'px'; }
  const tCap = g.measureText('H').actualBoundingBoxAscent || tSize * 0.7;
  const cSize = 20 * FIG, gap = 15 * FIG;
  const cat = p.cat.toUpperCase();
  g.font = `400 ${cSize}px ${FONT}`;
  const cCap = g.measureText('H').actualBoundingBoxAscent || cSize * 0.7;
  const top = cy - (tCap + gap + cCap) / 2;          // a blokk teteje (a cím nagybetűinek teteje)
  g.fillStyle = 'rgba(242,242,242,0.7)';
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillText(cat, cx, top + tCap + gap + cCap);
  g.fillStyle = '#f2f2f2';
  g.font = `500 ${tSize}px ${FONT}`;
  if ('letterSpacing' in g) g.letterSpacing = (-0.02 * tSize) + 'px';
  g.fillText(p.name, cx, top + tCap);
}

/* ---------- Projektkép a pill belsejében (hoverre középről kinyílik; az üveg pereme megtöri) ---------- */
const IW = PW - 0.06, IH = PH - 0.06;
const imageGeo = remapUV(new THREE.ShapeGeometry(stadium(IW, IH), 72));
const palettes = [];                                  // projektenként a képből vett 3 árnyalat (a hullámokhoz)
// mindig van árnyalat (Patrik: „sose legyen átlátszó, mert akkor olyan, mintha üres vagy hibás lenne”): kép / szín nélkül
// (vagy fekete-fehér képnél, amiből nem jön szín) semleges, kicsit hideg ezüst, nem a hullám alap fehérje
const SILVER = [[0.76, 0.77, 0.8], [0.58, 0.59, 0.62], [0.44, 0.45, 0.48]];
export const paletteOf = i => PROJECTS[i].palette || palettes[i] || (PROJECTS[i].color ? [PROJECTS[i].color, PROJECTS[i].color, PROJECTS[i].color] : SILVER);

// 3 jellemző árnyalat a képből (k-közép a telített képpontokon), világostól sötétig, fényként használható fényerőre hozva
// flipped: a kép fejjel lefelé van (a textúrának dekódolt ImageBitmap): visszafordítva rajzoljuk, hogy a képpontok sorrendje
// (és így a k-közép kiinduló pontjai, a paletta) ugyanaz maradjon
function extractPalette(img, flipped) {
  const W = 48, H = Math.max(8, Math.round(48 * img.height / img.width));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });   // processzoros vászon: a visszaolvasás nem állítja meg a GPU-t
  if (flipped) { g.translate(0, H); g.scale(1, -1); }
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, px = [];
  for (let k = 0; k < d.length; k += 4) {
    const r = d[k] / 255, gg = d[k + 1] / 255, b = d[k + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    if (mx > 0.1 && (mx - mn) / mx > 0.15) px.push([r, gg, b]);          // a szürkéket és a feketét kihagyjuk
  }
  if (px.length < 20) return null;
  let cs = [0, 0.33, 0.66, 0.99].map(t => px[Math.floor(t * (px.length - 1))].slice());
  for (let it = 0; it < 8; it++) {
    const acc = cs.map(() => [0, 0, 0, 0]);
    for (const q of px) {
      let bi = 0, bd = 1e9;
      cs.forEach((c, ci) => { const dd = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (dd < bd) { bd = dd; bi = ci; } });
      const a = acc[bi]; a[0] += q[0]; a[1] += q[1]; a[2] += q[2]; a[3]++;
    }
    cs = acc.map((a, ci) => a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3], a[3]] : cs[ci]);
  }
  const top = cs.filter(c => c[3]).sort((a, b) => b[3] - a[3]).slice(0, 3);
  while (top.length < 3) top.push(top[top.length - 1]);
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  top.sort((a, b) => lum(b) - lum(a));
  // fényként: a telítettség visszafogva, a fényerő elöl (0. szalag) a legnagyobb
  return top.map((c, k) => {
    const mx = Math.max(c[0], c[1], c[2]) || 1, mn = Math.min(c[0], c[1], c[2]);
    const sat = Math.min(0.72, (mx - mn) / mx), v = [1.0, 0.86, 0.72][k];
    return [0, 1, 2].map(j => { const n = c[j] / mx; return v * (1 - sat + sat * (n - mn / mx) / Math.max(1e-3, 1 - mn / mx)); });
  });
}

// img: projektenkénti kép-szintek (sötét képhez: feketeszint, erősítés, telítettség, kisebb elmosás); tints: a Glass panelen
// választható változatok (Water: S.wTint)
const levelsOf = p => (p.tints ? p.tints[S.wTint | 0] : p.img) || {};
function setLevels(u, o) {
  u.uBlack.value = o.black ?? 0; u.uGain.value = o.gain ?? 1; u.uSat.value = o.sat ?? 1;
  u.uTint.value.fromArray(o.tint || [1, 1, 1]); u.uTintK.value = o.tint ? 1 : 0; u.uFloor.value = o.floor ?? 0.5;
}
// a Glass panel választója után (panel.js): a választott szintek azonnal (a szétnyitott test is ezt az anyagot használja)
export function applyTints() {
  pills.forEach((pl, i) => { if (pl.img && PROJECTS[i].tints) setLevels(pl.img.mat.uniforms, levelsOf(PROJECTS[i])); });
}

function makeImage(p, i) {
  const o = levelsOf(p), f = o.frost ?? 6.2;
  const mat = new THREE.ShaderMaterial({
    vertexShader: pillImageVS, fragmentShader: pillImageFS,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: null }, uReveal: { value: 0 }, uAspect: { value: IW / IH }, uImgAspect: { value: 1.5 },
      uFocus: { value: new THREE.Vector2().fromArray(p.focus || [0.5, 0.5]) }, uTexSize: { value: new THREE.Vector2(1600, 1000) },
      uTime: { value: 0 }, uDim: { value: 0.9 }, uFrostC: { value: f }, uFrostE: { value: f },   // Figma: 90%, erős, egyenletes elmosás
      uBlack: { value: o.black ?? 0 }, uGain: { value: o.gain ?? 1 }, uSat: { value: o.sat ?? 1 },
      uTint: { value: new THREE.Color().fromArray(o.tint || [1, 1, 1]) }, uTintK: { value: o.tint ? 1 : 0 }, uFloor: { value: o.floor ?? 0.5 },
      uFlatCol: { value: new THREE.Vector3(1, 1, 1) }, uFlat: { value: 0 },
    },
  });
  // a kép a háttérszálon dekódolva (preload.js ownBitmap, fejjel lefelé, ahogy a WebGL várja): előtte a feltöltésekor (az első
  // hoveren) és a paletta számolásakor a fő szálon dekódolódott, és akadt
  ownBitmap(p.image, true).then(im => {
    const tex = new THREE.Texture(im);
    tex.flipY = !(typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap);
    tex.needsUpdate = true;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    mat.uniforms.uMap.value = tex;
    mat.uniforms.uImgAspect.value = tex.image.width / tex.image.height;
    mat.uniforms.uTexSize.value.set(tex.image.width, tex.image.height);
    try { palettes[i] = extractPalette(tex.image, !tex.flipY); } catch (_) {}
  }, () => {});
  const mesh = onLayer(new THREE.Mesh(imageGeo, mat), LAYER_BG);
  mesh.visible = false;                              // csak amíg kinyílik / nyitva van
  return { mesh, mat };
}

/* ---------- Pillek ---------- */
// a belső, hátsó felület anyaga (közös): additív, nem takarja el a mögötte lévő hullámokat, csak fényt ad
const backMat = new THREE.ShaderMaterial({
  vertexShader: glassVS, fragmentShader: glassBackFS, extensions: { derivatives: true }, uniforms: U,
  side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
});
export const stack = new THREE.Group();   // a halom (js/heap.js) is ezt mozgatja, amíg a projekt nyitva van
stack.position.y = TOWER_Y;
scene.add(stack);
export const pills = [];
const hitTargets = [];
const hitGeo = new THREE.PlaneGeometry(PW, PH * 0.98);

PROJECTS.forEach((p, i) => {
  const c = document.createElement('canvas'); c.width = TW; c.height = TH;
  drawLabel(c, p);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const labelMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.FrontSide });
  const glassMat = new THREE.ShaderMaterial({
    vertexShader: glassVS, fragmentShader: glassFS, extensions: { derivatives: true },
    uniforms: Object.assign({}, U, { uHover: { value: 0 }, uTintK: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 },
      uTint: { value: new THREE.Vector3().fromArray(p.color || [1, 1, 1]) },
      uHalf: { value: new THREE.Vector2(PW / 2, PH / 2) }, uRad: { value: PH / 2 }, uGlow: { value: 1 }, uLens: { value: 1 } }),   // Figma: belső fehér ragyogás
  });

  const holder = new THREE.Group(), spin = new THREE.Group();
  holder.add(spin);
  const glass = onLayer(new THREE.Mesh(pillGeo, glassMat), LAYER_GLASS);
  spin.add(glass);
  // a pill belső, hátsó felülete a háttérbe, csak fényként: az elülső lap ezt megtörve mutatja → átlátszik (glassBackFS)
  // (pillenként saját anyag, hogy a hero utáni belépésnél egyenként világíthasson fel; a shader ugyanaz)
  const bMat = backMat.clone(); bMat.uniforms = Object.assign({}, U, { uDark: { value: 0 }, uFlash: { value: 0 }, uHalf: { value: new THREE.Vector2(PW / 2, PH / 2) } });
  const back = onLayer(new THREE.Mesh(pillGeo, bMat), LAYER_BG);
  back.renderOrder = 1;
  spin.add(back);
  // a felirat mindkét előlapon, kicsivel az üveg előtt (LAYER_TEXT); a mélységteszt miatt a takart rész nem látszik
  const fz = labelZ();
  const lf = onLayer(new THREE.Mesh(labelGeo, labelMat), LAYER_TEXT); lf.position.z = fz; spin.add(lf);
  const lb = onLayer(new THREE.Mesh(labelGeo, labelMat), LAYER_TEXT); lb.position.z = -fz; lb.rotation.y = Math.PI; spin.add(lb);
  const img = p.image ? makeImage(p, i) : null;
  if (img) spin.add(img.mesh);

  const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial());
  hit.visible = false; hit.userData.index = i;
  holder.add(hit); hitTargets.push(hit);

  const baseY = (START - i) * SP;                 // a START pill van középen (config.js)
  holder.position.y = baseY;
  stack.add(holder);
  pills.push({ holder, spin, glass, back, mat: glassMat, canvas: c, tex, lf, lb, img, rv: 0, baseY, angle: i * 0.5 + 0.35, y: baseY, z: 0, s: 1, hv: 0, push: 0,
    fv: 1, fy: 0, yLast: baseY,      // szűrő: látszik-e (0 … 1), az átrendeződés eltolása, a legutóbbi hely (a kieső ott megy össze)
    dy: 0, dvy: 0, dz: 0, drz: 0, dvrz: 0, ds: 1, delay: 0 });   // d*: leesés / visszaesés (dz: hátra, a projekt-kártyák mögé)
});

if (document.fonts && document.fonts.load) {
  // a tényleges szöveggel töltjük be (az ékezetes latin-ext rész is, pl. Ő, Ű, Ú), különben tartalék betűvel rajzolódhat
  const names = PROJECTS.map(p => p.name).join(' '), cats = PROJECTS.map(p => p.cat.toUpperCase()).join(' ');
  Promise.all([document.fonts.load('500 100px Nohemi', names), document.fonts.load('400 40px Nohemi', cats)])
    .then(() => pills.forEach((pl, i) => { drawLabel(pl.canvas, PROJECTS[i]); pl.tex.needsUpdate = true; }))
    .catch(() => {});
}

/* ---------- Kategória-szűrő (Patrik: „bepipálható szűrő … kategóriánként van bontva, pl. print, video”; js/filter.js) ----------
   A toronyban csak a kiválasztott kategóriák pilljei maradnak (semmi bejelölve = mind). A látható pillek sorrendje az
   eredeti (ord), a helyük a sorszámukból jön. Ha VIEW_N-nél többen vannak, marad a végtelen dob; ha kevesebben, véges
   lista, a görgetés a két végén megáll (különben a kevés pill a hurok varratán eltűnne). Váltáskor a kieső pillek a
   helyükön összemennek, a megmaradók a régi helyükről rugósan úsznak az újra, és a középen álló pill középen marad. */
let ord = PROJECTS.map((_, i) => i), slotOf = ord.slice(), filt = null;
export const pillShown = i => slotOf[i] >= 0;
const loopOn = () => ord.length > VIEW_N;
const baseOf = i => (START - slotOf[i]) * SP;
const scrollMin = () => -START * SP, scrollMax = () => (ord.length - 1 - START) * SP;   // véges listánál
function yOf(i) {                                   // a pill helye a dobon (a hurokban körbe; a szűrő szerinti sorszámból)
  const y = baseOf(i) + scrollPos;
  if (!loopOn()) return y;
  const L = ord.length * SP, H = L / 2;
  return ((y + H) % L + L) % L - H;
}
export function setFilter(cats) {
  const next = cats && cats.size ? new Set(cats) : null;
  const old = pills.map((pl, i) => (pillShown(i) ? yOf(i) : null));
  // a horgony: a középhez legközelebbi, továbbra is látható pill (ha a középső kiesik, a hozzá legközelebbi megmaradó)
  let anchor = -1, best = 1e9;
  pills.forEach((pl, i) => { if (old[i] !== null && (!next || next.has(PROJECTS[i].cat)) && Math.abs(old[i]) < best) { best = Math.abs(old[i]); anchor = i; } });
  filt = next;
  ord = PROJECTS.map((_, i) => i).filter(i => !filt || filt.has(PROJECTS[i].cat));
  if (!ord.length) { filt = null; ord = PROJECTS.map((_, i) => i); }
  slotOf = PROJECTS.map(() => -1); ord.forEach((i, k) => { slotOf[i] = k; });
  if (anchor < 0) anchor = ord[0];
  scrollPos = -baseOf(anchor) + (old[anchor] !== null ? old[anchor] : 0); scrollVel = 0;
  scrollPos = Math.round(scrollPos / SP) * SP;     // pontosan egy pillre álljon (a horgony a helyén vagy a közepén)
  if (!loopOn()) scrollPos = Math.max(scrollMin(), Math.min(scrollMax(), scrollPos));
  const YV = VIEW_N * SP / 2;
  pills.forEach((pl, i) => {
    if (!pillShown(i)) return;
    if (old[i] === null) { pl.fy = 0; pl.fv = Math.min(pl.fv, 0.001); return; }   // újonnan jön: a helyén nő ki
    const d = old[i] + pl.fy - yOf(i);
    pl.fy = Math.abs(d) < YV * 1.6 ? d : 0;        // a hurok túloldalára kerülne: nem repül át a képen, a helyén nő ki
    if (!pl.fy && Math.abs(d) >= YV * 1.6) pl.fv = 0.001;
  });
}

/* ---------- Depth csúszka: a pill-geometria újraépítése (legfeljebb kockánként egyszer) ---------- */
const geoKey = () => S.depth + '/' + S.thick;
let builtKey = geoKey(), geoPending = false;
function rebuildGeo() {
  geoPending = false;
  if (builtKey === geoKey()) return;
  builtKey = geoKey();
  const old = pillGeo;
  pillGeo = buildPillGeo();
  const fz = labelZ();                               // a felirat az új előlapra kerül
  pills.forEach(pl => { pl.glass.geometry = pillGeo; pl.back.geometry = pillGeo; pl.lf.position.z = fz; pl.lb.position.z = -fz; });
  old.dispose();
}
export function requestGeoRebuild() {
  if (!geoPending && builtKey !== geoKey()) { geoPending = true; requestAnimationFrame(rebuildGeo); }
}

/* ---------- Egér / érintés ---------- */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let pointerIn = false, mx = 0, my = 0, hovered = -1;
const touchUI = matchMedia('(hover: none)').matches;   // érintőképernyőn nincs hover: a középen álló pill mutatja a képét
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  mx = ndc.x; my = ndc.y; pointerIn = true;
});
canvas.addEventListener('pointerleave', () => { pointerIn = false; });
// az egér utolsó helye akkor is, ha épp nem a vásznon van (a projekt-oldal fedi): visszatéréskor ebből tudjuk, hogy a kurzor
// már egy pill fölött áll, és nem kell megmozdítani (restorePills)
let lastPX = -1, lastPY = -1, lastMouse = false;
addEventListener('pointermove', e => { lastPX = e.clientX; lastPY = e.clientY; lastMouse = e.pointerType !== 'touch'; }, { passive: true, capture: true });
// a torony kezelhető: alapállapotban, és visszatéréskor is (Patrik: „amikor visszamegyek a projektekhez, lassan reagál, pedig
// éppen hoverelek”: előtte a visszaesés végéig, ~2–3 mp-ig semmire nem reagált); visszatéréskor csak a már leérkezett pill
const live = () => mode === 'tower' || mode === 'returning';
const ready = i => pillShown(i) && (mode === 'tower' || pills[i].landed);

/* ---------- Görgetés: lendület, súrlódás, ráugrás ---------- */
let scrollPos = 0, dragging = false, dragY = 0, dragMoved = 0, lastDragT = 0;
export let scrollVel = 0;   // a hullámok is olvassák (görgetésre beljebb úsznak)
const clampV = v => Math.max(-14, Math.min(14, v));
const inHero = () => !!(window.MPIntro && window.MPIntro.heroOn);   // a hero alatt a torony nem görög (js/hero.js)
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (!live() || inHero()) return;
  const k = e.deltaMode === 1 ? 1.6 : (e.deltaMode === 2 ? 20 : 0.045);
  scrollVel = clampV(scrollVel + e.deltaY * k);
}, { passive: false });
canvas.addEventListener('pointerdown', e => {
  if (!live() || inHero()) return;
  dragging = true; dragY = e.clientY; dragMoved = 0; lastDragT = performance.now();
  scrollVel = 0;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
});
canvas.addEventListener('pointermove', e => {
  if (!dragging) return;
  const dy = e.clientY - dragY; dragY = e.clientY; dragMoved += Math.abs(dy);
  const dPos = -dy * visH / innerHeight;
  scrollPos += dPos;
  const now = performance.now(), dts = Math.max(8, now - lastDragT) / 1000; lastDragT = now;
  scrollVel = clampV(scrollVel * 0.5 + (dPos / dts) * 0.5);
});
const endDrag = () => {
  if (!dragging) return;
  dragging = false;
  if (performance.now() - lastDragT > 90) scrollVel = 0;   // megállt a húzás a végén → nincs lendület
};
canvas.addEventListener('pointerup', e => {
  const wasDrag = dragMoved > 6;
  endDrag();
  if (wasDrag || !live() || inHero()) return;
  // kattintás (nem húzás): ha pillre esett, kiválasztjuk
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  camera.layers.set(0);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(hitTargets, false).find(h => ready(h.object.userData.index));
  if (hit) selectPill(hit.object.userData.index);
});
canvas.addEventListener('pointercancel', endDrag);
document.addEventListener('keydown', e => {
  if (e.target && (/INPUT|BUTTON/.test(e.target.tagName) || (e.target.closest && e.target.closest('#vol')))) return;
  if (!live() || inHero()) return;
  if (e.key === 'ArrowDown') { scrollVel = clampV(scrollVel + 5); e.preventDefault(); }
  if (e.key === 'ArrowUp') { scrollVel = clampV(scrollVel - 5); e.preventDefault(); }
});
// érintésnél nincs hover: a koppintás dönti el, hogy pillre esett-e
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  camera.layers.set(0);
  ray.setFromCamera(ndc, camera);
  pointerIn = !!ray.intersectObjects(hitTargets, false).find(h => pillShown(h.object.userData.index));
});

/* ---------- Kiválasztás: a többi pill hátrahúzódik a sötétbe, a kiválasztott összehúzódik; vissza: felülről beesnek ----------
   mode: 'tower' (alap) → 'leaving' (hátrahúzódnak) → 'away' (nem látszanak, nem rajzoljuk) → 'returning' (beesnek) → 'tower' */
export let mode = 'tower';
let selected = -1, modeT = 0, onSelectFn = null;
export function onSelect(fn) { onSelectFn = fn; }
// a projekt-oldal (pill / henger) átvette ezt a pillt: a teste ebből nő ki, ezért a toronybeli pill üvege és képe nem látszik
// tovább, csak a felirata halványul el a helyén (~0,18 s, updateDrop; különben egy kocka alatt tűnt el). Előtte a project.js
// csak egyszer rejtette el, a következő kockában az updatePills újra megmutatta, és a kiválasztott a test belsejében összement
// és felúszott (mode 'leaving'), miközben a test kinőtt (Patrik: „hátra megy, közben pedig előre jön a projekt pill … ha
// hátramegy, akkor miért jön előre megnyílni”). A restorePills adja vissza.
export function takePill(i) {
  const pl = pills[i]; if (!pl) return;
  if (mode === 'away') { pl.holder.visible = false; return; }   // a halomból nyitva a heap.js kezeli a pillek láthatóságát
  pl.taken = true; pl.tk = 1; pl.glass.visible = pl.back.visible = false;
  if (pl.img) pl.img.mesh.visible = false;
}
export const selectedIndex = () => selected;
// a halomból nyitott projekt: ez lesz a kiválasztott (a többi a halomba kerül), és a torony úgy fordul, hogy visszatéréskor
// ez a pill álljon középen (oda csukódik vissza a projekt teste)
export function reselectPill(i) {
  if (!pillShown(i)) setFilter(null);              // a halomból nyitott projekt nincs a szűrőben (nem fordulhat elő): mind látszik
  selected = i; scrollPos = -baseOf(i); scrollVel = 0;
}
function selectPill(i) {
  mode = 'leaving'; selected = i; modeT = 0;
  scrollVel = 0; dragging = false; pointerIn = false;
  // A torony a kiválasztott pillnél kettényílik (Patrik: „a pillek megnyitása smoothabb legyen, fura, hogy így eltűnnek a
  // messzeségbe a többi pill”): a fölötte lévők együtt, egyenletesen felcsúsznak, az alatta lévők lecsúsznak, ki a képből,
  // lágyan gyorsulva és lassulva (a hover-szétcsúszásból folytatva), mélység és zsugorodás nélkül; a kiválasztott közben
  // kinyílik a projekt-oldallá. Csak egyszer esnek le, a lap végén, a halomba (heap.js). Előtte: hátrahúzódtak a sötétbe
  // (szétnyíltak, hátrébb süllyedtek, összementek), még előtte kis felugrás után lefelé és hátra zuhantak.
  const yi = yOf(i);
  pills.forEach((pl, j) => {
    const dd = (pillShown(j) ? yOf(j) : pl.yLast) - yi;         // fent +, lent −
    pl.dvy = 0; pl.dvrz = 0;
    pl.dy0 = pl.dy + (j === i ? 0 : pl.push); if (j !== i) pl.push = 0;   // a hover-szétcsúszás helyéről indul (nem ugrik vissza)
    pl.sp = j === i ? 0 : (dd >= 0 ? 1 : -1) * (visH * 0.62 + PH * 1.6);
    pl.rz0 = 0; pl.delay = 0;
  });
  if (onSelectFn) onSelectFn(i);
}
// keep: ennek a pillnek a helyére csukódott vissza a projekt-oldal (henger), ezért az a helyén marad, csak a többi esik be
export function restorePills(keep = -1) {
  mode = 'returning'; modeT = 0; stack.visible = true;
  stack.position.set(0, TOWER_Y, 0); stack.scale.setScalar(1);       // a halom (js/heap.js) után vissza a torony helyére
  pills.forEach((pl, j) => {
    const stay = j === keep;
    pl.dy = stay ? 0 : visH * 0.75 + j * 0.5; pl.dvy = 0;      // a képen kívülről, fentről esnek vissza
    pl.drz = stay ? 0 : (Math.random() - 0.5) * 0.8; pl.dvrz = 0;
    pl.ds = 1; pl.dz = 0; pl.delay = stay ? 0 : j * 0.06;
    pl.holder.visible = true; pl.taken = false; pl.glass.visible = pl.back.visible = true;
    pl.landed = stay;                                          // a helyén maradó pill rögtön hoverelhető
    pl.lf.rotation.z = 0; pl.lf.material.opacity = 1; if (pl.img) pl.img.mesh.rotation.z = 0;   // a halomban megfordított felirat vissza
  });
  // ha az egér a vászon fölött áll (a projekt-oldal eltűnt alóla), nem kell megmozdítani: a hover rögtön indul
  if (lastMouse && lastPX >= 0 && document.elementFromPoint(lastPX, lastPY) === canvas) {
    ndc.set(lastPX / innerWidth * 2 - 1, -(lastPY / innerHeight) * 2 + 1); mx = ndc.x; my = ndc.y; pointerIn = true;
  }
}
function updateDrop(dt) {
  modeT += dt;
  let busy = false;
  pills.forEach((pl, j) => {
    if (modeT < pl.delay) { busy = true; return; }
    if (mode === 'leaving') {
      if (j === selected && pl.taken) {                           // a projekt teste ebből nő ki: a helyén csak a felirata halványul el
        pl.tk = Math.max(0, pl.tk - dt / 0.18);
        pl.lf.material.opacity = pl.tk;
        // kész: rejtve marad (taken), de az üvege visszakapcsol, hogy a halomba esve (heap.js) teljes pill legyen
        if (pl.tk > 0) busy = true; else { pl.glass.visible = pl.back.visible = true; pl.lf.material.opacity = 1; }
      } else if (j === selected) {                                // (kártyák) a kiválasztott finoman felúszik és eltűnik
        pl.dy = damp(pl.dy, 0.6, 3, dt); pl.ds = damp(pl.ds, 0, 4.5, dt);
        if (pl.ds > 0.01) busy = true;
      } else {                                                    // a torony kettényílik: fel / le, ki a képből
        const t = Math.min(1, (modeT - pl.delay) / 1.05), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        pl.dy = (pl.dy0 || 0) + ((pl.sp || 0) - (pl.dy0 || 0)) * e;
        pl.drz = damp(pl.drz, 0, 6, dt);                          // (ha visszaesés közben nyitottak meg egy projektet, ne maradjon ferde)
        if (t < 1) busy = true;
      }
    } else {                                                      // returning: rugó → kis túllendülés, folyékony leérkezés
      const k = 70, d = 11;
      pl.dvy += (-pl.dy * k - pl.dvy * d) * dt; pl.dy += pl.dvy * dt;
      pl.dvrz += (-pl.drz * k - pl.dvrz * d) * dt; pl.drz += pl.dvrz * dt;
      if (!pl.landed && Math.abs(pl.dy) < 0.15 && Math.abs(pl.dvy) < 1.5) pl.landed = true;   // innentől hoverelhető (a túllendülésnél nem villog)
      if (Math.abs(pl.dy) + Math.abs(pl.dvy) > 0.004) busy = true;
    }
  });
  if (!busy) {
    if (mode === 'leaving') { mode = 'away'; stack.visible = false; }
    else { mode = 'tower'; pills.forEach(pl => { pl.dy = pl.dvy = pl.dz = pl.drz = pl.dvrz = 0; pl.ds = 1; }); }
  }
}

const capMeta = document.getElementById('capMeta'), capName = document.getElementById('capName');
function setCaption(i) {
  if (i < 0) { capMeta.textContent = 'Válassz egy pillt'; capName.innerHTML = '&nbsp;'; }
  else { const p = PROJECTS[i]; capMeta.textContent = p.id + ' · ' + p.cat; capName.textContent = p.name; }
}

/* ---------- Animáció (kockánként) ---------- */
const TAU = Math.PI * 2;
let parX = 0, parY = 0;
export function updatePills(dt) {
  let h = -1;
  if (mode === 'away') return;                 // nincs mit mozgatni / rajzolni
  if (mode !== 'tower') updateDrop(dt);
  if (pointerIn && live()) {
    camera.layers.set(0);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hitTargets, false).find(q => ready(q.object.userData.index) && pills[q.object.userData.index].fv > 0.5);
    if (hit) h = hit.object.userData.index;
  }
  if ((dragging && dragMoved > 6) || Math.abs(scrollVel) > 2.5) h = -1;   // görgetés közben nincs kiemelés
  if (mode === 'leaving') h = selected;          // a kiválasztott szemben marad, amíg a többi leesik
  if (h !== hovered) {
    hovered = h; setCaption(h);                  // a kurzor a színpadon rejtett: helyette az egérfény látszik (js/cursor.js)
    // a pill fölé vitt kurzorra a projekt képei (és videói) már töltődnek: mire rákattint, ott lesznek (preload.js)
    if (h >= 0 && live()) prefetchProject(PROJECTS[h].detail ? Object.assign({}, DETAIL_TEST, PROJECTS[h].detail) : DETAIL_TEST);
  }

  // görgetés fizika
  if (!dragging) {
    scrollPos += scrollVel * dt;
    scrollVel *= Math.exp(-dt * 3.2);
    const lo = loopOn() ? -Infinity : scrollMin(), hi = loopOn() ? Infinity : scrollMax();
    if (scrollPos < lo || scrollPos > hi) {                  // véges lista (szűrő): a végén rugósan visszaáll
      scrollVel += ((scrollPos < lo ? lo : hi) - scrollPos) * 40 * dt;
      scrollVel *= Math.exp(-dt * 6);
    } else if (Math.abs(scrollVel) < 0.8) {                  // finoman ráugrik a legközelebbi pillre
      const snap = Math.max(lo, Math.min(hi, Math.round(scrollPos / SP) * SP));
      scrollVel += (snap - scrollPos) * 22 * dt;
      scrollVel *= Math.exp(-dt * 5);
    }
  }
  // a dob látható fele: ennél távolabb a pillek összezsugorodnak és eltűnnek (mint 7 pillnél); a hurok a szűrt pillekből áll
  const YV = loopOn() ? Math.min(ord.length * SP / 2, VIEW_N * SP / 2) : VIEW_N * SP / 2;
  const speed = Math.min(Math.abs(scrollVel), 12);
  const spinSpeed = (S.spin / 100) * 0.75 + speed * 0.4;
  const any = hovered >= 0;
  const yh = any ? yOf(hovered) : 0;
  let centerIdx = -1;                               // érintőképernyőn: a középen nyugvó pill
  if (touchUI && mode === 'tower' && !dragging && Math.abs(scrollVel) < 0.6) {
    let best = 1e9;
    pills.forEach((pl, i) => { if (!pillShown(i)) return; const a = Math.abs(yOf(i)); if (a < best) { best = a; centerIdx = i; } });
    if (best > SP * 0.3) centerIdx = -1;
  }
  pills.forEach((pl, i) => {
    const isH = i === hovered;
    if (isH) {
      pl.angle = damp(pl.angle, Math.round(pl.angle / Math.PI) * Math.PI, 7, dt);
    } else {
      pl.angle += spinSpeed * dt * (any ? 0.35 : 1);
      if (pl.angle > TAU * 1000) pl.angle -= TAU * 1000;
    }
    // szűrő: a látható pill a sorszámából számolt helyén (az átrendeződés eltolása rugósan elfogy), a kieső a legutóbbi
    // helyén megy össze
    const on = pillShown(i);
    pl.fv = damp(pl.fv, on ? 1 : 0, on ? 5 : 9, dt);
    pl.fy = damp(pl.fy, 0, 5.5, dt);
    const yw = on ? yOf(i) + pl.fy : pl.yLast;
    if (on) pl.yLast = yw;
    const dy = yw - yh;
    const target = any && !isH ? Math.sign(dy) * (0.36 + 0.14 / Math.max(1, Math.abs(dy) / SP)) : 0;
    pl.push = damp(pl.push, target, 6, dt);
    pl.z = damp(pl.z, isH ? 0.8 : 0, 6, dt);
    pl.s = damp(pl.s, isH ? 1.07 : (any ? 0.96 : 1), 6, dt);
    pl.hv = damp(pl.hv, isH ? 1 : 0, 6, dt);
    pl.mat.uniforms.uHover.value = pl.hv;
    if (pl.img) {                                   // projektkép: hoverre középről kinyílik, elengedve visszahúzódik
      const on = i === hovered || (touchUI && i === centerIdx);
      pl.rv = damp(pl.rv, on ? 1 : 0, on ? 2.4 : 3.2, dt);
      if (pl.rv < 0.002 && !on) pl.rv = 0;
      const u = pl.img.mat.uniforms;
      u.uReveal.value = pl.rv; u.uTime.value += dt;
      pl.img.mesh.visible = pl.rv > 0.002 && !pl.taken;
    }
    // dob-hatás: a szélek felé kisebb, hátrébb és megdől; a hurok varrata láthatatlan
    const r = Math.min(1, Math.abs(yw) / YV);
    const depth = r * r;
    const fade = 1 - THREE.MathUtils.smoothstep(r, 0.8, 1.0);
    const rise = pillRise(i) * visH;                 // belépés: alulról úszik fel a hullámokkal együtt (js/entrance.js)
    pl.holder.position.set(0, yw + pl.push + pl.dy - rise, pl.z - depth * 1.8 + pl.dz);
    const fvE = pl.fv * pl.fv * (3 - 2 * pl.fv);
    pl.holder.scale.setScalar(Math.max(0.0001, pl.s * (1 - depth * 0.35) * fade * pl.ds * fvE));
    pl.holder.visible = fvE > 0.002 && (!pl.taken || pl.tk > 0);
    pl.holder.rotation.x = -(Math.max(-1, Math.min(1, yw / YV))) * 0.5 - scrollVel * 0.025;
    pl.holder.rotation.z = pl.drz;
    pl.spin.rotation.y = pl.angle;
  });

  parX = damp(parX, pointerIn ? mx : 0, 2, dt);
  parY = damp(parY, pointerIn ? my : 0, 2, dt);
  stack.rotation.x = 0.08 - parY * 0.06;
  stack.rotation.y = parX * 0.14;
}
