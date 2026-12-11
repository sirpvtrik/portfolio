// Hullámok a két szélen: 2D shader (Fényszalag / Üveg / Folyékony stílus).
// Oldalanként egy-egy négyszögre rajzolunk, ami csak addig ér be a képbe, ameddig a hullám elérhet (uReachN): a képernyő
// többi részén a shader le sem fut (a régi, teljes képernyős változat minden képpontra mindkét oldalt kiszámolta).

// position = (u: 0 a szélen → 1 befelé, y: −1..1, oldal: −1 bal / +1 jobb)
// Közös rész (a csúcs- és a képpont-shader is használja, így a négyszög és a levágás mindig ugyanott van):
// shiftH: a Középre eltolás képernyőmagasság-egységben, a képarányhoz igazítva (uShift = 1 → a szalag a pillek széléig ér
// bármilyen széles képernyőn; álló (mobil) képernyőn 0).
// liqReach: a Folyékony szalag legnagyobb kinyúlása a széltől (Hs-egységben), a pillanatnyi zenei értékekből: a strand()
// korlátainak összege (a befelé tolás lágy korlátja, a legnagyobb kilengés, vastagság és fodor) + a fényudvar helye. Ennél beljebb nem
// rajzol. Előtte fix 0,40 volt, és hangos zenénél a szalag túlnyúlt rajta: álló telefonon a két oldal levágása egy
// téglalapként látszott középen, a torony mögött (Patrik: „buggos a közepénél a hullám … valami téglalap”). Csendben 0,40.
const reachGLSL = /* glsl */`
  float shiftH() { return uShift * max(0.0, 0.5 * uRes.x / uRes.y - 0.25); }
  float liqReach() {
    float bm = 0.0;
    for (int j = 0; j < 6; j++) bm = max(bm, uBands[j]);             // a specAt() súlyozott átlag: legfeljebb a legnagyobb sáv
    float beat = uBeat * uReact, sp = bm * uAmp * uReact, mid = uMid * uReact, high = uHigh * uReact;
    float c = 0.118 + uPush * 0.11 + sp * 0.03;
    float over = max(c - 0.15, 0.0);
    c += -over * over / (over + 0.05) + 0.062 * (1.0 + beat * 1.1) + 0.0055 * (0.3 + mid * 5.0 + sp * 3.0);
    float w = 0.059 * (1.0 + beat * 0.45 + sp * 0.5);
    float r = 0.0012 * (0.12 + high * 9.0 + mid * 2.5 + sp * 3.0);
    return max(0.40, c + w + r + 0.1);                                 // + 0,1: a fényudvar a levágás előtt elfogy
  }`;

export const waveVS = /* glsl */`
  uniform float uReachN;      // a négyszög szélessége NDC-ben (2 = a teljes képernyő); a Folyékony stílusnál (körbeölelés
                              // nélkül) itt számoljuk, a liqReach()-ből
  uniform float uStyle, uHug, uShift, uPush, uBeat, uReact, uAmp, uMid, uHigh;
  uniform vec2 uRes;
  uniform float uBands[6];
  varying float vSide;
  ${reachGLSL}
  void main() {
    vSide = position.z;
    float rn = uReachN;
    if (uStyle > 1.5 && uHug <= 0.0) rn = min(2.0, (liqReach() + 0.01 + shiftH()) * min(uRes.y, uRes.x * 1.6) / uRes.x * 2.0);
    gl_Position = vec4(position.z * (1.0 - position.x * rn), position.y, 0.0, 1.0);
  }`;

