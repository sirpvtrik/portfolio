// Renderer, kamera, render target, rétegek és a render loop
import './gate.js';                                  // a betöltő kitöltéséig vár (lásd ott): a többi modul is, ami erre épül
import { VIEW_N, PW, SP } from './config.js';
import { fullscreenVS, blitFS } from './shaders/fullscreen.js';

/* ---------- Renderer ---------- */
export const canvas = document.getElementById('gl');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputEncoding = THREE.LinearEncoding;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x000000, 1);

/* ---------- Rétegek ----------
   1 = háttér + címkék (render targetbe, ezt töri meg az üveg)
   2 = a pillek üvege, 3 = a render target kirajzolása (blit), 4 = a lejátszó üvege,
   5 = szöveg az üveg előlapján (az üveg után rajzolódik: a Frost nem mossa el, a perem nem töri meg, oldalról nem látszik)
   (a projekt-aloldal kártyái ugyanúgy az 1-es, 2-es és 5-ös rétegen vannak, mint a pillek)
   6 = a kurzor: mindig legfelül (Patrik: ne kerüljön a képek, pillek mögé); a kész kép kis darabját nagyítja (curSnap) */
export const LAYER_BG = 1, LAYER_GLASS = 2, LAYER_BLIT = 3, LAYER_PL = 4, LAYER_TEXT = 5, LAYER_CUR = 6;
// a kurzor üvegének: a kész kép egy négyzetét (a kurzor körül) minden kockában ide másoljuk, a kurzor ebből nagyít
// fedőréteg (a galéria nagyítása, lightbox.js): a lejátszó után, a kurzor előtt rajzol, ha be van állítva.
// hold: a fedőréteg kéri, hogy a háttér álljon (lásd lent, applyHold)
export const overlay = { render: null, hold: false };
export const curSnap = { size: 384, pos: new THREE.Vector2(), on: false, tex: null };
if (THREE.FramebufferTexture) {
  curSnap.tex = new THREE.FramebufferTexture(curSnap.size, curSnap.size, THREE.RGBAFormat);
  curSnap.tex.minFilter = curSnap.tex.magFilter = THREE.LinearFilter;
}
// előmelegítés (js/warmup.js): a ritkán megjelenő részek (projekt-oldal, nagyítás) anyagainak mintapéldányai; a betöltő
// alatt ezek programjai is lefordulnak, és mivel sosem dobódnak el, a programjuk sem törlődik
export const warmExtra = [];
export const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
export const scene = new THREE.Scene();
export const onLayer = (obj, l) => { obj.layers.set(l); return obj; };

export const bufSize = new THREE.Vector2();
export const rt = new THREE.WebGLRenderTarget(4, 4, {
  samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
});

/* ---------- Közös üveg-uniformok (a pillek és a lejátszó is ezeket használja, a Glass panel állítja) ---------- */
export const U = {
  uBg: { value: rt.texture },
  uRes: { value: new THREE.Vector2(1, 1) },
  uRefr: { value: 1 }, uDisp: { value: 0.5 }, uFrost: { value: 0 },
  uSplay: { value: 1 }, uLightAng: { value: -45 }, uLightInt: { value: 0.8 }, uPulse: { value: 0 },
  uThick: { value: 1 },   // a perem vastagsága a Depth alapértékéhez képest (a fénytörés ezzel arányos)
  uRim: { value: 0.35 },  // a perem tükröződéseinek erőssége (Glass panel „Perem”)
  uGlowOn: { value: 1 },  // a Glass panel „Perem-glow” kapcsolója
  uCurP: { value: new THREE.Vector2(-9999, -9999) }, uCurL: { value: 0 },   // az egérfény (js/cursor.js): a perem elkapja
  uLensW: { value: 0.62 },   // a lencse-sáv szélessége (a pilleken; a projekt-test sajátot kap)
  uLensCut: { value: 0 },    // a függőleges oldalakon nincs lencse (csak a telefonos projekt-testen: a drum.js sajátot kap)
  uEdge: { value: 0 }, uEdgeW: { value: 0.1 },   // a henger-test széle (a drum.js teste sajátot kap; máshol nincs)
  uReal: { value: 1 },    // élethű üveg (teszt, Glass panel): a pilleken éles stúdió-tükröződések, Fresnel szerint
  uFace: { value: 1 }, uBackK: { value: 1 }, uSpecK: { value: 1 },
  uDark: { value: 0 }, uFlash: { value: 0 },   // a pill elsötétítése / felvillanása (a hero utáni belépés, js/pills.js: pillenként saját)   // a sík lap tükröződése / a belső hátlap fénye (a henger-test sajátot kap)
};

