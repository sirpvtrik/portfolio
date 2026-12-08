// A projekt alján a leesett pillek halomban (Patrik ötlete): aki végiggörgeti a projektet, ott látja őket egymáson,
// hegyükre-hátukra esve. Minden nyitáskor máshogy (véletlen helyről, szögben, pörgéssel esnek le), amikor a halom
// helye a képbe ér. A képernyő síkjában 2D fizika (Matter.js, js/vendor/, csak az első projektnyitáskor töltődik be);
// a pill alakja pontosan a stadion (lekerekített téglalap, a sarok sugara a magasság fele).
// Itt nem forognak; a hover ugyanúgy kinyitja a projektképet, és a pillek húzhatók, dobhatók.
// A torony pilljeit (pills.js) mozgatja, amíg a projekt nyitva van (mode 'away'); a kiválasztott pill nincs a halomban.
import { PW, PH } from './config.js';
import { pills, stack, selectedIndex, mode, pillShown } from './pills.js';
import { camera } from './scene.js';
import { damp } from './util.js';

/* ---------- Matter.js betöltése (egyszer, az első projektnyitáskor) ---------- */
let loading = false;
export function preloadHeap() {
  if (window.Matter || loading) return;
  loading = true;
  const sc = document.createElement('script');
  sc.src = 'js/vendor/matter.min.js';
  sc.onerror = () => { loading = false; };
  document.head.appendChild(sc);
}

const STEP = 1000 / 120;                   // ms: fix lépés (két lépés kockánként), így minden gépen ugyanúgy esnek
const HEAP_Z = 0.4;                        // kicsit a kártyák előtt: esés közben a galéria előtt hullanak el

let engine = null, bodies = [], cfg = null, spawned = false, acc = 0, a = 0;
let drag = null, hovered = -1, pageV = 0, ptr = null;
// Kattintás (koppintás) a halom egy pilljére: az a projekt nyílik meg, a pillből kinőve (project.js). A húzástól az különbözteti
// meg, hogy alig mozdult és rövid volt. keep: a kiválasztott pill a halom elhalványulása alatt is látszik (abból nő ki)
let pickFn = null, keep = -1;
let pillW = 0;                              // a halom pilljeinek szélessége (oldal-pixel): a build() számolja, hogy a halom ne érjen a gombig
export function onHeapPick(fn) { pickFn = fn; }
export function heapKeep(i) { keep = i; }
export const heapDebug = () => ({ v: pageV, vw: cfg && cfg.vw, vh: cfg && cfg.vh, ceil: cfg && cfg.ceil, floor: cfg && cfg.floor, pillW, settled,
  top: bodies.length ? Math.min(...bodies.map(b => b.bounds.min.y)) : null, bodies: bodies.map(b => ({ i: b.plIndex, x: b.position.x, y: b.position.y })) });   // (hibakereséshez)

// cfg: { floor, width, k, vh, vw, pillW, ceil } (oldal-pixelben: x a képernyő közepétől, y a lap tetejétől; ceil: a GET IN
// TOUCH gomb alja, eddig nőhet a halom)
// ha a méretek nem változtak (pl. a Depth csúszka építi újra a kártyákat), a halom marad; átméretezéskor újra lehullanak
export function setupHeap(c) {
  if (cfg && c.width === cfg.width && c.floor === cfg.floor && c.pillW === cfg.pillW && c.ceil === cfg.ceil && c.vw === cfg.vw && c.vh === cfg.vh) return;
  resetHeap();
  cfg = c;
}
export function resetHeap() {
  if (engine) { window.Matter.Engine.clear(engine); window.Matter.Composite.clear(engine.world, false); }
  engine = null; bodies = []; spawned = false; drag = null; hovered = -1; acc = 0; a = 0; cfg = null; fallT = 0; settled = false;
}

