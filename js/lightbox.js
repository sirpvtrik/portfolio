// Nagyítás (Patrik: „meg is lehessen nyitni őket nagyban, addig a háttér pedig elblúrröl üvegesen”): a projekt-oldal
// bármelyik képére / videójára (előtte csak a galériáéra) kattintva (koppintva) a kép a kártya helyéről rugósan, folyékonyan megnő a képernyő közepére, mögötte az egész oldal
// üvegesen elmosódik (sötétebb, halvány fehér fátyollal, a kép körül lágy árnyékkal). Kattintás / koppintás, Esc vagy
// görgetés csukja: a kép visszaúszik a helyére, a háttér kitisztul. Érintésnél két ujjal csípve vagy dupla koppintással
// tovább nagyítható (lásd lent, „Nagyítás a nagyításban”).
// WebGL-ben, nem DOM-ban: így a saját kurzor (6-os réteg) továbbra is legfelül marad. A kész kép (a lejátszó üvegéig)
// minden kockában egy mipmapes textúrába kerül (copyFramebufferToTexture), ebből kétlépcsős (vízszintes, függőleges)
// elmosás készül negyed felbontáson, ezt rajzoljuk a képernyőre, rá a nagy képet (scene.js: overlay.render).
import { renderer, overlay, warmExtra } from './scene.js';
import { ownBitmap } from './preload.js';
import { tr, onLang } from './lang.js';
import { cursorHead } from './cursor.js';
import { CMP_HEAD, CMP_FRAG, cmpUniforms, cmpState, cmpFrame, cmpLabels } from './compare.js';

const FONT = "'Nohemi', Archivo, 'Helvetica Neue', Arial, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = x => x * x * (3 - 2 * x);
const lerp = (a, b, t) => a + (b - a) * t;

const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const scn = new THREE.Scene();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scn.add(quad);
const rtOpt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
const rtA = new THREE.WebGLRenderTarget(4, 4, rtOpt), rtB = new THREE.WebGLRenderTarget(4, 4, rtOpt);
let snap = null, snapW = 0, snapH = 0;
const mips = renderer.capabilities.isWebGL2;      // nem 2 hatvány méretű mipmap csak WebGL2-ben

const fsVS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// elmosás: 13 minta Gauss-súllyal; a forrás mipmapes, így negyed felbontáson mintázva is sima (nem pixeles, nem villog)
const blurFS = `uniform sampler2D uTex; uniform vec2 uDir; varying vec2 vUv;
  void main() {
    vec4 c = vec4(0.0); float ws = 0.0;
    for (int i = -6; i <= 6; i++) { float x = float(i), w = exp(-x * x / 13.5); c += texture2D(uTex, vUv + uDir * x) * w; ws += w; }
    gl_FragColor = c / ws;
  }`;
// üveges háttér: elmosva, sötétítve, halvány fehér fátyollal, enyhe vignettával; a nagy kép körül lágy árnyék
// uFit: a forrás kivágása (méret, eltolás): ha a telefont elforgatták, a régi elmosott kép az új képernyőt fedi (cover)
const compFS = `uniform sampler2D uTex; uniform float uK, uSh; uniform vec4 uRect, uFit; uniform vec2 uRes; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uTex, vUv * uFit.xy + uFit.zw).rgb;
    float vg = 1.0 - 0.3 * smoothstep(0.3, 0.95, length((vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0)) * 0.9);
    c = c * 0.58 * vg + 0.028;
    vec2 q = abs(vUv * uRes - uRect.xy) - uRect.zw;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    c *= 1.0 - 0.5 * exp(-max(d, 0.0) / uSh);
    gl_FragColor = vec4(c, uK);
  }`;
const imgVS = 'uniform vec4 uR; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(uR.xy + position.xy * uR.zw, 0.0, 1.0); }';
// uRR: a kép mérete és sarokíve (px); a telefonképernyők (app-videók) sarka lekerekített, mint a kártyán (az MP4 sarka fekete)
// uUV: a látható rész a forrásban (méret, bal alsó sarok), lásd cropOf
const imgFS = `uniform sampler2D uMap; uniform float uA, uFlip; uniform vec3 uRR; uniform vec4 uUV; varying vec2 vUv;
  void main() {
    vec2 uv = vUv * uUV.xy + uUV.zw;
    vec4 t = texture2D(uMap, uFlip > 0.5 ? vec2(uv.x, 1.0 - uv.y) : uv, -0.5);   // kicsinyítve is éles (mipmap-eltolás)
    float m = 1.0;
    if (uRR.z > 0.5) {
      vec2 q = abs((vUv - 0.5) * uRR.xy) - uRR.xy * 0.5 + uRR.z;
      m = clamp(0.5 - (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRR.z), 0.0, 1.0);
    }
    gl_FragColor = vec4(t.rgb, uA * t.a * m);
  }`;
