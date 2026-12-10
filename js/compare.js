/* ---------- Előtte / utána: összehasonlító kép ---------- */
// A projekt-oldal (drum.js) és a nagyítás (lightbox.js) közös része: a shader (CMP_HEAD, CMP_FRAG), a csúszka / a kaparás
// mozgása (cmpFrame) és a két felirat (cmpLabels). A shader-darabok egy kép-shaderbe kerülnek, ami megadja: map (az A kép),
// vUv (a keretbeli uv, y felfelé), uvW (a kép tartalmának uv-ja), és a sampledDiffuseColor változót (ebbe írja a színt).
import { S, reduced } from './config.js';
import { tr } from './lang.js';

const FONT = "'Nohemi', Archivo, 'Helvetica Neue', Arial, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Patrik (Water): a Behance-en egy csúszkával lehet összehasonlítani a rendszerezett (digitalizált) betűket és az eredeti
// fotókat; „hoverrel, ilyen glasses hatással … ne egy per egy ugyanaz legyen”, majd: „akár valami scratch dolog is lehetne”.
// A configban: { src: A (rendszerezett), compare: B (eredeti), aspect }. Két mód (Glass panel „Water: Csúszka / Kaparás”,
// S.cmpMode):
//  0 csúszka: függőleges, folyékony üvegpálca, a közepén üveggombbal (a kettő SDF-fel összeolvasztva, mint a lejátszó
//    formái); tőle balra az A, jobbra a B. Gépen a kurzort követi (a gomb a kurzor magasságában), rugósan: a gomb gyorsan,
//    a pálca két vége lassabban, így mozgás közben a pálca kötélként meghajlik. Érintésnél oldalra húzva mozog.
//  1 kaparás: alul a B (eredeti fotók), a kurzor (az ujj) nyomán előjön az A, és a nyom lassan, folyékonyan visszazárul.
// Az üveg (a pálca, ill. a kikapart folt) a szélén tör: a perem közelében kifelé vesz mintát (a peremen a túloldal
// összenyomva látszik), színenként kicsit másképp (diszperzió), hajszálvékony, a fény felől erősebb fényes éllel.
// uCm:  x mód, y a pálca közepe (uv x), z a pálca két vége (uv x), w a hajlás (és a pihenő gomb) magassága (uv y)
// uCm2: x (kaparásnál a perem-sáv alapja, px), y a pálca fél-szélessége (px), z az üveg láthatósága, w (nem használt)
// uCm3: a kurzorból kinövő gomb: x, y (uv), sugara (px); w a pálca közepén pihenő gomb sugara (px). uCm4: a gomb két
//   fél-tengelye (px): a kép széléhez érve nekinyomódik, a szél felé lelapul, a másik irányban kicsit megnyúlik. Gépen a kép fölé érve
//   a kurzor helyén, a kurzor méretéből nő ki a gomb (mintha a kurzor alakulna át; Patrik), a pihenő gomb közben a
//   pálcába húzódik, és a pálca közepe a kurzor-gombhoz folyik; lelépve fordítva
// uSz: a kép mérete (px)
// uTp: a kaparás nyomának pontjai (x, y a keretben px-ben, sugár px, 1 = egy vonás a következővel), uTn: hány van, uTb: a
// nyom befoglaló téglalapja ráhagyással (azon kívül nincs mit számolni)
export const CMP_TN = 32;                                // a kaparás nyomának legfeljebb ennyi pontja van
export const CMP_HEAD = `#define CMP_TN ${CMP_TN}
uniform sampler2D uMapB, uLab;
uniform vec4 uCm, uCm2, uCm3, uCm4, uTb;
uniform vec2 uLabR;
uniform vec4 uTp[CMP_TN + 1];
uniform float uTn;
uniform vec2 uSz;
float cmpD(float y) {                       // a pálca x-e (px) az y magasságban: a gomb körül a gomb helyén, távolabb a végeké
  float t = (y - uCm.w * uSz.y) / (uSz.y * 0.42);
  return mix(uCm.z, uCm.y, exp(-t * t)) * uSz.x;
}
// ellipszis SDF-je (közelítés, px): a kép széléhez nyomódó gomb (uCm4: a két fél-tengelye)
float cmpE(vec2 p, vec2 r) {
  float k0 = length(p / r), k1 = length(p / (r * r));
  return k1 > 1e-5 ? k0 * (k0 - 1.0) / k1 : -min(r.x, r.y);
}
float cmpSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float cmpG(vec2 p) {                        // a csúszka üvegének SDF-je (px; negatív belül): a pálca és a két gomb lágy uniója
  float d = cmpD(p.y), sl = (cmpD(p.y + 1.0) - cmpD(p.y - 1.0)) * 0.5;
  float g = (abs(p.x - d) - uCm2.y) / sqrt(1.0 + sl * sl);
  if (uCm3.w > 0.3) g = cmpSmin(g, length(p - uCm.yw * uSz) - uCm3.w, uCm3.w * 0.9);
  if (uCm3.z > 0.3) g = cmpSmin(g, cmpE(p - uCm3.xy * uSz, uCm4.xy), uCm3.z * 0.9);
  return g;
}
// egy gomb súlya a p pontban (1 = a gomb belseje, 0 = a pálca): a lencse és a nyilak ehhez igazodnak; dk: a gomb SDF-je
float cmpW(float dk, float r, float px) {
  return r > 0.3 ? clamp(0.5 - 0.5 * (dk - px + uCm2.y) / (r * 0.9), 0.0, 1.0) : 0.0;
}
// a kaparás nyoma: pontok sora (a vonások), a szomszédok között kapszulák, a sugaruk a ponttól a pontig változik; SDF (px)
// és a kifelé mutató normál. Egy vonáson belül sima unió (a kapszulák a közös pontjukban egymásba illenek), a vonások
// között lágy (ahol egy nyom keresztezi a másikat, cseppként folynak össze). Pontosan számolva, nem képből: a perem sima,
// és nem remeg (előtte egy 8 bites, kis felbontású maszkból jött, a perem iránya kockáról kockára zajos volt, és a
// gyógyulás lépcsőkben haladt; Patrik: „vibrál, ugrál”)
float cmpT(vec2 p, out vec2 nn) {
  float best = 1e4, cd = 1e4; vec2 cn = vec2(0.0); nn = vec2(0.0);
  if (uTn < 0.5 || p.x < uTb.x || p.y < uTb.y || p.x > uTb.z || p.y > uTb.w) return best;
  for (int i = 0; i < CMP_TN; i++) {
    if (float(i) >= uTn) break;
    vec4 a = uTp[i], b = uTp[i + 1];
    bool j = a.w > 0.5;                       // a következő ponttal egy vonás
    vec2 pa = p - a.xy, ba = j ? b.xy - a.xy : vec2(0.0);
    float h = j ? clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0) : 0.0;
    vec2 q = pa - ba * h; float ql = length(q);
    float d = ql - mix(a.z, j ? b.z : a.z, h);
    if (d < cd) { cd = d; cn = ql > 1e-4 ? q / ql : vec2(0.0); }
    if (!j) {                                 // a vonás vége: lágyan a többihez
      float w = clamp(0.5 + 0.5 * (cd - best) / 8.0, 0.0, 1.0);
      best = mix(cd, best, w) - 8.0 * w * (1.0 - w);
      nn = mix(cn, nn, w);
      cd = 1e4;
    }
  }
  return best;
}
// csúszka: melyik kép látszik a p pontban (1 = A: a pálcától balra). Az üvegen belül (w: a pálca fél-szélessége, a gombban
// a sugara) a két kép lágyan egymásba úszik; előtte a pálca közepén éles váltás volt, ami vonalként látszott (Patrik)
float cmpSelS(vec2 p, float w) { return smoothstep(-w, w, cmpD(p.y) - p.x); }
// a két kép a feliratukkal (uLab: a felső sáv vászna, R: az A felirata balra fent, G: a B-é jobbra fent; uLabR: a sáv
// magassága a kép arányában, a felirat erőssége); fv: a keretbeli uv (a feliratok nem mozdulnak a képpel)
vec3 cmpPick(vec2 uv, vec2 fv, float s) {
  vec2 lb = texture2D(uLab, vec2(fv.x, 1.0 - (1.0 - fv.y) / uLabR.x)).rg * uLabR.y;
  return mix(mix(texture2D(uMapB, uv).rgb, vec3(1.0), lb.g), mix(texture2D(map, uv).rgb, vec3(1.0), lb.r), s);
}
`;
export const CMP_FRAG = `
        {
          vec2 P = vUv * uSz, KC = vec2(0.0);
          // az üveg SDF-je (g, px), a kifelé mutató normál (n), és a lencse: mekkora részben a gomb (wk), melyik gomb (KC, kr)
          float g, wk = 0.0, dS = 0.0, kr = 0.0; vec2 n;
          if (uCm.x < 0.5) {
            g = cmpG(P); dS = cmpD(P.y);
            n = vec2(cmpG(P + vec2(1.0, 0.0)) - cmpG(P - vec2(1.0, 0.0)), cmpG(P + vec2(0.0, 1.0)) - cmpG(P - vec2(0.0, 1.0)));
            vec2 K1 = uCm.yw * uSz, K2 = uCm3.xy * uSz;
            float px = abs(P.x - dS);
            float w1 = cmpW(length(P - K1) - uCm3.w, uCm3.w, px), w2 = cmpW(cmpE(P - K2, uCm4.xy), uCm3.z, px);
            if (w2 >= w1) { wk = w2; KC = K2; kr = uCm4.x; } else { wk = w1; KC = K1; kr = uCm3.w; }
          } else g = cmpT(P, n);                     // kaparás: a nyom
          n = length(n) > 1e-6 ? normalize(n) : vec2(0.0);
          // a pálca közepén a normál megfordul: a fény és a lencse ott ugrott (a közepén vonal látszott); a pálca gerince felé
          // a normál lágyan elfogy (a gombban nem kell)
          float wS = 1.0;
          if (uCm.x < 0.5) {
            n *= mix(smoothstep(0.0, 0.8, abs(P.x - dS) / max(uCm2.y, 1.0)), 1.0, wk);
            wS = mix(max(uCm2.y, 1.0), max(kr, 1.0), wk);
          }
          float vis = uCm2.z;
          // fénytörés: a perem közelében (befelé ~bw) kifelé vesz mintát (a perem a túloldalt összenyomva mutatja), belül
          // lencseként nagyít (a gomb a közepe, a pálca a gerince felé); színenként kicsit másképp (diszperzió)
          float bw = max(uCm2.y * 1.3, 6.0);
          float t = clamp(-g / bw, 0.0, 1.0), ins = 1.0 - smoothstep(-0.6, 0.6, g), bend = (1.0 - t) * (1.0 - t);
          vec2 o = n * bend * bw * 1.25;
          if (uCm.x < 0.5) o += mix(vec2(dS - P.x, 0.0) * 0.4, (KC - P) * 0.24, wk);
          else o -= n * t * 4.0;
          o *= ins * vis;
          // a választás (melyik kép) a mintavétel helyén: csúszkánál a pálca vonalából, kaparásnál a nyom SDF-jéből (az
          // eltolás irányában lineárisan közelítve); a választóvonal a kerethez tartozik, a kép tartalma eltolva (uvW)
          vec3 col;
          bool sl = uCm.x < 0.5;
          if (dot(o, o) > 1e-4) {
            vec2 o1 = o * 0.9, o3 = o * 1.1;
            col = vec3(cmpPick(uvW + o1 / uSz, vUv + o1 / uSz, sl ? cmpSelS(P + o1, wS) : clamp(0.5 - g - dot(n, o1), 0.0, 1.0)).r,
                       cmpPick(uvW + o / uSz, vUv + o / uSz, sl ? cmpSelS(P + o, wS) : clamp(0.5 - g - dot(n, o), 0.0, 1.0)).g,
                       cmpPick(uvW + o3 / uSz, vUv + o3 / uSz, sl ? cmpSelS(P + o3, wS) : clamp(0.5 - g - dot(n, o3), 0.0, 1.0)).b);
          } else col = cmpPick(uvW, vUv, sl ? cmpSelS(P, wS) : clamp(0.5 - g, 0.0, 1.0));
          // fény: hajszálvékony él (a fény felől, balra fent erősebb), befelé lágyan elfogyó derengés, a gombon csillanás;
          // kívül a perem mellett enyhe árnyék (a világos betűkön: ettől ül rajtuk az üveg)
          vec2 L = normalize(vec2(-0.55, 0.83));
          float lit = max(dot(n, L), 0.0), lo = 0.18 + 0.82 * lit;
          float rim = exp(-g * g / 0.9) * lo * 0.62;
          float inner = ins * exp(min(g, 0.0) / 5.0) * 0.09 * (0.4 + lit);   // (min: távolabb az exp túlcsordult, 0 · ∞ = NaN, fekete sáv lett)
          vec3 N = normalize(vec3(n * (1.0 - t) * 1.6, 1.0));
          float spec = ins * pow(max(dot(N, normalize(vec3(-0.42, 0.62, 0.66))), 0.0), 40.0) * 0.32;
          float shade = (1.0 - ins) * exp(-max(g, 0.0) / 3.5) * 0.4;
          col *= 1.0 - shade * vis;
          col += vec3(rim + inner + spec + ins * 0.03) * vis;
          // a gombon két kis nyíl (‹ ›): húzható. A kép szélénél a szél felé mutató elfogy (arra már nem lehet tovább húzni;
          // Patrik), a megmaradó középre csúszik (uCm2.x: a bal, uCm2.w: a jobb nyíl láthatósága)
          if (uCm.x < 0.5 && wk > 0.5) {
            float a = kr * 0.2, ch = 0.0;
            for (int i = 0; i < 2; i++) {
              float sd = i == 0 ? -1.0 : 1.0;
              float av = i == 0 ? uCm2.x : uCm2.w, ao = i == 0 ? uCm2.w : uCm2.x;
              vec2 q = P - KC - vec2(sd * kr * 0.44 * ao, 0.0);
              q.x *= sd;
              vec2 pa = q - vec2(-a * 0.5, a), ba = vec2(a, -a);
              float h1 = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
              vec2 pb = q - vec2(0.5 * a, 0.0), bb = vec2(-a, -a);
              float h2 = clamp(dot(pb, bb) / dot(bb, bb), 0.0, 1.0);
              ch += clamp(1.15 - min(length(pa - ba * h1), length(pb - bb * h2)), 0.0, 1.0) * av;
            }
            col += vec3(0.75) * min(ch, 1.0) * vis * smoothstep(0.5, 0.9, wk);
          }
          sampledDiffuseColor.rgb = col;
        }`;

