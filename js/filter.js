// Kategória-szűrő bal fent (Patrik, Figma: Desktop – 24, node 364-60; „bal felülre ennek a helyére egy bepipálható szűrőt
// szeretnék, és azt mutatná, amit meg akar nézni valaki, és kategóriánként van bontva”; előtte itt a „Patrik Madarász /
// Munkák / Válogatás” felirat volt). Úgy működik, mint a névjegy és a lejátszó: csukva egy 57,6 px-es üvegkör a lista-
// ikonnal (Patrik: „mind a négy sarokban egy karika gomb lesz”); hoverre (érintésnél koppintásra) rugósan, folyékonyan
// nyílik („ez is szépen nyíljon le”): előbb jobbra kinyúlik pillé a „Szűrő” felirattal (mint a Vissza gomb), aztán az alja
// egy előrefutó cseppel lefolyik, és a panel lekerekített téglalappá nő (sarka legfeljebb 34 px, a Figma szerint); a sorok
// egyenként jelennek meg, ahogy az alja elérte őket. Csukás visszafelé, a sorok már az elején eltűnnek.
// Sorok: MIND (Patrik: „lehet az első mind”), alatta a kategóriák a PROJECTS sorrendjében; mindegyik előtt 10 px-es pötty
// (szürke üveggolyó, a kijelölt fehér). Több is bejelölhető (VAGY); semmi = mind. A tornyot a pills.js setFilter-e
// rendezi át. Az ikon a lenyíló lista kicsinyített képe: három pötty, mellettük vonalak (Patrik választotta a tölcsér helyett,
// aminek ferde volt a szára, és általános, webshopos jelnek hatott); szűrés közben csak a középső sor marad fehér (a pöttye is),
// a másik kettő elhalványul, így látszik, hogy szűrünk (előtte a tölcsér telt ki).
// Az üveget a lejátszó shadere rajzolja (playerFS, RMAX: a sarok nem pill, hanem legfeljebb uRmax).
import { reduced, PROJECTS } from './config.js';
import { setFilter } from './pills.js';
import { tr, onLang } from './lang.js';
import { scene, onLayer, LAYER_PL, rt, U, bufSize } from './scene.js';
import { fullscreenVS } from './shaders/fullscreen.js';
import { playerFS } from './shaders/player.js';
import { uiIn } from './entrance.js';
import { keepBase, sst, showPart } from './player.js';

const flt = document.getElementById('flt');
const D = 57.6, R = D / 2;               // csukott kör (mint a névjegy és a Vissza gomb), az ikon közepe
const TX = 50.8;                          // a feliratok bal széle (az ikon után 10 px)
const Y0 = 66.8, ROW = 31;                // az első sor közepe, sortáv (Figma: 20 px köz a betűk között)
const cats = [...new Set(PROJECTS.map(p => p.cat))];
const sel = new Set();

/* ---------- DOM ---------- */
const box = document.createElement('div'); box.className = 'flt-in';
const head = document.createElement('button');
head.type = 'button'; head.className = 'flt-h'; head.setAttribute('aria-expanded', 'false');
// lista-ikon: soronként egy pötty és egy vonal; a középső (.m) szűrés közben is fehér marad (css: .flt.on)
head.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">'
  + '<g><circle cx="4" cy="6" r="2.25"/><path d="M10 6h11"/></g>'
  + '<g class="m"><circle cx="4" cy="12" r="2.25"/><path d="M10 12h11"/></g>'
  + '<g><circle cx="4" cy="18" r="2.25"/><path d="M10 18h11"/></g></svg><span class="flt-t"></span>';
const title = head.querySelector('.flt-t');
box.append(head); flt.append(box);
const part = el => { el.style.opacity = 0; el.style.visibility = 'hidden'; return { el, v: 0 }; };

function row(label, i) {
  const l = document.createElement('label'); l.className = 'flt-i';
  l.style.top = (Y0 + ROW * i - ROW / 2) + 'px';
  const inp = document.createElement('input'); inp.type = 'checkbox';
  const dot = document.createElement('i'); dot.setAttribute('aria-hidden', 'true');
  const t = document.createElement('span'); t.textContent = label;
  l.append(inp, dot, t); box.append(l);
  return { inp, t, p: part(l), y: Y0 + ROW * i };
}
const allRow = row('', 0);
const rows = cats.map((c, i) => ({ c, ...row(c.toUpperCase(), i + 1) }));
const every = [allRow, ...rows];
const pTitle = part(title);

