// Hullámok a két szélen: teljes képernyős 2D shader, az üveg mögött (a render targetbe kerül, így a pillek megtörik)
// Három stílus, a Glass panelen váltható: 0 = Fényszalag, 1 = Üveg, 2 = Folyékony (teszt, most az alap). A zenei reakciót az
// audio.js számolja. Oldalanként egy négyszögre rajzolunk, ami csak a hullám hatósugaráig ér be (uReachN).
import { S } from './config.js';
import { scene, onLayer, LAYER_BG, U } from './scene.js';
import { damp } from './util.js';
import { wavesRise, waveFront } from './entrance.js';
import { fullscreenVS } from './shaders/fullscreen.js';
import { waveVS, waveFS } from './shaders/waves.js';

export const WU = { uTime: { value: 0 }, uAmp: { value: 0 }, uPush: { value: 0 }, uGain: { value: 1 }, uReact: { value: 1.2 }, uBeat: { value: 0 }, uRes: U.uRes, uBands: { value: [0, 0, 0, 0, 0, 0] }, uFlowY: { value: 0 }, uStyle: { value: 0 }, uShift: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uReachN: { value: 2 },
  uPalA: { value: [0, 1, 2].map(() => new THREE.Vector3(0.95, 0.96, 1.0)) }, uPalB: { value: [0, 1, 2].map(() => new THREE.Vector3(0.95, 0.96, 1.0)) }, uColFront: { value: 1.2 }, uRise: { value: 0 }, uFlash: { value: 0 }, uFront: { value: 2 },
  // egérfény (js/cursor.js állítja): a nyom pontjai pixelben, a mozgás energiája és a kurzor kis fénye
  uCur: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector2(-9999, -9999)) }, uCurE: { value: 0 }, uCurB: { value: 0 }, uCurV: { value: new THREE.Vector2() },
  // körbeölelés (teszt): a szalagok a projekt-test keretét követik (setWaveFrame); 0 → a régi, szélen futó hullám
  uFrame: { value: new THREE.Vector4(0, 0, 1, 1) }, uFrameR: { value: 0 }, uFrameRf: { value: 0 }, uWrap: { value: 0 }, uHug: { value: 0 }, uHugReach: { value: 0.4 }, uHugW: { value: 0.5 }, uFade: { value: 1 } };
const waveMat = new THREE.ShaderMaterial({
  uniforms: WU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  extensions: { derivatives: true }, side: THREE.DoubleSide,
  vertexShader: waveVS,
  fragmentShader: waveFS,
});
// két négyszög (bal, jobb): position = (u, y, oldal)
const waveGeo = new THREE.BufferGeometry();
waveGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, -1, 1, -1, -1, 1, 1, -1, 0, 1, -1, 0, -1, 1, 1, -1, 1, 1, 1, 1, 0, 1, 1], 3));
waveGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
const waveQuad = new THREE.Mesh(waveGeo, waveMat);
waveQuad.frustumCulled = false; waveQuad.renderOrder = -1;
scene.add(onLayer(waveQuad, LAYER_BG));

/* ---------- Középre eltolás ----------
   A Középre csúszka értéke × shiftK; nyitott projekt-aloldalnál shiftK → 0, így a szalagok finoman kiúsznak a szélekre */
let shiftK = 1, shiftTarget = 1;
export function setWavesCentered(on) { shiftTarget = on ? 1 : 0; }
export function updateWaves(dt) {
  updateWaveColor(dt);
  shiftK = damp(shiftK, shiftTarget, 2.2, dt);
  WU.uRise.value = wavesRise();   // belépés: a szalagok alulról úsznak fel (a pillekkel együtt)
  WU.uFront.value = waveFront();  // hero után: fentről lefelé fénylenek fel, fényes élű fronttal (utána jönnek a pillek)
  WU.uShift.value = S.wshift / 100 * 1.4 * shiftK;   // ~70 → a szalagok épp a pillek széléig érnek (a shader a képarányhoz igazítja)
  // a négyszögek szélessége: a Folyékony stílus legfeljebb 0,40 egységnyire ér be (plusz a Középre eltolás); a régi
  // stílusok messzebbre érnek, azoknál a teljes képernyő
  const W = U.uRes.value.x, H = U.uRes.value.y, sh = WU.uShift.value * Math.max(0, 0.5 * W / H - 0.25);
  updateHug(dt, W, H);
  if (!hugOn) WU.uRise.value += plainRise;   // kivezetés: a test kiment, a régi hullám alulról úszik fel (lent)
  // körbeölelve a felső / alsó él mentén is futnak: ilyenkor oldalanként a képernyő fele (a shader a kerettől messze kilép)
  WU.uReachN.value = S.wstyle === 2 ? (WU.uHug.value > 0 ? 1 : Math.min(2, (0.41 + sh) * Math.min(H, W * 1.6) / W * 2)) : 2;
}

/* ---------- Körbeölelés (teszt; Patrik: „picit körbeölelje a pill keretet”) ----------
   A projekt-oldalon (henger, js/drum.js) a szalagok a kinőtt pill-test keretét követik: a sarkoknál nagy ívben befordulnak,
   és a felső / alsó él mentén még egy darabon továbbfutnak (Glass panel „Körbeölelés”: 0 = ki, a régi szélen futó hullám;
   a nagyobb érték messzebbre fut a felső / alsó élen). A test nyitásával együtt hajlik át, csukáskor vissza.
   A szalag külső széle a test szélére tapad (a sarokban a test valódi ívére), csak a belső széle hullámzik (Patrik: „a szélén
   ne legyen gap … a hullám tapadjon a szélére, és úgy folyjon rá”).
   f: { cx, cy, hw, hh, r } a test végső kerete és sarokíve eszköz-pixelben (alulról mérve), amount: 0 → 1 (a test kinövése); null = nincs */