const CMP_R = 0.135, CMP_HOLD = 0.15, CMP_LIFE = 1.65;   // a kaparás nyoma: sugár (a kép magasságához), kitartás, élettartam (s)
// az összehasonlító kép állapota (R: a gomb sugara px-ben)
export const cmpState = R => ({ d: 0.5, e: 0.5, vd: 0, ve: 0, ky: 0.5, vky: 0, R, r: 0, rest: 0.5, touch: null, sweep: -1, swept: false,
  kx: 0.5, kyy: 0.5, kr: R, vkr: 0, hv: false, ox: 0, oy: 0, tp: [], cp: null, time: 0, v: 0, auto: -1 });
export const cmpUniforms = (texB, w, h, R, texL) => ({ uMapB: { value: texB }, uLab: { value: texL || texB }, uLabR: { value: new THREE.Vector2(1, 0) }, uCm: { value: new THREE.Vector4(0, 0.5, 0.5, 0.5) },
  uCm2: { value: new THREE.Vector4(1, R * 0.28, 1, 1) }, uCm3: { value: new THREE.Vector4(0.5, 0.5, 0, R) }, uCm4: { value: new THREE.Vector4(R, R, 0, 0) }, uSz: { value: new THREE.Vector2(w, h) },
  uTp: { value: Array.from({ length: CMP_TN + 1 }, () => new THREE.Vector4()) }, uTn: { value: 0 },
  uTb: { value: new THREE.Vector4(0, 0, -1, -1) } });