function sync() {
  allRow.inp.checked = sel.size === 0;
  rows.forEach(r => { r.inp.checked = sel.has(r.c); });
  flt.classList.toggle('on', sel.size > 0);
  setFilter(sel);
}
allRow.inp.addEventListener('change', () => { sel.clear(); sync(); });
rows.forEach(r => r.inp.addEventListener('change', () => {
  if (r.inp.checked) sel.add(r.c); else sel.delete(r.c);
  if (sel.size === cats.length) sel.clear();       // mind bejelölve = nincs szűrés
  sync();
}));
allRow.inp.checked = true;

/* ---------- nyitás / csukás (mint a névjegy) ---------- */
let t = 0, target = 0, closeT = null;
function setOpen(v) {
  clearTimeout(closeT);
  target = v ? 1 : 0;
  flt.classList.toggle('open', v);
  head.setAttribute('aria-expanded', String(v));
}
flt.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') setOpen(true); });
flt.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') { clearTimeout(closeT); closeT = setTimeout(() => setOpen(false), 380); } });
flt.addEventListener('focusin', () => setOpen(true));
// csak ha a fókusz tényleg máshová ment (Tab): koppintásnál / kattintásnál a fókusz előbb a body-ra kerül (relatedTarget
// null), és ez a kattintás előtt becsukta a panelt, így a sor nem kapta meg (a kívüli kattintást a pointerdown csukja)
flt.addEventListener('focusout', e => { if (e.relatedTarget && !flt.contains(e.relatedTarget)) setOpen(false); });
document.addEventListener('pointerdown', e => { if (target && !flt.contains(e.target)) setOpen(false); });
head.addEventListener('click', () => setOpen(!(target && t > 0.6)));     // érintésnél a koppintás nyit / csuk
window.addEventListener('keydown', e => { if (e.key === 'Escape' && target) { setOpen(false); head.focus({ preventScroll: true }); } });

// a nyitott méret a feliratokból (nyelvváltáskor és a betű betöltése után újra)
let Wo = 130, Ho = Y0 + ROW * (every.length - 1) + 27;
function texts() {
  title.textContent = tr({ hu: 'Szűrő', en: 'Filter' });
  allRow.t.textContent = tr({ hu: 'MIND', en: 'ALL' });
  flt.setAttribute('aria-label', tr({ hu: 'Projektek szűrése kategória szerint', en: 'Filter projects by category' }));
  head.setAttribute('aria-label', tr({ hu: 'Szűrő', en: 'Filter' }));
  measure();
}
function measure() {
  const w = Math.max(title.offsetWidth, ...every.map(r => r.t.offsetWidth));
  Wo = Math.max(D + 40, Math.ceil(TX + w + 22));
  flt.style.setProperty('--fw', Wo + 'px'); flt.style.setProperty('--fh', Ho + 'px');
}
texts();
onLang(texts);
if (document.fonts) document.fonts.ready.then(measure);

/* Idővonal: 0 = csukott kör, 1 = nyitott panel. Alakzatok (a doboz bal felső sarkától, px): 0 = a panel (előbb jobbra
   kinyúlik pillé, aztán lefelé nő, rugón), 1 = a folyó front: a panelnél kicsit keskenyebb nyelv, aminek az alja annyival
   siet a panel alja előtt, amilyen gyorsan az mozog (nyitáskor lefelé folyik, csukáskor középen lemarad), nyugalomban a
   panel belsejében van, nem látszik. Előtte egy külön rugós csepp futott le az ikon alatt, a bal alsó sarokban: menet
   közben vékony nyakon lógó dudor lett belőle (Patrik: „kicsit furcsán nyílik meg, ha leköveted a mozgását végig”). */
const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const phase = (x, a, b) => ease(Math.min(1, Math.max(0, (x - a) / (b - a))));
const L1 = (a, b, x) => a + (b - a) * x;
function geom(x) {
  const a = phase(x, 0, 0.45), b = phase(x, 0.25, 1);
  return [[0, 0, L1(D, Wo, a), L1(D, Ho, b)]];
}
const cur = geom(0).map(q => q.slice()), vel = cur.map(() => [0, 0, 0, 0]);
let lead = 0;                             // a front előresietése (px), simítva
const BASE = [0, 0, D, D];