// Kivezetés (Patrik: „az alja túl gyorsan reagál”): a szalagok a testre tapadva, vele együtt gördülnek ki felfelé (előtte a
// kigördülés elején a test szélétől elváltak, és a képernyő szélére bomlottak ki, az alsó ívük a test alá lógott). Amikor a test
// már kiment (gone), a régi, szélen futó hullám lassan alulról felúszik (plainRise 1 → 0); visszagörgetve előbb lesüllyed, és
// csak utána tapadnak újra a visszatérő testre, elhalványulásból (hugFade), így nincs ugrás.
let hugT = 0, hugV = 0, frame = null, gone = false, hugOn = true, plainRise = 0, hugFade = 1;
export function setWaveFrame(f, amount = 1, isGone = false) {
  frame = f; hugT = f ? amount : 0; gone = !!(f && isGone);
  if (!f) { hugOn = true; plainRise = 0; hugFade = 1; }
}
function updateHug(dt, W, H) {
  const want = S.wstyle === 2 && S.whug > 0;
  if (frame && want) {
    if (gone && hugOn) { hugOn = false; plainRise = 1; hugV = 0; }   // a szalagok a testtel a képen kívül: átváltás észrevétlenül
    if (gone) plainRise = damp(plainRise, 0, 1.4, dt);
    else if (!hugOn) {
      plainRise = damp(plainRise, 1, 3, dt);
      if (plainRise > 0.99) { hugOn = true; hugFade = 0; hugV = hugT; }
    }
  } else if (!hugOn) { hugOn = true; hugFade = 1; plainRise = 0; }
  hugFade = Math.min(1, hugFade + dt / 0.45);
  WU.uFade.value = hugOn ? hugFade * hugFade * (3 - 2 * hugFade) : 1;
  hugV = damp(hugV, want && hugOn ? hugT : 0, 8, dt);
  if (hugV < 1e-3) hugV = 0;
  const g = hugV, f = frame || { cx: W / 2, cy: H / 2, hw: W / 2, hh: H / 2, r: 0 };
  // a keret a képernyőből a test keretébe hajlik át (g = 0-nál pontosan a régi hullám)
  const hw = W / 2 + (f.hw - W / 2) * g, hh = H / 2 + (f.hh - H / 2) * g;
  WU.uFrame.value.set(W / 2 + (f.cx - W / 2) * g, H / 2 + (f.cy - H / 2) * g, hw, hh);
  const Hs = Math.min(H, W * 1.6);
  // a vezető sarokív sugara: a szalagok vastagságánál nagyobb (különben a belső szélük a sarok átlójánál megtörne), de elférjen;
  // a szalag külső széle ettől függetlenül a test valódi sarokívét követi (uFrameRf)
  // (vékonyabb szalagnál kisebb: a külső szél a test 50 px-es sarkát követi, a belső a vezető ívet, így a sarokban nem vastagszik meg)
  const m = Math.max(0.1, S.whugw / 100);
  WU.uHugW.value = m;
  const R1 = Math.min((0.04 + 0.2 * m) * Hs, 0.95 * Math.min(hw, hh));
  WU.uFrameR.value = R1 * g;
  WU.uFrameRf.value = Math.min(f.r, R1) * g;
  WU.uHugReach.value = Math.min(0.4, R1 / Hs * 0.9);
  WU.uWrap.value = g * (S.whug / 100) * 0.9 * Math.max(0, hw - R1);
  WU.uHug.value = g;
}

/* ---------- Hullám-szín: a projekt palettájára vált (fentről lefelé végigfutó átmenettel), visszalépéskor vissza fehérre ----------
   pal: 3 árnyalat [[r,g,b] ×3] (szalagonként egy: elöl a legvilágosabb), egyetlen [r,g,b] szín, vagy null = fehér */
const WHITE = [0.95, 0.96, 1.0];
const FLASH = 1;   // a kattintáskori felvillanás erőssége (0 = nincs)
let colTarget = JSON.stringify([WHITE, WHITE, WHITE]), frontV = 1.2;
export function setWaveColor(pal) {
  const p = !pal ? [WHITE, WHITE, WHITE] : Array.isArray(pal[0]) ? pal : [pal, pal, pal];
  const key = JSON.stringify(p);
  if (key === colTarget) return;
  colTarget = key;
  // a most látszó színből indul (ha épp átmenet közben van, a front alatti rész az A-szín)
  if (frontV > 0.6) WU.uPalA.value.forEach((v, k) => v.copy(WU.uPalB.value[k]));   // (ha egy átmenet még az elején jár, a régi alapszín marad)
  WU.uPalB.value.forEach((v, k) => v.fromArray(p[k]));
  WU.uFlash.value = pal ? FLASH : 0;                           // kattintásra (projekt-színre váltáskor) felvillan, visszalépéskor nem
  frontV = 0;
}
export function updateWaveColor(dt) {
  if (frontV >= 1.2) return;
  frontV = Math.min(1.2, frontV + dt * 0.95);                  // ~1,3 mp alatt fut végig fentről lefelé
  WU.uColFront.value = frontV;
}