function build() {
  const M = window.Matter, { floor, width } = cfg;
  engine = M.Engine.create({ gravity: { x: 0, y: 1, scale: 0.0019 }, positionIterations: 10, velocityIterations: 8, constraintIterations: 6 });
  // csak a szűrő szerint látható projektek pilljei hullanak le (js/filter.js)
  const list = pills.map((pl, i) => i).filter(i => i !== selectedIndex() && pillShown(i)).sort(() => Math.random() - 0.5);
  const cnt = Math.max(1, list.length), mob = !!cfg.mob;
  // a halom ne nőjön a GET IN TOUCH gombig (Patrik: telefonon belelógott): a halom magassága nagyjából a pillek összterülete /
  // a szélesség (gépen 0,553: a véletlen halom ritkasága, iPhone-méreten mérve); ha a megadott méretű pillekből túl magas
  // lenne, kisebbek lesznek (legfeljebb a képernyő 1/3,3-áig, alatta pixelesek). Szűrésnél, kevesebb pillnél maradhatnak nagyok.
  // Telefonon (Patrik: „legyenek kicsit nagyobbak … de legyen hely nekik leesni”) a hely szűkös (a gomb alatt ~400 px), ezért:
  // a két fal a pill szélességének 8%-ával a képernyő széle mögött van (a szélső pillek vége kicsit kilóghat, így a halom
  // szélesebb és alacsonyabb; 12%-nál a falnak dőlő, álló pill felirata a képernyő széléig ért), és a pillek csúszósabbak,
  // kisebb a fizikai ráhagyásuk, így sűrűbben fekszenek (0,517; Matter.js-szimulációval mérve); a fal is csúszós, így
  // ritkábban ékelődik fel egy pill magasra. Így ~10%-kal nagyobbak, és a halom teteje ugyanúgy a gomb alatt marad.
  const room = cfg.ceil != null ? Math.max(0, floor - cfg.ceil - (mob ? 12 : 16)) : Infinity;
  let fit;
  if (!mob) fit = Math.sqrt(room * 0.9 * width / (0.553 * cnt));
  else {                                   // c·n·w² = R·(szélesség + 2·0,08·w), w-re megoldva
    const R = room * 0.92, c = 0.517 * cnt, B = 0.16 * R;
    fit = isFinite(R) ? (B + Math.sqrt(B * B + 4 * c * R * width)) / (2 * c) : Infinity;
  }
  pillW = Math.max(Math.min(cfg.pillW, width / 3.3), Math.min(cfg.pillW, fit));
  const pillH = pillW * PH / PW;
  const pad = mob ? 1.05 : 1.07, bleed = mob ? 0.08 * pillW : 0;
  const wall = { isStatic: true, friction: 0.5 }, side = { isStatic: true, friction: mob ? 0.05 : 0.5 };
  const T = 2000, H = 20000;
  M.Composite.add(engine.world, [
    M.Bodies.rectangle(0, floor + T / 2, width + 2 * T, T, wall),                       // padló
    M.Bodies.rectangle(-width / 2 - bleed - T / 2, floor - H / 2, T, H, side),         // bal fal (a képernyő széle; telefonon kicsit mögötte)
    M.Bodies.rectangle(width / 2 + bleed + T / 2, floor - H / 2, T, H, side),          // jobb fal
  ]);
  // véletlen sorrendben, a kép fölül, egymás fölött lépcsőzve hullanak le, véletlen szögben és pörgéssel
  const top = pageV - pillH;
  list.forEach((i, n) => {
    const x = (Math.random() - 0.5) * (width - pillW);
    const y = top - n * pillH * 1.25 - Math.random() * pillH;
    // a fizikai test kicsit nagyobb a látható pillnél (7%, telefonon 5%): így a pillek nem érnek egymáshoz és a padlóhoz,
    // levegősek maradnak
    const b = M.Bodies.rectangle(x, y, pillW * pad, pillH * pad, {
      chamfer: { radius: pillH * pad * 0.499 }, friction: mob ? 0.15 : 0.35, frictionStatic: mob ? 0.3 : 0.7, restitution: 0.08,
      frictionAir: 0.016, density: 0.0012,
    });
    M.Body.setAngle(b, (Math.random() - 0.5) * 2.4);
    M.Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.11);
    M.Body.setVelocity(b, { x: (Math.random() - 0.5) * 3, y: Math.random() * 4 });
    b.plIndex = i; b.flip = 0; b.lf = 0; b.lo = 1;
    b.px = b.position.x; b.py = b.position.y; b.pa = b.angle;
    bodies.push(b);
  });
  M.Composite.add(engine.world, bodies);
  spawned = true;
}