const rects = [0, 1, 2, 3, 4, 5, 6].map(() => new THREE.Vector4());
const cu = {
  uBg: { value: rt.texture }, uRes: U.uRes, uR: { value: rects }, uBox: { value: new THREE.Vector4() }, uScale: { value: 1 }, uK: { value: 13 }, uAlpha: { value: 0 }, uClear: { value: 1 }, uGrad: { value: 0 }, uRimGlow: { value: 0 }, uRmax: { value: 34 },   // a saját értékei (lásd player.js)
  uRefr: U.uRefr, uDisp: U.uDisp, uFrost: U.uFrost, uSplay: U.uSplay, uLightAng: U.uLightAng, uLightInt: U.uLightInt,
};
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: cu, defines: { RMAX: 1 }, transparent: true, depthTest: false, depthWrite: false, vertexShader: fullscreenVS, fragmentShader: playerFS,
}));
quad.frustumCulled = false;
scene.add(onLayer(quad, LAYER_PL));

let fade = 0;
export function fltUpdate(dt) {
  // a projekt-oldalon (és a hero alatt) a szűrő elhalványul: a DOM átlátszóságát követi
  const op = flt.getClientRects().length ? parseFloat(getComputedStyle(flt).opacity) || 0 : 0;
  fade += (op - fade) * Math.min(1, dt * 12);
  const alpha = uiIn() * fade;
  quad.visible = alpha > 0.003;
  if (target && alpha < 0.5) setOpen(false);

  const dir = Math.sign(target - t);
  if (dir !== 0) t = Math.min(1, Math.max(0, t + dir * dt / (reduced ? 0.15 : 0.85)));
  const tg = geom(t);
  // rugós követés, mint a névjegynél: kicsit túllendül és visszarezeg, mint egy csepp
  let speed = 0;
  const K = reduced ? 900 : 240, Dm = reduced ? 60 : 17;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
  for (let n = 0; n < steps; n++) {
    for (let i = 0; i < cur.length; i++) for (let j = 0; j < 4; j++) {
      const v = vel[i][j] + ((tg[i][j] - cur[i][j]) * K - vel[i][j] * Dm) * h;
      vel[i][j] = v; cur[i][j] += v * h;
      if (j > 1) {
        if (cur[i][j] < 0) { cur[i][j] = 0; vel[i][j] = Math.max(0, vel[i][j]); }
        if (tg[i][j] === 0 && cur[i][j] < 4) { cur[i][j] = 0; vel[i][j] = 0; }
      }
    }
    keepBase(cur[0], vel[0], BASE);
  }
  for (let j = 0; j < 4; j++) speed += Math.abs(vel[0][j]);
  speed /= 4;
  // a folyó front: a nyelv a panel belsejéből (oldalt 16, fent 30 px-re beljebb, ott nem dudorodik ki) ér a panel alja alá
  const P = cur[0];
  lead += (Math.min(24, Math.abs(vel[0][3]) * 0.035) - lead) * (1 - Math.exp(-14 * dt));
  const fb = P[3] + lead - 22 * (1 - sst(0, 8, lead));
  const tongue = [16, 30, Math.max(0, P[2] - 32), Math.max(0, fb - 30)];
  cu.uK.value = 13 + Math.min(14, speed * 0.06);

  // a tartalom részenként: a felirat, amikor a pill kinyúlt; a sorok, ahogy a panel alja elérte őket
  const closing = target === 0;
  showPart(pTitle, sst(0.8, 0.97, (cur[0][2] - D) / Math.max(1, Wo - D)), dt, closing);
  every.forEach(r => showPart(r.p, sst(r.y + 8, r.y + 22, cur[0][3]) * sst(0.85, 1, cur[0][2] / Wo), dt, closing));

  if (!quad.visible) return;
  const rc = box.getBoundingClientRect(), sc = bufSize.x / innerWidth;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const shapes = [P, tongue];
  for (let i = 0; i < 7; i++) {
    const q = shapes[i];
    if (!q) { rects[i].set(0, 0, 0, 0); continue; }
    const X = (rc.left + q[0]) * sc, Wd = Math.max(0, q[2]) * sc, Hh = Math.max(0, q[3]) * sc;
    const Y = bufSize.y - (rc.top + q[1]) * sc - Hh;
    rects[i].set(X, Y, Wd, Hh);
    if (Wd > 0.5 && Hh > 0.5) { x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X + Wd); y1 = Math.max(y1, Y + Hh); }
  }
  const m = 64 * sc;                                                 // a külső ragyogás is beleférjen
  cu.uBox.value.set(x0 - m, y0 - m, x1 + m, y1 + m);
  cu.uScale.value = sc; cu.uRmax.value = 34 * sc;
  cu.uAlpha.value = alpha;
  cu.uRimGlow.value = t; cu.uClear.value = 1 - 0.32 * t;               // nyitva: derengő perem, enyhe sötétítés (mint a névjegyen)
}