export const waveFS = /* glsl */`
  precision highp float;
  uniform float uTime, uAmp, uPush, uReact, uBeat, uGain, uFlowY, uStyle, uShift, uColFront, uRise, uFlash;
  uniform float uBoost;   // pillanatnyi kiemelés (a projekt-oldalon a belemerüléskor a kép körül felerősödik: fénykeret)
  uniform float uFront;   // hero után: e fölött (képernyőmagasság-arány, lentről mérve) látszanak a szalagok; a front fentről lefelé halad
  uniform vec2 uCur[6];      // az egérfény nyomának pontjai (pixel, alulról)
  uniform float uCurE, uCurB; // a mozgás energiája (0 → 1) és a kurzor kis fénye (0 → 1)
  uniform vec2 uCurV;        // a kurzor (a rugós fej) sebessége, pixel/s: ettől nyúlik cseppé
  uniform vec3 uPalA[3], uPalB[3];   // régi és új paletta (szalagonként egy árnyalat); a front (0 → 1.2) fentről lefelé viszi át
  uniform vec2 uRes;
  uniform float uBands[6];
  uniform float uMid, uHigh;   // a közép- és a magas hangok szintje (0 → 1): ettől fodrozódik a folyékony szalag
  // Körbeölelés (teszt, csak a Folyékony stílusnál; js/waves.js setWaveFrame): a projekt-oldalon a szalagok a pill-test
  // keretét követik, a sarkoknál ívben befordulnak, és a felső / alsó él mentén még egy darabon továbbfutnak.
  // uHug = 0 → a régi, a képernyő szélén futó hullám (a keret ekkor maga a képernyő, sarokív és továbbfutás nélkül)
  uniform vec4 uFrame;    // a keret: középpont és fél szélesség / magasság (eszköz-pixel, alulról mérve)
  uniform float uFrameR;  // a szalagok vezető ívének sugara a sarkokban (px)
  uniform float uFrameRf; // a test valódi sarokívének sugara (px): a szalag külső széle ezt követi
  uniform float uWrap;    // ennyit futnak tovább a sarkon túl, a felső / alsó él mentén (px)
  uniform float uHug, uHugReach;   // uHugReach: eddig ér be a hullám (képernyő-egységben), a keret-koordináták varrata előtt
  uniform float uHugW;    // körbeölelve a szalag vastagsága (1 = az első változat; Glass panel „Szalag vastagsága”)
  varying float vSide;
  // a spektrum 6 sávból, harang-görbékkel összemosva → teljesen sima, nincs lépcső a vonalon
  float specAt(float m) {
    float s = 0.0, n = 0.0;
    for (int j = 0; j < 6; j++) {
      float c = float(j) / 5.0 * 0.85;
      float w = exp(-pow((m - c) / 0.14, 2.0));
      s += uBands[j] * w; n += w;
    }
    return s / n;
  }
  // egy fényszalag távolsága a képernyő szélétől (képernyőmagasság egységben)
  // közös, lassú fő hullám + kis eltérés → a szalagok együtt futnak, finoman szétválnak és összeérnek
  ${reachGLSL}
  float curve(float y, float side, float k, float sp, float beat) {
    float env = pow(sin(3.14159265 * clamp(y, 0.0, 1.0)), 1.2);
    float t = uTime + side * 3.7;
    float amp = 1.0 + beat * 2.0 + sp * 2.4;
    float yy = y + uFlowY;                                            // a minta lefelé csúszik (basszusra rántva)
    float mainW = sin(yy * 3.8 + t * 0.35 + k * 0.55) * 0.05;
    float drift = sin(yy * 2.2 - t * 0.27 + k * 1.7) * 0.011 * (k + 1.0);
    float ripple = sin(yy * 15.0 - t * 1.4 + k * 2.3) * 0.004 * (1.0 + sp * 6.0 + beat * 3.0);   // finom, folyékony fodrozódás
    // uShift: a Középre csúszka, a szalagokat a pillek felé hozza (a végeik a sarkokban maradnak)
    return env * (0.07 + shiftH() + k * 0.012 + uPush * 0.32 + (mainW + drift) * amp + ripple + sp * 0.05 * (1.0 + k * 0.3));   // a hangsávok helyben kidomborítják
  }
  float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  // uStyle: 0 = fényszalag, 1 = üvegrúd
  vec3 ribbons(vec2 px, float side) {
    float H = uRes.y;
    float y = px.y / H + uRise;                                         // uRise: belépéskor lejjebbről úszik fel
    float xe = (side < 0.0 ? px.x : uRes.x - px.x) / H;
    float sh = shiftH();
    if (xe > 1.3 + sh) return vec3(0.0);                                   // messze a széltől nincs mit számolni
    float sp = specAt(0.03 + sqrt((y - 0.5) * (y - 0.5) + 0.004) * 1.7) * uAmp * uReact;
    float beat = uBeat * uReact;
    float env = pow(sin(3.14159265 * clamp(y, 0.0, 1.0)), 1.4);       // a végein sötétbe fut
    vec3 sum = vec3(0.0);
    float yt = 1.0 - px.y / H;                                         // 0 fent, 1 lent (képernyő)
    float colMix = 1.0 - smoothstep(uColFront - 0.18, uColFront, yt);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      const float e = 0.003;
      float f0 = curve(y, side, k, sp, beat);
      float d1 = (curve(y + e, side, k, sp, beat) - curve(y - e, side, k, sp, beat)) / (2.0 * e);
      float d = (xe - f0) / sqrt(1.0 + d1 * d1);                     // közelítő távolság
      if (abs(d) < 0.08) {                                             // a vonal közelében pontos távolság (Newton-lépés)
        float yc = y - ((f0 - xe) * d1) / (1.0 + d1 * d1);
        f0 = curve(yc, side, k, sp, beat);
        d1 = (curve(yc + e, side, k, sp, beat) - curve(yc - e, side, k, sp, beat)) / (2.0 * e);
        d = ((xe - f0) - (y - yc) * d1) / sqrt(1.0 + d1 * d1);
      }
      d *= H;                                                          // pixelben
      float t = uTime * 0.6 + k * 2.1 + side;
      float yy = y + uFlowY;
      float bl = 0.15 + 0.85 * pow(0.5 + 0.5 * sin(yy * 2.4 - t * 0.7 + k * 1.7), 2.0);   // fényfoltok a szalag mentén
      float depth = 1.0 + k * 0.6;                                     // a hátsó szalagok lágyabbak (mélységélesség)
      float dir = (i == 1) ? -1.0 : 1.0;
      float g = max(d * dir, 0.0);
      float ws = H * (0.015 + 0.055 * pow(0.5 + 0.5 * sin(yy * 3.0 + t * 0.5 + k * 2.0), 2.0)) * (1.0 + beat * 0.5 + sp * 0.4);
      float bs = H * 0.035;
      float bloom = exp(-(d * d) / (bs * bs)) * 0.06;                  // széles, halvány ragyogás
      vec3 spine; float veil;
      if (uStyle < 0.5) {
        // FÉNYSZALAG: lágy gerinc + egyoldalú selymes fátyol
        float lw = max(1.4, H * 0.0015) * (0.75 + 0.5 * bl) * depth * (1.0 + beat * 0.3);
        float core = exp(-(d * d) / (lw * lw)) / sqrt(depth);
        float hs = H * 0.005 * depth;
        float inner = exp(-(d * d) / (hs * hs)) * 0.22;
        float sheet = (exp(-(g * g) / (ws * ws)) * 0.32 + exp(-g / (ws * 0.25)) * 0.16) * smoothstep(-lw * 3.0, lw * 3.0, d * dir);
        spine = vec3(core * 0.95 + inner);
        veil = bloom + sheet;
      } else {
        // ÜVEG: kettős kontúr diszperzióval, fresnel, csillanás, kausztika
        float lw = max(1.2, H * 0.0011) * depth;
        float W = H * (0.007 + 0.009 * bl) * depth * (1.0 + beat * 0.8 + sp * 0.6);
        float u = d / W;
        float inside = 1.0 - smoothstep(0.9, 1.0, abs(u));
        vec3 edge = exp(-pow((vec3(abs(d)) - W * vec3(1.08, 1.0, 0.92)) / lw, vec3(2.0)));
        float body = inside * (0.04 + 0.28 * pow(abs(u), 4.0));
        float spec = exp(-pow((u * side + 0.45) / 0.13, 2.0)) * inside;
        float caus = exp(-pow((u * side - 0.55) / 0.22, 2.0)) * inside * 0.3;
        vec3 glass = (edge * 1.25 + vec3(spec * 1.15 + caus * 1.3 + body * 1.2)) / sqrt(depth);
        float hs = H * 0.006 * depth;
        float inner = exp(-(d * d) / (hs * hs)) * 0.16;
        float sheet = (exp(-(g * g) / (ws * ws)) * 0.36 + exp(-g / (ws * 0.25)) * 0.16) * smoothstep(-W, W * 2.0, d * dir);
        spine = glass;
        veil = inner + bloom + sheet;
      }
      // szín: a szalag árnyalata a palettából (a színhatár fentről lefelé fut); a gerinc világosabb marad, a fátyol színes
      vec3 pc = mix(uPalA[i], uPalB[i], colMix);
      vec3 c = spine * mix(pc, vec3(1.0), 0.5) + veil * pc;
      sum += c * bl * (1.0 - k * 0.2);
    }
    return sum * env * (1.0 - smoothstep(0.7, 1.3, xe - sh * env));   // fokozatos elhalványulás, nincs éles határ
  }

  // ---------- FOLYÉKONY (uStyle = 2; Patrik referenciája: csavarodó üvegszalag fekete háttéren) ----------
  // Oldalanként két szalag (elöl egy vastagabb, mögötte egy vékonyabb). Egy szalag a két széle (a, b) között fekszik; a
  // szélessége a csavarodással változik (ahol élére fordul, elvékonyodik). Sötét, átlátszó test, a két szélén hajszálvékony,
  // a hossza mentén fel-felerősödő fényes él, a testen ferdén végigvándorló, egyik oldalán éles szélű tükröződés.
  // Zene: a basszus kilengeti és megduzzasztja, a közép hangok végigfutó hullámokat, a magasak apró fodrokat és
  // csillanást adnak (zene nélkül sima, nyugodt üveg). Olcsó: képpontonként ~20 szögfüggvény, Newton-lépés nélkül.
  vec4 strand(float xe, float yy, float env, float Hs, float k, float sp, float beat, vec3 pal0, vec3 pal1, float gap) {
    float t = uTime + k * 4.3 + vSide * 1.9;
    float mid = uMid * uReact, high = uHigh * uReact;
    // középvonal: lassú, nagy ívek (a basszus kilengeti) + a hangsávok helyi kidomborodása + végigfutó hullámok
    float sway = sin(yy * (3.1 - k * 0.9) + t * 0.33 + k * 2.0) * 0.042 + sin(yy * 1.7 - t * 0.21 + k) * 0.02;
    float run = sin(yy * 10.5 - t * 1.9 + k * 1.3) * 0.0055 * (0.3 + mid * 5.0 + sp * 3.0);
    // a befelé tolás (zene, görgetés) lágy korláttal (0,20-ig); a hullámzás utána jön, korlát nélkül: előtte a korlát a teljes
    // középvonalra hatott, és hangos zenénél a kilengést is kisimította, a két szalag egyenes, függőleges sávvá vált (téglalapnak
    // hatott a torony mögött). A liqReach() ugyanezt számolja: ha itt változik, ott is.
    float c = 0.088 + k * 0.03 + uPush * 0.11 + sp * 0.03;
    float over = max(c - 0.15, 0.0);
    c += shiftH() - over * over / (over + 0.05) + sway * (1.0 + beat * 1.1) + run;
    // csavarodás: a szalag lapja lassan körbefordul
    float tw = yy * (2.4 + k * 0.7) + t * 0.19 + sin(yy * 1.15 - t * 0.13 + k * 3.0) * 1.3;
    float ct = cos(tw);
    float w = (0.009 + (0.05 - k * 0.028) * (0.08 + 0.92 * ct * ct)) * (1.0 + beat * 0.45 + sp * 0.5);
    // fodrok a két szélen (külön fázissal): a magas hangokra
    float rp = 0.0012 * (0.12 + high * 9.0 + mid * 2.5 + sp * 3.0);
    float ra = sin(yy * 31.0 - t * 3.3 + k) * rp, rb = sin(yy * 27.0 + t * 2.9 + k * 2.0) * rp;
    float a = env * (c - w + ra);
    float b = env * (c + w + rb);
    if (uHug > 0.0) {
      // körbeölelve (Patrik: „a hullám tapadjon a szélére, és úgy folyjon rá”): a külső széle a test szélén fekszik (a sarokban
      // a valódi ívén), csak a belső széle hullámzik; a vastagsága a csavarodásból és a régi kilengésből (ahol a régi szalag
      // beljebb lendült, ott ez vastagabb), a basszus és a hangsávok itt is megduzzasztják
      float th = w * 1.5 + max(c - 0.06, 0.0) * 0.7 + k * 0.012;
      th -= max(th - 0.08, 0.0) * max(th - 0.08, 0.0) / (max(th - 0.08, 0.0) + 0.04);   // lágy korlát (a sarokív sugarán belül)
      th *= uHugW;                                                     // Patrik: „lehetne vékonyabb a szalag a széleken”
      float a1 = env * ra * 0.4 - gap / Hs + 0.007;                   // pár pixellel beljebb: a fényes külső él az üveg pereme alatt
                                                                       // fusson, ne lógjon ki a test alól (a kigördülésnél látszott)
      float b1 = env * (th + rb);
      a = mix(a, a1, uHug); b = mix(b, b1, uHug);
    }
    float m2 = (a + b) * 0.5;                                          // a szalag dőlése (a képernyő-deriváltból; a és b csak a hossz
    float sl = length(vec2(dFdx(m2), dFdy(m2))) * Hs;                  // mentén változik, így a gradiens a szalag irányába mutat)
    // a keret-koordináták varratánál (a sarok átlója, a kilépés határa) a derivált hamisan nagyra ugrik: ott korlát nélkül
    // pontozott, korláttal halvány átlós fényvonal rajzolódott (a körbeölelés átmenetében); valódi szalagnál ekkora dőlés nincs,
    // ezért ilyenkor 0 (NaN-ra is). A régi hullámon (uHug = 0) változatlan.
    if (uHug > 0.0 && !(sl < 3.0)) sl = 0.0;
    float inv = Hs / sqrt(1.0 + sl * sl);
    float da = (xe - a) * inv, db = (b - xe) * inv;                    // távolság a két széltől, pixelben (belül pozitív)
    float inside = smoothstep(-0.8, 0.8, da) * smoothstep(-0.8, 0.8, db);
    float wpx = max((b - a) * inv, 1.0);
    float u = clamp((da - db) / wpx, -1.0, 1.0);                       // −1 az egyik szél, +1 a másik
    float nz = sqrt(1.0 - u * u);
    // a test: a tükröződés a keresztmetszet szögével és a csavarodással vándorol (ferde fénycsíkok)
    float psi = asin(u) + sin(tw * 0.5 + k) * 1.1;
    float sheet = smoothstep(-0.05, 0.0, psi - 0.15) * (1.0 - smoothstep(0.15, 1.0, psi)) * 0.42   // egyik szélén éles, a másikon lágyan elfogy
                + exp(-pow((psi + 0.75) / 0.32, 2.0)) * 0.09;
    float rim = pow(1.0 - nz, 3.0);
    float fold = pow(1.0 - ct * ct, 5.0) * 0.5 * nz;                    // ahol élére fordul, fényes ékké szűkül
    float body = (0.012 + sheet * (0.35 + 0.65 * nz) + rim * 0.1 + fold) * inside;
    // hajszálvékony fényes élek, a hossz mentén fel-felerősödve (a magas hangokra csillannak)
    float lw = max(1.1, Hs * 0.0013);
    float ma = 0.18 + 0.82 * pow(0.5 + 0.5 * sin(yy * 2.3 - t * 0.5 + k * 1.7), 2.0);
    float mb = 0.18 + 0.82 * pow(0.5 + 0.5 * sin(yy * 1.9 + t * 0.41 + k * 2.9 + 2.0), 2.0);
    float wa = lw * (0.7 + 1.5 * ma), wb = lw * (0.7 + 1.5 * mb);      // ahol fényesebb, ott vastagabb is
    float la = exp(-(da * da) / (wa * wa)) * ma, lb = exp(-(db * db) / (wb * wb)) * mb;
    // az él fénye befelé lágyan a testbe fut (mint a referencián), kifelé élesen véget ér
    float bleed = (exp(-max(da, 0.0) / (wpx * 0.2)) * ma + exp(-max(db, 0.0) / (wpx * 0.2)) * mb) * 0.26 * inside;
    float lines = (la + lb) * (1.0 + high * 1.2 + beat * 0.4) + bleed;
    // halvány fényudvar az élek körül
    float gs = Hs * 0.02;
    float glow = (exp(-abs(da) / gs) * ma + exp(-abs(db) / gs) * mb) * 0.05;
    float dim = 1.0 - k * 0.45;                                        // a hátsó szalag halványabb
    vec3 col = (lines * mix(pal0, vec3(1.0), 0.55) + (body + glow) * pal1) * dim;
    return vec4(col, inside);
  }
  // a keret menti koordináták: x = befelé mért távolság a vezető (nagy sugarú sarkokkal lekerekített) téglalaptól,
  // y = ívhossz a bal / jobb oldal közepétől (fent pozitív, lent negatív); a sarokban Rs sugarú íven mérve;
  // z = a sarokban ennyivel van kijjebb a test valódi (kisebb sugarú) széle a vezető ívnél (px): a szalag külső széle ide tapad
  vec3 frameCoord(vec2 px, float Rs) {
    vec2 p = px - uFrame.xy, h = uFrame.zw;
    // a régi hullám: a saját (bal / jobb) szélétől mért távolság, a magasság mentén. Nem a közelebbi széltől (abs): álló telefonon
    // a két négyszög középen átfedi egymást, és a bal oldal a jobb félre is kirajzolta a saját szalagját a jobb széltől mérve
    // (és fordítva), amit a négyszög széle függőlegesen elvágott: ez látszott téglalapnak a torony mögött
    if (uHug <= 0.0) return vec3(h.x - p.x * vSide, p.y, 0.0);
    float R = uFrameR, ay = abs(p.y);
    vec2 q = vec2(abs(p.x), ay) - (h - R);
    float e, s, gap = 0.0;
    if (q.x > 0.0 && q.y > 0.0) {                                      // sarok: negyedkör
      float th = atan(q.y, q.x), cs = cos(th), sn = sin(th);
      e = R - length(q);
      s = (h.y - R) + Rs * th;
      // a vezető ív középpontjából kifelé: hol a test széle? (az egyenes falon, vagy a sarokívén)
      float D = R - uFrameRf, t = R / max(max(cs, sn), 1e-4);
      if (t * cs > D && t * sn > D) t = D * (cs + sn) + sqrt(max(uFrameRf * uFrameRf - D * D * (1.0 - 2.0 * cs * sn), 0.0));
      gap = max(t - R, 0.0);
    } else if (q.x >= q.y) {                                           // oldalfal
      e = R - q.x;
      s = ay;
    } else {                                                           // felső / alsó él (a sarok után)
      e = R - q.y;
      s = (h.y - R) + Rs * 1.5707963 - q.x;
    }
    return vec3(e, p.y < 0.0 ? -s : s, gap);
  }
  vec3 liquid(vec2 px, float side) {
    float H = uRes.y, Hs = min(H, uRes.x * 1.6);                       // álló képernyőn a szélességhez mér (nem ér a közepéig)
    // uHug = 0-nál a keret a képernyő, így ez pontosan a régi: xe a szélétől mért távolság, y a magasság mentén
    float Rs = uFrameR * 0.68;                                         // a szalag közepe kb. itt fordul a sarokban
    vec3 fc = frameCoord(px, Rs);
    float xe = fc.x / Hs, reach = mix(liqReach(), uHugReach, uHug);
    if (xe - shiftH() > reach) return vec3(0.0);                       // messze a kerettől nincs mit számolni
    float L = (uFrame.w - uFrameR) + Rs * 1.5707963 + uWrap;           // a szalag fél hossza (px)
    float y = (fc.y + L) / (2.0 * L) + uRise;
    float env = pow(sin(3.14159265 * clamp(y, 0.0, 1.0)), mix(1.1, 0.8, uHug));   // a végei a sarkokba (körbeölelve a felső / alsó élbe) futnak
    float yy = (fc.y + 0.5 * H) / Hs + uRise * H / Hs + uFlowY;        // a hossz mentén (a minta a basszusra lefelé csúszik)
    float sp = specAt(0.03 + sqrt((y - 0.5) * (y - 0.5) + 0.004) * 1.7) * uAmp * uReact;
    float beat = uBeat * uReact;
    float yt = 1.0 - px.y / H;
    float colMix = 1.0 - smoothstep(uColFront - 0.18, uColFront, yt);
    vec3 p0 = mix(uPalA[0], uPalB[0], colMix), p1 = mix(uPalA[1], uPalB[1], colMix), p2 = mix(uPalA[2], uPalB[2], colMix);
    vec4 back = strand(xe, yy, env, Hs, 1.0, sp, beat, p1, p2, fc.z);
    vec4 front = strand(xe, yy, env, Hs, 0.0, sp, beat, p0, p1, fc.z);
    vec3 sum = back.rgb * (1.0 - front.a * 0.8) + front.rgb;          // az elülső szalag teste eltakarja a hátsót
    return sum * smoothstep(0.0, mix(0.25, 0.5, uHug), env) * (1.0 - smoothstep(mix(reach - 0.06, reach * 0.7, uHug), reach, xe - shiftH()));   // körbeölelve a végek lágyabban fogynak el
  }
  void main() {
    vec2 px = gl_FragCoord.xy;
    vec3 l = (uStyle > 1.5 ? liquid(px, vSide) * 1.25 : ribbons(px, vSide) * (uStyle < 0.5 ? 0.75 : 1.0)) * uGain * uBoost;
    float yt = 1.0 - gl_FragCoord.y / uRes.y;                         // 0 fent, 1 lent
    // felvillanás kattintáskor: a lefelé futó színhatár előtt fényes sáv, közben az egész kicsit felragyog, majd lecseng
    float f = uColFront;
    float band = exp(-pow((yt - f + 0.06) / 0.1, 2.0)) * (1.0 - smoothstep(1.0, 1.2, f));
    float glow = smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.15, 1.2, f));
    l *= 1.0 + uFlash * (0.3 * glow + 0.9 * band);
    if (uFront < 1.5) {                                              // hero után: fentről lefelé fénylenek fel, a határon fényes él
      float yb = gl_FragCoord.y / uRes.y;
      float edge = exp(-pow((yb - uFront - 0.04) / 0.05, 2.0));
      l *= smoothstep(uFront, uFront + 0.12, yb) * (1.0 + 1.6 * edge);
    }
    vec3 v = 1.0 - exp(-l * 1.1);                                    // lágy fénycsúcsok, nincs kiégés
    // a kurzort már nem itt rajzoljuk: saját, legfelső rétegen van (js/cursor.js), hogy ne kerüljön semmi mögé
    v += (hash(px + fract(uTime) * 61.0) - 0.5) / 255.0;              // dithering: nincs sávosodás a sötét átmenetekben
    gl_FragColor = vec4(max(v, 0.0), 1.0);
  }`;