/* ---------- Egér / érintés (a project.js #pjInput rétegéről) ---------- */
const toPage = e => ({ x: e.clientX - cfg.vw / 2, y: e.clientY + pageV });
function bodyAt(p) {
  if (!engine) return null;
  return window.Matter.Query.point(bodies, p)[0] || null;
}
// true: a halom kezeli (a lap ilyenkor nem görög)
export function heapPointer(kind, e) {
  if (!cfg) return false;
  if (kind === 'move' && e.pointerType !== 'touch') ptr = { x: e.clientX, y: e.clientY };
  if (kind === 'leave') { ptr = null; return false; }
  const M = window.Matter;
  if (kind === 'down') {
    const p = toPage(e), b = bodyAt(p);
    if (!b) return false;
    // feszes kötés: a megfogott pont gyors mozdulatnál is a kurzor alatt marad (a laza rugó lemaradt); közben a pill
    // kevésbé pörög (nagyobb légellenállás), elengedve visszaáll
    const c = M.Constraint.create({
      pointA: p, bodyB: b, pointB: { x: p.x - b.position.x, y: p.y - b.position.y },
      stiffness: 0.9, damping: 0.2, length: 0,
    });
    M.Composite.add(engine.world, c);
    drag = { c, b, client: { x: e.clientX, y: e.clientY }, air: b.frictionAir, x0: e.clientX, y0: e.clientY, t0: e.timeStamp };
    b.frictionAir = 0.06;
    return true;
  }
  if (!drag) return false;
  if (kind === 'move') { drag.client = { x: e.clientX, y: e.clientY }; return true; }
  if (kind === 'up') {
    M.Composite.remove(engine.world, drag.c);
    drag.b.frictionAir = drag.air;
    const v = drag.b.velocity, s = Math.hypot(v.x, v.y), max = 45;             // dobás: túl nagy lendületet nem kap
    if (s > max) M.Body.setVelocity(drag.b, { x: v.x * max / s, y: v.y * max / s });
    // (az esemény időbélyegével mérve: lassú kockáknál a kezelők később futnak, de a lenyomás és a felengedés ideje pontos)
    const tap = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 7 && e.timeStamp - drag.t0 < 380;
    const picked = drag.b.plIndex;
    drag = null;
    if (tap && pickFn) pickFn(picked);
    return true;
  }
  return false;
}
export const heapDragging = () => !!drag;
// a pillek leestek-e már (a GET IN TOUCH gomb ezután jelenik meg): a lehullás kezdete óta eltelt idő alapján
let fallT = 0, settled = false;
export const heapSettled = () => spawned && settled;