// Kockánként (az összehasonlító kép): over / tx, ty: a kurzor a kép fölött (uv, y felfelé); near: a kép a képernyő közepén áll;
// curR: a kurzor gyűrűjének sugara a kép px-ében. o: { cm: állapot (cmpState), it: { w, h } (a kép mérete px-ben),
// bias: { cm: uniformok (cmpUniforms) }, loaded }. Visszaadja, hogy a kurzor egy csúszka fölött van-e (a kurzor
// gyűrűje ilyenkor rejtve: a gomb maga a kurzor)
export function cmpFrame(o, over, tx, ty, dt, near, curR) {
  const c = o.cm, it = o.it, U = o.bias.cm, mode = S.cmpMode === 1 ? 1 : 0;
  const hov = over && mode === 0;
  const T = c.touch, act = !!T || over;
  // az első alkalommal, amikor a kép középre ér, és senki nem nyúl hozzá, egyszer magától megmutatja, mit tud
  if (!c.swept && near && o.loaded && !act) { c.swept = true; if (!reduced) { if (mode === 0) c.sweep = 0; else c.auto = 0; } }
  if (act) { c.sweep = -1; c.auto = -1; }
  U.uCm.value.x = mode;
  if (mode === 0) {
    // a gomb (c.kx, c.kyy, c.kr) mindig ugyanaz a látható gomb. A kép fölé érve a kurzor helyén, a kurzor méretéből indul
    // (a kurzor gyűrűje közben eltűnik), és rugósan, kicsit túllendülve kinő; a régi gomb (c.r, a pálca közepén) közben a
    // pálcába húzódik. Lelépve a gomb a helyén marad a pálcán (az elválás lágyan elfogy: c.ox, c.oy), és vele együtt
    // lassan, lágyan úszik vissza középre (Patrik: „szépen menjen vissza, ne nagyon hirtelen”; előtte gyors rugóval ugrott
    // vissza, és a kurzor-gomb elfogyott, a pihenő visszanőtt: a gomb egy pillanatra összement)
    const hv = over && !T;
    if (hv && !c.hv) { c.r = c.kr; c.kr = Math.max(curR || 0, 2); c.vkr = 0; }
    if (!hv && c.hv) { c.ox = c.kx - c.d; c.oy = c.kyy - c.ky; }
    c.hv = hv;
    let td = c.rest, tky = 0.5;
    if (T) { td = T.x; tky = T.y; }
    else if (hv) { td = tx; tky = ty; c.rest = 0.5; }
    if (c.sweep >= 0) {                                                 // bemutató: jobbra, balra, vissza középre (~2,6 s)
      c.sweep += dt;
      const p = c.sweep / 2.6;
      if (p >= 1) c.sweep = -1; else td = 0.5 + 0.27 * Math.sin(p * Math.PI * 2) * Math.sqrt(1 - p);
    }
    // a pálca a kép széléig, kicsit azon túl is elmegy, így az egyik kép teljesen látszik (Patrik: „nem tudom az oldalához
    // húzni”; előtte a gombbal együtt a széltől ~1,1 gombsugárnyira megállt): a szélső sávban (mk) a pálca gyorsabban
    // halad, és a szélnél épp túléri. A gomb a szélnél nekinyomódik (lent, a gomb helyénél)
    const mk = c.R * 1.27 / it.w, ex = (c.R * 0.28 + 1.5) / it.w;
    if (hv) { c.kx = td; c.kyy = tky; }                                 // (a gomb maga a kurzor)
    td = td < mk ? lerp(-ex, mk, clamp(td / mk, 0, 1)) : td > 1 - mk ? lerp(1 + ex, 1 - mk, clamp((1 - td) / mk, 0, 1)) : td;
    const my = c.R / it.h * 1.3;
    tky = clamp(tky, my, 1 - my);
    const kT = hv || T ? c.R * 1.15 : c.R;                              // a gomb célmérete (megfogva kicsit nagyobb)
    const ret = !T && !hv && c.sweep < 0;                               // elengedve: lassú, túllendülés nélküli visszaúszás
    if (reduced) { c.d = c.e = td; c.ky = tky; c.vd = c.ve = c.vky = 0; c.kr = kT; c.r = 0; c.ox = c.oy = 0; }
    else {
      // rugók: a pálca közepe gyorsan, alig túllendülve követ; a két vége lassabban, kicsit lengve (kötélként hajlik);
      // a gomb mérete kicsit túllendül (folyékony)
      const k1 = ret ? 7 : 260, d1 = 2 * Math.sqrt(k1) * (ret ? 1 : 0.72), k2 = 55, d2 = 2 * Math.sqrt(k2) * 0.5;
      const k3 = ret ? 7 : 140, d3 = 2 * Math.sqrt(k3) * (ret ? 1 : 0.8);
      const k4 = hv ? 170 : 40, d4 = 2 * Math.sqrt(k4) * (hv ? 0.5 : 1);
      let rem = Math.min(dt, 0.1);
      while (rem > 1e-6) {
        const h = Math.min(rem, 1 / 120); rem -= h;
        c.vd += ((td - c.d) * k1 - c.vd * d1) * h; c.d += c.vd * h;
        c.ve += ((c.d - c.e) * k2 - c.ve * d2) * h; c.e += c.ve * h;
        c.vky += ((tky - c.ky) * k3 - c.vky * d3) * h; c.ky += c.vky * h;
        c.vkr += ((kT - c.kr) * k4 - c.vkr * d4) * h; c.kr = Math.max(0, c.kr + c.vkr * h);
      }
      const f = 1 - Math.exp(-dt * 6);
      c.r -= c.r * (1 - Math.exp(-dt * 14));                           // a régi gomb a pálcába húzódik
      c.ox -= c.ox * f; c.oy -= c.oy * f;
    }
    if (!hv) { c.kx = c.d + c.ox; c.kyy = c.ky + c.oy; }               // a pálca közepén (elengedéskor onnan, ahol volt)
    // a gomb a kép széléhez érve nem áll meg, hanem nekinyomódik (Patrik: „lent is nyomódjon a széléhez, meg fent is”):
    // a középpontja a szél felé legfeljebb fél sugárnyira megy, a szél felőli fél-tengelye ennyire lapul, és a másik
    // irányban kicsit megnyúlik (mint egy csepp az üvegen)
    const W = it.w, H = it.h, kr = Math.max(c.kr, 0.3);
    let X = clamp(c.kx, 0, 1) * W, Y = clamp(c.kyy, 0, 1) * H;
    const half = d => d < kr ? kr - (kr - d) * 0.5 : kr;
    const ax = Math.min(half(X), half(W - X)), ay = Math.min(half(Y), half(H - Y));
    if (X < kr) X = ax; else if (W - X < kr) X = W - ax;
    if (Y < kr) Y = ay; else if (H - Y < kr) Y = H - ay;
    U.uCm.value.set(0, c.d, c.e, c.ky);
    // a nyilak: a szél felé mutató elfogy, ahogy a pálca a szélső sávba ér (ott a gomb már nem megy tovább)
    const av = x => { const t = clamp(x / mk, 0, 1); return t * t * (3 - 2 * t); };   // (a szélvonalnál már nincs)
    U.uCm2.value.set(av(c.d), c.R * 0.28, 1, av(1 - c.d));
    U.uCm3.value.set(X / W, Y / H, c.kr > 0.3 ? c.kr : 0, c.r > 0.3 ? c.r : 0);
    U.uCm4.value.set(ax * Math.pow(kr / ay, 0.4), ay * Math.pow(kr / ax, 0.4), 0, 0);
    return hov;
  }
  // kaparás: a kurzor (az ujj) útja pontok sora (vonásonként); minden pont a születésekor teljes sugarú, rövid kitartás
  // után lágyan összehúzódik, így a nyom vége visszahúzódik, mint egy csepp. A vonás utolsó pontja (a „fej”) a kurzorral
  // megy, és ha elég messze ért, vagy elég idő telt el, ott marad, és új fej indul: így a szomszédos pontok kora alig tér
  // el (különben egy régi és egy friss pont közé hosszú, hegyes „tű” feszült). A kurzor alatt külön, mindig friss folt
  // (c.cp): álló kurzornál a nyom visszahúzódik alá, a folt marad. A formát a shader számolja (cmpT)
  let pt = T ? { x: T.x, y: T.y } : over ? { x: tx, y: ty } : null;
  if (c.auto >= 0) {                                                    // bemutató: egy hullámzó vonal balról jobbra (~1,8 s)
    c.auto += dt;
    const p = c.auto / 1.8;
    if (p >= 1) c.auto = -1; else pt = { x: 0.12 + 0.76 * p, y: 0.5 + 0.2 * Math.sin(p * Math.PI * 2) };
  }
  c.time += dt;
  const tp = c.tp, now = c.time, R0 = it.h * CMP_R;
  const head = tp.length && tp[tp.length - 1].live ? tp[tp.length - 1] : null;
  if (pt) {
    const X = pt.x * it.w, Y = pt.y * it.h;
    c.cp = { x: X, y: Y, t: now };
    if (!head) tp.push({ x: X, y: Y, t: now, k: 0, live: true });
    else {
      const mv = Math.hypot(X - head.x, Y - head.y);
      c.v += (mv / Math.max(dt, 1e-3) - c.v) * (1 - Math.exp(-dt * 8));   // a simított sebesség: gyorsan ritkábban (a pontok száma korlátos)
      if (mv > 0.5) { head.x = X; head.y = Y; head.t = now; }           // (álló kurzornál a fej öregszik, a nyom visszahúzódik)
      const prev = tp.length > 1 && tp[tp.length - 2].k ? tp[tp.length - 2] : null;
      const gap = Math.max(R0 * 0.4, c.v * CMP_LIFE / (CMP_TN - 8));
      if (!prev || Math.hypot(head.x - prev.x, head.y - prev.y) > gap || head.t - prev.t > 0.12) {
        head.live = false; head.k = 1; tp.push({ x: head.x, y: head.y, t: head.t, k: 0, live: true });
      }
    }
  } else if (head) { head.live = false; c.v = 0; }                    // a vonás vége
  const rad = q => {
    const a = (now - q.t - CMP_HOLD) / (CMP_LIFE - CMP_HOLD);
    if (a <= 0) return R0;
    // a sugár eleinte lassan, a végén gyorsan fogy (negyed ellipszis): a nyom vége kerek cseppként húzódik vissza, és nem
    // marad utána sokáig egy hajszálvékony, hosszú vonal (smoothstep-pel a vége lassan vékonyodott, és vonalként ott ragadt)
    const s = Math.min(1, a);
    return R0 * Math.sqrt(1 - s * s);
  };
  // a lejárt pontok elölről (a vonás eleje akkor megy, ha a következő is elfogyott: különben a nyom vége csonkán tompa lenne)
  while (tp.length && rad(tp[0]) <= 0.3 && !tp[0].live && (!tp[0].k || rad(tp[1]) <= 0.3)) tp.shift();
  while (tp.length > CMP_TN - 1) tp.shift();
  if (c.cp && rad(c.cp) <= 0.3) c.cp = null;
  const A = U.uTp.value;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
  const put = (q, k) => {
    const r = rad(q);
    A[n++].set(q.x, q.y, r, k);
    x0 = Math.min(x0, q.x - r); y0 = Math.min(y0, q.y - r); x1 = Math.max(x1, q.x + r); y1 = Math.max(y1, q.y + r);
  };
  for (let i = 0; i < tp.length; i++) put(tp[i], tp[i].k && i < tp.length - 1 ? 1 : 0);
  if (c.cp) put(c.cp, 0);
  U.uTn.value = n;
  const m = 28;                                                        // ráhagyás: a perem árnyéka és a fénytörés kinyúlik
  U.uTb.value.set(x0 - m, y0 - m, x1 + m, y1 + m);
  U.uCm2.value.set(c.R, c.R * 0.3, 1, 0);
  return hov;
}
// a kaparás nyoma tartalmazza-e a (keretben px-ben mért) pontot (a nagyításhoz)
export function cmpInTrail(o, X, Y) {
  const A = o.bias.cm.uTp.value, n = o.bias.cm.uTn.value;
  for (let i = 0; i < n; i++) {
    const a = A[i], b = a.w > 0.5 && i + 1 < n ? A[i + 1] : a;
    const bx = b.x - a.x, by = b.y - a.y, L2 = bx * bx + by * by;
    const h = L2 > 1e-6 ? clamp(((X - a.x) * bx + (Y - a.y) * by) / L2, 0, 1) : 0;
    if (Math.hypot(X - a.x - bx * h, Y - a.y - by * h) < lerp(a.z, b.z, h)) return true;
  }
  return false;
}
// az összehasonlító kép két felirata (Patrik: „bal fentre lehetne írni, hogy átméretezett, jobb oldalára pedig, hogy
// eredeti”; a configban labels: [A, B], { hu, en }): kis, nagybetűs címkék a kép felső sarkaiban, egy keskeny sáv vásznán
// (R: az A-é balra, G: a B-é jobbra). A shader a saját képével együtt mutatja: a csúszka (a kaparás) a feliratot is
// kettévágja, az üvegen át megtörve látszik
// (w: a kép szélessége px-ben, L: a két felirat, q: a vászon felbontása)
export function cmpLabels(w, L, q) {
  const fs = clamp(w * 0.0175, 10, 14), pad = clamp(w * 0.026, 12, 22), sh = Math.ceil(pad + fs * 1.7);
  const cv = document.createElement('canvas'); cv.width = Math.round(w * q); cv.height = Math.round(sh * q);
  const tex = new THREE.CanvasTexture(cv);
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;   // szöveg: mipmap nélkül (éles)
  const draw = () => {
    const g = cv.getContext('2d');
    g.setTransform(q, 0, 0, q, 0, 0); g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, w, sh);
    const ls = fs * 0.12;
    g.font = `500 ${fs}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = ls + 'px';
    g.textBaseline = 'alphabetic'; g.globalCompositeOperation = 'lighter';
    const y = pad + fs * 0.72;                       // a nagybetűk teteje a sarokból pad-re
    g.fillStyle = '#f00'; g.textAlign = 'left'; g.fillText(tr(L[0] || '').toUpperCase(), pad, y);
    g.fillStyle = '#0f0'; g.textAlign = 'right'; g.fillText(tr(L[1] || '').toUpperCase(), w - pad + ls, y);   // (+ls: a betűköz a végén is ott van)
    g.globalCompositeOperation = 'source-over';
    tex.needsUpdate = true;
  };
  draw();
  if (document.fonts && document.fonts.load) document.fonts.load(`500 ${fs}px Nohemi`).then(draw, () => {});
  return { tex, sh };
}