// az összehasonlító kép (Water) nagyban: ugyanaz a csúszka / kaparás, mint a kártyán (js/compare.js); a px-ben mért
// formák (pálca, gomb, feliratok) a kártya méretében vannak (uSz), így a nagy kép a kártya pontos nagyítása
const cmpFS = `uniform sampler2D map; uniform float uA; uniform vec4 uUV; varying vec2 vUv;
${CMP_HEAD}
  void main() {
    vec2 uvW = vUv * uUV.xy + uUV.zw;
    vec4 sampledDiffuseColor = texture2D(map, uvW);
${CMP_FRAG}
    gl_FragColor = vec4(sampledDiffuseColor.rgb, uA);
  }`;
const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: fsVS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
const blurM = mk(blurFS, { uTex: { value: null }, uDir: { value: new THREE.Vector2() } });
const compM = mk(compFS, { uTex: { value: rtB.texture }, uK: { value: 0 }, uSh: { value: 40 }, uRect: { value: new THREE.Vector4() }, uRes: { value: new THREE.Vector2(1, 1) }, uFit: { value: new THREE.Vector4(1, 1, 0, 0) } });
compM.transparent = true;
const imgM = new THREE.ShaderMaterial({ vertexShader: imgVS, fragmentShader: imgFS, transparent: true, depthTest: false, depthWrite: false,
  uniforms: { uMap: { value: null }, uA: { value: 0 }, uFlip: { value: 0 }, uR: { value: new THREE.Vector4() }, uRR: { value: new THREE.Vector3() }, uUV: { value: new THREE.Vector4(1, 1, 0, 0) } } });
const nameM = new THREE.ShaderMaterial({ vertexShader: imgVS, fragmentShader: imgFS, transparent: true, depthTest: false, depthWrite: false,
  uniforms: { uMap: { value: null }, uA: { value: 0 }, uFlip: { value: 0 }, uR: { value: new THREE.Vector4() }, uRR: { value: new THREE.Vector3() }, uUV: { value: new THREE.Vector4(1, 1, 0, 0) } } });
const emptyT = new THREE.Texture();
const LU = Object.assign({ map: { value: emptyT }, uA: { value: 0 }, uR: { value: new THREE.Vector4() }, uUV: { value: new THREE.Vector4(1, 1, 0, 0) } },
  cmpUniforms(emptyT, 1, 1, 14));
const cmpM = new THREE.ShaderMaterial({ vertexShader: imgVS, fragmentShader: cmpFS, transparent: true, depthTest: false, depthWrite: false, uniforms: LU });
const nameCv = document.createElement('canvas'), nameTex = new THREE.CanvasTexture(nameCv);
nameTex.minFilter = THREE.LinearFilter; nameTex.generateMipmaps = false;
nameM.uniforms.uMap.value = nameTex;
// előmelegítés (js/warmup.js): a nagyítás anyagai is a betöltő alatt fordulnak (különben az első nagyításkor akadt)
warmExtra.push(...[blurM, compM, imgM, nameM, cmpM].map(m => new THREE.Mesh(quad.geometry, m)));

// állapot: o a drum.js eleme (o.scr: a kártya mostani helye a képernyőn, CSS px), x: 0 (a helyén) … 1 (nagyban), rugóval
let o = null, x = 0, v = 0, goal = 0, tex = null, ownTex = false, aspect = 1, srcAsp = 1, srcKind = 'card', natW = 0, nameW = 0, nameH = 0, video = null, wasLoop = false;
// a nyitáskori képernyő (a telefon elforgatásához, lásd lent)
let openW = 0, openH = 0;
export const lbOpenNow = () => !!o && goal > 0;           // nyitva (vagy nyílik): a bemenet ide tartozik
export const lbActive = () => !!o;
// az összehasonlító kép nagyban: lc = { cm: a csúszka állapota, it: a kártya mérete, bias: { cm: LU } } (a cmpFrame-nek),
// lcHov: a kurzor a csúszka fölött (a kurzor gyűrűje rejtve, a drum.js kérdezi), texB2: a B kép teljes felbontásban
let lc = null, lcHov = false, lcLab = null, texB2 = null, lcRect = null, cmpTouch = null;
export const lbCmpHover = () => lcHov;
// hibakereséshez (böngészős teszt): a nyitás állása, a kép mostani mérete és a kivágás
let dbg = null;
export const lbDebug = () => dbg;