/* ---------- Kockánként (a project.js hívja): v = a lap görgetése pixelben, on = a projekt nyitva van ---------- */
// canSpawn: lehullhatnak-e már (a henger-oldalon csak akkor, amikor a nagy szöveg összeállt)
export function updateHeap(dt, v, on, canSpawn = true) {
  pageV = v;
  if (!cfg || mode !== 'away') return;
  const M = window.Matter;
  if (!M) { preloadHeap(); return; }
  // akkor hullanak le, amikor a halom helye (a padló) a képbe ér
  if (!spawned && canSpawn && cfg.floor - v < cfg.vh + 40) { build(); fallT = 0; settled = false; }
  if (spawned) {
    fallT += dt;
    // megnyugodtak-e: mind lelassult (vagy letelt 4,5 mp); ha egyszer igen, úgy marad (később húzgatva sem tűnik el a gomb)
    if (!settled && fallT > 1.2) settled = fallT > 4.5 || bodies.every(b => b.speed < 0.5 && Math.abs(b.angularVelocity) < 0.015);
  }
  if (!engine) { stack.visible = false; return; }

  if (drag) {                                       // a húzott pont az ujjat / egeret követi (görgetés közben is)
    drag.c.pointA = { x: drag.client.x - cfg.vw / 2, y: drag.client.y + v };
  }
  acc = Math.min(acc + dt * 1000, STEP * 6);
  while (acc >= STEP) {
    bodies.forEach(b => { b.px = b.position.x; b.py = b.position.y; b.pa = b.angle; });
    M.Engine.update(engine, STEP); acc -= STEP;
  }
  // a rajz a két utolsó fizikai lépés között interpolál: a fix lépés és a változó képkocka-idő ne rángasson
  const t = acc / STEP;

  // hover: a kurzor alatti pill (húzás közben a húzott)
  let h = -1;
  if (drag) h = drag.b.plIndex;
  else if (ptr) { const b = bodyAt({ x: ptr.x - cfg.vw / 2, y: ptr.y + v }); if (b) h = b.plIndex; }
  hovered = h;

  a = damp(a, on ? 1 : 0, on ? 6 : 12, dt);
  stack.visible = a > 0.002 || keep >= 0;
  stack.position.set(0, 0, 0); stack.rotation.set(0, 0, 0); stack.scale.setScalar(1);
  // oldal-pixel → világ (a kamera perspektívája miatt a kicsit előrébb lévő síkon visszaszorozva)
  const k = cfg.k, pc = (camera.position.z - HEAP_Z) / camera.position.z, hs = pillW * k / PW;
  pills.forEach((pl, i) => { if (i === selectedIndex() || !pillShown(i)) pl.holder.visible = false; });
  bodies.forEach(b => {
    const pl = pills[b.plIndex], isH = b.plIndex === hovered;
    pl.holder.visible = true;
    pl.hv = damp(pl.hv, isH ? 1 : 0, 6, dt);
    pl.mat.uniforms.uHover.value = pl.hv;
    const bx = b.px + (b.position.x - b.px) * t, by = b.py + (b.position.y - b.py) * t, ba = b.pa + (b.angle - b.pa) * t;
    pl.holder.position.set(bx * k * pc, -(by - v - cfg.vh / 2) * k * pc, HEAP_Z + pl.hv * 0.15);
    pl.holder.rotation.set(0, 0, -ba);             // az üveg pontosan a fizikai testtel fordul (nincs 180°-os ugrás)
    // a felirat mindig olvasható legyen: ha a pill fejjel lefelé áll, csak a felirat (és a projektkép) fordul meg 180°-kal,
    // a stadion alakja ugyanaz. Esés, pörgés közben nem vált; ha megnyugodott, a felirat lágyan elhalványul, megfordul és
    // visszajön (korábban az egész pill ugrott 180°-ot pörgés közben, ettől rángatott). Hiszterézissel, hogy ne billegjen.
    let r = b.angle + b.flip;
    r -= Math.round(r / (2 * Math.PI)) * 2 * Math.PI;
    if (Math.abs(r) > 1.75 && Math.abs(b.angularVelocity) < 0.03 && b.speed < 3) b.flip += r > 0 ? -Math.PI : Math.PI;
    const want = Math.round(b.flip / Math.PI) & 1;
    b.lo = damp(b.lo, want !== b.lf ? 0 : 1, want !== b.lf ? 14 : 5, dt);
    if (want !== b.lf && b.lo < 0.04) b.lf = want;
    pl.lf.rotation.z = b.lf ? Math.PI : 0; pl.lf.material.opacity = b.lo;
    if (pl.img) pl.img.mesh.rotation.z = b.lf ? Math.PI : 0;
    pl.holder.scale.setScalar(Math.max(0.0001, hs * pc * (b.plIndex === keep ? 1 : a) * (1 + pl.hv * 0.03)));
    pl.spin.rotation.set(0, 0, 0);                  // itt nem forognak: szemből látszanak
    if (pl.img) {                                    // projektkép: hoverre kinyílik, mint a tornyon
      pl.rv = damp(pl.rv, isH ? 1 : 0, isH ? 2.4 : 3.2, dt);
      if (pl.rv < 0.002 && !isH) pl.rv = 0;
      const u = pl.img.mat.uniforms;
      u.uReveal.value = pl.rv; u.uTime.value += dt;
      pl.img.mesh.visible = pl.rv > 0.002;
    }
  });
}