// a render target kirajzolása a képernyőre (így a háttér csak egyszer számolódik)
const blitQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { uTex: { value: rt.texture }, uRes: U.uRes },
  depthTest: false, depthWrite: false,
  vertexShader: fullscreenVS,
  fragmentShader: blitFS,
}));
blitQuad.frustumCulled = false;
scene.add(onLayer(blitQuad, LAYER_BLIT));

/* ---------- Méretezés ---------- */
export let visH = 10;   // a látható magasság a pillek síkjában (a húzás ezzel számol)
let camDist = 20, camLift = 1.4;   // a pilleknél kicsit felülről néz; a projekt-aloldalon egyenesen (setCameraLift)
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  renderer.getDrawingBufferSize(bufSize);
  rt.setSize(bufSize.x, bufSize.y);
  U.uRes.value.copy(bufSize);
  camera.aspect = w / h;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needH = VIEW_N * SP + 0.9, needW = PW + 1.2;   // 7 pill fér be, mint eddig; a többi görgetéssel jön
  const dist = Math.max(needH / 2 / t, needW / 2 / (t * camera.aspect));
  camDist = dist;
  camera.position.set(0, camLift, dist);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  visH = 2 * dist * t;
}
window.addEventListener('resize', resize);
export function setCameraLift(y) {
  camLift = y;
  camera.position.set(0, y, camDist);
  camera.lookAt(0, 0, 0);
}
resize();