export function lbOpen(item) {
  if (o) lbFinish();
  o = item; goal = 1; v = 0; x = 0; natW = 0;
  o.lbHide = true;
  openW = innerWidth; openH = innerHeight; grow = null; lastW = 0; lastH = 0;
  zReset();
  const it = o.it;
  aspect = srcAsp = it.w / it.h; srcKind = 'card';
  lc = null; lcHov = false; lcRect = null; cmpTouch = null;
  if (o.cmpSrc) openCmp(o);
  else if (o.video) {                                          // videó: a saját textúrája, az elejéről (az animáció onnan, ahol tart), nyitva ismétlődik
    video = o.video; wasLoop = video.loop; video.loop = true;
    if (!wasLoop) try { video.currentTime = 0; } catch (_) {}   // az ismétlődő animáció ott folytatja, ahol a kártyán tartott
    const pr = video.play(); if (pr && pr.catch) pr.catch(() => {});
    tex = o.texs[0]; ownTex = false; imgM.uniforms.uFlip.value = 1; srcKind = 'video';
    if (video.videoWidth) { aspect = video.videoWidth / video.videoHeight; natW = video.videoWidth; }
  } else {                                                // kép: a teljes felbontású forrás; addig (néhány kockáig) a kártya vászna
    // A forrás a háttérszálon dekódolódik (preload.js ownBitmap): előtte a nagy kép feltöltésekor a böngésző a fő szálon
    // dekódolta újra, és a nagyítás eleje megakadt. Amíg elkészül, a kártya vászna látszik (a kép ilyenkor még kártyányi).
    imgM.uniforms.uFlip.value = 0;
    tex = o.texs[0]; ownTex = false;
    const want = o;
    ownBitmap(it.src, true).then(b => {
      if (o === want && goal === 1) useImage(b);
      else if (b && b.close) b.close();
    }, () => {});
  }
  imgM.uniforms.uMap.value = tex;
  // a fajta neve a nagy kép alatt
  const q = Math.min(2, window.devicePixelRatio || 1), fs = (innerWidth <= 720 ? 15 : 20) * q;
  const g = nameCv.getContext('2d');
  g.font = `300 ${fs}px ${FONT}`;
  const txt = it.name || '';
  nameW = Math.ceil(g.measureText(txt).width + 8 * q); nameH = Math.ceil(fs * 1.6);
  // más méretű vásznat a GPU-n újra kell foglalni: a three.js WebGL2-ben egyszer foglal helyet (texStorage2D), utána
  // csak felülír; a rövidebb név az előző végére íródott („lavender r”), a hosszabb fel se került (Patrik)
  if (nameCv.width !== Math.max(2, nameW) || nameCv.height !== nameH) nameTex.dispose();
  nameCv.width = Math.max(2, nameW); nameCv.height = nameH;
  g.font = `300 ${fs}px ${FONT}`; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.clearRect(0, 0, nameCv.width, nameCv.height); g.fillText(txt, 4 * q, nameH / 2);
  nameTex.needsUpdate = true;
  nameW /= q; nameH /= q;
  document.body.classList.add('lb-open'); document.body.classList.remove('lb-out');
}
// im: ImageBitmap (már fejjel lefelé dekódolva, ahogy a WebGL várja: flipY nélkül tölthető fel), vagy tartalékként <img>
function mkTex(im) {
  const t = new THREE.Texture(im); t.needsUpdate = true;
  t.flipY = !(typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
function useImage(im) {
  dropTex();
  tex = mkTex(im); ownTex = true;
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
  aspect = srcAsp = w / h; natW = w; srcKind = 'image';
  imgM.uniforms.uMap.value = tex;
}
// a saját textúra (és a dekódolt kép) eldobása
function dropTex() {
  if (!ownTex) return;
  for (const t of [tex, texB2]) {
    if (!t) continue;
    const im = t.image;
    t.dispose();
    if (im && im.close) im.close();
  }
  texB2 = null;
}

/* ---------- Az összehasonlító kép nagyban (Water) ----------
   Patrik: „amikor megnyitom nagyba, akkor csak ez látszódik, itt is legyen a csúszkás megoldás”: nagyban is mindkét kép
   látszik, a csúszkával (a kaparással), ugyanúgy, mint a kártyán (js/compare.js). A kártya állapotából folytatja (a pálca
   ott áll, ahol volt, a gomb ott, ahol a kurzor), és kockánként visszaadja neki: csukáskor a nagy kép pontosan a kártya
   állapotába ér vissza. Gépen a kurzort követi (a gomb maga a kurzor), érintésnél egy ujjal húzva mozog (két ujjal
   nagyítható, mint a többi kép); a képre koppintás nem csuk (csak mellé). */
const CMP_KEYS = ['d', 'e', 'vd', 've', 'ky', 'vky', 'R', 'r', 'rest', 'kx', 'kyy', 'kr', 'vkr', 'hv', 'ox', 'oy', 'time', 'v'];
const cmpCopy = (a, b) => {                               // b állapota → a (a kaparás nyoma is, saját példányban)
  for (const k of CMP_KEYS) a[k] = b[k];
  a.tp = b.tp.map(q => Object.assign({}, q)); a.cp = b.cp ? Object.assign({}, b.cp) : null;
};
const hoverMQ = matchMedia('(hover: hover)');
function openCmp(item) {
  const it = item.it, f = item.cmpFrom, cm = cmpState(f ? f.R : 14);
  if (f) { cmpCopy(cm, f); f.swept = true; f.sweep = -1; f.auto = -1; }   // (a kártya se mutassa be magát közben)
  cm.swept = true; cm.touch = null;
  LU.uSz.value.set(it.w, it.h);
  lc = { cm, it: { w: it.w, h: it.h }, bias: { cm: LU }, loaded: true, from: f };
  tex = item.texs[0]; ownTex = false; texB2 = null;
  LU.map.value = tex; LU.uMapB.value = item.cmpB;
  // a feliratok a kártyáéval egyező helyen és méretben, de a nagy kép felbontásában (élesek)
  const F = fitRect(innerWidth, innerHeight), q = Math.min(2, window.devicePixelRatio || 1) * Math.max(1, F.tw / it.w);
  lcLab = item.cmpL ? cmpLabels(it.w, item.cmpL, q) : null;
  LU.uLab.value = lcLab ? lcLab.tex : item.cmpB; LU.uLabR.value.set(lcLab ? lcLab.sh / it.h : 1, lcLab ? 0.78 : 0);
  // a két kép teljes felbontásban (háttérszálon dekódolva); addig a kártya vásznai
  const want = item, get = src => ownBitmap(src, true).catch(() => null);
  Promise.all([get(it.src), get(item.cmpSrc)]).then(([a, b]) => {
    if (o === want && goal === 1 && lc && a && b) {
      dropTex();
      tex = mkTex(a); texB2 = mkTex(b); ownTex = true;
      const w = a.naturalWidth || a.width, h = a.naturalHeight || a.height;
      aspect = srcAsp = w / h; natW = w; srcKind = 'image';
      LU.map.value = tex; LU.uMapB.value = texB2;
    } else for (const b2 of [a, b]) if (b2 && b2.close) b2.close();
  });
}
// kockánként (lbUpdate): a kurzor (gépen) a nagy kép fölött, a kártya méretében mérve
function cmpStep(dt) {
  const R = lcRect, hd = cursorHead();
  let over = false, tx = 0.5, ty = 0.5;
  if (R && goal === 1 && lastType !== 'touch' && hd.x > -9000 && hoverMQ.matches) {
    tx = (hd.x - R.cx) / R.w + 0.5; ty = 0.5 - (hd.y - R.cy) / R.h;
    over = tx >= 0 && tx <= 1 && ty >= 0 && ty <= 1;
    tx = clamp(tx, 0, 1); ty = clamp(ty, 0, 1);
  }
  lcHov = cmpFrame(lc, over, tx, ty, dt, false, R ? 0.02 * innerHeight * lc.it.w / Math.max(1, R.w) : 0);
  if (lc.from) cmpCopy(lc.from, lc.cm);                   // a kártya ugyanott áll (csukáskor oda ér vissza)
}
// a pont (CSS px) a nagy képen van-e, és hol (uv, y felfelé)
const cmpUV = P => {
  const R = lcRect;
  if (!R) return null;
  const u = (P.x - R.cx) / R.w + 0.5, v = 0.5 - (P.y - R.cy) / R.h;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { x: u, y: v } : null;
};
export function lbClose() {
  if (!o || goal === 0) return;
  // másik tájolásban csukva a kártya helye nem érvényes (a lap a régi tájolásban áll, és csukás után újraépül): azonnal
  if ((innerWidth > innerHeight) !== (openW > openH) || Math.abs(innerWidth - openW) > 40) {
    lbFinish(); document.body.classList.remove('lb-open', 'lb-out'); return;
  }
  goal = 0;
  overlay.hold = false;                                   // a háttér újra él (a következő kocka elején vált vissza)
  document.body.classList.add('lb-out'); document.body.classList.remove('lb-open');
  setTimeout(() => { if (goal === 0) document.body.classList.remove('lb-out'); }, 500);
}
function lbFinish() {
  if (!o) return;
  o.lbHide = false;
  hintEl.classList.remove('on');
  zReset();
  overlay.hold = false;
  if (video) { video.loop = wasLoop; video = null; }
  dropTex();
  tex = null; ownTex = false; o = null; x = 0; v = 0; goal = 0;
  imgM.uniforms.uMap.value = null;
  if (lc) {
    if (lc.from) { lc.from.touch = null; }
    if (lcLab) lcLab.tex.dispose();
    lc = null; lcLab = null; lcHov = false; lcRect = null; cmpTouch = null;
    LU.map.value = emptyT; LU.uMapB.value = emptyT; LU.uLab.value = emptyT;
  }
}
// a projekt bezárásakor / újraépítéskor azonnal
export function lbReset() {
  lbFinish();
  document.body.classList.remove('lb-open', 'lb-out');
}

// kockánként (a drum.js-ből, a kártyák helyének frissítése után)
export function lbUpdate(dt, reduced) {
  if (!o) return;
  if (reduced) x = goal;
  else {                                                  // rugó: kicsit túllendül nyitáskor, csukáskor simán visszaér
    const K = goal ? 150 : 190, D = goal ? 21 : 27;
    v += (K * (goal - x) - D * v) * dt; x += v * dt;
  }
  // csukáskor, amint a kép a kártya helyére ért, a kártya azonnal visszajön (ne legyen egy üres kocka sem)
  if (goal === 0 && x < 0.012) lbFinish();
  // szinte teljesen kinyílva a háttér megáll, és a vászon teljes felbontásra vált (scene.js: applyHold): így a nagy
  // kép a gép felbontás-takarékossága mellett is éles (a háttér addigra teljesen elmosott, letakart)
  else if (goal === 1 && x > 0.985) overlay.hold = true;
  // dupla koppintás / elengedett csípés után a nagyítás lágyan áll be
  if (zT) {
    const f = reduced ? 1 : 1 - Math.exp(-13 * dt);
    zs = lerp(zs, zT.s, f); zx = lerp(zx, zT.x, f); zy = lerp(zy, zT.y, f);
    if (Math.abs(zs - zT.s) < 1e-3 && Math.abs(zx - zT.x) < 0.3 && Math.abs(zy - zT.y) < 0.3) { zs = zT.s; zx = zT.x; zy = zT.y; zT = null; }
  }
  if (lc) cmpStep(dt);
  // súgó telefonon: amíg még nem nagyított (ebben a látogatásban)
  hintEl.classList.toggle('on', !!o && goal === 1 && x > 0.6 && !zoomedOnce && phone());
}

/* ---------- A telefon elforgatása ----------
   Nagyítás közben a lap nem épül újra a forgatásra (project.js: lbActive), a háttér a legutóbbi elmosott kép (kitöltve az új
   képernyőt), a nagy kép a helyén, középen nő meg az új mérethez; fekvő telefonon a teljes képernyőt kitölti. Visszafordítva
   ugyanaz a lap van alatta, csukva a kép a kártyájára úszik vissza; ha fekve csukják be, azonnal eltűnik, és a lap a fekvő
   képernyőhöz igazodva újraépül. (A forgatásra biztató súgó kikerült: fekve a Safari sávjai miatt alig nagyobb a kép;
   Patrik: „ez így lehet nem jó megoldás” — helyette nagyítás csípéssel és dupla koppintással, lásd lent.) */
let grow = null, lastW = 0, lastH = 0;
const coarse = matchMedia('(pointer: coarse)');
const phone = () => coarse.matches && Math.min(screen.width, screen.height) <= 540;
// a nagy kép helye a mostani képernyőn: fekvő telefonon a teljes képernyő (a kivágás mentén is), név nélkül
function fitRect(cw, ch) {
  const land = cw > ch && phone(), mob = cw <= 720 || land;
  const nm = !land && nameW > 8 ? 14 + nameH : 0;
  const mw = land ? cw - 16 - safeX() : (mob ? cw - 16 : cw - 80), mh = land ? ch - 16 : (mob ? ch - 32 - nm : ch - 72 - nm);
  let tw = mw, th = tw / aspect;
  if (th > mh) { th = mh; tw = th * aspect; }
  if (natW > 0 && tw > natW * 1.25) { tw = natW * 1.25; th = tw / aspect; }
  return { tw, th, tcy: (ch - nm) / 2, land, mob };
}
// a kijelző kivágása két oldalt (fekvő iPhone): env(safe-area-inset-left/right) egy rejtett elemből
const safeEl = document.createElement('div');
safeEl.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
document.body.appendChild(safeEl);
const safeX = () => { const c = getComputedStyle(safeEl); return (parseFloat(c.paddingLeft) || 0) + (parseFloat(c.paddingRight) || 0); };

/* ---------- Nagyítás a nagyításban (Patrik: „kétujjas, dupla koppintás”) ----------
   Érintésnél két ujjal csípve, vagy dupla koppintással (2,5×, a koppintás helye a helyén marad) nagyítható; nagyítva egy
   ujjal húzható, a széle a képernyő széléig mehet. Újabb dupla koppintás visszaállítja. Egy koppintás nagyítás nélkül
   csukja (kis késéssel, hátha jön a második), nagyítva nem (ne csukódjon be nézelődés közben). Kicsire csípve, elengedve
   csukódik. Egérrel marad a kattintás = csukás. A legnagyobb nagyítás a forrás felbontásához mért (2–5×). */
let zs = 1, zx = 0, zy = 0, zT = null, zoomedOnce = false;
let fitB = null;                                          // a nagy kép helye nagyítás nélkül (CSS px), a rajzból
const pts = new Map();
let pinch = null, tap = null, lastTap = null, tapTimer = 0, lastType = '';
function zReset() {
  zs = 1; zx = 0; zy = 0; zT = null; pts.clear(); pinch = null; tap = null; lastTap = null; clearTimeout(tapTimer);
}
const maxZ = () => !fitB ? 3 : clamp((natW > 0 ? natW * 2 : fitB.w * 3) / fitB.w, 2, 5);
// a kép közepe úgy, hogy ami nagyobb a képernyőnél, ne húzódjon beljebb a szélénél; ami kisebb, középen marad
function clampXY(s, X, Y) {
  const W = fitB.w * s, H = fitB.h * s;
  return [W > fitB.cw ? clamp(X, fitB.cw - W / 2, W / 2) : fitB.cx, H > fitB.ch ? clamp(Y, fitB.ch - H / 2, H / 2) : fitB.cy];
}
// cél: s-szeres nagyítás a (px, py) pont körül (az a pont a helyén marad), a széleken korlátozva
function zoomTo(s, px, py) {
  const X0 = fitB.cx + zx, Y0 = fitB.cy + zy;
  const [X, Y] = clampXY(s, px + (X0 - px) * s / zs, py + (Y0 - py) * s / zs);
  zT = { s, x: X - fitB.cx, y: Y - fitB.cy };
}
function settle() {                                       // elengedve: a korlátok közé
  if (zs < 0.85) { lbClose(); return; }
  if (zs < 1) { zT = { s: 1, x: 0, y: 0 }; return; }
  if (zs > maxZ()) { const c = midOf(); zoomTo(maxZ(), c ? c.x : fitB.cx, c ? c.y : fitB.cy); return; }
  const [X, Y] = clampXY(zs, fitB.cx + zx, fitB.cy + zy);
  zT = { s: zs, x: X - fitB.cx, y: Y - fitB.cy };
}
let lastMid = null;
function midOf() {
  if (!pts.size) return lastMid;
  let x = 0, y = 0; pts.forEach(q => { x += q.x; y += q.y; });
  return (lastMid = { x: x / pts.size, y: y / pts.size });
}
const dist2 = () => { const [a, b] = [...pts.values()]; return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)); };
// a project.js #pjInput eseményei, amíg a nagyítás nyitva van
export function lbPointer(type, e) {
  if (!o) return;
  lastType = e.pointerType || 'mouse';
  if (lastType === 'mouse' || !fitB) return;              // egérrel: a kattintás csuk (lbClick)
  // az esemény időbélyege (nem a feldolgozásé): egy hosszú kocka alatt a két koppintás ne essen messzebb egymástól
  const now = e.timeStamp || performance.now(), P = { x: e.clientX, y: e.clientY };
  if (type === 'down') {
    if (goal !== 1) return;
    pts.set(e.pointerId, P);
    zT = null;
    if (pts.size === 1) {
      tap = { x: P.x, y: P.y, t: now, ok: true };
      // az összehasonlító képen egy ujjal a csúszka mozog (a kaparásnál a kép kaparódik), a nagyított kép nem húzódik
      const uv = lc && cmpUV(P);
      if (uv) { cmpTouch = e.pointerId; lc.cm.touch = uv; }
    } else {
      cmpRelease();                                       // második ujj: csípés (a csúszka ott marad, ahol volt)
      tap = null; const m = midOf(); pinch = { d0: dist2(), s0: zs, m0: m, X0: fitB.cx + zx, Y0: fitB.cy + zy };
    }
    return;
  }
  if (!pts.has(e.pointerId)) return;
  if (type === 'move') {
    const prev = pts.get(e.pointerId);
    pts.set(e.pointerId, P);
    if (tap && Math.hypot(P.x - tap.x, P.y - tap.y) > 10) tap.ok = false;
    if (cmpTouch === e.pointerId) {                       // a csúszka az ujjal (a kép szélén túl a szélén marad)
      const R = lcRect;
      if (R) lc.cm.touch = { x: clamp((P.x - R.cx) / R.w + 0.5, 0, 1), y: clamp(0.5 - (P.y - R.cy) / R.h, 0, 1) };
      return;
    }
    if (pinch && pts.size >= 2) {                          // csípés: a két ujj közti pont alatt ugyanaz a képrész marad
      const m = midOf(), sN = clamp(pinch.s0 * dist2() / pinch.d0, 0.5, maxZ() * 1.3);
      zs = sN;
      zx = m.x + (pinch.X0 - pinch.m0.x) * sN / pinch.s0 - fitB.cx;
      zy = m.y + (pinch.Y0 - pinch.m0.y) * sN / pinch.s0 - fitB.cy;
      if (zs > 1.15) zoomedOnce = true;
    } else if (!pinch && zs > 1.01 && pts.size === 1) {     // nagyítva egy ujjal húzható; a szélen túl csak lassan (gumi)
      const X = fitB.cx + zx + P.x - prev.x, Y = fitB.cy + zy + P.y - prev.y;
      const [cX, cY] = clampXY(zs, X, Y);
      zx = cX + (X - cX) * 0.35 - fitB.cx; zy = cY + (Y - cY) * 0.35 - fitB.cy;
    }
    return;
  }
  // up / cancel
  pts.delete(e.pointerId);
  if (cmpTouch === e.pointerId) cmpRelease();
  if (pinch) {
    if (pts.size < 2) { pinch = null; if (pts.size === 0) settle(); }
    return;
  }
  if (pts.size) return;
  if (tap && tap.ok && type === 'up' && now - tap.t < 350) onTap(tap.x, tap.y, tap.t, now);
  else settle();
  tap = null;
}
// a csúszka elengedése: ott marad, ahová húzták
function cmpRelease() {
  if (cmpTouch == null || !lc) { cmpTouch = null; return; }
  const c = lc.cm;
  if (c.touch && c.d != null) c.rest = c.touch.x;
  c.touch = null; cmpTouch = null;
}
// down: a koppintás lenyomásának ideje, up: a felengedéséé; dupla, ha az előző felengedése után 350 ms-on belül nyomták le újra
function onTap(x, y, down, up) {
  if (lastTap && down - lastTap.t < 350 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {   // dupla koppintás
    clearTimeout(tapTimer); lastTap = null;
    if (zs > 1.05) zT = { s: 1, x: 0, y: 0 };
    else { zoomTo(Math.min(maxZ(), 2.5), x, y); zoomedOnce = true; }
    return;
  }
  lastTap = { x, y, t: up };
  clearTimeout(tapTimer);
  // az összehasonlító képre koppintva nem csuk (ott a csúszkát mozgatja), csak mellé
  const onCmp = !!(lc && cmpUV({ x, y }));
  tapTimer = setTimeout(() => { lastTap = null; if (o && goal === 1 && zs < 1.02 && !zT && !pts.size && !onCmp) lbClose(); }, 350);
}
// kattintás (a #pjInput click-je): egérrel csuk, érintésnél a koppintásokat az lbPointer kezeli
export function lbClick() { if (lastType === 'mouse' || lastType === '') lbClose(); }
// súgó telefonon: kis nagyító-ikon + felirat, amíg még nem nagyított
const hintEl = document.createElement('div');
hintEl.className = 'lb-hint'; hintEl.setAttribute('aria-hidden', 'true');
hintEl.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2l4.6 4.6M10.5 7.9v5.2M7.9 10.5h5.2"/></svg><span></span>';
document.body.appendChild(hintEl);
const hintTxt = () => { hintEl.querySelector('span').textContent = tr({ hu: 'Két ujjal vagy dupla koppintással nagyíthatsz', en: 'Pinch or double-tap to zoom' }); };
hintTxt(); onLang(hintTxt);

// A látható rész a forrásban (Patrik: a Kurwa borítójánál „furcsán megy össze a kép, összetolódik, majd ugrik egyet”):
// a kártya a képből középen kivágott, a saját arányára vágott részt mutatja (a belső parallaxis miatt kicsit nagyítva
// és eltolva), a nagyítás a teljes képet. Előtte a teljes kép a kártya arányából a sajátjába nyúló téglalapba volt
// préselve (torzult), és a végén a kártyára cserélve ugrott. Most a kivágás menet közben mindig a téglalap arányát
// követi (nincs torzulás), a kártyánál pontosan a kártya kivágása, kinyílva a teljes kép (t: 0 a kártya, 1 a nagy kép).
function cropOf(w, h, t) {
  const px = o.bias && o.bias.px ? o.bias.px.value : null, zm = px ? px.x : 1, dy = px ? px.y : 0;
  const ac = o.it.w / Math.max(1, o.it.h), r = w / Math.max(1, h);
  let fu = 1, fv = 1, fvc = 1;
  if (srcKind === 'image') {                              // a kártya vászna a kép középen kivágott része (cover)
    fvc = srcAsp > ac ? 1 : srcAsp / ac;
    if (r < srcAsp) fu = r / srcAsp; else fv = srcAsp / r;
  }                                                       // (a kártya vászna és a videó: a teljes forrás)
  const Z = lerp(zm, 1, t);
  fu /= Z; fv /= Z;
  const cv = clamp(lerp(0.5 + dy * fvc, 0.5, t), fv / 2, 1 - fv / 2);
  return [fu, fv, 0.5 - fu / 2, cv - fv / 2];
}

// rajz (scene.js, a lejátszó üvege után, a kurzor előtt)
const zero = new THREE.Vector2();
let curW = 0, curH = 0;
// held: álló háttér (scene.js applyHold): nincs új pillanatkép és elmosás, a legutóbbi elmosott kép kerül alá, fedve
overlay.render = held => {
  if (!o || !o.scr) return;
  const k = clamp(x, 0, 1), kb = ease(k);
  // (ugyanaz a küszöb, mint az lbUpdate-ben: amíg a kártya rejtve van, a nagy kép mindig kirajzolódik, nincs üres kocka)
  if (goal === 0 && x < 0.012) return;
  const gl = renderer.getContext(), pr = renderer.getPixelRatio();
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, cw = W / pr, ch = H / pr;
  const prevAuto = renderer.autoClear;
  if (!held) {
    // 1) a kész kép → mipmapes textúra
    if (!snap || snapW !== W || snapH !== H) {
      if (snap) snap.dispose();
      snap = new THREE.FramebufferTexture(W, H, THREE.RGBAFormat);
      snap.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; snap.magFilter = THREE.LinearFilter;
      snapW = W; snapH = H;
      const w4 = Math.max(4, Math.round(cw / 4)), h4 = Math.max(4, Math.round(ch / 4));
      rtA.setSize(w4, h4); rtB.setSize(w4, h4);
    }
    renderer.copyFramebufferToTexture(zero, snap);
    if (mips) {
      const p = renderer.properties.get(snap);
      if (p.__webglTexture) { renderer.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); renderer.state.unbindTexture(); }
    }
    // 2) elmosás negyed felbontáson (a minták köze a nyitással nő: ahogy nyílik, egyre jobban elmosódik)
    const sp = 2.1 * kb, w4 = rtA.width, h4 = rtA.height;
    renderer.autoClear = true;
    quad.material = blurM;
    blurM.uniforms.uTex.value = snap; blurM.uniforms.uDir.value.set(sp / w4, 0);
    renderer.setRenderTarget(rtA); renderer.render(scn, cam);
    blurM.uniforms.uTex.value = rtA.texture; blurM.uniforms.uDir.value.set(0, sp / h4);
    renderer.setRenderTarget(rtB); renderer.render(scn, cam);
    renderer.setRenderTarget(null);
  }
  renderer.autoClear = false;
  // a nagy kép helye: a kártyáról (o.scr) a képernyő közepére, a saját arányában, a lehető legnagyobban (Patrik:
  // „nyíljon meg picit nagyobban, legyen értelme, ha már rákattintok”; előtte gépen a képernyő − 180 × − 200 px-be
  // fért, a fekvő képek alig lettek nagyobbak, mint a lapon). Alatta a neve (ha van), a kettő együtt középen.
  // Legfeljebb a forrás 1,25-szöröse (CSS px-ben), hogy nagy, 1×-es monitoron se nyúljon szét pixelesre.
  const F = fitRect(cw, ch), mob = F.mob, tcy = F.tcy;
  let tw = F.tw, th = F.th;
  // a képernyő megváltozott (elforgatták): a kép középen, a régi méretéből nő (fogy) az újra, ~0,4 s alatt
  if (lastW && (innerWidth !== lastW || innerHeight !== lastH) && x > 0.5) { grow = { w: curW, h: curH, t: performance.now() }; zReset(); }
  lastW = innerWidth; lastH = innerHeight;
  if (grow) {
    const g = clamp((performance.now() - grow.t) / 400, 0, 1), e = 1 - Math.pow(1 - g, 3);
    tw = lerp(grow.w, tw, e); th = lerp(grow.h, th, e);
    if (g >= 1) grow = null;
  }
  fitB = { cx: cw / 2, cy: tcy, w: tw, h: th, cw, ch };
  // a nagyítás (csípés, dupla koppintás) a kinyílt helyhez képest; csukáskor innen úszik vissza a kártyára
  const s = o.scr, cx = lerp(s.cx, cw / 2 + zx, x), cy = lerp(s.cy, tcy + zy, x), w = lerp(s.w, tw * zs, x), h = lerp(s.h, th * zs, x);
  curW = w; curH = h;
  // 3) az üveges háttér
  quad.material = compM;
  compM.uniforms.uK.value = held ? 1 : kb; compM.uniforms.uRes.value.set(W, H); compM.uniforms.uSh.value = 46 * pr * kb + 1;
  const a0 = rtB.width / rtB.height, a1 = cw / ch;              // az elmosott kép és a képernyő aránya (forgatás után más)
  const fu = a1 < a0 ? a1 / a0 : 1, fv = a1 > a0 ? a0 / a1 : 1;
  compM.uniforms.uFit.value.set(fu, fv, (1 - fu) / 2, (1 - fv) / 2);
  compM.uniforms.uRect.value.set(cx * pr, (ch - cy) * pr, w / 2 * pr, h / 2 * pr);
  renderer.render(scn, cam);
  // 4) a nagy kép (teljes fényerővel; a helyén a kártya rejtve, onnan nő ki)
  lcRect = { cx, cy, w, h };
  if (lc) {                                               // az összehasonlító kép: a csúszkával (lásd fent)
    quad.material = cmpM;
    LU.uA.value = 1;
    LU.uR.value.set(cx / cw * 2 - 1, 1 - cy / ch * 2, w / cw, h / ch);
    LU.uUV.value.fromArray(cropOf(w, h, clamp(x, 0, 1)));
    dbg = { x, w, h, uv: LU.uUV.value.toArray(), src: srcKind, file: o && o.it.src, asp: srcAsp, zs, zx, zy, cmp: { d: lc.cm.d, kr: lc.cm.kr, hv: lc.cm.hv, touch: lc.cm.touch } };
    renderer.render(scn, cam);
  } else if (imgM.uniforms.uMap.value) {
    quad.material = imgM;
    imgM.uniforms.uA.value = 1;                           // csukáskor sem halványul: pontosan a kártya helyére ér, ott cserélődik
    imgM.uniforms.uR.value.set(cx / cw * 2 - 1, 1 - cy / ch * 2, w / cw, h / ch);
    const rr = o.it.radius && o.it.w ? o.it.radius / o.it.w * w : 0;   // a sarokív a kép szélességével arányos
    imgM.uniforms.uRR.value.set(w * pr, h * pr, rr * pr);
    imgM.uniforms.uUV.value.fromArray(cropOf(w, h, clamp(x, 0, 1)));
    dbg = { x, w, h, uv: imgM.uniforms.uUV.value.toArray(), src: srcKind, file: o && o.it.src, asp: srcAsp, zs, zx, zy };
    renderer.render(scn, cam);
  }
  // 5) a neve alatta, balra igazítva (telefonon középen)
  if (nameW > 8 && !F.land) {
    quad.material = nameM;
    nameM.uniforms.uA.value = 0.8 * clamp((x - 0.55) / 0.35, 0, 1) * clamp((1.08 - zs) / 0.08, 0, 1);   // nagyítva nem kell
    const nx = mob ? cx : cx - w / 2 - 4 + nameW / 2, ny = cy + h / 2 + 14 + nameH / 2;
    nameM.uniforms.uR.value.set(nx / cw * 2 - 1, 1 - ny / ch * 2, nameW / cw, nameH / ch);
    renderer.render(scn, cam);
  }
  renderer.autoClear = prevAuto;
};