/* ---------- Render loop ---------- */
const clock = new THREE.Clock();
// Álló háttér teljes felbontáson (a nagyítás idejére; Patrik: „pixeles, ha rákattintok”): az önszabályozó felbontás
// gyengébb gépen lejjebb veszi a rajzolási felbontást (retinán akár 1×-re), és a nagy kép is ebben rajzolódott,
// elmosódott, pixeles lett. Amíg a nagyítás nyitva van, a háttér úgyis csak elmosva, teljesen letakarva látszik:
// az oldalt nem rajzoljuk újra (a lightbox.js a meglévő, elmosott képét teszi alá), és a vászon közben a készülék
// teljes felbontásán fut (legfeljebb 2×). A render target nem méreteződik át (felesleges, és akadna tőle), csak a
// vászon, a bufSize és az uRes (a kurzor ebből számol); visszaváltáskor a resize() mindent visszaállít.
// A kockák elején váltunk, a frissítések (update) előtt, így egy kockán belül minden ugyanazzal a mérettel számol.
let held = false, heldPR = 1;
function applyHold() {
  if (overlay.hold === held) return;
  held = overlay.hold;
  if (held) {
    heldPR = renderer.getPixelRatio();
    const full = Math.min(window.devicePixelRatio || 1, 2);
    if (full > heldPR + 0.01) {
      renderer.setPixelRatio(full);
      renderer.getDrawingBufferSize(bufSize);
      U.uRes.value.copy(bufSize);
    }
  } else {
    renderer.setPixelRatio(heldPR);
    resize();
    fpsHold = Math.max(fpsHold, 45);        // az átmeneti kockák ne számítsanak a felbontás-szabályozásba
  }
}
function render() {
  if (held) {
    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    renderer.clear();
    if (overlay.render) overlay.render(true);
    if (curSnap.on && curSnap.tex) {
      renderer.copyFramebufferToTexture(curSnap.pos, curSnap.tex);
      camera.layers.set(LAYER_CUR);
      renderer.render(scene, camera);
    }
    renderer.autoClear = true;
    return;
  }
  // 1) háttér + címkék → render target (ezt töri meg az üveg)
  camera.layers.set(LAYER_BG);
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  // 2) a kész háttér kirajzolása a képernyőre
  renderer.setRenderTarget(null);
  camera.layers.set(LAYER_BLIT);
  renderer.render(scene, camera);
  // 3) az üveg a tetejére, mélységgel
  camera.layers.set(LAYER_GLASS);
  renderer.autoClear = false;
  renderer.render(scene, camera);
  // 3b) a szöveg az üveg előlapján (mélységteszttel: amit egy elöl lévő pill takar, az nem látszik)
  camera.layers.set(LAYER_TEXT);
  renderer.render(scene, camera);
  // 4) a lejátszó liquid glass blobja
  camera.layers.set(LAYER_PL);
  renderer.render(scene, camera);
  // 4b) a nagyítás (üvegesen elmosott háttér + a nagy kép)
  if (overlay.render) overlay.render();
  // 5) a kurzor legfelül: előbb a kész kép darabja a kurzor körül (ezt nagyítja az üvege)
  if (curSnap.on && curSnap.tex) {
    renderer.copyFramebufferToTexture(curSnap.pos, curSnap.tex);
    camera.layers.set(LAYER_CUR);
    renderer.render(scene, camera);
  }
  renderer.autoClear = true;
}
// update(dt): minden kockában a rajzolás előtt fut (animáció, zene, lejátszó)
// Önszabályozó felbontás (Patrik: ne legyen „gépgyilkos”, de: „telefonon nagyon pixelesre veszi egy idő után … az
// olvashatóság és a minőség árára megy”). Előtte egyirányú volt: 42 képkocka/mp alatt 0,25-ös lépésekben ment lefelé,
// 1×-ig (a 3×-os telefonkijelzőn ettől lett pixeles), és soha nem ment vissza; a kis lépés gyakran nem is segített
// (a kijelző 60 Hz-es ütemében egy kicsit gyorsabb kocka ugyanúgy 30 kép/mp), így addig lépett, amíg el nem érte az 1×-t.
// Most minden váltás próba, amit a következő mérés (50 kocka) igazol vagy visszavon:
// - lefelé csak tartós lassúságnál (36 képkocka/mp alatt), egyből a legkisebbre (PR_MIN: retinán / telefonon 1,5×,
//   különben 1×); ha nem lett érezhetően gyorsabb (pl. energiatakarékos módban a böngésző 30 képkockánál megfogja, vagy
//   nem a rajzolás a lassú), visszaáll, és egy ideig nem próbálja újra (60 s, utána egyre ritkábban);
// - felfelé lépésenként (0,25) próbál vissza, legkorábban 30 s múlva (ez minden sikertelen próbánál duplázódik, hogy ne
//   ugráljon); ha a nagyobb felbontás nem lassít érezhetően, marad, és jöhet a következő lépés;
// - a betöltő alatt és utána pár másodpercig nem mér (shader-fordítás), a kiugró szüneteket (háttérbe tett lap) kihagyja.
const PR_MAX = Math.min(window.devicePixelRatio || 1, 2), PR_MIN = PR_MAX >= 2 ? 1.5 : 1, PR_STEP = 0.25;
const SLOW = 1000 / 36, FAST = 1000 / 54;
let fpsT = 0, fpsSum = 0, fpsN = 0, fpsHold = 240;
let trial = null, downAt = 0, downWait = 60000, upAt = 0, upWait = 30000, okAvg = 0;
function setPR(pr) { renderer.setPixelRatio(pr); resize(); fpsHold = 45; fpsSum = 0; fpsN = 0; }
function adaptResolution() {
  const now = performance.now(), d = now - fpsT; fpsT = now;
  if (window.MPIntro && window.MPIntro.t2 == null) return;      // a betöltő alatt nem mérünk
  if (held) return;                                              // a nagyítás alatt (álló háttér) nem mérünk
  if (fpsHold > 0) { fpsHold--; return; }
  if (d > 250 || d <= 0) return;
  fpsSum += d; fpsN++;
  if (fpsN < 50) return;
  const avg = fpsSum / fpsN; fpsSum = 0; fpsN = 0;
  const pr = renderer.getPixelRatio();
  if (trial) {                                                   // az előző váltás igazolása
    const t = trial; trial = null;
    if (t.down) {
      if (avg > t.before * 0.88) { setPR(t.from); downAt = now + downWait; downWait *= 2; }   // nem segített: vissza
      else upAt = now + upWait;
    } else if (avg > Math.max(t.before * 1.12, FAST)) { setPR(t.from); upAt = now + upWait; upWait *= 2; }   // lassított
    else okAvg = avg;               // ezen a felbontáson ugyanolyan gyors: ennél lassabb kockáknál nem próbál lejjebb
    return;
  }
  if (avg > SLOW && pr > PR_MIN + 0.01 && now > downAt && !(okAvg && avg < okAvg * 1.12)) {
    trial = { from: pr, before: avg, down: true }; okAvg = 0; setPR(PR_MIN);
  }
  else if (pr < PR_MAX - 0.01 && now > upAt) { trial = { from: pr, before: avg, down: false }; setPR(Math.min(PR_MAX, pr + PR_STEP)); }
}
// A betöltő alatt nem rajzolunk (a vászon úgyis fekete): az első rajzolás a shaderek fordításával együtt az előmelegítés
// része (js/warmup.js), az kapcsolja be (goLive). Így a betöltő alatt a GPU sem dolgozik feleslegesen.
let live = !(window.MPIntro && window.MPIntro.gate);
export const goLive = () => { live = true; };
export function startLoop(update) {
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    applyHold();
    adaptResolution();
    update(dt);
    if (live) render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
