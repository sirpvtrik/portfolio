// Projekt-oldal: henger (Patrik ötlete, Figma: Desktop – 13; S.pjMode = 2).
// A kiválasztott vízszintes pill elforgatás nélkül a teljes képernyőre nyúlik szét: a stadion négy negyedét toljuk szét,
// így a lekerekített sarkok nem torzulnak, ez az üvegtest. Mögötte a tartalom egy oszlopban, folyamatosan, lágyan gördül
// (Patrik referenciája: errormade.tech): a képernyő közepén sík, a teteje és az alja felé a pálya felénk hajlik, így a
// kilépő / belépő képek a széleken kiszélesednek, „szétnyílnak”, és lent mindig látszik, mi jön. Sorrend: cím → leírás
// (a szavai széthúzva jönnek alulról, és középre érve összeállnak) → borító → további nagy képek (detail.full) → galéria
// (gépen soronként 3, telefonon 1) → a végén a képernyő aljára lehullanak a pillek (js/heap.js).
// Galéria-videó ({ src, video }): amikor a kép a képernyő közepéhez ér, egyszer lejátszódik, és az utolsó kockáján áll
// meg (az maga a poszter); ha messze elment, visszaáll az elejére.
// Vissza: a tartalom elhalványul, a test visszacsukódik a pill helyére (a toronyban az a pill a helyén marad).
import { PW, PH, S, reduced } from './config.js';
import { onLayer, LAYER_BG, LAYER_GLASS, U, camera, renderer, warmExtra } from './scene.js';
import { cursorHead, setCursorHide } from './cursor.js';
import { bitmapOf, readyBitmap, ownBitmap } from './preload.js';
import { lbOpen, lbUpdate, lbReset, lbActive } from './lightbox.js';
import { setWaveFrame, setWaveBoost } from './waves.js';
import { tr } from './lang.js';
import { KURWA_TYPE } from './kurwatype.js';
import { glassVS, glassFS, glassBackFS } from './shaders/glass.js';
import { pillImageVS, pillImageFS } from './shaders/pillimage.js';
import { stadium, glassSlab, faceZ } from './glassgeo.js';

const FONT = "'Nohemi', Archivo, 'Helvetica Neue', Arial, sans-serif";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = x => x * x * (3 - 2 * x);
const lerp = (a, b, t) => a + (b - a) * t;
const srcOf = g => (g && typeof g === 'object') ? g.src : g;

const measure = document.createElement('canvas').getContext('2d');
// Tördelés (Patrik: „tördelésre és az angolnál is figyeljünk, az »őket« nagyon kilóg”):
// - a rövid névelők, kötőszavak nem maradnak a sor végén: nem törő szóközzel a következő szóhoz tapadnak (a szavas
//   összeálló animációban együtt mozognak);
// - kiegyenlített sorok, az utolsó sor nem lehet egyetlen szó, és nem lehet nagyon rövid (fattyúsor): lásd lent.
const GLUE = new Set(['a', 'az', 'és', 's', 'egy', 'e', 'an', 'the', 'i', 'of', 'to', 'in', 'on', 'at', 'by', 'or', '&', '–', '—']);
const NB = '\u00a0';
// ind: az első sor behúzása (px), hy: a kötőjeles szó a kötőjelnél is törhet (a sorkizárt ismertetőnél: különben a hosszú,
// törhetetlen szó miatt a keskeny sorokban nagyon nagyok lettek a szóközök, pl. „ÉS TECHNO-FUTURIZMUS” telefonon)
function wrap(g, text, maxW, ind = 0, hy = false) {
  const raw = String(text).split(' ').filter(Boolean), ws = [], jn = [];   // jn[j]: szóköz van-e a j. darab előtt
  for (let i = 0; i < raw.length; i++) {
    let w = raw[i];
    while (i < raw.length - 1 && GLUE.has(raw[i].toLowerCase()) && w.length < 24) { w += NB + raw[++i]; if (!GLUE.has(raw[i].toLowerCase())) break; }
    const parts = hy ? w.split(/(?<=[^-\s]-)(?=[^-\s])/) : [w];
    parts.forEach((q, pi) => { ws.push(q); jn.push(pi === 0); });
  }
  // kiegyenlített tördelés (Patrik: „nagyon furán vannak tördelve”): a mohó tördelés minden sort a lehető leghosszabbra
  // töltött, középre zárva rongyos lett (pl. 510 / 571 / 555 / 505 / 408 / 208 px). Most a bekezdés egészére keressük azt
  // a törést, ahol a sorok a legegyformábbak (a sorok hiányának négyzetösszege a legkisebb, dinamikus programozással), és
  // az utolsó sor sem lehet egyetlen szó vagy nagyon rövid.
  const W = t => g.measureText(t).width, n = ws.length;
  if (!n) return [];
  const sp = W(' '), wd = ws.map(W);
  const best = new Array(n + 1).fill(Infinity), nxt = new Array(n + 1).fill(n);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    let w = 0;
    const mW = i === 0 ? maxW - ind : maxW;        // az első sor rövidebb (behúzás)
    for (let j = i; j < n; j++) {
      w += (j > i && jn[j] ? sp : 0) + wd[j];
      if (w > mW && j > i) break;
      const last = j === n - 1, cnt = j - i + 1;
      let c;
      if (last) {
        const lack = Math.max(0, mW * 0.45 - w) / mW;
        c = lack * lack * 6 + (cnt < 2 && i > 0 ? 4 : 0);
      } else { const sl = (mW - w) / mW; c = sl * sl; }
      if (c + best[j + 1] < best[i]) { best[i] = c + best[j + 1]; nxt[i] = j + 1; }
    }
  }
  const lines = [];
  for (let i = 0; i < n; i = nxt[i]) lines.push(ws.slice(i, nxt[i]).map((q, k2) => (k2 && jn[i + k2] ? ' ' : '') + q).join(''));
  return lines;
}

// A szövegek befolyása (setFlow: patakként jönnek fel, kanyarban befordulnak) KIKAPCSOLVA (Patrik: „szöveggördülést is
// vegyük ki, mert soknak érzem, maradjunk az előzőnél, amikor összecsukódott”): a szövegek újra széthúzva jönnek fel, és
// összeállnak (setP, a görgetés vezeti). A befolyás kódja megmaradt; true-val visszakapcsolható.
const TEXT_FLOW = false;
// A szöveg nyugodtabb (Patrik: „a szöveg ne ugráljon hirtelen görgetésnél inkább”): a leírás sorainak rugalmas betűköze (gyors
// görgetésnél szétnyíltak, megállva visszarugóztak) kikapcsolva (1 = vissza), a cím és a leírás a képeknél jóval kisebb, lassabban
// követő görgetés-hajlítást kap (TEXT_BEND), és a sorok összecsukódása időben is simított (o.tUs), így egy nagy görgetés-lépésre
// sem ugrik
const TRACK_ELASTIC = 0, TEXT_BEND = 0.35;
// Lebegő, folyékony követés (Patrik: „ilyen floaty folyékony érzés kéne”; 0 = ki): minden elem kicsit lemaradva, rugósan úszik
// a lap után (lásd updateDrum, flo), gyors görgetésnél a képek a mozgás irányában enyhén megnyúlnak és megdőlnek
const FLOATY = 1;
// Patrik: „galéria (oldalra gördülős) is kezdődhet lentről, és ilyen S alakban mehet tovább fentre”: a vízszintes képsor
// ({ strip }) képei is a nagy képek S-ívén jönnek egymás után (false: a régi, rögzített vízszintes képsor); a telefonképernyős
// galéria egyenként, középen, enyhe S-ívben (false: egy sorban)
const STRIP_FLOW = true, PHONE_FLOW = true;
const IMG_ROUND = false;                         // a képek lekerekített sarka (false: szögletes, lásd drumLayout radius)
// egy elem lebegő eltolása: a lemaradás a sebességgel nő, de korlátos (M), és alulcsillapított rugóval követi, így megállva
// lágyan, kicsit túllendülve áll be. v: a célhely sebessége (px/s); L: lemaradási idő (s); w: a rugó (rad/s). Visszaad: {d, dv}
function flo(F, v, dt, L, w, M) {
  const dt0 = Math.max(dt, 1e-4), tgt = -M * Math.tanh(L * v / M), z = 0.52;
  const n = Math.max(1, Math.ceil(dt0 / (1 / 120))), h = dt0 / n;
  for (let i = 0; i < n; i++) {                   // fél-implicit Euler, kis lépésekben (stabil)
    F.dv += (w * w * (tgt - F.d) - 2 * z * w * F.dv) * h;
    F.d += F.dv * h;
  }
  return F;
}
// Fókusz-görbe (a nagy képek mérete a helyükből): lentről hosszan, fokozatosan nő (már a képernyő alja alatt elkezdi,
// ~0,85 képernyőnyi úton), a közép fölött rövidebb úton fogy. Patrik: „nagyon erősen érkeznek be … lentről szépen lassan
// felúszik, majd ahogy gördül tovább, megy lentébb a mérete, és alul pedig már jön a következő kép, ami szépen lassan jön,
// növekszik”; előtte a közép körüli ~0,4 képernyőnyin, kettős lágyítással nőtt meg (közben oldalról középre csúszott és
// kivilágosodott), ettől hatott hirtelennek. u: a kép helye a képernyő közepéhez (px; negatív = lent)
// FOC_EXIT_SHRINK = false: felfelé már nem kicsinyedik, teljes méretben gördül ki (Patrik: „amikor megy ki a képből, lehet
// nem kéne összemenjen, simán csak kigörgetjük”; true: a közép fölött ~0,5 képernyőnyi úton visszakicsinyedik)
const FOC_EXIT_SHRINK = false;
function focE(u, vh) {
  if (u >= 0 && !FOC_EXIT_SHRINK) return 1;
  const t = u < 0 ? clamp((-u - vh * 0.06) / (vh * 0.79), 0, 1) : clamp((u - vh * 0.06) / (vh * 0.44), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}
const hash1 = x => { const t = Math.sin(x * 12.9898 + 4.1) * 43758.5453; return (t - Math.floor(t)) * 2 - 1; };

/* ---------- Elrendezés (px; y: lefelé, a tartalom tetejétől; yc: az elem közepe, s = yc-nél áll a képernyő közepén) ---------- */
export function drumLayout(o) {
  const { vw, vh, k, name, cat, intro, cover, gallery, meta, label } = o, full = o.full || [], after = o.after || [];
  const chapters = o.chapters || [], chaptersAfter = o.chaptersAfter || [];
  const mob = vw <= 720, f = mob ? 1 : Math.min(vw / 1440, vh / 1024);           // a Figma-keret (1440 × 1024) arányában
  // cím (Figma: Nohemi Medium 40 / −2%, alatta 15 px-re Regular 20, 70%-os fehér) és leírás (Regular 16 / 24, középre)
  const t = { size: mob ? 30 : Math.max(26, 40 * f), csize: mob ? 16 : Math.max(14, 20 * f), gap: mob ? 12 : Math.max(10, 15 * f) };
  const tW = mob ? vw - 40 : Math.min(vw - 80, 760 * f), tH = t.size * 1.3 + t.gap + t.csize * 1.6;
  // a szöveg nagyobb (Patrik: „lehet szöveg méreten kéne változtatni”; előtte 16 px a Figma-méretben, telefonon 15): a kis
  // betű mozgás közben vibrált, és nehezebben olvasható
  const ds = mob ? 16 : Math.max(17, 20 * f), dl = ds * 1.5, dW = mob ? vw - 110 : Math.max(360, 640 * f);   // telefonon beljebb: a szélén az üveg lencséje tör
  // tagolt szöveg (Patrik: „nem muszáj egy blokkban legyenek”): a \n\n bekezdést választ el, köztük egy üres sor
  const wrapP = (txt, w) => {
    measure.font = `400 ${ds}px ${FONT}`;
    const out = [];
    (txt || '').split(/\n\s*\n/).forEach((p, i) => { if (i) out.push(''); out.push(...wrap(measure, p.trim(), w)); });
    return out;
  };
  // AZ ISMERTETŐ (Patrik referenciája: nagybetűs, sorkizárt tömb, az első sor beljebb kezdve, sűrű sorokkal; „középre
  // tenném, kicsit nagyobban, és ilyen szép formája lenne”): Nohemi Medium, gépen 28 px (a Figma-méretben), a sorköz
  // 1,08, a tömb ~860 px széles, középen; minden bekezdés első sora 3 betűnyivel beljebb kezdődik, az utolsó sor balra zárt.
  // Az összecsukódó betűköz megmarad (setTrack), a sorok ebbe a tömbbe állnak össze.
  const IS = mob ? 14 : Math.max(20, 28 * f), IL = IS * 1.08, IND = IS * 3;
  const IW = mob ? vw - 92 : Math.min(vw - 200, Math.max(440, 860 * f));          // telefonon keskenyebb: szétnyílva se érjen az üveg pereméig
  const lines = (() => {
    measure.font = `500 ${IS}px ${FONT}`;
    const out = [];
    (intro || '').split(/\n\s*\n/).forEach((p, i) => { if (i) out.push(''); out.push(...wrap(measure, p.trim().toLocaleUpperCase('hu'), IW, IND, true)); });
    return out;
  })();
  const dH = Math.max(1, lines.length) * IL + IS * 0.6;
  // borító (Figma: 1131 × 712, 20 px sarok)
  // a nagy képek (a borító is) gépen egyformán nagyok: a képernyő szélessége − 170 px (a test lencséje előtt megáll),
  // legfeljebb a képernyő 86%-a magas (Patrik: „ne legyen változó, de az abc-nek a mérete tetszik”; előtte 1131 px, 70%)
  // (Patrik: „képek pedig 20%-kal kisebbek”: gépen a fenti méret 80%-a)
  const capH = vh * (mob ? 0.7 : 0.86 * 0.8);
  let cvW = mob ? vw - 72 : 0.8 * Math.max(Math.min(1131 * f, vw - 120), vw - 170), cvH = cvW * 712 / 1131;
  if (cvH > capH) { cvH = capH; cvW = cvH * 1131 / 712; }
  // galéria (Patrik, Figma: Desktop – 24, node 364-23): gépen soronként 3 kép (Patrik: „úgy akarom, hogy legyen 3 egy
  // sorban, és akkor nagyobbak is tudnak lenni”; a Figmában 4 volt, 266 px széles): a sor ugyanolyan széles (~1130 px a
  // Figma-méretben, mint a régi borító), 28 px-es közzel, a kártya a poszter arányában (1052 × 1500), telefonon egy, nagyobb
  const cols = mob ? 1 : 3, gx = mob ? 0 : 28 * f;
  let cw = mob ? vw - 72 : (1130 * f - 2 * gx) / 3, ch = cw * 1500 / 1052;
  if (ch > vh * (mob ? 0.62 : 0.66)) { ch = vh * (mob ? 0.62 : 0.66); cw = ch * 1052 / 1500; }
  // KÉPEK KÖZÖTTI KÖZ: mindenhol egyforma (Patrik: „gapek mindenhol legyenek egységesek képek között … sokkal közelebb van a
  // fölső kép”): a galéria sorai között, a nagy képek között (fókusz-lánc, focD), és a nagy képek / képsor / galéria előtt és
  // után (Gi) is ennyi. Előtte a galéria sorai között 40%, a nagy képek között legalább 12%, a galéria előtt 14% volt.
  // Gépen a galéria nagy köze (Patrik: „nagy gapek vannak”: egyszerre egy sor, egy kép van a képen), telefonon 7%.
  const GI = mob ? Math.max(48, vh * 0.07) : Math.max(120, vh * 0.4);
  const GrG = GI;                                                     // a galéria sorai között
  // a képek sarka (Patrik: „lehet nem kéne lekerekíteni a képeket”): szögletes; IMG_ROUND = true: a régi 20 px-es ív (a Figma-
  // méretben, telefonon 14). A telefonképernyők (app-videók) saját sarokíve (round) megmarad: az a telefon formája
  const radius = IMG_ROUND ? (mob ? 14 : 20 * f) : 0;
  const G = Math.max(64, vh * 0.12), Gr = mob ? Math.max(28, vh * 0.04) : Math.max(24, 36 * f);   // szakaszok és galéria-sorok köze
  // a képek közé tett szöveg-blokkok előtt és után kisebb köz (Patrik: „legyen kisebb a köz a kép és a szövegek között”)
  const Gt = Math.max(36, G * 0.45);
  let prevText = false;
  // a pálya: középen sík (±A), a széleken r sugarú ívben felénk hajlik (a kilépő képek kiszélesednek, szétnyílnak)
  const A = vh * 0.26, Rc = vh * 0.36;
  // vízszintes pálya (a vízszintes képsor és a névszalag): középen sík, a test bal / jobb széle felé Rx sugarú ívben felénk
  // hajlik, mint fent és lent (a pill mindkét irányban henger); a képernyő szélét kb. 1 radiánnyi ívnél éri el
  const Rx = mob ? Math.min(vh * 0.36, vw * 0.3) : vh * 0.36, Ax = vw / 2 - 0.84 * Rx, Lx = Ax + Rx * Math.PI / 2;
  // Rögzítések (pin): itt a lap megáll, és a görgetés mást mozgat (a vízszintes képsort, vagy kitart a belemerülés);
  // { at: a rögzített elem közepe (lap-pixel), len: a rögzítés hossza (görgetés-pixel), kind }
  const pins = [];
  const items = [];
  // FÓKUSZ-ELRENDEZÉS (Patrik referenciája: nagy közök, változó képméretek; „mikor közeledünk felé, akkor nagyobbodik …
  // egyszerre csak egy nagy dolog van”; majd Patrik rajza: a képek egy lágy S-íven „folynak” a képernyőn): a nagy képek
  // (borító, full / after) lentről kicsiben (a nagy méret ~30%-a) érkeznek, a nagy helyükre úszva megnőnek, és fent kicsiben
  // távoznak. A fekvő nagy kép oldalra húzódik (Patrik: „húzódjon oldalra akkor is [ha nincs szöveg], játsszunk a
  // whitespace-ekkel, nem kell mindig középen legyen minden”; a szabad oldalra később szöveg kerülhet), kettesével
  // ugyanarra az oldalra (B, B, J, J …); az álló középen. Az érkező és a távozó kicsi kép az épp nagy kép túloldalán van
  // (a rajz szerint), így az út S-ív: pl. lent jobbról jön, balra kilendülve nagy, jobbra felfelé úszik ki. Álló kép
  // (és telefonon minden) enyhe S-ívben: lent kicsit balról, fent kicsit jobbra. A közöket úgy számoljuk, hogy a menet
  // közben sem érnek egymásba. it.foc: { wr, hr, S, xin, xout } a kicsi méret, a nagy kép oldala, az érkezés / távozás helye
  const Wfc = mob ? vw - 72 : vw - 170;
  const FOC_R = mob ? 0.5 : 0.3;                                    // a kicsi méret a nagyhoz
  let focN = 0, lastFoc = null, lastFocIdx = -2;
  const focL = [];                                                  // a fókusz-képek sorban (a szomszéd: közvetlenül egymás után)
  const eF = u => focE(u, vh);
  const focOf = it => {
    const land = it.w >= it.h * 1.05;
    let S = 0;
    if (land && !mob) {
      // szigorúan váltakozva: bal, jobb, bal, jobb … (Patrik: „a bal-jobb ütemet tartsuk, … van, amikor kétszer jön a bal
      // oldal”; előtte B, B, J)
      S = [-1, 1][focN++ % 2];
      const wB = Math.min(it.w, 0.68 * Wfc);                        // a nagy fekvő kép kicsit keskenyebb, hogy oldalra férjen
      it.h *= wB / it.w; it.w = wB;
      it.x = S * (Wfc / 2 - wB / 2) * 0.92;
    } else if (!land && !mob && it.side) {
      // a telefonképernyők a megadott helyen: bal, közép, jobb (Patrik: „az app jöjjön úgy, hogy bal, közép, jobb”)
      S = it.side;
      it.x = S * (Wfc / 2 - it.w / 2) * 0.6;
    }
    const wr = it.w * FOC_R, hr = it.h * FOC_R;
    it.foc = { wr, hr, S, land, xin: 0, xout: 0 };
    return it;
  };
  // az érkezés helye (Patrik rajza): a fekvő kép a nagy oldalának túloldaláról érkezik (balra nagy: lent jobbról jön, és
  // balra kilendül), az álló (és telefonon minden) lent kicsit balról. Felfelé már nem mozdul oldalra, csak a helyén
  // kicsinyedik (Patrik: „olyan, mintha összevissza menne minden … a végére nem kell ez az elmozdulás, szimplán legyen
  // kisebb, ha felfelé ér”: előtte a távozó kép a túloldalra úszott ki, közben az érkező a másik irányba, és keresztezték egymást)
  const focPaths = () => {
    focL.forEach(it => {
      // (az álló kép kisebb úton jön oldalról: a kicsi telefonképernyő a túlsó szélről túl nagyot lendülne)
      const F = it.foc, E = (Wfc / 2 - F.wr / 2) * (mob ? 0.55 : F.land ? 0.85 : 0.45), dl = Wfc * (mob ? 0.1 : 0.12);
      F.xin = F.S ? -F.S * E : -dl;
      if (it.prow !== undefined) F.xin = it.x + Math.sign(it.x) * it.w * 0.15;   // a sor kártyái a saját helyük alól (kicsit kívülről)
      F.xout = it.x;
    });
  };
  // két egymást követő fókusz-kép középpontjainak távolsága: a legkisebb, amelynél az átmenet minden pontján marad köztük hely
  const focD = (A, B) => {
    // (a legkisebb köz menet közben a közös GI; mivel a kép teljes méretben gördül ki, ez éppen a két nagy kép köze,
    // amikor az alsó középen áll; előtte legalább 12%, még előtte 5%: „nagyon közel vannak”)
    const gmin = GI, hh = (it, u) => lerp(it.foc.hr, it.h, eF(u)) / 2;
    let D = (A.foc.hr + B.foc.hr) / 2 + gmin;
    for (let n = 0; n < 600; n++) {
      let ok = true;
      for (let q = 0; q <= 24 && ok; q++) { const ua = D * q / 24, ub = ua - D; if (ua - hh(A, ua) - (ub + hh(B, ub)) < gmin) ok = false; }
      if (ok) break;
      D += 6;
    }
    return D;
  };
  // fókusz-kép hozzáadása: ha közvetlenül egy másik fókusz-kép után jön, a távolságot a focD adja (a köz elmarad)
  const addFoc = it => {
    focOf(it);
    if (lastFoc && lastFocIdx === items.length - 1) { it.yc = lastFoc.yc + focD(lastFoc, it); it.adjPrev = true; items.push(it); y = it.yc + it.h / 2; }
    else add(it, it.h);
    lastFoc = it; lastFocIdx = items.length - 1; focL.push(it);
    return it;
  };
  // a leírás kezdetben a képernyő alján (széthúzva), felfelé jövet áll össze
  const sW = mob ? vw - 40 : Math.max(IW + 24, vw - 160);                      // a szélén ne érjen bele az üveg lencséjébe
  // (a hosszabb ismertető feljebb kerül, hogy nyitáskor ne lógjon a képernyő aljára, de a cím alatt maradjon)
  const dY = Math.max(tH / 2 + vh * 0.12 + dH / 2, Math.min(vh * 0.36, vh * 0.4 - dH / 2));
  let y = 0;                                                                       // a következő elem teteje
  if (mob || !chapters.length) {                                                  // középre zárt cím, alatta az ismertető (a magazin-adatlap csak fejezetekkel)
    items.push({ kind: 'title', w: tW, h: tH, x: 0, name, cat, t, yc: 0 });
    items.push({ kind: 'desc', w: sW, dW: IW, h: dH, x: 0, lines, ds: IS, dl: IL, fw: 500, just: true, ind: IND, spread: true, intro: true, letters: true, yc: dY });
    y = dY + dH / 2 + G;
  }
  const add = (it, h) => { it.yc = y + h / 2; items.push(it); y += h; };
  // a képek közti szövegek is széthúzva jönnek, mint a bevezető (Patrik: „ne álljanak egyben”); { text, fx } a config-ban
  // más megjelenést kérhet (setFx): 'light' olvasófény, 'focus' élesre álló szavak, 'rise' alulról felúszó sorok
  // ahol nincs köztük szöveg, a képek is annyira vannak egymástól, mint a szöveg és a kép (Gt; Patrik: „ahol nincsenek
  // szövegek, ott a képek sokkal közelebb lehetnek egymáshoz”, „az a táv legyen, mint a szöveg és a képek fölött”;
  // előtte G, ~0,12 képernyő)
  // A fókusz-elrendezéssel újra nagyobb (Patrik: „a gapek nagyon közel vannak egymáshoz”; a referencián nagy közök vannak):
  // a nagy képek, a képsor és a galéria előtt / után a közös képköz (GI; előtte gépen a képernyő ~14%-a)
  const Gi = GI;
  let lastGap = 0;
  const gap = v => { y += v; lastGap = v; };
  const CWd = vw - 170, sideW = CWd * 0.56, colT = CWd * 0.38;                    // a változatos elrendezés sávja, kép, szöveg-oszlop
  // a legutóbbi kép(blokk) bal és jobb széle: az oldalra tett szöveg ehhez a szélhez igazodik (Patrik: „a szöveg ilyenkor
  // elég furán van elhelyezkedve”: a sáv szélén, a fölötte lévő képtől messze, elszakadva állt)
  let edL = -cvW / 2, edR = cvW / 2;
  const edges = (l, r) => { edL = l; edR = r; };
  const imgOf = (g, w) => {
    const a = (g && g.aspect) || cvW / cvH; let h = w / a;
    if (h > capH) { h = capH; w = h * a; }
    return { kind: 'img', w, h, x: 0, src: srcOf(g), video: g && g.video, loop: !!(g && g.loop), radius, big: true };
  };
  // sc: betűméret-szorzó (a nyitó adatlap ismertetője nagyobb, „lead” szöveg)
  const txtOf = (g, w, align, sc = 1) => {
    const ds2 = ds * sc, dl2 = dl * sc;
    measure.font = `400 ${ds2}px ${FONT}`;
    const out = [];
    (tr(g.text) || '').split(/\n\s*\n/).forEach((q, i) => { if (i) out.push(''); out.push(...wrap(measure, q.trim(), w - 8)); });
    const h = Math.max(1, out.length) * dl2 + ds2 * 0.6;
    return { kind: 'desc', w, dW: w, h, x: 0, lines: out, ds: ds2, dl: dl2, spread: true, align };
  };
  // MAGAZIN-ELRENDEZÉS (gépen; Patrik: „jobban akarnám layoutolni az egész projekt oldalt … sokkal többet ki lehetne hozni
  // belőle”, a javaslatok közül: nyitó adatlap + magazin-fejezetek; „lepj meg”): 12 hasábos rács a test közepén
  // (GW széles, GG köz), erre ülnek az adatlap, a fejezetek szövegei és képei
  const GW = Math.min(vw - 200, 1440 * f), GG = Math.max(16, 24 * f), CWc = (GW - 11 * GG) / 12;
  const spanW = n => n * CWc + (n - 1) * GG, colL = c => -GW / 2 + c * (CWc + GG), at = (c, n) => colL(c) + spanW(n) / 2;
  const hs = mob ? 30 : Math.max(36, 60 * f), hl = hs * 1.02, nsz = mob ? 12 : Math.max(12, 13 * f);
  // fejezetcím: Nohemi Bold, nagybetűs (mint a kivezetés), soronként alulról úszik fel ('rise')
  const headOf = (txt, w, centered) => {
    measure.font = `700 ${hs}px ${FONT}`;
    const ls = wrap(measure, (txt || '').toLocaleUpperCase('hu'), w - 8);
    return { kind: 'desc', w, dW: w, h: Math.max(1, ls.length) * hl + hs * 0.3, x: 0, lines: ls, ds: hs, dl: hl, fw: 700, spread: true,
      align: centered ? undefined : 'left', fx: 'rise' };
  };
  // fejezetszám: „01 ———— 06”
  const numOf = (i, n, w, center) => ({ kind: 'num', text: String(i).padStart(2, '0'), total: String(n).padStart(2, '0'), size: nsz,
    w, h: nsz * 1.8, x: 0, center });
  // NYITÓ ADATLAP (gépen; az első képernyő közepén, a pálya sík részén): kis felirat (kategória), óriási projektcím,
  // hajszálvonal, adatsor (detail.meta: { k, v } párok), alatta az ismertető két hasábban (a bal hasáb balról, a jobb
  // jobbról folyik be: kettényílik)
  const sheet = () => {
    const es = Math.max(12, 13 * f), lsz = Math.max(11, 12 * f), vs = Math.max(15, 18 * f);
    measure.font = `500 100px ${FONT}`;
    const w100 = measure.measureText(name || '').width || 100;
    const TS = Math.min(Math.max(72, 150 * f), 0.98 * GW * 100 / w100);
    const metaL = (meta && meta.length ? meta : [{ k: { hu: 'Típus', en: 'Type' }, v: label || cat }]).map(m => ({ k: tr(m.k), v: tr(m.v) }));
    const yE = es, yT = es + 20 * f + TS * 0.74, yR = yT + TS * 0.2 + 24 * f, yK = yR + 26 * f + lsz, yV = yK + 10 * f + vs;
    const sh = { kind: 'sheet', w: GW, h: yV + vs * 0.45, x: 0, name, eyebrow: cat || '', meta: metaL, TS, es, lsz, vs, yE, yT, yR, yK, yV,
      col: 3 * (CWc + GG) };
    // az ismertető két hasábban: bekezdésenként, vagy a mondathatárnál, ahol a két fele a legegyformább
    const paras = (intro || '').split(/\n\s*\n/).map(q => q.trim()).filter(Boolean);
    let A = paras[0] || '', B = paras.slice(1).join('\n\n');
    if (!B) {
      const sents = A.match(/.+?[.!?](?=\s+|$)/g) || [A];
      if (sents.length >= 2) {
        let best = 1, bd = Infinity, acc = 0;
        sents.forEach((q, i) => { acc += q.length; const dd = Math.abs(acc - A.length / 2); if (i < sents.length - 1 && dd < bd) { bd = dd; best = i + 1; } });
        B = sents.slice(best).join('').trim(); A = sents.slice(0, best).join('').trim();
      }
    }
    const cA = A ? txtOf({ text: A }, spanW(5), 'left', 1.2) : null, cB = B ? txtOf({ text: B }, spanW(5), 'left', 1.2) : null;
    if (cA) cA.x = at(0, 5);
    if (cB) cB.x = at(6, 5);
    const gO = 48 * f, oh = Math.max(cA ? cA.h : 0, cB ? cB.h : 0), tot = sh.h + (oh ? gO + oh : 0), top = -tot / 2;
    sh.yc = top + sh.h / 2; items.push(sh);
    [cA, cB].forEach(c0 => { if (c0) { c0.yc = top + sh.h + gO + c0.h / 2; c0.intro = true; items.push(c0); } });
    y = top + tot + G;
  };
  if (!mob && chapters.length) sheet();
  if (cover) { const c0 = addFoc({ kind: 'img', w: cvW, h: cvH, x: 0, src: cover, radius, big: true }); edges(c0.x - c0.w / 2, c0.x + c0.w / 2); gap(Gi); }
  // MAGAZIN-FEJEZETEK (detail.chapters / chaptersAfter: { layout, head, text, media }): szám, nagy címsor, rövid szöveg és
  // a képek a rácson, fejezetenként más elrendezésben:
  //  'L' szöveg balra (4 hasáb), kép jobbra (7)    'R' kép balra (7), szöveg jobbra (4)
  //  'W' széles kép, alatta balra a cím, jobbra a szöveg    'S' szöveg balra fent, kép jobbra, alatta balra a második kép
  //  'T' csak szöveg: balra a cím, jobbra a szöveg
  // telefonon egymás alatt, középen
  const CG = Math.max(110, vh * 0.2), nTot = chapters.length + chaptersAfter.length;
  const chapterD = (c, idx) => {
    const L = c.layout || 'L', media = c.media || [], top = y, g1 = 14 * f, g2 = 26 * f, nH0 = nsz * 1.8 + g1;
    const head = (cs, n) => {                                   // szám + cím egy hasáb-tartományban
      const w = spanW(n), x = at(cs, n), N = numOf(idx, nTot, w), Hd = headOf(tr(c.head), w);
      N.x = Hd.x = x;
      return { h: N.h + g1 + Hd.h, place: t0 => { N.yc = t0 + N.h / 2; Hd.yc = t0 + N.h + g1 + Hd.h / 2; items.push(N, Hd); } };
    };
    const body = (cs, n) => {
      if (!c.text) return { h: 0, place: () => {} };
      const B = txtOf({ text: c.text }, spanW(n), 'left'); B.x = at(cs, n);
      return { h: B.h, place: t0 => { B.yc = t0 + B.h / 2; items.push(B); } };
    };
    const stack = (cs, n) => {                                  // szám + cím + szöveg egymás alatt
      const hd = head(cs, n), bd = body(cs, n);
      return { h: hd.h + (bd.h ? g2 + bd.h : 0), place: t0 => { hd.place(t0); bd.place(t0 + hd.h + g2); } };
    };
    const img = (g, n, side) => {                               // side: −1 bal szélhez, +1 jobb szélhez, 0 középre
      const im = imgOf(g, spanW(n));
      im.x = side < 0 ? -GW / 2 + im.w / 2 : side > 0 ? GW / 2 - im.w / 2 : 0;
      if (side) im.slide = 1;                                   // alulról úszik fel
      return im;
    };
    let H = 0;
    if ((L === 'L' || L === 'R') && media[0]) {
      const tb = stack(L === 'L' ? 0 : 8, 4), im = img(media[0], 7, L === 'L' ? 1 : -1);
      H = Math.max(im.h, tb.h); im.yc = top + im.h / 2; items.push(im); tb.place(top);
    } else if (L === 'W' && media[0]) {
      const im = img(media[0], 12, 0), hd = head(0, 6), bd = body(7, 5), t1 = top + im.h + 48 * f;
      im.yc = top + im.h / 2; items.push(im); hd.place(t1); bd.place(t1 + nH0);   // a szöveg a címsor tetejéhez igazítva
      H = im.h + 48 * f + Math.max(hd.h, nH0 + bd.h);
    } else if (L === 'S' && media[0]) {
      const tb = stack(0, 5), a = img(media[0], 6, 1);
      a.yc = top + a.h / 2; items.push(a); tb.place(top);
      H = Math.max(a.h, tb.h);
      if (media[1]) {
        const b = img(media[1], 6, -1), y2 = top + Math.max(tb.h + 56 * f, a.h * 0.62);
        b.yc = y2 + b.h / 2; items.push(b); H = Math.max(H, y2 + b.h - top);
      }
    } else {                                                    // 'T' (vagy kép nélkül): balra a cím, jobbra a szöveg
      const hd = head(0, 6), bd = body(7, 5);
      hd.place(top); bd.place(top + nH0);                       // a szöveg a címsor tetejéhez igazítva
      H = Math.max(hd.h, nH0 + bd.h);
      media.forEach(g => { const im = img(g, 12, 0); im.yc = top + H + 48 * f + im.h / 2; items.push(im); H += 48 * f + im.h; });
    }
    y = top + H; prevText = false;
  };
  const chapterM = (c, idx) => {                                // telefonon: egymás alatt, középen
    const w = vw - 72, N = numOf(idx, nTot, w, true), Hd = headOf(tr(c.head), w, true);
    add(N, N.h); gap(10); add(Hd, Hd.h);
    if (c.text) { gap(18); const B = txtOf({ text: c.text }, w); add(B, B.h); }
    prevText = true;
    (c.media || []).forEach(g => { gap(prevText ? Gt : Gi); big(g); });
  };
  const chapter = (c, idx) => (mob ? chapterM : chapterD)(c, idx);
  // nagy kép (detail.full / detail.after): a borító szélességében; aspect esetén a saját arányában (a borító arányára vágva
  // a széléhez közeli szöveg levágódna, pl. a Kurwa catalog képén); { src, video, loop }: videó (pl. GIF-ből), loop: ismétlődik
  const big = g => {
    // szöveg-blokk a képek között ({ text: { hu, en } }): a leíráshoz hasonlóan, széthúzva úszik be, és összeáll
    if (g && g.text) {
      measure.font = `400 ${ds}px ${FONT}`;
      const ls = wrapP(tr(g.text), dW), h = Math.max(1, ls.length) * dl + ds * 0.6;
      // (a szöveg nem ereszkedik rá a képre: Patrik „nem kéne a képre rámenjen”; utána jön)
      const fx = g.fx && g.fx !== 'spread' ? g.fx : null;
      if (!prevText) y += Gt - lastGap;                                            // az előző kép után is Gt a köz
      if (!mob && (g.align === 'left' || g.align === 'right')) {                  // oldalra igazítva (Patrik: „a szöveg ne mindig középen legyen”)
        // a fölötte lévő kép bal / jobb széléhez igazítva (balra zárt szöveg a kép bal szélétől, jobbra zárt a jobb széléig),
        // nagyjából a kép szélességének 60%-án
        const sd = g.align === 'left' ? -1 : 1, T = txtOf(g, Math.max(dW, Math.min(CWd * 0.42, (edR - edL) * 0.62)), g.align);
        T.x = sd < 0 ? edL + T.w / 2 : edR - T.w / 2; T.slide = sd; T.fx = fx;
        add(T, T.h); prevText = true; return;
      }
      add({ kind: 'desc', w: sW, dW, h, x: 0, lines: ls, ds, dl, spread: true, fx }, h);
      prevText = true;
      return;
    }
    // a borító szélességében, a saját arányában; size 'left' / 'right' (a config-ban kérhető): kisebb (62%), a borító bal /
    // jobb széléhez igazítva (Patrik a változatos méreteket végül nem kérte); telefonon mind a megszokott
    const a = g && g.aspect, sz = !mob && g && g.size;
    let w = cvW, h = a ? cvW / a : cvH, x = 0;
    if (h > capH) { h = capH; w = a ? h * a : cvW * h / cvH; }
    if (sz === 'left' || sz === 'right') { w *= 0.62; h *= 0.62; x = (sz === 'right' ? 1 : -1) * (cvW - w) / 2; }
    const bi = { kind: 'img', w, h, x, src: srcOf(g), video: g && g.video, loop: !!(g && g.loop), radius, big: true, side: g && g.side,
      cmp: g && g.compare, cmpL: g && g.labels };                                                      // összehasonlító kép (előtte / utána; lásd CMP_HEAD)
    if (!sz) addFoc(bi); else add(bi, h);
    if (g && g.round) bi.radius = bi.w * g.round;                                // telefonképernyő: a sarokív a szélesség arányában
    edges(bi.x - bi.w / 2, bi.x + bi.w / 2);
    prevText = false;
  };
  // VÍZSZINTES KÉPSOR ({ strip: [kép, …] }): a sor közepe a képernyő közepére ér, ott a lap megáll (rögzítés), és a görgetés
  // vízszintesen viszi a képeket jobbról balra; a test bal / jobb szélénél a pálya felénk hajlik (mint fent és lent), így a
  // képek a széleken kiszélesedve, „szétnyílva” jönnek be és mennek ki. Az első kép a nagy képek bal széléhez igazodik, a
  // végén az utolsó a jobb széléhez; utána a lap megy tovább. A képek egyforma magasak, a saját arányukban.
  // Telefonképernyők egy sorban, egymást bevárva (gépen; Patrik: „az app jöjjön úgy, hogy bal, közép, jobb”, majd „itt a képek
  // bevárhatják egymást”): az első (bal) a megszokott fókusz-láncban érkezik, és a sor helyén a lap megáll (rögzítés, 'phones');
  // a görgetés ott egymás után hozza fel alulról a következőket a saját helyükre (közép, majd jobb), mindegyik a fókusz-görbe
  // szerint nő; a rögzítés végén a lap megy tovább, és a sor együtt távozik (a helyén kicsinyedve). Telefonon egyenként, középen.
  // kipróbáló mező (Patrik: „tegyünk egy mezőt, ahol ki lehet próbálni”; a pangram után): nagy, középre zárt sor(ok) a Kurwa
  // betűivel, fölötte kis felirat, alatta hajszálvonal; legfeljebb 3 sor (hosszabb szövegnél kisebb betű)
  const testerItem = g => {
    const TS = mob ? 30 : Math.max(40, 80 * f), LS = mob ? 11 : Math.max(11, 13 * f), TW = mob ? vw - 72 : Math.min(cvW, vw - 200);
    const h = LS * 2.6 + TS * 1.12 * 3 + TS * 0.35;
    add({ kind: 'tester', w: TW, h, x: 0, ts: TS, ls: LS, text: tr(g.text) || 'Kurwa' }, h);
    prevText = false;
  };
  const phoneRow = gs => {
    const asp = gs.map(q => (q && q.aspect) || 0.46), gp = Math.max(28, 36 * f);
    let h = capH;
    const tot = () => asp.reduce((a2, b2) => a2 + b2 * h, 0) + gp * (gs.length - 1);
    if (tot() > Wfc * 0.92) h *= Wfc * 0.92 / tot();
    const T = tot(), pr = pins.length;
    let x = -T / 2;
    const cards = gs.map((g, j) => {
      const w = asp[j] * h, c = { kind: 'img', w, h, x: x + w / 2, src: srcOf(g), video: g && g.video, loop: !!(g && g.loop),
        radius: g && g.round ? w * g.round : radius, big: true, prow: pr, pj: j, pn: gs.length };
      x += w + gp;
      return c;
    });
    addFoc(cards[0]);
    cards.slice(1).forEach(c => { focOf(c); c.yc = cards[0].yc; items.push(c); focL.push(c); });
    y = cards[0].yc + h / 2;
    pins.push({ at: cards[0].yc, len: reduced || gs.length < 2 ? 0 : vh * 1.0, kind: 'phones' });
    prevText = false;
  };
  const strip = gs => {
    const asp = gs.map(q => (q && q.aspect) || cvW / cvH);
    const hS = mob ? Math.min(vh * 0.4, (vw - 72) / Math.max(...asp)) : Math.min(capH, vh * 0.56);
    const gS = mob ? 14 : Math.max(24, 40 * f), left = mob ? -(vw - 72) / 2 : -cvW / 2;
    if (prevText) y += Gi - lastGap;
    const yc = y + hS / 2, pi = pins.length;
    let x = left;
    gs.forEach((g, j) => {
      const w = hS * asp[j];
      items.push({ kind: 'img', w, h: hS, x: 0, tx: x + w / 2, strip: pi, yc, src: srcOf(g), video: g && g.video, loop: !!(g && g.loop), radius, big: true });
      x += w + gS;
    });
    pins.push({ at: yc, len: Math.max(0, x - gS + left), kind: 'strip' });          // az utolsó kép jobb széle a nagy képek jobb széléig
    y += hS; edges(left, -left); prevText = false;
  };
  // BELEMERÜLÉS ({ src, aspect, immerse: true }): a kép középre érve megnő, és kitölti a pill-testet (a szélén a hullám sávja
  // szabadon marad); ott a lap egy kicsit megáll (rögzítés), közben a kép lassan közelebb jön, majd visszakicsinyedik, és a
  // lap megy tovább. A többi tartalom ilyenkor elhalványul. Gépen kitölti a keretet (ha a kép aránya nem tér el nagyon,
  // különben teljes magasságban áll), telefonon a teljes szélességben, a saját arányában.
  // A kitöltés módja a kép és a keret arányából: 'cover' (kitölti, a széleiből kicsit levág), 'contain' (teljes magasságban /
  // szélességben, vágás nélkül), 'pan' (kitölti, és mivel erősen ki van vágva — pl. telefonon a fekvő kép —, a rögzítés alatt
  // a görgetéssel végigúszik rajta: pásztázás; ehhez hosszabb a rögzítés)
  const immerse = g => {
    const a = (g && g.aspect) || cvW / cvH;
    let w = mob ? vw - 72 : cvW, h = w / a;
    if (h > capH) { h = capH; w = h * a; }
    if (prevText) y += Gi - lastGap;
    const pad = mob ? 16 : 46, fa = (vw - 2 * (10 + pad)) / (vh - 2 * (10 + pad)), fr = Math.min(a / fa, fa / a);
    const mode = g.fit === 'contain' ? 'contain' : fr >= (g.fit === 'cover' ? 0.5 : 0.64) ? 'cover' : 'pan';
    const it = { kind: 'img', w, h, x: 0, src: srcOf(g), radius, big: true, imm: true, nat: a, mode, pad, pin: pins.length };
    add(it, h);
    pins.push({ at: it.yc, len: reduced ? 0 : vh * (mode === 'pan' ? 1.1 : mob ? 0.45 : 0.7), kind: 'imm' });   // mozgáscsökkentésnél nem nő meg, nem is tart ki
    edges(-w / 2, w / 2); prevText = false;
  };
  // NÉVSZALAG ({ marquee: true } → a galéria fajtanevei, vagy { marquee: ['…', …] }): nagy, nagybetűs Nohemi Bold szalag a
  // képek között, felváltva telt és körvonalas nevekkel; a görgetéssel (és lassan magától is) balra úszik, és a test két
  // szélén felénk hajlik, mint a vízszintes képsor; körbe fut (végtelen)
  const marquee = names => {
    if (!names.length) return;
    const ms = mob ? Math.max(40, vw * 0.12) : Math.min(Math.max(72, 150 * f), vh * 0.16), mh = ms * 1.3;
    measure.font = `700 ${ms}px ${FONT}`;
    const gM = ms * 0.5, dot = ms * 0.065, base = [];
    let L = 0;
    names.forEach((n, j) => {
      const t = String(n).toLocaleUpperCase('hu'), tw = measure.measureText(t).width, w = tw + 2 * gM + 2 * dot;
      base.push({ t, tw, w, outline: j % 2 === 1 });
      L += w;
    });
    let reps = 1;                                                                   // ha rövid, ismételjük (ne legyen rés a szalagban)
    while (L * reps < 2 * Lx + Math.max(...base.map(b => b.w)) + 40) reps++;
    if (prevText) y += Gi - lastGap;
    const yc = y + mh / 2;
    let x = 0;
    for (let r = 0; r < reps; r++) base.forEach(b => {
      items.push({ kind: 'mq', text: b.t, tw: b.tw, size: ms, w: b.w, h: mh, x: 0, tx: x + b.w / 2, loopL: L * reps, outline: b.outline, dot, gM, yc });
      x += b.w;
    });
    y += mh; prevText = false;
  };
  // VÁLTOZATOS ELRENDEZÉS (Patrik: kép mellett szöveg, lépcsőzetes képek, oldalról beúszva; „a szöveg ne mindig középen
  // legyen”): a szélesebb sáv (CWd) két oldalára igazítva; kép 56%, szöveg-oszlop 38%, köztük 6%
  const row = r => {
    const [A, B] = r;
    const L = A && A.text ? txtOf(A, colT, 'left') : imgOf(A, sideW), R = B && B.text ? txtOf(B, colT, 'left') : imgOf(B, sideW);
    L.x = -CWd / 2 + L.w / 2; R.x = CWd / 2 - R.w / 2; L.slide = -1; R.slide = 1;
    if (prevText) y += Gi - lastGap;
    const H = Math.max(L.h, R.h);
    L.yc = R.yc = y + H / 2; items.push(L, R); y += H;
    edges(-CWd / 2, CWd / 2);
    prevText = false;
  };
  // lépcsőzetes képpár (Patrik rajza): az első jobbra, a második alatta balra, középen átfedve
  const stagger = gs => {
    const A = imgOf(gs[0], sideW), B = imgOf(gs[1], sideW), gs2 = Gr * 0.6;
    A.x = CWd / 2 - A.w / 2; B.x = -CWd / 2 + B.w / 2; A.slide = 1; B.slide = -1;
    if (prevText) y += Gi - lastGap;
    A.yc = y + A.h / 2; B.yc = y + A.h + gs2 + B.h / 2;
    items.push(A, B); y += A.h + gs2 + B.h;
    edges(-CWd / 2, CWd / 2);
    prevText = false;
  };
  // két kép egymás mellett (pair: true a elsőn): közös magasság, együtt a borító szélességében, a saját arányukban
  const pair = (g1, g2) => {
    const a1 = (g1 && g1.aspect) || cvW / cvH, a2 = (g2 && g2.aspect) || cvW / cvH, gp = 20 * f;
    let h = (cvW - gp) / (a1 + a2);
    if (h > capH) h = capH;
    const w1 = h * a1, w2 = h * a2, tot = w1 + gp + w2;
    const mk = (g, w, x) => ({ kind: 'img', w, h, x, src: srcOf(g), video: g && g.video, loop: !!(g && g.loop), radius, big: true });
    const i1 = mk(g1, w1, -tot / 2 + w1 / 2), i2 = mk(g2, w2, tot / 2 - w2 / 2);
    add(i1, h); i2.yc = i1.yc; items.push(i2);
    edges(-tot / 2, tot / 2);
    prevText = false;
  };
  if (chapters.length) {
    y += (mob ? Gt : CG) - lastGap;                             // a borító után
    chapters.forEach((c, i) => { chapter(c, i + 1); gap(i < chapters.length - 1 ? (mob ? G : CG) : Math.max(48, vh * 0.07)); });
  }
  for (let i = 0; i < (chapters.length ? 0 : full.length); i++) {
    const g = full[i], g2 = full[i + 1];
    if (!mob && g && g.pair && g2 && !g2.text) { pair(g, g2); i++; }
    else if (g && g.tester) testerItem(g.tester);
    else if (g && g.strip) { if (STRIP_FLOW) g.strip.forEach((q, j) => { if (j) gap(Gi); big(q); }); else strip(g.strip); }
    else if (g && g.immerse && !g.video) immerse(g);
    else if (g && g.marquee) marquee(Array.isArray(g.marquee) ? g.marquee : gallery.filter(q => q && q.name).map(q => q.name));
    else if (g && (g.row || g.stagger)) {
      if (!mob) { if (g.row) row(g.row); else stagger(g.stagger); }
      else (g.row || g.stagger).forEach((q, j) => { if (j) gap(prevText ? Gt : Gi); big(q); });   // telefonon egymás alatt, középen
    } else big(g);
    gap(prevText ? Gt : Gi);
  }
  // a fajta neve a kép alatt, balra igazítva (Patrik: a név a projekt lényege, mindig látsszon; kicsi, 70%-os fehér, a kép
  // fölé vitt kurzorra kivilágosodik); a képpel együtt gördül és hajlik
  // telefonképernyős galéria (minden elemének van sarokíve, pl. a Kurwa app-képernyői): nem egy sorban, hanem egyenként,
  // a nagy képek közé fűzve, középen, enyhe S-ívben (Patrik második rajza: „a mobilos projektek mehetnek úgy, mint a második
  // rajzon”); PHONE_FLOW = false: a régi sor
  const phoneFlow = PHONE_FLOW && gallery.length && gallery.every(g => g && g.round);
  if (phoneFlow) { if (!mob) phoneRow(gallery); else gallery.forEach((g, j) => { if (j) gap(Gi); big(g); }); }
  const gal = phoneFlow ? [] : gallery;
  const named = gal.some(g => g && g.name);
  // a fajta neve (Figma: Desktop – 24): kisbetűvel, Nohemi Light (a Figmában ExtraLight, az nincs meg), 20 px, ~40 px-re a
  // kép alatt; a felirat-lap a betű körül ráhagyással (nPad), hogy a felragyogás fényudvara ne vágódjon le
  const ns = mob ? 15 : Math.max(13, 20 * f), nPad = ns * 0.7, nH = ns * 1.6 + 2 * nPad;
  const nTop = (mob ? 18 : 40 * f) + ns * 0.7 - (nPad + ns * 1.15);                      // a lap teteje a kép alja alatt
  const nSpan = nTop + nH - nPad;                                                       // ennyi hely kell a kép alatt a névnek
  // a sor képei alulról kicsit szélesebb közzel jönnek fel, és középre érve beállnak egymás mellé (Patrik); a többlet
  // köz legfeljebb 64 px (Figma-méretben), de csak annyi, hogy a szélső kép ne lógjon ki a testből
  const spreadK = Math.max(0, Math.min(64 * f, vw / 2 - 24 - (cols * cw + (cols - 1) * gx) / 2)) / (cw + gx);
  // sorokra bontás: egy sorban legfeljebb egy videó (Patrik: „úgy kéne felosztani, hogy mindig csak az egyik videós a
  // sorban”); a sorrend megmarad, a sorban második videó a következő sor elejére csúszik
  const galRows = (() => {
    const out = [], wait = [], isV = g => !!(g && g.video);
    let row = [];
    const push = g => { row.push(g); if (row.length === cols) { out.push(row); row = []; } };
    gal.forEach(g => {
      if (isV(g) && row.some(isV)) { wait.push(g); return; }
      push(g);
      if (!row.length && wait.length) push(wait.shift());
    });
    while (wait.length) { if (row.some(isV)) { out.push(row); row = []; } push(wait.shift()); }
    if (row.length) out.push(row);
    return out;
  })();
  const rows = galRows.length;
  // saját képarány (aspect = szélesség / magasság, pl. telefonképernyő-videó): a sor a tényleges szélességekből áll össze,
  // a megszokott közzel (Patrik: a Kurwa képernyői között túl nagy volt a köz, nem úgy, mint az Oldalra fújva képeinél);
  // az ilyen sor kicsit magasabb (Patrik: „kicsit lehetnének nagyobbak”); round: a sarokív a szélesség arányában (a telefon
  // lekerekített sarka, az MP4 sarka fekete)
  const rowAsp = r => { const g = galRows[r].find(q => q && q.aspect); return g ? g.aspect : 0; };
  const rowCh = r => { const a = rowAsp(r); return a ? (mob ? Math.min(vh * 0.7, (vw - 72) / a) : Math.min(ch * 1.2, vh * 0.78)) : ch; };
  const rowTop = [];
  for (let r = 0, yy = y; r < rows; r++) { rowTop.push(yy); yy += rowCh(r) + (named ? nSpan : 0) + GrG; }
  const edgeW = cover ? cvW : Math.min(vw - 120, 1131 * f);   // a fenti kép szélessége: innen nyílik be a keskeny sor
  galRows.forEach((row, r) => row.forEach((g, col) => {
    const inRow = row.length;
    const chR = rowCh(r), wOf = q => (q && q.aspect ? Math.min(mob ? vw - 72 : cw * 1.3, chR * q.aspect) : cw);
    const ws = row.map(wOf);
    const total = ws.reduce((a, b) => a + b, 0) + (inRow - 1) * gx;
    edges(-total / 2, total / 2);                                                  // az utolsó sor széle (a galéria utáni szövegnek)
    const x = -total / 2 + ws.slice(0, col).reduce((a, b) => a + b, 0) + col * gx + ws[col] / 2, yc = rowTop[r] + chR / 2;
    const asp = g && g.aspect, iw = ws[col];
    // a keskeny sor a fenti kép széléről nyílik befelé (Patrik): a szélső elemek a borító széléig vannak széthúzva
    // (a középső elem x-e kerekítés miatt nem pontosan 0: ott nincs széthúzás, különben osztáskor óriási érték jött ki,
    // és rácsúszott a szomszédjára; Patrik képernyőképe)
    const sx = asp && !mob ? (Math.abs(x) > iw * 0.25 ? Math.max(0, (edgeW / 2 - iw / 2) / Math.abs(x) - 1) : 0) : spreadK;
    const img = { kind: 'img', w: iw, h: chR, x, sx, src: srcOf(g), video: g && g.video, loop: !!(g && g.loop), radius: asp && g.round ? iw * g.round : radius, yc, col, ncol: inRow,
      delay: mob ? 0 : (g && g.delay) || 0, gal: true, name: g && g.name ? g.name.toLocaleLowerCase('hu') : '' };
    items.push(img);
    if (img.name) {
      const w = iw + 2 * nPad;                     // a kép szélességében (a Light betű mérete a betöltése előtt nem mérhető pontosan)
      // telefonon középre: a kép bal szélénél az üvegtest lencséje torzítaná az első betűt
      items.push({ kind: 'label', text: img.name, size: ns, pad: nPad, w, h: nH, x: mob ? x : x - iw / 2 - nPad + w / 2, center: mob, of: img,
        yc: yc + chR / 2 + nTop + nH / 2 });
    }
  }));
  if (rows) y = rowTop[rows - 1] + rowCh(rows - 1) + (named ? nSpan : 0);
  if (rows || phoneFlow) prevText = false;                                                       // a galéria után már kép jön
  if (chaptersAfter.length) chaptersAfter.forEach((c, i) => { gap(mob ? G : CG * 0.8); chapter(c, chapters.length + i + 1); });
  else after.forEach(g => { gap(prevText ? Gt : Gi); big(g); });                                 // képek a galéria után (detail.after)
  const lastBottom = y;
  // KIVEZETÉS (Patrik, Figma: Desktop – 18): a galéria után továbbgörgetve „elhagyjuk a pillt”: az üvegtest felfelé
  // kigördül a képből (sExit-től a görgetéssel együtt megy), alatta a nagy szöveg jön fel szavanként széthúzva, és
  // görgetésre összeáll (mint a leírás); a lap végén a padló a képernyő aljára kerül, a többi projekt pillje a szöveg
  // előtt hullik le (az üvegük megtöri a szöveget), és utánuk jelenik meg a GET IN TOUCH gomb (DOM, project.js).
  const sExit = lastBottom - vh * 0.1;
  const oLines = ['HAVE A GREAT IDEA?', 'LET’S DESIGN IT!'];
  measure.font = `700 100px ${FONT}`;
  const maxW100 = Math.max(...oLines.map(l => measure.measureText(l).width));
  const ofs = Math.min(128 * vw / 1440, vh * 0.17, (vw * (mob ? 0.9 : 0.92)) / maxW100 * 100);   // Figma: Nohemi Bold 128 / 1,15
  const olh = ofs * 1.15, oth = oLines.length * olh;
  const pMax = Math.max(0, sExit + vh + oth / 2);                               // a lap vége (lap-pixelben)
  // a lap végén a szöveg a közép fölött áll; telefonon feljebb, közvetlenül a sarok-gombok alatt (~98 px-től), hogy a
  // lehullott pilleknek maradjon hely a gomb alatt (Patrik: „a pillek eshetnek lejjebb, ne lógjon bele a GET IN TOUCH-ba”,
  // majd: „legyenek kicsit nagyobbak … de legyen hely nekik leesni”: ezért telefonon a gomb is közelebb van a szöveghez)
  const ycText = mob ? Math.min(pMax - vh * 0.14, pMax - vh / 2 + 98 + oth / 2) : pMax - vh * 0.14;
  measure.font = `700 ${ofs}px ${FONT}`;
  const osp = measure.measureText(' ').width;
  oLines.forEach((line, li) => {
    const ws = line.split(' '), wd = ws.map(w => measure.measureText(w).width);
    let x = -(wd.reduce((a, b) => a + b, 0) + osp * (ws.length - 1)) / 2;
    ws.forEach((w, j) => {
      items.push({ kind: 'word', flat: true, text: w, size: ofs, w: wd[j] + ofs * 0.3, h: olh * 1.1, x: x + wd[j] / 2, line: li,
        yc: ycText + (li - (oLines.length - 1) / 2) * olh });
      x += wd[j] + osp;
    });
  });
  const fb = mob ? 1 : Math.min(vw / 1440, vh / 1024);
  const outro = { sExit, ycText, th: oth, btnYc: ycText + oth / 2 + ((mob ? 14 : 21) + 30) * fb, btnW: 210 * fb, btnH: 60 * fb, btnFs: 20 * fb };
  const floor = pMax + vh - 6;                                                  // a lap végén a padló a képernyő legalján (Patrik: ne lebegjenek)
  // telefonon nagyobbak (legfeljebb a képernyő ~48%-a; a tényleges méretet a heap.js a gomb alatti helyhez szabja): a
  // harmadánál kisebb pillen a felirat ~10, a kategória ~5 px lett, és pixelesnek hatott (Patrik: „telefonon nagyon
  // pixeles a lent lévő pillek”, majd: „legyenek kicsit nagyobbak telefonon”)
  const pillW = Math.min(PW / k, mob ? vw / 2.1 : 900 / 3.3);
  // Lap-térkép: a görgetés (s) → a lap helye (p). A rögzítéseknél a lap megáll, a görgetés ott mást mozgat; az átmenet lágy
  // (pZ hosszon a lap lelassul, közben a rögzített mozgás felgyorsul, és fordítva), nem törik meg a mozgás.
  focPaths();
  const pZ = vh * 0.22;
  let acc = 0;
  pins.forEach(pn => { pn.sAt = pn.at + acc; acc += pn.len; });
  const R = t => t <= 0 ? 0 : t >= pZ ? t - pZ / 2 : pZ * (Math.pow(t / pZ, 3) - Math.pow(t / pZ, 4) / 2);
  const pinH = (pn, s) => R(s - pn.sAt + pZ / 2) - R(s - pn.sAt - pn.len + pZ / 2);     // a rögzítésben megtett út (0 … len)
  const pageOf = s => { let p = s; for (const pn of pins) p -= pinH(pn, s); return p; };
  return { vw, vh, k, mob, f, A, Rc, Ax, Rx, Lx, items, pins, pZ, pinH, pageOf, sMax: pMax + acc, pMax, outro,
    heap: { floor, width: vw, k, vh, vw, mob, pillW, ceil: outro.btnYc + vh / 2 + outro.btnH / 2 } };   // ceil: a gomb alja (oldal-pixel, a lap tetejétől)
}

/* ---------- Rajzolók ---------- */
function rrPath(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}
function drawTitle(g, it, q) {
  const W = it.w * q, H = it.h * q, t = it.t;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const ts = t.size * q, cs = t.csize * q, gap = t.gap * q;
  g.font = `500 ${ts}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = (-0.02 * ts) + 'px';
  const tc = g.measureText('H').actualBoundingBoxAscent || ts * 0.7, cc = cs * 0.7;
  const y = H / 2 - (tc + gap + cc) / 2;
  g.fillStyle = '#f2f2f2'; g.fillText(it.name, W / 2, y + tc);
  g.font = `400 ${cs}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = 'rgba(242,242,242,0.7)'; g.fillText((it.cat || '').toUpperCase(), W / 2, y + tc + gap + cc);
}
// nyitó adatlap: kis felirat, óriási cím, hajszálvonal, adatsor (3 hasábnyi oszlopokban)
function drawSheet(g, it, q) {
  const W = it.w * q, ls = (c, em) => { if ('letterSpacing' in g) g.letterSpacing = (em * c) + 'px'; };
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `400 ${it.es * q}px ${FONT}`; ls(it.es * q, 0.14);
  g.fillStyle = 'rgba(242,242,242,0.55)'; g.fillText((it.eyebrow || '').toLocaleUpperCase('hu'), 0, it.yE * q);
  g.font = `500 ${it.TS * q}px ${FONT}`; ls(it.TS * q, -0.03);
  g.fillStyle = '#f2f2f2'; g.fillText(it.name || '', -0.04 * it.TS * q, it.yT * q);
  g.fillStyle = 'rgba(242,242,242,0.26)'; g.fillRect(0, Math.round(it.yR * q), W, Math.max(1, Math.round(q * 0.75)));
  it.meta.forEach((m, i) => {
    const x = i * it.col * q;
    g.font = `400 ${it.lsz * q}px ${FONT}`; ls(it.lsz * q, 0.12);
    g.fillStyle = 'rgba(242,242,242,0.5)'; g.fillText((m.k || '').toLocaleUpperCase('hu'), x, it.yK * q);
    g.font = `400 ${it.vs * q}px ${FONT}`; ls(0, 0);
    g.fillStyle = 'rgba(242,242,242,0.92)'; g.fillText(m.v || '', x, it.yV * q);
  });
  ls(0, 0);
}
// fejezetszám: „01 ————————— 06” (telefonon csak a szám, középen)
function drawNum(g, it, q) {
  const W = it.w * q, H = it.h * q;
  g.textBaseline = 'middle'; g.font = `400 ${it.size * q}px ${FONT}`;
  if ('letterSpacing' in g) g.letterSpacing = (0.12 * it.size * q) + 'px';
  g.fillStyle = 'rgba(242,242,242,0.78)';
  if (it.center) { g.textAlign = 'center'; g.fillText(it.text, W / 2, H / 2); return; }
  g.textAlign = 'left'; g.fillText(it.text, 0, H / 2);
  const a = g.measureText(it.text).width + 16 * q;
  g.textAlign = 'right'; g.fillStyle = 'rgba(242,242,242,0.4)'; g.fillText(it.total, W, H / 2);
  const b = W - g.measureText(it.total).width - 16 * q;
  g.fillStyle = 'rgba(242,242,242,0.22)'; g.fillRect(a, Math.round(H / 2), Math.max(0, b - a), Math.max(1, Math.round(q * 0.75)));
}
function drawWord(g, it, q) {
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `700 ${it.size * q}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = '0px';
  const cap = g.measureText('H').actualBoundingBoxAscent || it.size * q * 0.7;
  g.fillStyle = '#ffffff'; g.fillText(it.text, it.w * q / 2, it.h * q / 2 + cap / 2);
}
// névszalag: egy név (telt vagy körvonalas), utána elválasztó pötty
function drawMq(g, it, q) {
  const H = it.h * q, sz = it.size * q;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `700 ${sz}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = '0px';
  const cap = g.measureText('H').actualBoundingBoxAscent || sz * 0.7, y = H / 2 + cap / 2, x = it.gM * q;
  if (it.outline) { g.lineWidth = Math.max(1.2, sz * 0.012); g.lineJoin = 'round'; g.strokeStyle = 'rgba(242,242,242,0.9)'; g.strokeText(it.text, x, y); }
  else { g.fillStyle = '#f2f2f2'; g.fillText(it.text, x, y); }
  g.fillStyle = 'rgba(242,242,242,0.55)';
  g.beginPath(); g.arc((2 * it.gM + it.tw + it.dot) * q, H / 2, it.dot * q, 0, Math.PI * 2); g.fill();
}
// KIPRÓBÁLÓ MEZŐ (Patrik: „tegyünk egy mezőt, ahol ki lehet próbálni … úgy tedd be, hogy ne lehessen lelopni”): a Kurwa
// betűi nem betűfájlból jönnek (azt bárki letölthetné), hanem egy előre kirajzolt betűkészlet-képből (type.webp, 160 px-es
// em), a méretek, az alávágás (GPOS kern) és a betűkötések (fi, ft, tt) a js/kurwatype.js-ben. A szöveget egy rejtett
// <input> fogadja (rákattintva / rákoppintva kap fókuszt), a vásznon a képből rakjuk össze; a hiányzó karakter Nohemiben.
let ktImg = null, ktWait = null;
const TST = { text: '', def: '', focus: false, caret: true, blinkT: 0, input: null, o: null, rect: null };
const KT_G = KURWA_TYPE.glyphs, KT_K = KURWA_TYPE.kern, KT_L = new Set(KURWA_TYPE.lig);
function ktRun(text, size) {                     // egy szövegdarab betűi (helyükkel) és szélessége, a megadott betűméretben
  const sc = size / KURWA_TYPE.em, ch = [...text], out = [];
  let x = 0, prev = null;
  for (let i = 0; i < ch.length; i++) {
    let key = ch[i];
    if (i + 1 < ch.length && KT_L.has(ch[i] + ch[i + 1]) && KT_G[ch[i] + ch[i + 1]]) { key = ch[i] + ch[i + 1]; i++; }
    const gl = KT_G[key];
    if (gl) {
      if (prev) x += (KT_K[prev + '\u0001' + key] || 0) * sc;
      out.push({ key, x, gl }); x += gl[6] * sc; prev = key;
    } else {                                     // nincs ilyen betű a Kurwában: Nohemiben
      measure.font = `500 ${size}px ${FONT}`;
      const w = measure.measureText(key).width;
      out.push({ key, x, fb: true, w }); x += w; prev = null;
    }
  }
  return { gs: out, w: x };
}
function ktLines(text, size, maxW) {              // szavanként tördelve (a túl hosszú szót betűnként)
  const lines = [], sp = ktRun(' ', size).w;
  let cur = '', cw = 0;
  for (const word of text.split(' ')) {
    const ww = ktRun(word, size).w;
    if (cur && cw + sp + ww > maxW) { lines.push(cur); cur = ''; cw = 0; }
    if (!cur && ww > maxW) {
      let part = '';
      for (const c of word) { if (part && ktRun(part + c, size).w > maxW) { lines.push(part); part = ''; } part += c; }
      cur = part; cw = ktRun(part, size).w; continue;
    }
    cur = cur ? cur + ' ' + word : word; cw = ktRun(cur, size).w;
  }
  lines.push(cur);
  return lines;
}
function drawTester(g, it, q) {
  const W = it.w * q, H = it.h * q, top = it.ls * 2.6, bot = it.h - it.ts * 0.35;
  // felirat fent, középen (Nohemi, kicsi, halvány); az alsó hajszálvonal kikerült (Patrik: „a csíkot vegyük le alulról”)
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `400 ${it.ls * q}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = (0.08 * it.ls * q) + 'px';
  g.fillStyle = `rgba(242,242,242,${TST.focus ? 0.8 : 0.55})`;
  g.fillText(tr({ hu: 'PRÓBÁLD KI · ÍRJ BELE', en: 'TRY IT · TYPE HERE' }), W / 2, it.ls * 1.2 * q);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  if (!ktImg || !ktImg.width) return;
  // fókuszban, üres mezőnél a mintaszöveg halványan, helyőrzőként látszik (az első leütés lecseréli), a kurzor az elején
  const ph = !TST.text, txt = ph ? TST.def : TST.text;
  g.globalAlpha = ph ? 0.3 : 1;
  // a betűméret: legfeljebb 3 sor férjen el (hosszabb szövegnél kisebb lesz)
  let size = it.ts, lines = ktLines(txt, size, it.w * 0.96);
  for (let n = 0; n < 12 && lines.length > 3; n++) { size *= 0.9; lines = ktLines(txt, size, it.w * 0.96); }
  const lh = size * 1.12, sc = size / KURWA_TYPE.em, cap = KURWA_TYPE.cap * sc;
  const y0 = top + ((bot - top) - lines.length * lh) / 2;
  let cx = W / 2, cy = 0;
  lines.forEach((l, li) => {
    const run = ktRun(l, size), x0 = (it.w - run.w) / 2, base = y0 + li * lh + lh / 2 + cap / 2;
    run.gs.forEach(gq => {
      if (gq.fb) {
        g.textAlign = 'left'; g.font = `500 ${size * q}px ${FONT}`; g.fillStyle = '#f2f2f2';
        g.fillText(gq.key, (x0 + gq.x) * q, base * q); return;
      }
      const [ax, ay, aw, ah, ox, oy] = gq.gl;
      if (aw > 0) g.drawImage(ktImg, ax, ay, aw, ah, (x0 + gq.x + ox * sc) * q, (base + oy * sc) * q, aw * sc * q, ah * sc * q);
    });
    if (ph && li === 0) { cx = x0 * q - size * 0.12 * q; cy = base * q; }
    else if (!ph && li === lines.length - 1) { cx = (x0 + run.w) * q; cy = base * q; }
  });
  g.globalAlpha = 1;
  if (TST.focus && TST.caret) {                   // villogó kurzor a szöveg végén (helyőrzőnél az elején)
    g.fillStyle = 'rgba(242,242,242,0.9)';
    g.fillRect(cx + size * 0.06 * q, cy - cap * 1.1 * q, Math.max(1.5, size * 0.045) * q, cap * 1.3 * q);
  }
}
function testerInput(o) {
  // a betűkészlet-kép (2048 × 1486) a háttérszálon dekódolva (preload.js ownBitmap): az első rajzolás így nem akad
  if (!ktImg && !ktWait) ktWait = ownBitmap('assets/projects/kurwa/type.webp').then(b => { ktImg = b; if (TST.o) TST.o.redraw(); }, () => { ktWait = null; });
  const el = document.createElement('input');
  el.type = 'text'; el.maxLength = 64; el.autocomplete = 'off'; el.spellcheck = false;
  el.setAttribute('autocapitalize', 'off'); el.setAttribute('autocorrect', 'off'); el.setAttribute('enterkeyhint', 'done');
  el.setAttribute('aria-label', tr({ hu: 'A Kurwa betűtípus kipróbálása', en: 'Try the Kurwa typeface' }));
  // láthatatlan, de fókuszálható (telefonon így jön fel a billentyűzet); 16 px, hogy iOS-en ne nagyítson rá
  el.style.cssText = 'position:fixed;left:50%;top:40%;width:2px;height:2px;opacity:0.01;font-size:16px;border:0;padding:0;' +
    'margin:0;background:transparent;color:transparent;caret-color:transparent;pointer-events:none;z-index:-1';
  el.value = '';
  const re = () => { TST.caret = true; TST.blinkT = 0; o.redraw(); };
  el.addEventListener('input', () => { TST.text = el.value; re(); });
  // rákattintva a mintaszöveget nem kell kitörölni (Patrik: „egyből törölje, ha elkezdünk írni”): amíg a mintaszöveg áll,
  // a mező üres, a minta halványan helyőrzőként látszik, és az első leütés lecseréli; a saját, beírt szöveg megmarad
  el.addEventListener('focus', () => {
    TST.focus = true;
    if (TST.text === TST.def) TST.text = el.value = '';
    re();
  });
  el.addEventListener('blur', () => {
    TST.focus = false;
    if (!TST.text.trim()) { TST.text = TST.def; el.value = ''; }   // üresen hagyva visszajön a mintaszöveg
    re();
  });
  // a billentyűk ne görgessék a lapot és ne zárják be a projektet: Esc / Enter csak kilép a mezőből
  el.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); el.blur(); }
  });
  document.body.appendChild(el);
  TST.input = el; TST.o = o;
}
// koppintás / kattintás a projekt-oldalon (project.js): ha a kipróbáló mezőre esett, fókuszba kerül
export function drumTap(x, y) {
  const r = TST.rect;
  if (r && TST.input && Math.abs(x - r.cx) <= r.w / 2 + 12 && Math.abs(y - r.cy) <= r.h / 2 + 12) {
    TST.input.focus({ preventScroll: true });
    const n = TST.input.value.length; try { TST.input.setSelectionRange(n, n); } catch (_) {}
    return true;
  }
  // bármelyik képre / videóra (borító, nagy képek, képsor, galéria, app-képernyők) kattintva / koppintva nagyban nyílik
  // (lightbox.js; Patrik: „az összes képet meg lehessen nézni nagyban, ne csak az Oldalra fújvás galériánál”; előtte csak
  // a galéria-kártyák); csak a betöltött, a pálya sík részén álló képre
  if (!DL) return false;
  for (const q of items) {
    const sc = q.scr;
    if (q.it.kind !== 'img' || !sc || !q.holder.visible || !q.loaded) continue;
    if (Math.abs(sc.cy - DL.vh / 2) > DL.A + sc.h * 0.25) continue;
    if (Math.abs(x - sc.cx) <= sc.w / 2 && Math.abs(y - sc.cy) <= sc.h / 2) {
      if (q.cm) { lbOpen(cmpShim(q, x, y)); return true; }
      lbOpen(q); return true;
    }
  }
  return false;
}
export const drumTesterRect = () => TST.rect;
// a fajta neve (Figma: Desktop – 24): kisbetűs Nohemi Light, fehér; a lap széle körül ráhagyás (it.pad). glow: ugyanez
// fényudvarral (a második, additív lap: a kép fölé vitt kurzorra finoman felragyog)
function drawLabel(g, it, q, p, glow) {
  const pad = (it.pad || 0) * q, sz = it.size * q;
  g.textAlign = it.center ? 'center' : 'left'; g.textBaseline = 'alphabetic';
  g.font = `300 ${sz}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = '0px';
  const x = it.center ? it.w * q / 2 : pad, y = pad + sz * 1.15;
  if (glow) {
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.shadowColor = 'rgba(255,255,255,0.85)';
    g.shadowBlur = sz * 0.55; g.fillText(it.text, x, y);
    g.shadowBlur = sz * 0.22; g.fillText(it.text, x, y);
    g.shadowBlur = 0;
  } else { g.fillStyle = '#fff'; g.fillText(it.text, x, y); }
}
// p = 0: minden sor szavai a teljes szélességben, sorkizártan széthúzva; p = 1: középre zárt bekezdés (dW széles).
// Az alsó sorok kicsit később állnak össze, így a bekezdés alulról felfelé „zárul”.
function drawDesc(g, it, q, p = 1) {
  const W = it.w * q, n = it.lines.length;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `400 ${it.ds * q}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = '0px';
  const sp = g.measureText(' ').width, pad = 2 * q;
  it.lines.forEach((l, i) => {
    const ws = l.split(' '), wd = ws.map(w => g.measureText(w).width);
    const sum = wd.reduce((a, b) => a + b, 0), tot = sum + sp * (ws.length - 1);
    const pl = ease(clamp(p * 1.35 - 0.35 * (n > 1 ? i / (n - 1) : 0), 0, 1));
    const gap = ws.length > 1 ? (W - 2 * pad - sum) / (ws.length - 1) : 0;
    g.fillStyle = `rgba(242,242,242,${0.75 + 0.25 * pl})`;
    let xa = (W - tot) / 2, xs = ws.length > 1 ? pad : xa;
    const y = (i * it.dl + it.ds * 1.05) * q;
    ws.forEach((w, j) => {
      g.fillText(w, lerp(xs, xa, pl), y);
      xa += wd[j] + sp; xs += wd[j] + gap;
    });
  });
}
// kép a Figma szerint: 20 px sarok, 95% (a belső perem-ragyogás kikerült, Patrik)
function imageDrawer(it, onLoad) {
  return (g, q) => {
    const W = it.imm ? g.canvas.width : it.w * q, H = it.imm ? g.canvas.height : it.h * q, r = it.imm ? 0 : it.radius * q;
    // a közös gyorsítótárból (preload.js), a háttérszálon dekódolt képből (ImageBitmap): a rajzolás így nem dekódol a fő
    // szálon (előtte a megnyitáskor minden kép egyszerre dekódolódott, és akadt). Ha már kész (előtöltve hoverre, vagy
    // újraépítéskor), azonnal rajzol, nincs üres kocka.
    const draw = im => {
      if (!im || !im.width) { bitmapOf(it.src).then(b => b && b.width && draw(b), () => {}); return; }   // (közben kiesett a gyorsítótárból)
      const sc = Math.max(W / im.width, H / im.height), iw = im.width * sc, ih = im.height * sc;
      g.save(); rrPath(g, 0, 0, W, H, r); g.clip(); g.globalAlpha = it.imm ? 1 : 0.95;
      g.drawImage(im, (W - iw) / 2, (H - ih) / 2, iw, ih);
      g.restore();
      // sötét-e a kép felső és alsó széle (a belső parallaxishoz: a sötét szélű kép nagyítás nélkül tolódhat, a szélén a
      // sötét sor ismétlődik; a világosnál ráhagyás kell, ami a széleket kicsit levágja)
      it.darkEdge = darkEdgeOf(im, W, H);
      onLoad();
    };
    const ready = readyBitmap(it.src);
    if (ready) draw(ready); else bitmapOf(it.src).then(draw, () => {});
  };
}
// A sötét szél vizsgálata egy kis, processzoros vásznon (ugyanazzal a kivágással, kicsinyítve): előtte a nagy vászonból
// olvastunk vissza (getImageData), ami a fő szálon azonnal kirajzoltatta (és dekódoltatta) a képet, képenként 10–50 ms.
let edgeCv = null;
function darkEdgeOf(im, W, H) {
  try {
    const w = 64, h = Math.max(8, Math.round(64 * H / W));
    const c = edgeCv || (edgeCv = document.createElement('canvas'));
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    const sc = Math.max(w / im.width, h / im.height), iw = im.width * sc, ih = im.height * sc;
    g.clearRect(0, 0, w, h); g.drawImage(im, (w - iw) / 2, (h - ih) / 2, iw, ih);
    const hh = Math.max(1, Math.round(h * 0.01)), x0 = Math.round(w * 0.1), ww = Math.max(1, Math.round(w * 0.8));
    let sum = 0, n = 0;
    for (const y0 of [0, h - hh]) {
      const d = g.getImageData(x0, y0, ww, hh).data;
      for (let i = 0; i < d.length; i += 4) { sum += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; n++; }
    }
    return n > 0 && sum / n < 0.12;
  } catch (_) { return false; }
}

/* ---------- Betöltés: helyőrző ---------- */
// Patrik: „ha nincsen betöltve még kép, akkor feljön a loading, és a belső border pulzál, míg tölt … ez csak vészesetre”:
// a kép helyén sötét lap a Figma belső ragyogásával (inset 0 0 35.9px −6px, 45% fehér; a téglalap elmosott „lyuka”
// tengelyenként szétválik, a normális eloszlás logisztikus közelítésével), ami lassan lélegzik, középen kis „loading...”
// felirattal. A felirat vászna közös (a betű betöltése után újrarajzolódik).
const phTxt = { cv: document.createElement('canvas'), tex: null };
function phText() {
  if (phTxt.tex) return phTxt.tex;
  phTxt.tex = texFromCanvas(phTxt.cv); textTex(phTxt.tex);
  phTxt.redraw = () => {
    const q = 3, fs = 15 * q, c = phTxt.cv, g = c.getContext('2d');
    c.width = 160 * q; c.height = 40 * q;
    g.clearRect(0, 0, c.width, c.height);
    g.font = `300 ${fs}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.fillText('loading...', c.width / 2, c.height / 2);
    phTxt.tex.needsUpdate = true;
  };
  phTxt.redraw();
  return phTxt.tex;
}
const phVS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const phFS = `uniform sampler2D uTxt; uniform vec2 uSize, uTxtS; uniform float uSig, uSp, uA, uPulse, uFlipY;
  uniform vec4 uClip; uniform float uClipR; varying vec2 vUv;
  float ncdf(float x) { return 1.0 / (1.0 + exp(-1.702 * x)); }
  void main() {
    vec2 uv = vec2(vUv.x, uFlipY > 0.5 ? 1.0 - vUv.y : vUv.y), p = uv * uSize;
    float dx = min(p.x, uSize.x - p.x), dy = min(p.y, uSize.y - p.y);
    float sg = uSig * mix(0.85, 1.2, uPulse);
    float gl = 0.45 * mix(0.5, 1.15, uPulse) * (1.0 - ncdf((dx + uSp) / sg) * ncdf((dy + uSp) / sg));
    vec2 tq = (uv - 0.5) * uSize / uTxtS + 0.5;
    float tA = 0.0;
    if (tq.x > 0.0 && tq.x < 1.0 && tq.y > 0.0 && tq.y < 1.0) tA = texture2D(uTxt, tq).a * mix(0.55, 0.85, uPulse);
    float w = max(gl, tA), base = 0.45;
    float al = w + base * (1.0 - w);
    gl_FragColor = vec4(vec3(w / max(al, 1e-3)), al * uA);
    vec2 cq = abs(gl_FragCoord.xy - uClip.xy) - uClip.zw + uClipR;
    float csd = length(max(cq, 0.0)) + min(max(cq.x, cq.y), 0.0) - uClipR;
    gl_FragColor.a *= clamp(0.5 - csd, 0.0, 1.0);
  }`;
function makePlaceholder(o) {
  const it = o.it, gs = it.w / 266;                // a Figma-kártyához mérve
  const mat = new THREE.ShaderMaterial({ vertexShader: phVS, fragmentShader: phFS, transparent: true, depthWrite: false,
    uniforms: { uTxt: { value: phText() }, uSize: { value: new THREE.Vector2(it.w, it.h) }, uTxtS: { value: new THREE.Vector2(160, 40).multiplyScalar(Math.max(0.75, Math.min(1.2, gs))) },
      uSig: { value: 18 * gs }, uSp: { value: 6 * gs }, uA: { value: 0 }, uPulse: { value: 0 }, uFlipY: { value: it.video ? 1 : 0 },
      uClip: clipU.uClip, uClipR: clipU.uClipR } });
  const m = onLayer(new THREE.Mesh(o.geo, mat), LAYER_BG); m.position.z = -0.001; m.renderOrder = 0; m.frustumCulled = false;
  o.holder.add(m);
  o.ph = { mesh: m, mat };
}
function dropPlaceholder(o) {
  if (!o.ph) return;
  o.holder.remove(o.ph.mesh); o.ph.mat.dispose(); o.ph = null;
}
// betöltött: ha már látszott a helyőrző, a kép lágyan tűnik elő (ldA), különben azonnal
function markLoaded(o) {
  if (o.loaded) return;
  o.loaded = true;
  o.ldA = o.phA > 0.01 && o.holder.visible ? 0 : 1;
}

/* ---------- Vágás a test körvonalára ---------- */
// A tartalom csak az üvegtesten belül látszik (Patrik: a test és a képernyő széle közti résben, a sarkokon kívül ne
// látsszon, mert elárulja, hogy nem a hengerből jön): a test aktuális körvonala (lekerekített téglalap, a pufferben
// pixelben) minden tartalom-anyag végén levágja a képpontot, 1 px-es lágy széllel.
const clipU = { uClip: { value: new THREE.Vector4(0, 0, 1e5, 1e5) }, uClipR: { value: 0 } };
// bias: a kép elmosása (frost) a textúra kisebb mip-szintjeiről; a képek saját programot kapnak (a cache-kulcs más)
function clipped(mat, bias, lod) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uClip = clipU.uClip; sh.uniforms.uClipR = clipU.uClipR;
    if (lod != null && !bias)                       // mip-eltolás (a mozgó szavak vásznán, lásd wordTex)
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
        THREE.ShaderChunk.map_fragment.replace('texture2D( map, vUv )', `texture2D( map, vUv, ${lod.toFixed(2)} )`));
    if (bias) {
      // frost: valódi, sima elmosás (16 minta spirálban, Gauss-súlyozva, kicsit kicsinyített mip-szintről); a csak
      // mip-szinttel elmosott kép kockás, „pixeles” lett (Patrik: „direkt ennyire pixeles a háttér?”). Videón is működik.
      sh.uniforms.uBias = bias.b; sh.uniforms.uBlur = bias.r;
      // folyékony hover (gépen; Patrik: „hullámos legyen inkább, mintha folyékony lenne”, majd: „nem ilyen kör alakú
      // hullámzást képzeltem el, hiszen ha húzzuk az egeret, nem kör alakban történik”): mintha az ujjunkat húznánk át a
      // folyadékon: a kép a kurzor útja mentén a mozgás irányába húzódik el, a kurzor mögött rövid, elhalványuló nyom marad
      // (uTr: a nyom pontjai, x / y a kép uv-jében, z / w az elhúzás iránya és mértéke; uTs: az erejük); a kép szélén (és
      // a lekerekített sarkokon) nincs elmozdulás
      sh.uniforms.uTr = bias.tr; sh.uniforms.uTs = bias.ts; sh.uniforms.uAsp = bias.asp; sh.uniforms.uFl = bias.fl;
      // belső parallaxis (uPx: x a nagyítás a kereten belül, y a tartalom függőleges eltolása uv-ben): a kép tartalma
      // lassabban mozog, mint a lekerekített kerete, mintha ablakon át látnánk; a keret formája (az alfa) marad
      sh.uniforms.uPx = bias.px;
      // belemerülés: a kép mérete és aránya menet közben változik, ezért a kivágást (uCrop: uv-skála, eltolás) és a
      // lekerekített sarkot (uRR: szélesség, magasság, sugár képpontban; x = 0: a textúra alfája) a shader adja
      sh.uniforms.uCrop = bias.cr; sh.uniforms.uRR = bias.rr;
      sh.fragmentShader = 'uniform float uBias, uAsp, uFl;\nuniform vec2 uBlur, uPx;\nuniform vec4 uTr[8], uCrop;\nuniform vec3 uRR;\nuniform float uTs[8];\n' + sh.fragmentShader.replace('#include <map_fragment>',
        THREE.ShaderChunk.map_fragment.replace('vec4 sampledDiffuseColor = texture2D( map, vUv );', `vec4 sampledDiffuseColor;
        vec2 uvW = (vUv - 0.5) * uCrop.xy / uPx.x + 0.5 + uCrop.zw + vec2(0.0, uFl > 0.5 ? -uPx.y : uPx.y); float shine = 0.0;
        if (uTs[0] + uTs[2] + uTs[5] > 0.0005) {
          vec2 disp = vec2(0.0);
          for (int i = 0; i < 8; i++) {
            vec2 pt = vec2(uTr[i].x, uFl > 0.5 ? 1.0 - uTr[i].y : uTr[i].y);
            vec2 dv = (vUv - pt) * vec2(uAsp, 1.0);
            float g = exp(-dot(dv, dv) / 0.0085) * uTs[i];
            disp += vec2(uTr[i].z, uFl > 0.5 ? -uTr[i].w : uTr[i].w) * g;
          }
          float edge = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x) * smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
          disp *= edge;
          uvW -= disp;
          shine = length(disp * vec2(uAsp, 1.0)) * 4.0;
        }
        if (uBlur.x < 1e-5) { sampledDiffuseColor = texture2D( map, uvW ); sampledDiffuseColor.a = texture2D( map, vUv ).a; }
        else {
          vec4 acc = vec4(0.0); float wsum = 0.0;
          for (int i = 0; i < 16; i++) {
            float fi = float(i) + 0.5, rr = sqrt(fi / 16.0), an = fi * 2.39996;
            vec2 o = vec2(cos(an), sin(an)) * rr;
            float w = exp(-2.0 * rr * rr);
            acc += texture2D( map, uvW + o * uBlur, uBias ) * w; wsum += w;
          }
          // a szín az elmosottból (csak az átlátszatlan minták), az alfa (a lekerekített sarok) az élesből: különben a
          // sarkok kitöltődtek (Patrik: „a kép széléről lekerült a lekerekítés”)
          float sa = texture2D( map, uvW ).a;
          sampledDiffuseColor = vec4(acc.rgb / max(acc.a, 1e-3), sa);
        }
        if (uRR.x > 0.0) {
          vec2 rq = abs((vUv - 0.5) * uRR.xy) - uRR.xy * 0.5 + uRR.z;
          float rd = length(max(rq, 0.0)) + min(max(rq.x, rq.y), 0.0) - uRR.z;
          sampledDiffuseColor.a = clamp(0.5 - rd, 0.0, 1.0) * 0.95;
        }
        sampledDiffuseColor.rgb *= 1.0 + shine;` + (bias.cm ? CMP_FRAG : '')));
      if (bias.cm) {                                 // összehasonlító kép (lásd CMP_FRAG): a második kép, a kaparás maszkja
        Object.assign(sh.uniforms, bias.cm);
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + CMP_HEAD);   // a map után (használja)
      }
    }
    sh.fragmentShader = 'uniform vec4 uClip;\nuniform float uClipR;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      vec2 cq = abs(gl_FragCoord.xy - uClip.xy) - uClip.zw + uClipR;
      float csd = length(max(cq, 0.0)) + min(max(cq.x, cq.y), 0.0) - uClipR;
      gl_FragColor.a *= clamp(0.5 - csd, 0.0, 1.0);`);
  };
  mat.customProgramCacheKey = () => bias ? (bias.cm ? 'drumClipC' : 'drumClipB') : lod != null ? 'drumClipL' + lod : 'drumClip';
  return mat;
}

/* ---------- Előtte / utána: összehasonlító kép ---------- */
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
const CMP_TN = 32;                                // a kaparás nyomának legfeljebb ennyi pontja van
const CMP_HEAD = `#define CMP_TN ${CMP_TN}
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
const CMP_FRAG = `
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
const cmpUniforms = (texB, w, h, R, texL) => ({ uMapB: { value: texB }, uLab: { value: texL || texB }, uLabR: { value: new THREE.Vector2(1, 0) }, uCm: { value: new THREE.Vector4(0, 0.5, 0.5, 0.5) },
  uCm2: { value: new THREE.Vector4(1, R * 0.28, 1, 1) }, uCm3: { value: new THREE.Vector4(0.5, 0.5, 0, R) }, uCm4: { value: new THREE.Vector4(R, R, 0, 0) }, uSz: { value: new THREE.Vector2(w, h) },
  uTp: { value: Array.from({ length: CMP_TN + 1 }, () => new THREE.Vector4()) }, uTn: { value: 0 },
  uTb: { value: new THREE.Vector4(0, 0, -1, -1) } });
// Kockánként (az összehasonlító kép): over / tx, ty: a kurzor a kép fölött (uv, y felfelé); near: a kép a képernyő közepén áll
let cmpHover = false;                             // a kurzor egy csúszka fölött van (a kurzor gyűrűje ilyenkor rejtve)
function cmpFrame(o, over, tx, ty, dt, near, curR) {
  const c = o.cm, it = o.it, U = o.bias.cm, mode = S.cmpMode === 1 ? 1 : 0;
  if (over && mode === 0) cmpHover = true;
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
    return;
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
}
// a kaparás nyoma tartalmazza-e a (keretben px-ben mért) pontot (a nagyításhoz)
function cmpInTrail(o, X, Y) {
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
function cmpLabels(it, q) {
  const fs = clamp(it.w * 0.0175, 10, 14), pad = clamp(it.w * 0.026, 12, 22), sh = Math.ceil(pad + fs * 1.7);
  const cv = document.createElement('canvas'); cv.width = Math.round(it.w * q); cv.height = Math.round(sh * q);
  const tex = textTex(texFromCanvas(cv)), L = it.cmpL;
  const draw = () => {
    const g = cv.getContext('2d');
    g.setTransform(q, 0, 0, q, 0, 0); g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, it.w, sh);
    const ls = fs * 0.12;
    g.font = `500 ${fs}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = ls + 'px';
    g.textBaseline = 'alphabetic'; g.globalCompositeOperation = 'lighter';
    const y = pad + fs * 0.72;                       // a nagybetűk teteje a sarokból pad-re
    g.fillStyle = '#f00'; g.textAlign = 'left'; g.fillText(tr(L[0] || '').toUpperCase(), pad, y);
    g.fillStyle = '#0f0'; g.textAlign = 'right'; g.fillText(tr(L[1] || '').toUpperCase(), it.w - pad + ls, y);   // (+ls: a betűköz a végén is ott van)
    g.globalCompositeOperation = 'source-over';
    tex.needsUpdate = true;
  };
  draw();
  if (document.fonts && document.fonts.load) document.fonts.load(`500 ${fs}px Nohemi`).then(draw, () => {});
  return { tex, sh };
}
// nagyítás (lightbox) az összehasonlító képről: az a kép nyílik meg, amelyik ott látszik, ahová kattintottak; gépen a
// csúszka a kurzort követi (a kattintás mindig a vonalán van), ezért ott az, amelyikből több látszik. A kártya a helyén
// marad (a nagyított kép egy „álpéldányból” nő ki, a kártya nem rejtőzik el).
function cmpShim(q, x, y) {
  const c = q.cm, sc = q.scr, tx = (x - sc.cx) / sc.w + 0.5, ty = 0.5 - (y - sc.cy) / sc.h;
  let a;
  if ((S.cmpMode | 0) === 1) a = cmpInTrail(q, tx * q.it.w, ty * q.it.h);
  else a = cursorHead().x > -9000 && !c.touch && matchMedia('(hover: hover)').matches ? c.d >= 0.5 : tx < c.d;
  const sh = Object.create(q);
  sh.it = Object.assign({}, q.it, { src: a ? q.it.src : q.it.cmp });
  sh.texs = [a ? q.texs[0] : q.bias.cm.uMapB.value];
  return sh;
}
// érintéses húzás az összehasonlító képen (project.js): drumCmpHit a lenyomáskor (rajta van-e), drumCmpDrag húzás közben,
// drumCmpDrag(null) elengedéskor (a csúszka ott marad, ahová húzták)
let cmpGrab = null;
const cmpAt = (x, y) => items.find(q => q.cm && q.scr && q.holder.visible && q.loaded &&
  Math.abs(x - q.scr.cx) <= q.scr.w / 2 && Math.abs(y - q.scr.cy) <= q.scr.h / 2) || null;
export function drumCmpHit(x, y) { cmpGrab = cmpAt(x, y); return !!cmpGrab; }
export function drumCmpDrag(x, y) {
  const q = cmpGrab;
  if (!q) return;
  if (x == null) {
    if (q.cm.touch && (S.cmpMode | 0) === 0) q.cm.rest = q.cm.touch.x;
    q.cm.touch = null; cmpGrab = null; return;
  }
  const sc = q.scr;
  q.cm.touch = { x: clamp((x - sc.cx) / sc.w + 0.5, 0, 1), y: clamp(0.5 - (y - sc.cy) / sc.h, 0, 1) };
}

/* ---------- Állapot ---------- */
let group = null, DL = null, kk = 1, st = null, stC = null, body = null, items = [];   // st: ahonnan kinő, stC: ahová visszacsukódik (ha más)
let morphT = 99, closeT = -1, ca = 0;
let tintRv = 0;                                   // a projekt színe a testben: a pill hover-képének kinyílása (megmarad átméretezéskor)

export function drumStart() { morphT = 0; closeT = -1; ca = 0; outroT = 0; bendS = null; bendB = 0; bendV = 0; bendT = 0; waveRel = false; fadeOut = false; fadeA = 1; }       // nyitás: a pill kinyúlik
export function drumSkipIntro() { morphT = 99; }                         // újraépítéskor (átméretezés, csúszka) nincs újra kinyúlás
export function drumClose() { closeT = 0; }
// a halomból másik projekt nyílik: a tartalom (a kivezetés szövege) elhalványul, a test nem csukódik vissza (már kigördült)
let fadeA = 1, fadeOut = false;
export function drumFadeOut() { fadeOut = true; }
// a kivezetés nagy szövege összeállt-e már (és eltelt-e utána egy lélegzetnyi idő): a pillek csak ezután hullanak le
let outroT = 0;
let floatT = 0;                                   // a lebegés ideje
export const drumOutroReady = () => outroT > 0.35;                              // Vissza: összecsukódás
export const drumDebug = () => DL;                                                // (hibakereséshez: az aktuális elrendezés)
export const drumDebugObjs = () => items;                                         // (hibakereséshez: az elemek állapota)
// a görgetés (s) egy vízszintes képsor rögzítésében jár-e (ott oldalirányú húzás is viheti a képeket)
export const drumInStrip = s => !!(DL && DL.pins && DL.pins.some(pn => pn.kind === 'strip' && pn.len > 0 && s > pn.sAt - DL.pZ * 0.5 && s < pn.sAt + pn.len + DL.pZ * 0.5));

function texFromCanvas(cv) {
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
// szöveghez: mipmap nélkül. A szöveg nagyjából 1:1-ben látszik, és a mipmapes (trilineáris) szűrés ilyenkor a felére
// kicsinyített, elmosott változatot is belekeverte: a betűk homályosak lettek (Patrik: „kicsit mintha homályos lenne”).
// A vászon ezért eleve nagyobb felbontású, és sima lineáris szűréssel kicsinyül.
function textTex(tex) { tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; return tex; }
// a mozgó szavak vászna (2× felbontás): mipmappel, de a shaderben −0,6-os mip-eltolással (LOD_BIAS). Mipmap nélkül a
// kicsinyített, mozgó, forduló betűk szemcsésen vibráltak (Patrik: „nem elég smooth”); sima trilineáris szűréssel viszont
// homályosak lettek. Az eltolás a sima és az éles között: álló helyzetben is éles marad.
const LOD_BIAS = -0.6;
function wordTex(tex) { tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; return tex; }
// a képek anyagának saját uniformjai (frost, folyékony hover, parallaxis, kivágás; lásd clipped)
function biasU(asp, fl, rr) {
  return { b: { value: 0 }, r: { value: new THREE.Vector2() }, tr: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    ts: { value: new Array(8).fill(0) }, asp: { value: asp }, fl: { value: fl },
    px: { value: new THREE.Vector2(1, 0) }, cr: { value: new THREE.Vector4(1, 1, 0, 0) }, rr: { value: rr } };
}
// a név hullámzó fényudvara (lásd lent, a 'label' elemnél)
function waveGlow(gm, wu) {
  const cb = gm.onBeforeCompile;
  gm.onBeforeCompile = sh => {
    cb(sh); Object.assign(sh.uniforms, wu);
    sh.fragmentShader = 'uniform float uWt, uWw, uWk;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float wv = 0.5 + 0.5 * sin(6.2832 * (uWt / 1.7 - vUv.x * uWw / 240.0) - 1.5708);
      gl_FragColor.a *= mix(1.0, 0.18 + 0.82 * wv * wv * (3.0 - 2.0 * wv), uWk);`);
  };
  gm.customProgramCacheKey = () => 'drumClipWave';
  return gm;
}
function makeItem(it, k) {
  const q = Math.min(4000 / Math.max(it.w, it.h, 1), Math.min(2, window.devicePixelRatio || 1) *
    (it.kind === 'title' || it.kind === 'label' || it.kind === 'sheet' || it.kind === 'num' ? 1.5 : 1));   // a széles leírás kisebb felbontással (kockánként újrarajzolódik)
  // vízszintesen is felosztva (a görgetés-hajlításhoz): a képek és a cím 16 sávban, a kisebbek 4-ben
  const xs = it.flat ? 1 : (it.kind === 'img' || it.kind === 'title' ? 16 : it.kind === 'mq' ? 14 : 4);
  const geo = new THREE.PlaneGeometry(it.w * k, it.h * k, xs, it.flat ? 1 : Math.max(24, Math.min(96, Math.round(it.h / 10))));
  const o = { it, geo, base: geo.attributes.position.array.slice(), holder: new THREE.Group(), lastU: NaN, mats: [], texs: [], played: false };
  // betöltés (a helyőrzőhöz): phT: mióta vár, phA: a helyőrző láthatósága, ldA: a betöltött kép előtűnése
  o.loaded = it.kind !== 'img'; o.ldA = o.loaded ? 1 : 0; o.phT = 0; o.phA = 0; o.ph = null;
  o.holder.visible = false;                         // az első frissítés mutatja meg (lásd buildDrum)
  group.add(o.holder);
  // a kép frostja (a ráereszkedő szöveg alatt: mip-eltolás, elmosás sugara)
  o.bias = biasU(it.w / Math.max(1, it.h), it.video ? 1 : 0, it.imm ? new THREE.Vector3(it.w, it.h, it.radius) : new THREE.Vector3(0, 0, 0));
  const add = (mat, z, order, geom) => {
    if (!it.flat) clipped(mat, it.kind === 'img' ? o.bias : null, mat.userData.lod);   // a kivezetés szavai a testen kívül vannak: azokat nem vágjuk
    const m = onLayer(new THREE.Mesh(geom || o.geo, mat), LAYER_BG); m.position.z = z; m.renderOrder = order; m.frustumCulled = false;
    o.holder.add(m); o.mats.push(mat);
  };
  if (it.video) {
    // videó: a kerekített sarkokat alfa-maszk adja, a belső ragyogás egy átlátszó réteg fölötte
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.loop = !!it.loop;     // loop: GIF-szerű, ismétlődő videó
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.src = it.video;
    // a DOM-ban (láthatatlanul) tartjuk: a leválasztott videót némely böngésző nem játssza le, vagy nem ad új kockát
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';   // (opacity 0: némely böngésző láthatatlannak veszi, és megállítja)
    v.setAttribute('aria-hidden', 'true');
    document.body.appendChild(v);
    const vt = new THREE.VideoTexture(v);
    vt.minFilter = THREE.LinearFilter; vt.magFilter = THREE.LinearFilter;
    // feltöltéskor ne kelljen a böngészőnek fejjel lefelé fordítania a kockát (flipY): a sík UV-ját fordítjuk meg helyette,
    // így több böngészőben a gyors, GPU-n belüli másolás marad (gyengébb gépen akadt a lejátszás; a minőség nem változik).
    // Az alfa-maszk lekerekített téglalapja függőlegesen szimmetrikus, neki mindegy.
    vt.flipY = false;
    { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); uv.needsUpdate = true; }
    const refresh = () => { vt.needsUpdate = true; };
    v.addEventListener('loadeddata', refresh); v.addEventListener('seeked', refresh);
    v.addEventListener('loadeddata', () => markLoaded(o));
    v.load();
    const mc = document.createElement('canvas'); mc.width = Math.round(it.w); mc.height = Math.round(it.h);
    const mg = mc.getContext('2d'); mg.fillStyle = '#000'; mg.fillRect(0, 0, mc.width, mc.height);
    mg.fillStyle = '#fff'; rrPath(mg, 0, 0, mc.width, mc.height, it.radius); mg.fill();
    const mt = texFromCanvas(mc);
    // (a fehér belső perem-ragyogás kikerült: Patrik: „a képekről ezt a perem glow-ot vegyük le”)
    add(new THREE.MeshBasicMaterial({ map: vt, alphaMap: mt, transparent: true, depthWrite: false, color: new THREE.Color(0.95, 0.95, 0.95) }), 0, 1);
    o.video = v; o.texs.push(vt, mt);
  } else if (it.kind === 'desc' && it.spread) {
    // Széthúzott bekezdés (Patrik: „kicsit gyorsan megy össze … nem ilyen smooth”, „kicsit homályos”): a szavakat egyszer,
    // nagy felbontásban egy vászonra rajzoljuk (az összeállt helyükön), és minden szó külön kis lap; összeálláskor csak a
    // lapok helye, mérete és fényessége változik. Korábban a bekezdést minden mozdulatnál újra kellett rajzolni és
    // feltölteni (ettől rángatott), és emiatt csak 1×-es felbontású volt (ettől volt homályos).
    // Fény (Patrik: „fényt … is beletenném”): széthúzva a szavak sötétebbek; ahogy beérnek a helyükre, egyenként
    // felgyulladnak: egy második, fényudvaros vászon (`glow`) additívan, szavanként adagolva villan fel, majd megnyugszik.
    // Folyékonyság (teszt, Glass panel „Szöveg: folyékony”, S.pjLiquid): mozgás közben a szavak a mozgás irányában
    // megnyúlnak, mint egy csepp, és széthúzva enyhén hullámzanak; a helyükre érve kisimulnak.
    geo.dispose();
    o.geo = new THREE.BufferGeometry();
    const gGeo = new THREE.BufferGeometry(), bGeo = new THREE.BufferGeometry();
    const cv = document.createElement('canvas'), gv = document.createElement('canvas'), bv = document.createElement('canvas');
    const tex = wordTex(texFromCanvas(cv)), gtex = wordTex(texFromCanvas(gv)), btex = wordTex(texFromCanvas(bv));
    const g = cv.getContext('2d'), gg = gv.getContext('2d'), bg = bv.getContext('2d');
    let words = [], nl = 1, mg = 0, ly = 0;
    o.layoutWords = () => {
      // 1) mérés és elrendezés (a bekezdésben: széthúzva xs, összeállva xa)
      g.font = `${it.fw || 400} ${it.ds}px ${FONT}`; if ('letterSpacing' in g) g.letterSpacing = '0px';
      const W = it.w, sp = g.measureText(' ').width, pad = 2;
      words = []; nl = it.lines.length; mg = Math.max(sp * 0.45, it.ds * 0.6); ly = it.ds * (it.dl < it.ds * 1.3 ? 0.7 : 0.3);   // sűrű sorköznél nagyobb ráhagyás (a betű ne vágódjon le)
      it.lines.forEach((l, i) => {
        if (it.letters) {                            // betűnként (az ismertető): minden betű külön lap, a helye a sor elejétől mérve
          const ch = [...l], top = i * it.dl;
          let lw = g.measureText(l).width, x0 = (W - lw) / 2, ex = 0;
          if (it.just) {                             // sorkizárt tömb: a bekezdés első sora behúzva, a szóközök kitöltik a sort, az utolsó balra zárt
            const first = i === 0 || !it.lines[i - 1], last = i === it.lines.length - 1 || !it.lines[i + 1];
            const ind = first ? it.ind || 0 : 0, nsp = ch.filter(c => c === ' ' || c === '\u00a0').length;
            x0 = (W - it.dW) / 2 + ind;
            if (!last && nsp) { ex = (it.dW - ind - lw) / nsp; lw = it.dW - ind; }
          }
          let ns = 0;
          ch.forEach((c, ci) => {
            if (c === ' ' || c === '\u00a0') { ns++; return; }
            const xo = g.measureText(ch.slice(0, ci).join('')).width + ns * ex;
            words.push({ t: c, xa: x0 + xo, xs: x0 + xo, w: g.measureText(c).width, line: i, ci, N: ch.length, lw,
              top: top - ly / 2, bot: top + it.dl + ly / 2, x: NaN, vx: 0, sx: 1, ph: 0 });
          });
          return;
        }
        const ws = l.split(' ').filter(Boolean), wd = ws.map(w => g.measureText(w).width);
        const sum = wd.reduce((a, b) => a + b, 0), tot = sum + sp * (ws.length - 1);
        const gap = ws.length > 1 ? (W - 2 * pad - sum) / (ws.length - 1) : 0;
        let xa = it.align === 'left' ? pad : it.align === 'right' ? W - tot - pad : (W - tot) / 2, xs = ws.length > 1 ? pad : xa;   // balra / jobbra zárt is lehet (oldalra tett szöveg)
        const top = i * it.dl;
        ws.forEach((w, j) => {
          words.push({ t: w, xa, xs, w: wd[j], line: i, top: top - ly / 2, bot: top + it.dl + ly / 2, x: NaN, vx: 0, sx: 1, ph: Math.random() * 6.28 });
          xa += wd[j] + sp; xs += wd[j] + gap;
        });
      });
      // 2) a vásznon a szavak külön helyen, egymástól távol (a fényudvar és a nyúlás miatt nagyobb lapok ne vágjanak bele
      //    a szomszéd szóba)
      const rowH = it.dl + ly, AW = Math.max(64, Math.min(W, 1400));
      let cx = 0, row = 0;
      words.forEach(wd => {
        const bw = wd.w + 2 * mg;
        if (cx + bw > AW && cx > 0) { cx = 0; row++; }
        wd.ax = cx; wd.ay = row * rowH; cx += bw + 2;
      });
      const AH = (row + 1) * rowH;
      const qd = Math.min(2 * (window.devicePixelRatio || 1), 4096 / AW, 4096 / AH);
      const nw = Math.round(AW * qd), nh = Math.round(AH * qd);
      if (nw !== cv.width || nh !== cv.height) {
        [cv, gv, bv].forEach(c => { c.width = nw; c.height = nh; });
        tex.dispose(); gtex.dispose(); btex.dispose();                    // új méret: a GPU-n újra kell foglalni (WebGL2 texStorage)
      }
      [g, gg, bg].forEach(c => {
        c.clearRect(0, 0, nw, nh);                                        // újrarajzoláskor (betű betöltése) ne duplázódjon
        c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        c.font = `${it.fw || 400} ${it.ds * qd}px ${FONT}`; if ('letterSpacing' in c) c.letterSpacing = '0px';
      });
      g.fillStyle = '#f2f2f2';
      gg.fillStyle = '#ffffff'; gg.shadowColor = 'rgba(255,255,255,0.95)'; gg.shadowBlur = it.ds * 0.55 * qd;
      // elmosott változat (a 'focus'-hoz): csak az árnyék látszik (a betűt a vásznon kívülre rajzoljuk, az árnyékát tolja vissza)
      const OFF = nw + 64;
      bg.fillStyle = '#000'; bg.shadowColor = 'rgba(242,242,242,0.9)';
      bg.shadowBlur = it.ds * 0.42 * qd; bg.shadowOffsetX = OFF; bg.shadowOffsetY = 0;
      words.forEach(wd => {
        const x = (wd.ax + mg) * qd, y = (wd.ay + ly / 2 + it.ds * 1.05) * qd;
        g.fillText(wd.t, x, y);
        gg.fillText(wd.t, x, y); gg.fillText(wd.t, x, y);                // kétszer: erősebb fényudvar
        bg.fillText(wd.t, x - OFF, y);
      });
      // minden szó a hossza mentén sávokra osztva (wd.S sáv, 2·(S+1) csúcs: fent / lent párban): így a befolyásnál a szó
      // nem merev lapként fordul a kanyarban, hanem szalagként ráhajlik a pályára (Patrik: „nem elég smooth”)
      let NV = 0;
      words.forEach(wd => { wd.S = Math.max(1, Math.min(12, Math.ceil((wd.w + 2 * mg) / (it.ds * 1.4)))); wd.vi = NV; NV += 2 * (wd.S + 1); });
      const pos = new Float32Array(NV * 3), uv = new Float32Array(NV * 2), col = new Float32Array(NV * 4).fill(1), gcol = new Float32Array(NV * 4), bcol = new Float32Array(NV * 4), idx = [];
      words.forEach(wd => {
        const u0 = wd.ax / AW, u1 = (wd.ax + wd.w + 2 * mg) / AW, v0 = 1 - wd.ay / AH, v1 = 1 - (wd.ay + rowH) / AH;
        wd.y0 = (it.h / 2 - wd.top) * k; wd.y1 = (it.h / 2 - wd.bot) * k;
        for (let q = 0; q <= wd.S; q++) {
          const vt = wd.vi + 2 * q, vb = vt + 1, uq = u0 + (u1 - u0) * q / wd.S;
          pos[vt * 3 + 1] = wd.y0; pos[vb * 3 + 1] = wd.y1;
          uv[vt * 2] = uq; uv[vt * 2 + 1] = v0; uv[vb * 2] = uq; uv[vb * 2 + 1] = v1;
          for (const v of [vt, vb]) { gcol.fill(1, v * 4, v * 4 + 3); bcol.fill(1, v * 4, v * 4 + 3); }   // fehér, átlátszó (a fényt / az elmosást az alfa adagolja)
          if (q < wd.S) idx.push(vt, vb, vt + 2, vt + 2, vb, vb + 2);
        }
      });
      const pa = new THREE.BufferAttribute(pos, 3), ua = new THREE.BufferAttribute(uv, 2);
      o.geo.setAttribute('position', pa); o.geo.setAttribute('uv', ua);
      o.geo.setAttribute('color', new THREE.BufferAttribute(col, 4)); o.geo.setIndex(idx);
      gGeo.setAttribute('position', pa); gGeo.setAttribute('uv', ua);           // közös hely, saját (fény-)szín
      gGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 4)); gGeo.setIndex(idx);
      bGeo.setAttribute('position', pa); bGeo.setAttribute('uv', ua);           // az elmosott réteg: közös hely, saját átlátszóság
      bGeo.setAttribute('color', new THREE.BufferAttribute(bcol, 4)); bGeo.setIndex(idx);
      o.base = pos.slice(); o.lastU = NaN;
      tex.needsUpdate = true; gtex.needsUpdate = true; btex.needsUpdate = true;
    };
    // egy szó téglalapként (a sávok csúcsai a két él között egyenletesen): felső él x0t → x1t, alsó x0b → x1b (k-egységben)
    const rectWord = (wd, x0t, x1t, x0b, x1b, yt, yb) => {
      const pa = o.geo.attributes.position.array;
      for (let q = 0; q <= wd.S; q++) {
        const t = q / wd.S, vt = wd.vi + 2 * q, vb = vt + 1;
        pa[vt * 3] = x0t + (x1t - x0t) * t; o.base[vt * 3 + 1] = yt;
        pa[vb * 3] = x0b + (x1b - x0b) * t; o.base[vb * 3 + 1] = yb;
      }
    };
    // a szó átlátszósága a három rétegen (szöveg, fény, elmosás; null: változatlan)
    const alphaWord = (wd, a, g, b) => {
      const ca = o.geo.attributes.color.array, ga = gGeo.attributes.color.array, ba = bGeo.attributes.color.array;
      for (let v = wd.vi, e = wd.vi + 2 * (wd.S + 1); v < e; v++) {
        ca[v * 4 + 3] = a; if (g != null) ga[v * 4 + 3] = g; if (b != null) ba[v * 4 + 3] = b;
      }
    };
    // A képek közti szövegek megjelenése (it.fx; Patrik: „mesterkéld meg … sokkal jobb és változatosabb”).
    // gv: 0 → 1 ahogy a bekezdés alulról a közép fölé ér, 1 → 2 ahogy felül kimegy. A szavak a végső helyükön vannak.
    //  - 'light' (olvasófény): halványan már ott van; egy lágy fénysáv olvasási sorrendben végigfut rajta, amit elért, fehér
    //    marad, a sáv szélén a szavak felizzanak; kimenetkor visszahalványul
    //  - 'focus': a szavak elmosottan, kicsit nagyobban (mintha üvegen át) olvasási sorrendben élesre állnak; kifelé elmosódnak
    //  - 'rise': a sorok egymás után alulról, enyhén megdőlve úsznak fel és kiegyenesednek; kifelé felfelé távoznak
    o.setFx = (gv, dt = 0) => {
      const pa = o.geo.attributes.position, ca = o.geo.attributes.color, ga = gGeo.attributes.color, ba = bGeo.attributes.color;
      if (!pa) return;
      const gin = clamp(gv, 0, 1), gout = clamp(gv - 1, 0, 1), N = words.length;
      const lineN = []; words.forEach(wd => { lineN[wd.line] = (lineN[wd.line] || 0) + 1; });
      const lineI = [];
      words.forEach((wd, j) => {
        const r = N > 1 ? j / (N - 1) : 0, lr = nl > 1 ? wd.line / (nl - 1) : 0;
        const wi = lineI[wd.line] = (lineI[wd.line] ?? -1) + 1, wr = lineN[wd.line] > 1 ? wi / (lineN[wd.line] - 1) : 0;
        let a = 1, glow = 0, blur = 0, sc = 1, dy = 0, shear = 0;
        if (it.fx === 'light') {
          const b = gin * 1.22 - 0.1;                                       // a fénysáv helye olvasási sorrendben
          const lit = ease(clamp((b - r) / 0.09 + 0.5, 0, 1));
          glow = Math.exp(-Math.pow((b - r) / 0.045, 2)) * (gin < 0.999 ? 1 : 0) * 0.75;
          a = (0.13 + 0.87 * lit) * (1 - 0.55 * ease(gout));
        } else if (it.fx === 'focus') {
          const tin = ease(clamp(gin * 1.6 - r * 0.6, 0, 1)), tout = ease(clamp(gout * 1.6 - r * 0.6, 0, 1));
          const te = tin * (1 - tout);
          a = THREE.MathUtils.smoothstep(te, 0.45, 1);
          blur = THREE.MathUtils.smoothstep(te, 0, 0.35) * (1 - THREE.MathUtils.smoothstep(te, 0.55, 1)) * 0.95;
          sc = 1 + 0.35 * (1 - te);
          dy = (gout > 0 ? 1 : -1) * (1 - te) * it.ds * 0.6;
          glow = Math.exp(-Math.pow((tin - 0.8) / 0.12, 2)) * (gout > 0 ? 0 : 0.3);
        } else {                                                            // 'rise'
          const lin = ease(clamp(gin * 1.5 - lr * 0.5 - wr * 0.1, 0, 1)), lo = ease(clamp(gout * 1.5 - lr * 0.5, 0, 1));
          a = lin * (1 - lo);
          dy = -(1 - lin) * it.dl * 1.2 + lo * it.dl * 0.9;
          shear = (1 - lin) * it.ds * 0.35 - lo * it.ds * 0.25;              // felúszva enyhén megdől, a helyén kiegyenesedik
          blur = 4 * lin * (1 - lin) * 0.45 * (1 - lo) + 4 * lo * (1 - lo) * 0.35;
        }
        const xc = wd.xa + wd.w / 2, half = (wd.w / 2 + mg) * sc;
        const x0 = (xc - half - it.w / 2) * k, x1 = (xc + half - it.w / 2) * k, sh = shear * k;
        const ym = (wd.y0 + wd.y1) / 2 + dy * k, hh = (wd.y0 - wd.y1) / 2 * sc;
        rectWord(wd, x0 + sh, x1 + sh, x0 - sh, x1 - sh, ym + hh, ym - hh);   // felül / alul eltolva: dőlés
        alphaWord(wd, a, glow, blur);
      });
      pa.needsUpdate = true; ca.needsUpdate = true; ga.needsUpdate = true; ba.needsUpdate = true; o.lastU = NaN;
    };
    // p: 0 = széthúzva, 1 = összeállt (az alsó sorok kicsit később); dt: a folyékonysághoz (sebesség, hullámzás)
    let tt = 0;
    o.setP = (p, dt = 0) => {
      const pa = o.geo.attributes.position, ca = o.geo.attributes.color, ga = gGeo.attributes.color;
      if (!pa) return;
      const liq = !!S.pjLiquid; tt += dt;
      words.forEach((wd, j) => {
        const li = lerp(wd.line, nl - 1 - wd.line, o.dw || 0);          // lent az alsó, fent a felső sorok nyúlnak szét jobban
        const pl = ease(clamp(p * 1.35 - 0.35 * (nl > 1 ? li / (nl - 1) : 0), 0, 1));
        const xc = lerp(wd.xs, wd.xa, pl) + wd.w / 2;                     // a szó közepe
        if (dt > 0 && wd.x === wd.x) { const v = (xc - wd.x) / dt; wd.vx += (v - wd.vx) * (1 - Math.exp(-14 * dt)); } else wd.vx = 0;
        wd.x = xc;
        // folyékony: a mozgás irányában megnyúlik (mint a kurzor cseppje), függőlegesen kicsit összehúzódik; széthúzva hullámzik
        const st = liq ? Math.min(0.2, Math.abs(wd.vx) / 2600) * (1 - pl) : 0;   // visszafogottan (erősebben egymásra csúsztak a szavak), a helyéhez közeledve elfogy
        wd.sx += ((1 + st) - wd.sx) * (dt > 0 ? 1 - Math.exp(-12 * dt) : 1);
        const sx = wd.sx, sy = 1 / Math.sqrt(sx);
        const half = (wd.w / 2 + mg) * sx, lead = liq ? Math.sign(wd.vx) * (sx - 1) * wd.w * 0.12 : 0;   // a vége lemarad, mint egy csepp
        const x0 = (xc - half - lead - it.w / 2) * k, x1 = (xc + half - lead - it.w / 2) * k;
        const wave = liq ? (1 - pl) * it.ds * 0.22 * Math.sin(tt * 1.6 + wd.ph + wd.xa * 0.012) : 0;
        const ym = (wd.y0 + wd.y1) / 2, hh = (wd.y0 - wd.y1) / 2 * sy;
        rectWord(wd, x0, x1, x0, x1, ym + hh + wave * k, ym - hh + wave * k);
        // fény: széthúzva sötétebb, a helyére érve felgyullad (fényudvar), majd megnyugszik
        const a = 0.42 + 0.58 * pl;
        const flash = (1 - (o.dw || 0)) * Math.exp(-Math.pow((pl - 0.86) / 0.16, 2)) * (pl > 0.02 ? 1 : 0);
        alphaWord(wd, a, flash * 0.55, null);
      });
      pa.needsUpdate = true; ca.needsUpdate = true; ga.needsUpdate = true; o.lastU = NaN;
    };
    // Betűköz-összecsukódás (az ismertető; Patrik: „a projekt elejére akarok egy leírást a munkákról csak, ami görgetésre
    // összecsukódik szépen és helyére áll”, referencia: egymás alatti sorok, fent szoros, lefelé egyre nagyobb betűközzel,
    // harang alakban): minden sor betűköze a sor képernyőn elfoglalt helyéből jön: a képernyő közepén (és fölötte) 0, lefelé
    // a képernyő aljáig fokozatosan nő, legfeljebb 1,2 betűméretnyi, de úgy, hogy a sor kiférjen (a hosszabb sorok így lent
    // a képernyő szélességéig nyílnak). A görgetés (a lap simított helye) vezeti, időben nem késik: ahogy a sor feljebb ér,
    // úgy csukódik össze; a betűk a sor közepéhez képest nyílnak szét (középre zárt sorok).
    // B: a görgetés-hajlítás pillanatnyi mértéke (bendB): gyors görgetésnél minden sor kicsit szétnyílik (legfeljebb a
    // maximális betűköz ~55%-áig), megállva ugyanazzal a rugóval visszacsukódik (Patrik a javaslatok közül kérte)
    o.setTrack = (u, B = 0) => {
      const pa = o.geo.attributes.position, ca = o.geo.attributes.color;
      if (!pa || !DL) return;
      const vh = DL.vh, W = it.w, Wmax = DL.vw - (DL.mob ? (it.just ? 52 : 28) : 140), ve = reduced ? 0 : TRACK_ELASTIC * Math.min(1, Math.abs(B) / (vh * 0.13));
      words.forEach(wd => {
        const yb = -u - (wd.y0 + wd.y1) / 2 / k;                       // a sor a képernyő közepe alatt ennyivel (px)
        const t = THREE.MathUtils.smoothstep(yb, vh * 0.04, vh * 0.5), f0 = t * t * (1.4 - 0.4 * t), f = f0 + (1 - f0) * 0.55 * ve;
        const sMax = Math.min(it.ds * 1.2, Math.max(0, (Wmax - wd.lw) / Math.max(1, wd.N - 1)));
        const x = wd.xa + wd.w / 2 + (wd.ci - (wd.N - 1) / 2) * sMax * f;
        const hw = wd.w / 2 + mg, hh = (wd.y0 - wd.y1) / 2, ym = (wd.y0 + wd.y1) / 2;
        rectWord(wd, (x - hw - W / 2) * k, (x + hw - W / 2) * k, (x - hw - W / 2) * k, (x + hw - W / 2) * k, ym + hh, ym - hh);
        alphaWord(wd, 0.62 + 0.38 * (1 - f0), 0, null);
      });
      pa.needsUpdate = true; ca.needsUpdate = true; o.lastU = NaN;
    };
    // Befolyás alulról (Patrik rajza: a sorok lent függőleges „patakként” jönnek fel, kanyarban befordulnak, és vízszintes
    // sorrá állnak össze; „ne oldalról, hanem lentről”). Minden sor egy pályán halad: függőlegesen jön fel, negyedkörben
    // befordul, és vízszintesen a helyére csúszik; a szavak a pálya irányába fordulnak (függőlegesen az oldalukra dőlve).
    //  - oldalra tett szöveg (it.align): a szöveg külső oldalán (a képernyő széle felé) jön fel, egy irányba fordul
    //  - középre zárt szöveg (a bevezető / ismertető; Patrik: „középről kettényílik”): középen jönnek fel a patakok, a sor
    //    bal fele balra, a jobb fele jobbra fordul; addig a sor középen szét van nyílva (a két fél a kanyarok szélességével
    //    távolabb), és csak amikor már minden szava vízszintesen áll, zárul össze középen (ec: a lefutás utolsó ~20%-a); így a
    //    két belső szó nem kanyarodik egymásra
    // A kanyarok bekezdésenként koncentrikusak (felül a legnagyobb), így a patakok egymás mellett futnak; a felső sor ér be
    // előbb, és a bekezdések egymás után jönnek (így a kanyarok kisebbek, és a két bekezdés patakjai nem futnak egymáson).
    // Kimenetkor (felfelé) ugyanígy, felfelé kanyarodva folynak ki. fv: −1 = lent, a patakban; 0 = összeállt; +1 = kifolyt.
    o.setFlow = fv => {
      const pa = o.geo.attributes.position, ca = o.geo.attributes.color, ga = gGeo.attributes.color;
      if (!pa || !words.length) return;
      const split = !it.align, mS = it.x > 0 ? -1 : 1, W = it.w, g = Math.abs(fv), out = fv > 0, d = 0.3, HP = Math.PI / 2;
      const R0 = it.dl * 2, V0 = it.ds * 6, gap = it.ds * 0.9;            // R0: a legkisebb kanyar (nagyobb ívben a hosszú szavak kevésbé lógnak ki)
      // csoportok: soronként (középre zártnál a sor két fele külön), tükrözött koordinátában (x' = m·x: a haladás iránya +)
      const G = new Map(), Xs = {};
      words.forEach((wd, j) => {
        const xc = wd.xa + wd.w / 2 - W / 2, m = split ? (xc >= 0 ? 1 : -1) : mS, key = wd.line * 2 + (m > 0 ? 1 : 0);
        const a0 = m * (wd.xa - W / 2), a1 = m * (wd.xa + wd.w - W / 2);
        let q = G.get(key);
        if (!q) G.set(key, q = { line: wd.line, m, s: Infinity, e: -Infinity, Y: (wd.y0 + wd.y1) / 2 / k, ws: [] });
        q.s = Math.min(q.s, a0, a1); q.e = Math.max(q.e, a0, a1); q.ws.push(j);
      });
      // bekezdések (az üres sor választja el őket): sorszám a bekezdésen belül, és a bekezdés sorainak száma
      const LP = [], PN = [];
      // keskeny képernyőn (telefon) soronként, egymás után: ott a bekezdésnyi koncentrikus kanyar túl szélesre nyitná a sort
      const narrow = W < 560;
      { let pi = 0, li = 0; it.lines.forEach((l, i) => {
        if (!l) { if (li) { pi++; li = 0; } LP[i] = null; return; }
        if (narrow && li) { pi++; li = 0; }
        LP[i] = { p: pi, k: li++ }; PN[pi] = li;
      }); }
      const NP = PN.length || 1, PL = 1 / (1 + (NP - 1) * 0.85);            // bekezdésenkénti időablak (kicsit átfedve)
      const Yt = [], Yb = [];
      G.forEach(q => {
        const pp = (LP[q.line] || { p: 0 }).p;
        Yt[pp] = Math.max(Yt[pp] ?? -Infinity, q.Y); Yb[pp] = Math.min(Yb[pp] ?? Infinity, q.Y);
        Xs[q.m] = Math.min(Xs[q.m] ?? Infinity, q.s);
      });
      const ec = 0.14;
      // középre zártnál a sor közepén álló szó átnyúlhat a középvonalon: a vízszintes szakasz annál a szónál kezdődik (amin <
      // 0), különben a vége a helyén is a kanyarba hajlana; a két fél patakjai ennyivel távolabb futnak (pad)
      const pad = [];
      if (split) G.forEach(q => { const pp = (LP[q.line] || { p: 0 }).p; pad[pp] = Math.max(pad[pp] || 0, -Math.min(0, q.s)); });
      const P = [0, 0, 0];
      G.forEach(q => {
        const m = q.m, lp = LP[q.line] || { p: 0, k: 0 }, pp = lp.p, n = PN[pp] || 1, r = n > 1 ? lp.k / (n - 1) : 0;
        // a bekezdés saját haladása (befelé: 1 → 0; kifelé: 0 → 1), a felső bekezdés előbb
        const t0 = pp * 0.85 * PL, gp = out ? clamp((g - t0) / PL, 0, 1) : 1 - clamp((1 - g - t0) / PL, 0, 1);
        // e: a sor hátralévő útja (1 → 0); hatványos lágyítás: befelé lendülettel érkezik, és hosszan, finoman lassulva áll
        // be a helyére, kifelé lágyan indul (a smoothstep a közepén meglódult; Patrik: „nem elég smooth”)
        const gl = clamp(out ? (gp - d * r) / (1 - d) : (gp - d * (1 - r)) / (1 - d), 0, 1), e = Math.pow(gl, 1.7);
        const Rb = out ? R0 + (Yt[pp] - q.Y) : R0 + (q.Y - Yb[pp]);
        const Hs = R0 + (Yt[pp] - Yb[pp]) + gap + (pad[pp] || 0);       // középre zártnál: a szétnyílt sor fél-rése (a legnagyobb kanyar + köz)
        const amin = split ? Math.min(0, q.s) : 0;
        // S0: ahonnan a sor a végső helyén indul (x'); H: ahol most a vízszintes szakasz kezdődik (a kanyarok közös középpontja
        // fölött, így koncentrikusak, és a függőleges patakok egymás mellett, a középtől legalább `gap`-re futnak); D: mennyivel
        // van még hátrébb a pályán
        const S0 = split ? 0 : Xs[m], R = Rb;
        const H = split ? Hs * ease(clamp(e / ec, 0, 1)) : S0;
        const D = (split ? clamp((e - ec) / (1 - ec), 0, 1) : e) * (q.e - S0 - amin + R * HP + V0);
        // a pálya (tükrözött koordinátában): pont és haladási irány az út `a` helyén (a ≥ 0: a vízszintes sor)
        const Hh = H + amin;
        const at = a0 => {
          const a = a0 - amin;
          if (a >= 0) { P[0] = Hh + a; P[1] = q.Y; P[2] = 0; }
          else if (R > 0.5 && a >= -R * HP) {
            const ph = out ? -HP + a / R : HP - a / R;                   // ki: felfelé kanyarodik, be: lentről jön
            P[0] = Hh + R * Math.cos(ph); P[1] = q.Y + (out ? R : -R) + R * Math.sin(ph);
            P[2] = out ? ph + HP : ph - HP;
          } else {
            const v = -R * HP - a;                                       // a kanyar után ennyit a függőleges szakaszon
            P[0] = Hh - R; P[1] = out ? q.Y + R + v : q.Y - R - v;
            P[2] = out ? -HP : HP;
          }
        };
        q.ws.forEach(j => {
          const wd = words[j], sc = m * (wd.xa + wd.w / 2 - W / 2) - S0, a = sc - D;
          const hw = wd.w / 2 + mg, hh = (wd.y0 - wd.y1) / 2 / k, pa_ = pa.array;
          // a szó minden sávja a saját útpontjára kerül, a pálya irányába fordítva: szalagként hajlik a kanyarban
          for (let qq = 0; qq <= wd.S; qq++) {
            at(a + m * (-hw + 2 * hw * qq / wd.S));
            const X = m * P[0], Y = P[1], t = m * P[2], ux = -Math.sin(t), uy = Math.cos(t), vt = wd.vi + 2 * qq, vb = vt + 1;
            pa_[vt * 3] = (X + ux * hh) * k; o.base[vt * 3 + 1] = (Y + uy * hh) * k;
            pa_[vb * 3] = (X - ux * hh) * k; o.base[vb * 3 + 1] = (Y - uy * hh) * k;
          }
          // a patak csak a kanyar alatt ~3 sornyin látszik (lentebb átlátszó): így nem húzódik hosszú szövegoszlop a lenti
          // kép fölé, a szavak a kanyar előtt bukkannak fel
          const vis = THREE.MathUtils.smoothstep(a - amin, -R * HP - it.dl * 3, -R * HP);
          // fény: a patakban sötétebb, a helyére érve felgyullad (csak befelé), majd megnyugszik
          const pl = 1 - e, al = (0.42 + 0.58 * pl) * vis;
          const flash = out ? 0 : Math.exp(-Math.pow((pl - 0.86) / 0.16, 2)) * (pl > 0.02 ? 1 : 0);
          alphaWord(wd, al, flash * 0.55 * vis, null);
        });
      });
      pa.needsUpdate = true; ca.needsUpdate = true; ga.needsUpdate = true; o.lastU = NaN;
    };
    o.p = 0;
    o.settling = () => !!S.pjLiquid && o.p < 0.999;                     // hullámzás: a széthúzott szöveg kockánként frissül
    o.redraw = () => {                                                  // a betű betöltése után újra
      o.layoutWords();
      if (it.letters) { if (o.tU !== undefined) o.setTrack(o.tU, o.tB || 0); }
      else if (it.fx) o.setFx(TEXT_FLOW ? 1 + (o.fv ?? -1) : (o.gv || 0));
      else if (TEXT_FLOW) o.setFlow(o.fv === undefined ? -1 : o.fv);
      else o.setP(o.p);
    };
    o.redraw();
    const lod = m => { m.userData.lod = LOD_BIAS; return m; };
    add(lod(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, vertexColors: true })), 0, 1);
    add(lod(new THREE.MeshBasicMaterial({ map: gtex, transparent: true, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending })), 0.01, 2, gGeo);
    add(lod(new THREE.MeshBasicMaterial({ map: btex, transparent: true, depthWrite: false, vertexColors: true })), 0.005, 1, bGeo);
    o.texs.push(tex, gtex, btex); o.extraGeo = gGeo; o.extraGeo2 = bGeo;
  } else {
    const cv = document.createElement('canvas'); cv.width = Math.round(it.w * q); cv.height = Math.round(it.h * q);
    if (it.imm) {                                    // belemerülés: a teljes kép a saját arányában, a kitöltött méretre elég felbontással
      const W = Math.min(2048, Math.round(Math.max(DL.vw, it.w) * Math.min(1.5, window.devicePixelRatio || 1)));
      cv.width = W; cv.height = Math.round(W / it.nat);
    }
    const tex = it.kind === 'mq' ? wordTex(texFromCanvas(cv)) : texFromCanvas(cv);
    if (it.kind !== 'img' && it.kind !== 'mq') textTex(tex);
    const g = cv.getContext('2d');
    if (it.kind === 'img' && it.cmp) {              // összehasonlító kép: a második kép (B) és a kaparás maszkja is kell
      const cvB = document.createElement('canvas'); cvB.width = cv.width; cvB.height = cv.height;
      const texB = texFromCanvas(cvB);
      let n = 0; const done = () => { if (++n === 2) markLoaded(o); };
      imageDrawer(it, () => { tex.needsUpdate = true; done(); })(g, q);
      imageDrawer(Object.assign({}, it, { src: it.cmp }), () => { texB.needsUpdate = true; done(); })(cvB.getContext('2d'), q);
      const R = clamp(it.w * 0.026, 14, 28);
      const L = it.cmpL ? cmpLabels(it, q) : null;
      o.bias.cm = cmpUniforms(texB, it.w, it.h, R, L && L.tex);
      if (L) o.bias.cm.uLabR.value.set(L.sh / it.h, 0.78);
      o.cm = { d: 0.5, e: 0.5, vd: 0, ve: 0, ky: 0.5, vky: 0, R, r: 0, rest: 0.5, touch: null, sweep: -1, swept: false,
        kx: 0.5, kyy: 0.5, kr: R, vkr: 0, hv: false, ox: 0, oy: 0,
        tp: [], cp: null, time: 0, v: 0, auto: -1 };
      o.cmTexs = L ? [texB, L.tex] : [texB];          // (a texs elejére a fő kép kerül: a nagyítás azt veszi)
    } else if (it.kind === 'img') imageDrawer(it, () => { tex.needsUpdate = true; markLoaded(o); })(g, q);
    else {
      o.p = it.spread ? 0 : 1;
      const draw = { title: drawTitle, label: drawLabel, word: drawWord, sheet: drawSheet, num: drawNum, mq: drawMq, tester: drawTester }[it.kind] || drawDesc;
      o.redraw = () => { g.clearRect(0, 0, cv.width, cv.height); draw(g, it, q, o.p); tex.needsUpdate = true; };
      if (it.kind === 'tester') { TST.def = TST.text = it.text; testerInput(o); }
      o.redraw();
    }
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    if (it.kind === 'mq') mat.userData.lod = LOD_BIAS;   // a mozgó, hajló betűk ne vibráljanak (mint a szavaknál)
    add(mat, 0, it.imm ? 4 : 1);                         // a belemerülő kép a többi fölé kerül
    o.texs.push(tex);
    if (o.cmTexs) o.texs.push(...o.cmTexs);
    if (it.kind === 'label') {
      // a név fényudvara (Patrik: „amelyiken rajta van az egér, finoman világítson a neve”): külön, additív lap; a kurzor
      // a képe fölött lágyan előhozza (o.hv); a mats-ba nem kerül, az átlátszóságát külön adagoljuk
      const gc = document.createElement('canvas'); gc.width = cv.width; gc.height = cv.height;
      const gtex = texFromCanvas(gc); textTex(gtex);
      const gg = gc.getContext('2d');
      const r0 = o.redraw;
      o.redraw = () => { r0(); gg.clearRect(0, 0, gc.width, gc.height); drawLabel(gg, it, q, 1, true); gtex.needsUpdate = true; };
      o.redraw();
      const gm = new THREE.MeshBasicMaterial({ map: gtex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      clipped(gm, null);
      // hullámzó fény (Patrik: „a felizzó neve hullámban pulzáljon … átmenetesen”): a fényudvar erőssége a név mentén
      // lágy, balról jobbra futó hullám (240 px hullámhossz, 1,7 s-os ütem), így a betűk egymás után, átmenettel
      // izzanak fel és halványulnak le; a hover kezdetén a bal szélről indul (uWt: a hover óta eltelt idő)
      const wu = { uWt: { value: 0 }, uWw: { value: it.w }, uWk: { value: 1 } };
      waveGlow(gm, wu);
      o.waveU = wu;
      const m = onLayer(new THREE.Mesh(o.geo, gm), LAYER_BG); m.position.z = 0.001; m.renderOrder = 2; m.frustumCulled = false;
      o.holder.add(m); o.glowMat = gm; o.texs.push(gtex);
    }
  }
  return o;
}

// a projekt színe a testben: a pill hover-képének shadere, a test körvonalára vágva, áttetszően (lásd buildDrum)
const TINT_FS = pillImageFS.replace('uniform sampler2D uMap;', 'uniform sampler2D uMap;\n  uniform vec4 uClip;\n  uniform float uClipR;\n  uniform float uAlpha;')
  .replace('gl_FragColor = vec4(col, mask);', `vec2 cq = abs(gl_FragCoord.xy - uClip.xy) - uClip.zw + uClipR;
    float csd = length(max(cq, 0.0)) + min(max(cq.x, cq.y), 0.0) - uClipR;
    gl_FragColor = vec4(col, mask * uAlpha * clamp(0.5 - csd, 0.0, 1.0));   // átlátszóság (nem sötétítés): mögötte a hullámok látszanak`);
export function buildDrum(grp, layout, k, opts) {
  disposeDrum();
  group = grp; DL = layout; kk = k; st = opts.pillStart || null; stC = opts.closeTo || null;
  // az üvegtest: a toronybeli pill geometriája, amit a négy negyedénél fogva húzunk szét (setStretch)
  const depth01 = S.depth / 100, th = S.thick / 100;
  const geo = glassSlab(stadium, PW, PH, depth01, 72, th);
  const mat = new THREE.ShaderMaterial({ vertexShader: glassVS, fragmentShader: glassFS, extensions: { derivatives: true }, uniforms: Object.assign({}, U, {
    uHover: { value: 0 }, uTintK: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
    uHalf: { value: new THREE.Vector2(PW / 2, PH / 2) }, uRad: { value: PH / 2 }, uGlow: { value: 1 }, uLens: { value: 1 },
    uLensW: { value: 0.62 }, uLensCut: { value: 0 }, uFace: { value: 1 }, uSpecK: { value: 1 }, uEdge: { value: 0 }, uEdgeW: { value: 0.1 } }) });
  const bmat = new THREE.ShaderMaterial({ vertexShader: glassVS, fragmentShader: glassBackFS, extensions: { derivatives: true }, uniforms: Object.assign({}, U, { uBackK: { value: 1 } }),
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  // rejtve indul (a test, a színe és a tartalom is): az első kockánkénti frissítés teszi a helyére és mutatja meg; különben ha
  // előtte rajzolás jön (halomból váltás, nyelvváltás), egy kockára a képernyő közepén, teljes fényerővel villant fel
  const holder = new THREE.Group(); holder.visible = false; group.add(holder);
  const glass = onLayer(new THREE.Mesh(geo, mat), LAYER_GLASS), back = onLayer(new THREE.Mesh(geo, bmat), LAYER_BG);
  glass.frustumCulled = back.frustumCulled = false; back.renderOrder = 3;
  holder.add(glass, back);
  // a végső méret: a teljes képernyő (10 px-en belül), az előlap perspektívájával visszaszorozva. A sarok íve 50 px
  // (Figma 261-133): ehhez a test kicsinyítve (sc1) nyúlik szét, így a sarokgombok (26 px-re a széltől) koncentrikusan
  // ülnek az íven. Telefonon a képernyő széléig ér (Patrik: „a megnyitott projekt pill lehetne szélesebb, jobban kitölthetné
  // a képernyőt, talán teljesen is”): a 10 px-es fekete keret ott „telefon a telefonban” hatású volt; a lekerekített sarkát
  // a kijelző saját íve nagyrészt eltakarja
  const fz = faceZ(depth01, th), cz = camera.position.z, pf = (cz - fz) / cz, inset = DL.vw <= 720 ? 0 : 10, Rpx = 50;
  const sc1 = Rpx * k * pf / (PH / 2);
  body = { holder, geo, mat, bmat, base: geo.attributes.position.array.slice(), dx: -1, dy: -1, sc: 1, sc1, pf, fz, cz, inset, Rpx,
    dxF: Math.max(0, (DL.vw / 2 - inset) * k * pf / sc1 - PW / 2), dyF: Math.max(0, (DL.vh / 2 - inset) * k * pf / sc1 - PH / 2) };
  // a pill színe (Patrik: amit hoverre mutat, halványan maradjon a szétnyitott pillen is): a toronybeli pill projektképe,
  // ugyanazzal a shaderrel (erősen elmosva), a test mögött, a háttér-rétegen (a test üvege megtöri); a hover-állapotából
  // folytatva tölti ki a testet, és ahogy a test nő, a kép a projekt egyszínű árnyalatába olvad (a paletta középső
  // színe, amit a hullámok is kapnak; Patrik: „a háttérben már ne látszódjon a képe, csak a szín”), és halványul. A test körvonalára vágva, mint a tartalom.
  body.tint = null;
  const src = opts.img && opts.img.mat && opts.img.mat.uniforms;
  if (src) {
    const un = Object.assign({}, src, {               // a kép (és a betöltéskor beállított mérete) közös a pillével
      uReveal: { value: 0 }, uAspect: { value: 1 }, uDim: { value: 0.9 }, uTime: { value: 0 }, uClip: clipU.uClip, uClipR: clipU.uClipR,
      uAlpha: { value: 1 }, uFlat: { value: 0 }, uFlatCol: { value: new THREE.Vector3().fromArray(opts.img.col || [1, 1, 1]) } });
    const tm = new THREE.ShaderMaterial({ vertexShader: pillImageVS, fragmentShader: TINT_FS, uniforms: un, transparent: true, depthWrite: false });
    const mesh = onLayer(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), tm), LAYER_BG);
    mesh.frustumCulled = false; mesh.renderOrder = 0; mesh.visible = false;
    group.add(mesh);
    // új nyitás: onnan folytatja, ahol a hover tartott. Ha a pill nem mutatta a képét (érintésnél nincs hover, vagy nem volt
    // rajta a kurzor), a kép középről nyílt volna ki teljes fényerővel, és felvillant a test közepén (Patrik: „megnyitásuk
    // után felvillan valami a kép közepére”): ilyenkor a test egyből a halvány projektszínnel nyílik (quiet)
    const quiet = (opts.img.rv || 0) < 0.5;
    if (morphT < 0.01) tintRv = quiet ? 1.3 : opts.img.rv;
    body.tint = { mesh, mat: tm, u: un, quiet };
  }
  items = DL.items.map(it => makeItem(it, k));
  if (document.fonts && document.fonts.load) {
    const tt = DL.items.find(i => i.kind === 'title'), dd = DL.items.find(i => i.kind === 'desc');
    Promise.all([document.fonts.load(`500 40px ${FONT}`, tt ? tt.name : ''), document.fonts.load(`400 20px ${FONT}`, ((tt && tt.cat) || '').toUpperCase()),
      document.fonts.load(`400 16px ${FONT}`, dd ? dd.lines.join(' ') : ''), document.fonts.load(`700 60px ${FONT}`, 'HAVE A GREAT IDEA? LET’S DESIGN IT!'),
      document.fonts.load(`300 20px ${FONT}`, 'loading... abcdefghijklmnopqrstuvwxyz-47')])   // (a fajtanevek és a helyőrző: Light)
      .then(() => { items.forEach(o => o.redraw && o.redraw()); if (phTxt.redraw) phTxt.redraw(); }).catch(() => {});
  }
}

// a stadion négy negyedét toljuk szét (x ≥ 0 jobbra, y ≥ 0 felfelé): a lekerekített végek nem torzulnak, a sík lap nő
function setStretch(dx, dy, sc) {
  if (Math.abs(dx - body.dx) < 1e-5 && Math.abs(dy - body.dy) < 1e-5 && Math.abs(sc - body.sc) < 1e-5) return;
  body.dx = dx; body.dy = dy; body.sc = sc;
  const p = body.geo.attributes.position.array, q = body.base;
  for (let i = 0; i < p.length; i += 3) {
    p[i] = q[i] + (q[i] >= 0 ? dx : -dx);
    p[i + 1] = q[i + 1] + (q[i + 1] >= 0 ? dy : -dy);
  }
  body.geo.attributes.position.needsUpdate = true;
  const hy = PH / 2 + dy, u = body.mat.uniforms;
  u.uHalf.value.set(PW / 2 + dx, hy);
  const grow = clamp(dy / Math.max(body.dyF, 1e-3), 0, 1);
  u.uLensW.value = Math.min(0.62, 70 * kk / (hy * sc));   // a lencse a nagy testen csak a szélén (~70 px) tör
  // telefonon, ahol a test a képernyő széléig ér, kinőve a két oldalán nincs lencse, fent és lent marad (Patrik: „oldalt
  // tükröződik mobilon, ez inkább zavaró”, „felül maradhat a tükröződés, amilyen volt, csak oldalt ne”)
  u.uLensCut.value = DL.vw <= 720 ? grow * grow : 0;
  u.uLens.value = lerp(1, 0.8, grow);
  // ahogy kinő a teljes képernyőre, a lap tükröződései és a hátlap fénye elhalványul (különben az egész kép fénylik);
  // a szélén a csíkfény és a vékony fényes él megmarad
  u.uFace.value = lerp(1, 0.06, grow);
  // a kinőtt test széle: fényes él + derengés (ahogy nő, úgy jelenik meg); a szélessége ~26 px, a lap saját egységében
  u.uEdge.value = grow * grow;
  u.uEdgeW.value = 26 * kk * body.pf / Math.max(sc, 1e-4);
}
// a pálya (px, u: a képernyő közepétől felfelé mért távolság a pálya mentén): középen sík, a széleken Rc sugarú ívben
// felénk hajlik (z); a negyedív után nem megy tovább (ott már a képen kívül van)
function pathAt(u, out) {
  const A = DL.A, Rc = DL.Rc, au = Math.abs(u), sg = u < 0 ? -1 : 1;
  if (au <= A) { out[0] = u; out[1] = 0; return out; }
  const t = Math.min((au - A) / Rc, Math.PI / 2);
  out[0] = sg * (A + Rc * Math.sin(t)); out[1] = Rc * (1 - Math.cos(t));
  return out;
}
const P = [0, 0];
// az elem csúcsait a pályára tesszük (u: az elem közepe a pályán)
// B: a görgetés-hajlítás (px; Patrik referenciája: görgetés közben a lap rugalmasan meghajlik és kicsit hullámzik): a
// közepe lemarad a szélekhez képest (koszinuszos ív a képernyő szélességében), plusz egy kis, a magassággal is változó
// hullám, hogy a sorok ne egyformán hajoljanak
// a vízszintes pálya (px, x: a képernyő közepétől mért távolság a pálya mentén): középen sík (±Ax), a test két széle felé
// Rx sugarú ívben felénk hajlik (z), mint a függőleges fent és lent
function pathXAt(x, out) {
  const A = DL.Ax, R = DL.Rx, ax = Math.abs(x), sg = x < 0 ? -1 : 1;
  if (ax <= A) { out[0] = x; out[1] = 0; return out; }
  const t = Math.min((ax - A) / R, Math.PI / 2);
  out[0] = sg * (A + R * Math.sin(t)); out[1] = R * (1 - Math.cos(t));
  return out;
}
const PX = [0, 0];
// X: a vízszintes pályán futó elemeknél (képsor, névszalag) az elem közepe a pályán (null: a szokásos elem, a holder viszi
//    az x-ét); sc: [sx, sy] méret-szorzó (belemerülés); fl: a függőleges ív kisimítása (0 → 1, belemerülés)
// Bh: vízszintes görgetés-hajlítás a képsoron (px): a sor közepe (függőlegesen) lemarad a teteje és az alja mögött
function placeOnPath(o, u, k, B = 0, X = null, sc = null, fl = 0, Bh = 0) {
  const sx = sc ? sc[0] : 1, sy = sc ? sc[1] : 1;
  if (Math.abs(u - o.lastU) < 0.05 && Math.abs(B - (o.lastB || 0)) < 0.05 && (X === null || Math.abs(X - o.lastX) < 0.05) &&
    sx === o.lastSx && sy === o.lastSy && fl === o.lastFl && Math.abs(Bh - (o.lastBh || 0)) < 0.05) return;
  o.lastU = u; o.lastB = B; o.lastX = X; o.lastSx = sx; o.lastSy = sy; o.lastFl = fl; o.lastBh = Bh;
  const p = o.geo.attributes.position.array, q = o.base, W = DL.vw, vh = DL.vh, X0 = o.xNow !== undefined ? o.xNow : o.it.x;
  // az x-et csak a vízszintes pályán futó és a méretezett elemeknél írjuk: a szavas szövegek (rectWord) maguk írják a szavak
  // x-ét a geometriába (az o.base-ben csak az y-juk friss)
  const own = X !== null || sc !== null;
  for (let i = 0; i < p.length; i += 3) {
    const lx = own ? q[i] * sx / k : p[i] / k, uy = u + q[i + 1] * sy / k;
    pathAt(uy, P);
    let y = P[0], z = P[1], x = lx;
    if (fl) { y += (uy - y) * fl; z *= 1 - fl; }
    if (X !== null) {
      pathXAt(X + lx, PX); x = PX[0]; z += PX[1];
      if (Bh) x += Bh * (0.78 * Math.cos(Math.PI * clamp(y / vh, -0.5, 0.5)) + 0.22 * Math.sin(y / vh * 8.2 + (X + lx) / W * 5.0));
    }
    if (B) {
      const xw = X !== null ? x : X0 + lx;
      y -= B * (0.78 * Math.cos(Math.PI * clamp(xw / W, -0.5, 0.5)) + 0.22 * Math.sin(xw / W * 8.2 + uy / vh * 5.0));
    }
    if (own) p[i] = x * k;
    p[i + 1] = y * k; p[i + 2] = z * k;
  }
  o.geo.attributes.position.needsUpdate = true;
}
let bendB = 0, bendV = 0, bendS = null;          // görgetés-hajlítás: mértéke (px), a görgetés simított sebessége, előző hely
let bendT = 0;                                   // a cím és a leírás (kisebb, lassabban követő) hajlítása
let waveRel = false;                             // a kivezetésnél a test elengedte a hullámot (js/waves.js körbeölelés)

/* ---------- Kockánként ---------- */
// s: a lap helye (lap-pixel, a rögzítések nélkül), sRaw: a görgetés (a rögzítések ebből számolnak)
export function updateDrum(dt, s, closing, sRaw = s) {
  if (!body) return;
  const k = kk;
  // kinyúlás / összecsukódás: vízszintesen kicsit előbb nyúlik, mint függőlegesen; közben a pill helyéről középre úszik
  let mx, my, mp;
  if (closing) {
    if (closeT < 0) closeT = 0;
    closeT += dt;
    mx = my = mp = 1 - ease(clamp((closeT - 0.08) / 0.62, 0, 1));
    ca = Math.max(0, ca - dt / 0.18);
  } else {
    morphT += dt;
    mx = ease(clamp(morphT / 0.75, 0, 1)); my = ease(clamp((morphT - 0.15) / 0.75, 0, 1)); mp = ease(clamp(morphT / 0.9, 0, 1));
    ca = clamp((morphT - 0.7) / 0.4, 0, 1);
    if (fadeOut) { fadeA = Math.max(0, fadeA - dt / 0.2); ca *= fadeA; }
  }
  const s0 = (closing && stC) || st || { x: 0, y: 0, z: 0, sc: 1 };
  // A test a képernyőn mért méretében nő (Patrik: „amikor rákattintok, hátra megy, közben pedig előre jön a projekt pill …
  // ha hátramegy, akkor miért jön előre megnyílni”): a szélessége, a magassága csak nő, a sarokíve a pill kerekéből az 50
  // px-es ívre szűkül. Előtte a síkbeli méret (1,07 → sc1 ≈ 0,7) és a mélység (a hover előrehozta pillből 0-ra) együtt
  // csökkent, a magasság pedig csak 0,15 s-mal később kezdett nőni, így az elején a pill kicsit összement, és csak utána nőtt.
  // Ezért px-ben interpolálunk, és ebből számoljuk vissza a síkbeli méretet és a széthúzást (a mélység és a perspektíva
  // ugyanúgy változik, de a látszó méretet a síkbeli méret kiegyenlíti).
  const zz = lerp(s0.z, 0, mp), zS = lerp(s0.sc, 1, mp);
  const pfOf = (z, sz) => (body.cz - (z + body.fz * sz)) / body.cz;    // az előlap perspektívája (px = világ / (k · pf))
  const pf0 = pfOf(s0.z, s0.sc), pfz = pfOf(zz, zS);
  const R0 = (PH / 2) * s0.sc / (k * pf0), HW0 = (PW / 2) * s0.sc / (k * pf0);              // a kiinduló pill (px)
  const HWf = Math.max(R0, DL.vw / 2 - body.inset), HHf = Math.max(R0, DL.vh / 2 - body.inset);   // a kinőtt test (px)
  const HW = lerp(HW0, Math.max(HW0, HWf), mx), HH = lerp(R0, HHf, my), Rr = Math.min(lerp(R0, body.Rpx, mp), HH, HW);
  const sxy = Rr * k * pfz / (PH / 2);
  setStretch(Math.max(0, HW / Rr * (PH / 2) - PW / 2), Math.max(0, HH / Rr * (PH / 2) - PH / 2), sxy);
  // „Pill fénye” (Glass panel, S.pjLight): kikapcsolva a kinőtt testen nincs fény, csak a fénytörés (Patrik tesztje);
  // a toronybeli pill méretében még a megszokott, ahogy nő, elhalványul
  const grow = clamp(body.dy / Math.max(body.dyF, 1e-3), 0, 1);
  // gyorsan halványul (köbösen): félig kinőve már alig van fény a testen, különben a pillre hangolt tükröződések a nagy
  // lapon széthúzva, furcsán látszottak nyitás közben (Patrik képernyőképe az élethű üveg tesztnél)
  const fadeL = Math.pow(1 - grow, 3);
  body.mat.uniforms.uSpecK.value = S.pjLight ? 1 : fadeL;
  body.bmat.uniforms.uBackK.value = S.pjLight ? lerp(1, 0.2, grow) : fadeL;
  // kivezetés: a test a görgetéssel együtt felfelé kigördül a képből (a tartalom vágása követi)
  const ex = Math.max(0, s - DL.outro.sExit);
  body.holder.visible = ex < DL.vh + 60;
  body.holder.position.set(lerp(s0.x, 0, mp), lerp(s0.y, 0, mp) + ex * k * body.pf * mp, zz);
  body.holder.scale.set(sxy, sxy, zS);
  body.holder.rotation.z = lerp(s0.rz || 0, 0, mp);       // a halomból nyitva a pill dőléséből egyenesedik fel
  // a test körvonala a képernyőn (az előlap síkjában): ehhez vágjuk a tartalmat
  {
    const px = 1 / (k * body.pf), pxz = 1 / (k * pfz), dpr = renderer.getPixelRatio();
    const hw = (PW / 2 + body.dx) * sxy * pxz, hh = (PH / 2 + body.dy) * sxy * pxz;      // (= HW, HH, ha nincs korlát)
    clipU.uClip.value.set((DL.vw / 2 + body.holder.position.x * pxz) * dpr, (DL.vh / 2 + body.holder.position.y * pxz) * dpr, hw * dpr, hh * dpr);
    clipU.uClipR.value = Math.min(hw, hh, (PH / 2) * sxy * pxz) * dpr;
    // körbeölelés (teszt, js/waves.js): a hullámszalagok a test végső keretét követik; ahogy a test kinő, úgy hajlanak át.
    // Kivezetés (Patrik: „egy hullám van, amit a projekt pillje meggörbíthet”; „az alja még mindig kilóg és be van húzva, miközben
    // már nincs is ott a pill … lassan történik”): amint a test elindul felfelé, a hullám elengedi, és rugószerűen, gyorsan
    // (waves.js, ~0,35 s) kisimul a képernyő szélére; addig a keret a test aljával megy, így a behúzott rész nem lóg ki alóla.
    // Visszagörgetve, amikor a test a helyére ért, ugyanígy visszahajlik (kis hiszterézissel, hogy a határon ne villogjon).
    if (ex * mp > 24) waveRel = true; else if (ex * mp < 8) waveRel = false;
    const hwF = (PW / 2 + body.dxF) * body.sc1 * px, hhF = (PH / 2 + body.dyF) * body.sc1 * px;
    setWaveFrame({ cx: DL.vw / 2 * dpr, cy: (DL.vh / 2 + ex * mp) * dpr, hw: hwF * dpr, hh: hhF * dpr, r: Math.min(hwF, hhF, (PH / 2) * body.sc1 * px) * dpr },
      waveRel ? 0 : ease(grow));
  }
  // a pill színe a testben: kitölti a testet, és ahogy a test kinő, halványra vált; csukáskor visszahúzódik
  if (body.tint) {
    const t = body.tint, hw = (PW / 2 + body.dx) * sxy, hh = (PH / 2 + body.dy) * sxy;
    t.mesh.visible = body.holder.visible;
    t.mesh.position.set(body.holder.position.x, body.holder.position.y, body.holder.position.z - 0.02);
    t.mesh.rotation.z = body.holder.rotation.z;
    t.mesh.scale.set(2 * hw, 2 * hh, 1);
    t.u.uAspect.value = hw / Math.max(hh, 1e-4);
    const goal = closing ? 0 : 1.3;                // 1,3: a kinyílás a test sarkáig ér
    tintRv += (goal - tintRv) * (1 - Math.exp(-(closing ? 3.2 : 2.4) * dt));
    t.u.uReveal.value = tintRv; t.u.uTime.value += dt;
    // a kinőtt testben ennyire átlátszó (Glass panel „Pill színe”, alap 24%): az átlátszóságot állítjuk, nem a fényerőt,
    // különben 0%-on is fekete réteg takarta a mögötte lévő hullámokat (Patrik)
    t.u.uAlpha.value = t.quiet ? S.pjTint / 100 * ease(clamp(grow * 2, 0, 1)) : lerp(1, S.pjTint / 100, grow);
    t.u.uFlat.value = t.quiet ? 1 : ease(clamp(grow * 1.25, 0, 1));   // kinyitva a kép már nem látszik, csak a projekt színe (Patrik)
  }
  // a tartalom a pályán: középen sík, a széleken felénk hajlik
  const lim = DL.A + DL.Rc * Math.PI / 2, vh = DL.vh;
  // a kurzor a képernyő közepétől (px; y felfelé): a képek a pálya sík részén a képernyő síkjában vannak
  const hd = cursorHead(), hx = hd.x - DL.vw / 2, hy = DL.vh / 2 - hd.y, hov = hd.x > -9000 && !('ontouchstart' in window && navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
  let spread = 0, words = 0;
  items.forEach(o => { if (o.it.flat) { words++; spread = Math.max(spread, o.spV === undefined ? 1 : o.spV); } });
  outroT = words && spread < 0.02 && !closing ? outroT + dt : 0;
  floatT += dt;
  // görgetés-hajlítás: a görgetés sebességéből (px/s), lágyan telítődve (legfeljebb ~5,5% képernyőmagasság), időben simítva;
  // megállva rugósan kisimul; mozgáscsökkentésnél nincs
  {
    if (bendS === null) bendS = s;
    const v = (s - bendS) / Math.max(dt, 1e-3); bendS = s;
    bendV += (v - bendV) * (1 - Math.exp(-dt * 10));
    const tgt = reduced || closing ? 0 : vh * 0.13 * Math.tanh(bendV / (vh * 1.5));   // Patrik: „lehet kicsit erősebb”, „még erősebb” (előtte 5,5%, majd 8,5%)
    bendB += (tgt - bendB) * (1 - Math.exp(-dt * 7));
    if (Math.abs(bendB) < 0.02) bendB = 0;
    bendT += (bendB * TEXT_BEND - bendT) * (1 - Math.exp(-dt * 3));   // a szövegé: kisebb és lassabban követ (nem rángat)
    if (Math.abs(bendT) < 0.02) bendT = 0;
  }
  // rögzítések (a görgetésből): a vízszintes képsor útja és hajlása, a belemerülés mértéke
  let immE = 0;
  DL.pins.forEach(pn => {
    const h = DL.pinH(pn, sRaw), t = sRaw - pn.sAt;
    if (pn.kind === 'strip') {
      if (pn.h === undefined) pn.h = h;
      const v = (h - pn.h) / Math.max(dt, 1e-3);
      pn.v = (pn.v || 0) + (v - (pn.v || 0)) * (1 - Math.exp(-dt * 10));
      const tg = reduced || closing ? 0 : vh * 0.09 * Math.tanh(pn.v / (DL.vw * 1.5));
      pn.bh = (pn.bh || 0) + (tg - (pn.bh || 0)) * (1 - Math.exp(-dt * 7));
      if (Math.abs(pn.bh) < 0.02) pn.bh = 0;
    }
    pn.h = h;
    if (pn.kind === 'imm') {
      const Rg = vh * 0.5, z = DL.pZ;
      const g = THREE.MathUtils.smoothstep(t, -Rg, z * 0.5) * (1 - THREE.MathUtils.smoothstep(t, pn.len - z * 0.5, pn.len + Rg));
      pn.e = reduced ? 0 : ease(g);
      pn.hold = clamp(t / Math.max(pn.len, 1), 0, 1);
      immE = Math.max(immE, pn.e);
    }
  });
  setWaveBoost(1 + 0.45 * immE);                     // belemerüléskor a hullám a kép körül fénykeretként felerősödik
  cmpHover = false;
  items.forEach(o => {
    const it = o.it;
    const u = s - it.yc;
    // Lebegés a lap után (FLOATY): a kirajzolt hely (uD) a valódi (u) mögött kicsit lemarad, rugósan, túllendülve áll be;
    // elemenként kicsit más tempóban (a galéria-sorban balról jobbra egyre lassabban), a név a képével együtt mozdul.
    // A lemaradás korlátos (0,09 képernyő), és az elemek közti különbség kicsi, így nem csúsznak egymásra.
    let uD = u, flV = 0;
    if (!it.flat) {
      if (!o.fl || reduced || !FLOATY || Math.abs(u - o.fl.u) > vh * 0.5) o.fl = { u, d: 0, dv: 0 };
      const F = o.fl, v = (u - F.u) / Math.max(dt, 1e-4); F.u = u;
      if (it.of && it.of.flD !== undefined) { uD = u + it.of.flD - (it.of.flS || 0); }
      else if (!reduced && FLOATY) {
        const hv = hash1(it.yc * 0.013 + (it.tx || 0) * 0.007), cr = it.ncol > 1 ? it.col / (it.ncol - 1) : 0;
        const L = 0.17 * (1 + 0.22 * hv) * (1 + 0.35 * cr) * (it.kind === 'img' ? 1 : 0.8);
        const w = 8.6 * (1 + 0.12 * hash1(it.yc * 0.021 + 1.7)) * (1 - 0.12 * cr);
        flo(F, v, dt, L, w, vh * 0.09);
        uD = u + F.d; flV = v + F.dv;
      }
      it.flD = uD - u;
      if (it.prow !== undefined && it.pj > 0 && !reduced) {
        const pn = DL.pins[it.prow], q = pn && pn.len > 0 ? clamp((pn.h || 0) / pn.len, 0, 1) : 1, n1 = Math.max(1, it.pn - 1);
        const a = ease(clamp((q - (it.pj - 1) / n1) * n1, 0, 1));
        uD -= vh * 0.9 * (1 - a);                  // amíg nem jön sorra, a helye alatt vár (a kép alján kívül)
      }
    }
    it.flS = 0;
    if (it.flat) {                                   // a kivezetés szavai: síkban, a testen kívül; széthúzva jönnek, görgetésre összeállnak
      const vis = Math.abs(u) < vh * 0.5 + it.h && ca > 0.002;
      o.holder.visible = vis;
      if (!vis) { o.spV = undefined; return; }
      const ut = s - DL.outro.ycText - it.line * vh * 0.05;                      // a második sor kicsit később
      const tt = 1 - THREE.MathUtils.smootherstep(ut, -vh * 0.5, -vh * 0.02);
      if (o.spV === undefined) o.spV = tt;
      o.spV += (tt - o.spV) * Math.min(1, dt * 10);
      o.holder.position.set(it.x * (1 + o.spV * 1.3) * k, u * k, 0);
      o.mats.forEach(m => { m.opacity = ca; });
      return;
    }
    if (it.spread && it.letters && o.setTrack) {     // az ismertető: a sorok betűköze a helyükből (görgetésre összecsukódik)
      // a sor helye időben simítva: a lap egy nagy görgetés-lépésre hirtelen indul, a betűköz ezt ne kövesse ugrásszerűen
      o.tUs = o.tUs === undefined ? u : o.tUs + (u - o.tUs) * (1 - Math.exp(-6 * dt));
      if (o.tU === undefined || Math.abs(o.tUs - o.tU) > 0.25 || Math.abs(bendT - (o.tB || 0)) > 0.3) { o.tU = o.tUs; o.tB = bendT; o.setTrack(o.tUs, bendT); }
    } else if (it.spread && it.fx && !TEXT_FLOW) {         // a képek közti szövegek saját megjelenése (setFx), a görgetés vezeti
      const gt = u < 0 ? THREE.MathUtils.smoothstep(u, -vh * 0.58, -vh * 0.04) : 1 + THREE.MathUtils.smoothstep(u, vh * 0.16, vh * 0.48);
      o.gv = o.gv === undefined ? gt : o.gv + (gt - o.gv) * (1 - Math.exp(-6 * dt));
      if (Math.abs(o.gv - gt) < 0.001) o.gv = gt;
      if (Math.abs(o.gv - (o.gP === undefined ? -1 : o.gP)) > 0.0005) { o.gP = o.gv; o.setFx(o.gv, dt); }
    } else if (it.spread && o.setFlow && TEXT_FLOW) {   // (kikapcsolva) a szövegek befolynak (oldalra tettek: a külső szél mentén; középre zártak: középről kettényílva)
      // Időzítve, nem a görgetéshez kötve (Patrik: „eléggé ugrál”): a szavak a pályán a görgetésnél többszörös utat tesznek
      // meg, így a görgető minden kattanására nagyot lódultak, majd megálltak. Most a görgetés csak a célt adja: ahogy a
      // szöveg alul a képbe ér, befolyik (0), felül kifolyik (+1), lent visszaáll (−1), és a saját tempójában, egyenletesen
      // halad oda (a lágyítást a setFlow adja). Kis hiszterézissel, hogy a határon ne billegjen. A projekt kinyílásáig vár
      // (így a lap tetején álló ismertető nyitáskor magától folyik be).
      let T = o.fT ?? -1;
      if (ca < 0.6 && !closing) T = -1;
      else if (u > vh * 0.3) T = 1;
      else if (u > -vh * 0.55 && u < vh * 0.24) T = 0;
      else if (u < -vh * 0.62) T = -1;
      o.fT = T;
      if (o.fv === undefined) o.fv = -1;
      if (!o.fDur) {                                 // tempó: bekezdésenként (telefonon soronként) kicsit hosszabb
        const np = it.lines.filter(l => !l).length + 1, nlin = it.lines.filter(Boolean).length;
        o.fDur = it.fx ? 1.1 : it.w < 560 ? 0.9 + 0.14 * nlin : 1.3 + 0.45 * (np - 1) + 0.03 * nlin;   // (1,9 s-mal Patriknak „belassult”)
      }
      const dur = (T > o.fv ? o.fv >= 0 : o.fv > 0) ? o.fDur * 0.75 : o.fDur;   // kifelé kicsit gyorsabb
      o.fv = reduced ? T : o.fv + clamp(T - o.fv, -dt / dur, dt / dur);
      // az fx-es szöveg (pl. a fejezetcím felúszása) ugyanígy, időzítve: gv = 1 + fv (0 lent, 1 a helyén, 2 kiment)
      if (o.fP === undefined || Math.abs(o.fv - o.fP) > 0.0005) { o.fP = o.fv; if (it.fx) o.setFx(1 + o.fv); else o.setFlow(o.fv); }
    } else if (it.spread) {                          // a leírás szavai felfelé jövet, a közép alatt állnak össze
      // hosszabb úton áll össze (ahogy beér, a középig), és időben simítva követi a görgetést (Patrik: „kicsit gyorsan
      // megy össze … nem ilyen smooth”; korábban a közép alatti ~0,34 képernyőnyin, a görgetéshez kötve)
      // felfelé kimenet is újra szétnyúlik (Patrik: „ha tovább görgetjük felfelé, egy ponton szétnyúlhat”): a képernyő
      // felső negyedétől, mire kimegy; ilyenkor a felső sorok előbb (o.up), és nincs felvillanás
      const pt = u >= 0 ? 1 - THREE.MathUtils.smoothstep(u, vh * 0.16, vh * 0.46)   // Patrik: 0,3-tól „kicsit későn nyílik szét”
        : (u >= -vh * 0.02 ? 1 : 1 - THREE.MathUtils.smoothstep(-u, vh * 0.02, vh * 0.52));
      o.pv = o.pv === undefined ? pt : o.pv + (pt - o.pv) * (1 - Math.exp(-5 * dt));
      if (Math.abs(o.pv - pt) < 0.001) o.pv = pt;
      // a sorok sorrendje: lent az alsó sorok nyílnak szét a legjobban, fent a felsők (a képernyő széléhez közelebbiek).
      // Folytonosan, időben simítva fordul át a közép körül: egy kapcsoló a közepén azonnal megfordult, és a félig
      // összeállt sorok szétugrottak (Patrik: „ugrik a szöveg”); a csak nyugalomban váltó kapcsoló pedig gyors görgetésnél
      // beragadt, és lent is fordítva nyílt szét (Patrik: „ha lentről jön, fordítva nyíljanak szét”)
      const dw = THREE.MathUtils.smoothstep(u, -vh * 0.12, vh * 0.12);
      o.dw = o.dw === undefined ? dw : o.dw + (dw - o.dw) * (1 - Math.exp(-6 * dt));
      if (Math.abs(o.dw - dw) < 0.001) o.dw = dw;
      if (Math.abs(o.pv - o.p) > 0.0005 || Math.abs((o.dw || 0) - (o.dwP || 0)) > 0.001 || (o.settling && o.settling())) { o.dwP = o.dw; o.p = o.pv; o.setP ? o.setP(o.p, dt) : o.redraw(); }
    }
    // vízszintes pályán futó elemek: a képsor képei a rögzítésben megtett úttal, a névszalag a görgetéssel (és lassan
    // magától is) balra úszik, körbe
    let X = null, Bh = 0, flX = 0;
    if (it.strip !== undefined) {
      const pn = DL.pins[it.strip]; X = it.tx - pn.h; Bh = pn.bh || 0;
      // a képsor képei is lebegve követik a vízszintes utat (egymás után kicsit más tempóban)
      if (!o.fx || reduced || !FLOATY || Math.abs(X - o.fx.u) > DL.vw * 0.5) o.fx = { u: X, d: 0, dv: 0 };
      const F = o.fx, v = (X - F.u) / Math.max(dt, 1e-4); F.u = X;
      if (!reduced && FLOATY) {
        const hv = hash1(it.tx * 0.011 + 3.3);
        flo(F, v, dt, 0.17 * (1 + 0.2 * hv), 8.6 * (1 + 0.1 * hash1(it.tx * 0.017)), DL.vw * 0.06);
        X += F.d; flX = v + F.dv;
      }
    }
    else if (it.kind === 'mq') { const L = it.loopL, m = s * 0.6 + (reduced ? 0 : floatT * 26); X = ((it.tx - m + L / 2) % L + L) % L - L / 2; }
    // belemerülés: a kép középre érve megnő a test belsejéig (a hullám sávja szabadon marad), a függőleges ív kisimul
    let iw = it.w, ih = it.h, scI = null, flI = 0, eI = 0, xNow = it.x, focA = 1;
    // fókusz-elrendezés (drumLayout): nyugalomban kisebb, oldalt; a képernyő közepéhez érve megnő és középre csúszik;
    // a kicsi kép halványabb (mint a referencián: sötétből világosodik ki)
    if (it.foc) {
      const F = it.foc, e = reduced ? 1 : focE(uD, vh);
      // az S-ív: lent az érkezés helyéről (xin), fent a távozáséra (xout) úszik, a nagy helyén (it.x) a görbe lapos (sima)
      iw = lerp(F.wr, it.w, e); ih = lerp(F.hr, it.h, e); xNow = lerp(uD < 0 ? F.xin : F.xout, it.x, e);
      scI = [iw / it.w, ih / it.h]; focA = 0.45 + 0.55 * e;
    } else if (it.strip !== undefined && !reduced) {
      // a vízszintes képsor is így érkezik: lentről kisebben (62%), halványabban, és ahogy a közepére ér, fokozatosan megnő
      // (a sor a képernyő közepe felé húzódik össze, így a közök is arányosan kisebbek); a rögzítésben teljes méretű
      const e = focE(uD, vh), sS = lerp(0.62, 1, e);
      iw = it.w * sS; ih = it.h * sS; scI = [sS, sS]; X *= sS; focA = 0.45 + 0.55 * e;
    }
    if (it.imm) {
      const pn = DL.pins[it.pin]; eI = pn.e || 0;
      if (eI > 0) {
        const Wf = DL.vw - 2 * (10 + it.pad), Hf = DL.vh - 2 * (10 + it.pad), fa = Wf / Hf, na = it.nat;
        let Wd = Wf, Hd = Hf;                                               // 'cover' és 'pan': kitölti a keretet
        if (it.mode === 'contain') { if (na > fa) Hd = Wf / na; else Wd = Hf * na; }
        iw = lerp(it.w, Wd, eI); ih = lerp(it.h, Hd, eI);
        scI = [iw / it.w, ih / it.h]; flI = eI;
      }
      const da = iw / ih, na = it.nat;                                    // a vászon a teljes kép: kivágás a mostani arányra
      const cx = na > da ? da / na : 1, cy = na > da ? 1 : na / da;
      let ox = 0, oy = 0;
      if (it.mode === 'pan') {                                            // pásztázás: a kitartás alatt a görgetéssel végigúszik (balról jobbra / fentről le)
        const hp = DL.pins[it.pin].hold || 0, sm = hp * hp * (3 - 2 * hp);
        ox = (sm - 0.5) * (1 - cx); oy = (0.5 - sm) * (1 - cy);
      }
      o.bias.cr.value.set(cx, cy, ox, oy);
      o.bias.rr.value.set(iw, ih, lerp(it.radius, DL.mob ? 18 : 28, eI));
      o.bias.asp.value = iw / ih;
    }
    if (it.kind === 'tester') TST.rect = null;
    const vis = Math.abs(uD) - ih / 2 < lim && (X === null || Math.abs(X) - iw / 2 < DL.Lx + 20) && ca > 0.002;
    o.holder.visible = vis;
    if (vis) {
      // beúszás alulról (Patrik: „ne oldalról, hanem lentről ússzanak fel”; előtte a saját oldaluk felől, vízszintesen
      // csúsztak be): az oldalra tett képek és szövegek a pályán lemaradva, lejjebb jönnek, és gyorsabban, lassulva
      // érik utol a helyüket (a közép alatt ~0,18 képernyőnyire); felfelé egyenesen mennek ki
      let ur = uD;
      if (it.slide && (it.kind === 'img' || !TEXT_FLOW) && !reduced) ur = uD - vh * 0.2 * (1 - ease(THREE.MathUtils.smoothstep(u, -vh * 0.9, -vh * 0.18)));
      // galéria (Patrik: „szépen fokozatosan felúsznak, de egy csoportban lennének”, majd: „4 kép van, és szépen hullámban
      // jönnek fel, 1 2 3 4”): a sor képei balról jobbra egymás után, hullámban úsznak fel (az utolsó legfeljebb 0,2 képernyővel
      // lemaradva, már a képernyő alja alatt indulva), és a közép alatt beállnak egy sorba; közeledve sötétből világosodnak
      // ki, ők is egymás után
      const gi = it.col !== undefined ? it : (it.of && it.of.col !== undefined ? it.of : null);
      if (gi) {
        const ui = s - gi.yc, cr = gi.ncol > 1 ? gi.col / (gi.ncol - 1) : 0;
        if (gi.ncol > 1 && !reduced) ur = uD - vh * 0.2 * cr * (1 - ease(THREE.MathUtils.smoothstep(ui, -vh * 0.95, -vh * 0.16)));
        focA = 0.45 + 0.55 * THREE.MathUtils.smoothstep(ui - (reduced ? 0 : vh * 0.07 * cr), -vh * 0.62, -vh * 0.1);
      }
      // folyékony nyúlás: gyors mozgásnál a kép a mozgás irányában legfeljebb ~2,5%-kal megnyúlik (mint egy csepp), keresztben
      // kicsit keskenyebb; a neve ennyivel lejjebb kerül (flS), hogy ne fusson rá
      if (it.kind === 'img' && FLOATY && !reduced && !eI) {
        const sv = X !== null ? flX : flV, st = 0.025 * Math.tanh(Math.abs(sv) / (vh * 2.6));   // (előtte 4%: az érkezést erőszakossá tette)
        if (st > 1e-4) {
          const a0 = scI ? scI[0] : 1, b0 = scI ? scI[1] : 1;
          scI = X !== null ? [a0 * (1 + st), b0 * (1 - 0.35 * st)] : [a0 * (1 - 0.35 * st), b0 * (1 + st)];
          if (X === null) it.flS = st * ih / 2;
        }
      }
      if (it.foc) o.xNow = xNow;                    // a görgetés-hajlítás a kép mostani vízszintes helyével számol
      if (it.kind === 'tester') {                   // a kipróbáló mező helye a képernyőn (koppintáshoz), és a villogó kurzor
        TST.rect = Math.abs(ur) < DL.A + it.h / 2 && ca > 0.5 ? { cx: DL.vw / 2 + xNow, cy: DL.vh / 2 - ur, w: it.w, h: it.h } : null;
        if (TST.focus && (TST.blinkT += dt) > 0.53) { TST.blinkT = 0; TST.caret = !TST.caret; o.redraw(); }
      }
      placeOnPath(o, ur, k, it.kind === 'title' || it.kind === 'desc' ? bendT : bendB, X, scI, flI, Bh);
      // a galéria-sor alulról szélesebb közzel jön, középre érve beáll (a név a képével együtt mozdul)
      // (Patrik: gyorsabban zárjanak össze, és legyen sima: a zárás már a közép alatt ~0,2 képernyőnyire befejeződik,
      // ötödfokú lágyítással, és időben is simítva, hogy a görgetés egyenetlensége ne látsszon rajta)
      const im0 = it.of || it;
      let sp = 0;
      if (im0.sx) {
        const tt = THREE.MathUtils.smootherstep(im0.yc - s, vh * 0.2, vh * 0.58);
        im0.spT = tt;
        if (im0.spV === undefined) im0.spV = tt;
        if (!it.of) im0.spV += (tt - im0.spV) * Math.min(1, dt * 10);
        sp = im0.x * im0.sx * im0.spV;
      }
      // Lebegés: egyetlen nagy, lassú hullám fut végig az egész tartalmon (Patrik: „térben akarnám mindenképp”, „mintha
      // lebegnének kicsit”, „még kisebbre … lehetne egy nagy hullám az egész és nem összevissza”; előtte minden elem
      // a saját ütemében, nagyobban lebegett, még előtte cikcakkban váltakoztak: „elszédülök”). A fázis a képernyőn
      // elfoglalt helytől függ (hullámhossz 1,8 képernyő, ~11 mp-es ütem), így az egymás alatti elemek egy hullám
      // részeként, kis késéssel követik egymást: pár px fel-le és oldalra, alig érezhető dőléssel. Mozgáscsökkentésnél nincs.
      let fx = 0, fy = 0, rx = 0, ry = 0;
      if (!reduced) {
        const th = floatT * 0.57 - 6.2832 * u / (vh * 1.8);
        fy = 4.5 * Math.sin(th); fx = 2.7 * Math.cos(th);              // Patrik: „picit jobban mozoghatnak” (előtte 2,5 / 1,5 px)
        rx = 0.016 * Math.cos(th); ry = 0.011 * Math.sin(th);
        // lebegve a kép a mozgás irányában alig megdől (mint egy lap a vízben): felfelé úszva a teteje kicsit hátrébb
        if (it.kind === 'img' && FLOATY && !eI && X === null) rx -= 0.024 * Math.tanh(flV / (vh * 2.6));
      }
      // Folyékony hover (gépen): mintha az ujjunkat húznánk át a folyadékon (a shader a clipped-ben). A nyom első pontja
      // mindig a kurzornál van (pontosan követi), ~40 ms-onként egy másolat marad hátra, és mind lágyan elhalványul; az
      // elhúzás iránya és mértéke a kurzor (simított) sebességéből, felülről korlátozva. Görgetés és húzás közben nincs új
      // nyom (Patrik: „húzáskor remeg a kép”: a kép mozgott a kurzor alatt). Álló egérnél nincs elhúzás, a nyom elhalványul.
      // belső parallaxis (Patrik a javaslatok közül kérte): a nagy képeken a tartalom 8%-kal nagyobb a keretnél, és a kép
      // helyével arányosan, legfeljebb a ráhagyás ~80%-ával tolódik: lent kicsit feljebb, fent kicsit lejjebb ül a keretben
      // (a sötét szélű képek és a videók nagyítás nélkül, ~3%-kal tolódnak: a betűs plakátok szélén a szöveg nem vágódik le)
      if (it.big && o.bias) {
        const dark = it.darkEdge || it.video, PZ = dark ? 1 : 1.08, room = dark ? 0.03 : (1 - 1 / PZ) / 2 * 0.8;
        let zm = PZ, dy = reduced ? 0 : room * clamp(u / (vh * 0.9), -1, 1);
        // belemerülve a kitartás alatt a kép lassan közelebb jön (legfeljebb 6%), a parallaxis elfogy
        if (it.imm) { zm = lerp(PZ, 1 + 0.06 * (DL.pins[it.pin].hold || 0), eI); dy *= 1 - eI; }
        o.bias.px.value.set(zm, dy);
      }
      if (it.kind === 'img' && o.bias) {
        const cx0 = X !== null ? X : xNow + sp;
        const over = hov && !closing && !lbActive() && Math.abs(hx - cx0) < iw / 2 && Math.abs(hy - ur) < ih / 2 && Math.abs(ur) < DL.A + ih / 2;
        const still = 1 - clamp(Math.abs(bendV) / (vh * 0.25), 0, 1);
        const B = o.bias, tr = B.tr.value, ts = B.ts.value;
        for (let i = 1; i < 8; i++) ts[i] *= Math.exp(-dt * 2.8);              // a nyom elhalványul
        if (o.cm) {                                  // összehasonlító kép: a csúszka / a kaparás (a folyékony hover itt nincs)
          cmpFrame(o, over && still > 0.05, clamp((hx - cx0) / iw + 0.5, 0, 1), clamp((hy - ur) / ih + 0.5, 0, 1), dt,
            Math.abs(ur) < vh * 0.12 && iw > it.w * 0.9, 0.02 * DL.vh * it.w / Math.max(1, iw));   // (a kurzor gyűrűjének sugara a kép px-ében)
        } else if (over && still > 0.05) {
          const tx = clamp((hx - cx0) / iw + 0.5, 0, 1), ty = clamp((hy - ur) / ih + 0.5, 0, 1);
          if (!o.dr || !o.dr.on) o.dr = { on: true, x: tx, y: ty, vx: 0, vy: 0, t: 0 };
          const D = o.dr, ivx = (tx - D.x) / Math.max(dt, 1e-3), ivy = (ty - D.y) / Math.max(dt, 1e-3), f = 1 - Math.exp(-dt * 14);
          D.vx += (ivx - D.vx) * f; D.vy += (ivy - D.vy) * f; D.x = tx; D.y = ty;
          // az elhúzás (uv): a sebesség × 0,026 s, legfeljebb ~1,4% a kép magasságában (Patrik: „lehet kicsit intenzívebb”;
          // előtte 0,018 s, 0,9%)
          let dx = D.vx * 0.026, dy = D.vy * 0.026;
          const L = Math.hypot(dx * B.asp.value, dy), MX = 0.014;
          if (L > MX) { dx *= MX / L; dy *= MX / L; }
          tr[0].set(tx, ty, dx * still, dy * still); ts[0] = 1;
          D.t += dt;
          if (D.t > 0.04) {                                                     // egy másolat hátramarad a nyomban
            D.t = 0;
            for (let i = 7; i > 1; i--) { tr[i].copy(tr[i - 1]); ts[i] = ts[i - 1]; }
            tr[1].copy(tr[0]); ts[1] = ts[0];
          }
        } else {
          if (o.dr) o.dr.on = false;
          ts[0] *= Math.exp(-dt * 6);
        }
      }
      // belemerülve a kép a kurzor felé kicsit megbillen (térhatás), mintha a kezünkben fordítanánk
      if (eI > 0 && hov && !reduced) {
        const tX = clamp(hy / (DL.vh * 0.5), -1, 1) * 0.012 * eI, tY = clamp(hx / (DL.vw * 0.5), -1, 1) * 0.016 * eI;   // kicsi: a perspektíva a közelebbi szélét nagyítja, ne lógjon ki a keretből
        o.tlX = (o.tlX || 0) + (tX - (o.tlX || 0)) * (1 - Math.exp(-dt * 4));
        o.tlY = (o.tlY || 0) + (tY - (o.tlY || 0)) * (1 - Math.exp(-dt * 4));
        rx -= o.tlX; ry += o.tlY;
      } else if (o.tlX || o.tlY) { o.tlX *= Math.exp(-dt * 4); o.tlY *= Math.exp(-dt * 4); rx -= o.tlX; ry += o.tlY; }
      o.holder.rotation.x = rx; o.holder.rotation.y = ry;
      o.holder.position.set(((X !== null ? 0 : xNow + sp) + fx) * k, fy * k, -ur * Math.sin(rx) * k);
      if (it.kind === 'img') o.scr = { cx: DL.vw / 2 + (X !== null ? X : xNow + sp) + fx, cy: DL.vh / 2 - ur - fy, w: iw, h: ih };   // a kép helye a képernyőn (a nagyításhoz)
      // belemerüléskor a többi tartalom elhalványul (csak a kép és körülötte a hullám marad); a fókusz-képek és a galéria
      // kicsiben / érkezőben halványabbak
      let a = ca * (it.imm ? 1 : 1 - immE) * focA;
      if (it.kind === 'label') {                     // a név: 72%-os fehér, a képe fölé vitt kurzorra finoman felragyog
        const im = it.of, ui = s - im.yc + (im.flD || 0);
        const over = hov && !lbActive() && Math.abs(hx - im.x - sp) < im.w / 2 && Math.abs(hy - ui) < im.h / 2 && Math.abs(ui) < DL.A + im.h / 2;
        o.hv = (o.hv || 0) + ((over ? 1 : 0) - (o.hv || 0)) * Math.min(1, dt * 7);
        if (o.waveU) {                               // a hullám a hover kezdetétől fut; mozgáscsökkentésnél egyenletes fény
          o.hvT = over || o.hv > 0.02 ? (o.hvT || 0) + dt : 0;
          o.waveU.uWt.value = o.hvT; o.waveU.uWk.value = reduced ? 0 : 1;
        }
        a = ca * (0.72 + 0.28 * o.hv) * (1 - immE) * focA;
      }
      // betöltés: amíg a kép / videó nem töltött be, és már egy ideje a képernyőn van (0,3 s), a helyőrző jön elő (pulzáló
      // belső ragyogás, „loading...”); betöltve a kép lágyan megjelenik, a helyőrző elhalványul
      if (it.kind === 'img') {
        if (!o.loaded) o.phT += dt;
        else if (o.ldA < 1) o.ldA = Math.min(1, o.ldA + dt / 0.45);
        const tg = !o.loaded && o.phT > 0.3 ? 1 : 0;
        o.phA += (tg - o.phA) * (1 - Math.exp(-dt * (tg ? 5 : 8)));
        if (o.phA > 0.003 && !o.ph) makePlaceholder(o);
        if (o.ph) {
          if (o.loaded && o.phA < 0.003) dropPlaceholder(o);
          else { o.ph.mat.uniforms.uA.value = a * o.phA; o.ph.mat.uniforms.uPulse.value = 0.5 - 0.5 * Math.cos(floatT * 3.93); }   // ~1,6 s-os lélegzés
        }
        a *= ease(o.ldA);
        if (o.lbHide) a = 0;                         // nagyítva (lightbox) a helyén nem látszik, a nagy kép onnan nő ki
      }
      o.mats.forEach(m => { m.opacity = a; });
      if (o.glowMat) o.glowMat.opacity = ca * o.hv * (reduced ? 0.55 : 0.85) * (1 - immE) * focA;   // hullámmal a csúcs erősebb
    }
    if (o.video) {                                   // a közepéhez ért → egyszer lejátszódik; ha messze elment, vissza az elejére
      // az S-íven érkező telefonképernyő már akkor indul, amikor lent beér a képbe (kicsiben kezd felépülni, nagyban fejeződik be;
      // különben a várakozó első kocka üres szürke lapnak látszott)
      const v = o.video, here = it.foc ? uD > -vh * 0.45 && uD < vh * 0.3 : Math.abs(u) < vh * 0.3;
      const now = performance.now(), uR = it.foc ? uD : u;
      if (it.loop) {
        // ismétlődő animáció (Patrik GIF-jei): szól, amíg a képernyőn van (a galéria nem áll meg miatta), és ott folytatja,
        // ahol abbahagyta; a képernyőn kívül áll, hogy ne dolgozzon feleslegesen (dekódolás, feltöltés a GPU-ra)
        const vis = !closing && Math.abs(uR) < vh * 0.8;
        if (vis && v.paused && now > (o.retryAt || 0)) {
          o.played = true;
          const pr = v.play();
          if (pr && pr.catch) pr.catch(() => { o.retryAt = performance.now() + 400; });   // nem indult: kicsit később újra
        } else if (!vis && !v.paused) v.pause();
      } else {
        // delay: egy sorban egymás után indulnak (pl. a Kurwa három képernyője balról jobbra)
        if (!here) o.hereAt = 0; else if (!o.hereAt) o.hereAt = now;
        if (here && !o.played && !closing && now > (o.retryAt || 0) && now - o.hereAt >= (it.delay || 0) * 1000) {
          o.played = true; o.playAt = now; try { v.currentTime = 0; } catch (_) {}
          const pr = v.play();
          if (pr && pr.catch) pr.catch(() => { o.played = false; o.retryAt = performance.now() + 400; });   // nem indult: kicsit később újra
        }
        // Patrik: „az alkalmazásos videó le se játszódik”: ha a böngésző (pl. energiatakarékosan) a lejátszás kérése után
        // megállította, vagy el sem indult, és a videó nem ért a végére, újrakérjük (legfeljebb 1 mp-enként)
        if (o.played && here && !closing && v.paused && !v.ended && now - (o.playAt || 0) > 1000) {
          o.playAt = now;
          const pr = v.play(); if (pr && pr.catch) pr.catch(() => {});
        }
        // messze lent (visszagörgetve): vissza az elejére, újra lejátszódik; messze fent (továbbgörgetve): az utolsó kockáján
        // marad, így visszafelé jövet nem üres lapként érkezik
        if (o.played && uR < -vh * 1.1) { o.played = false; v.pause(); try { v.currentTime = 0; } catch (_) {} }
        else if (o.played && uR > vh * 1.1 && !v.paused) { v.pause(); if (!v.loop && v.duration) try { v.currentTime = Math.max(0, v.duration - 0.05); } catch (_) {} }
      }
      // (nem frissítjük kockánként: a three.js VideoTexture-je csak akkor tölt fel, ha a videó tényleg új képkockát adott
      // — requestVideoFrameCallback —; a korábbi minden-kockás needsUpdate miatt három videó egyszerre ~560 MB/s feltöltést
      // jelentett, és gyengébb laptopon akadt; Patrik)
    }
  });
  // a csúszka fölött a gomb maga a kurzor: a kurzor gyűrűje eltűnik (különben a gombra ült, kettős karika lett)
  setCursorHide(cmpHover);
  // a nagyítás rugója (a kártyák helyének frissítése után); a projekt csukásakor azonnal vége
  if (closing && lbActive()) lbReset();
  lbUpdate(dt, reduced);
}

export function disposeDrum() {
  lbReset();
  cmpHover = false; setCursorHide(false);
  items.forEach(o => {
    if (o.ph) o.ph.mat.dispose();
    if (o.video) { o.video.pause(); o.video.removeAttribute('src'); o.video.load(); o.video.remove(); }
    o.geo.dispose(); if (o.extraGeo) o.extraGeo.dispose(); if (o.extraGeo2) o.extraGeo2.dispose(); o.mats.forEach(m => m.dispose()); o.texs.forEach(t => t.dispose());
  });
  if (body) { body.geo.dispose(); body.mat.dispose(); body.bmat.dispose(); if (body.tint) { body.tint.mesh.geometry.dispose(); body.tint.mat.dispose(); } }
  items = []; body = null; DL = null; group = null;
  setWaveFrame(null); setWaveBoost(1);
  if (TST.input) { TST.input.blur(); TST.input.remove(); }
  TST.input = TST.o = TST.rect = null; TST.focus = false;
}

/* ---------- Előmelegítés (js/warmup.js) ---------- */
// A projekt-oldal anyagaiból egy-egy mintapéldány (ugyanazokkal a függvényekkel összerakva, mint a valódiak): a programjuk
// a betöltő alatt lefordul, és mivel ezek sosem dobódnak el, bezáráskor sem törlődik. Előtte a megnyitáskor, görgetés
// közben (az első kép, videó, név, szöveg) és minden újranyitáskor újra fordult, és ilyenkor akadt. Új anyagfajtánál ide is
// fel kell venni (a böngészős profil a ?perf mérővel mutatja, ha valami később fordul).
{
  const tx = new THREE.Texture(), pg = new THREE.PlaneGeometry(1, 1);
  const wg = new THREE.BufferGeometry();          // a szavak lapjai: csúcsszín RGBA-val (mint a layoutWords-ben)
  wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  wg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(8), 2));
  wg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16), 4));
  const basic = o => new THREE.MeshBasicMaterial(Object.assign({ map: tx, transparent: true, depthWrite: false }, o));
  const vt = new THREE.VideoTexture(document.createElement('video'));
  const cmB = biasU(1, 0, new THREE.Vector3());    // összehasonlító kép (Water): saját program (drumClipC)
  cmB.cm = cmpUniforms(tx, 1, 1, 1);
  const mats = [
    clipped(basic(), biasU(1, 0, new THREE.Vector3())),                              // kép
    clipped(basic(), cmB),                                                           // összehasonlító kép
    clipped(basic({ map: vt, alphaMap: tx }), biasU(1, 1, new THREE.Vector3())),       // videó (alfa-maszkkal)
    clipped(basic(), null),                                                          // cím, név, szöveg, próbamező
    clipped(basic(), null, LOD_BIAS),                                                // névszalag
    basic(),                                                                         // a kivezetés szavai (vágás nélkül)
    waveGlow(clipped(basic({ blending: THREE.AdditiveBlending, opacity: 0 }), null), { uWt: { value: 0 }, uWw: { value: 1 }, uWk: { value: 1 } }),   // a név fényudvara
    new THREE.ShaderMaterial({ vertexShader: pillImageVS, fragmentShader: TINT_FS, transparent: true, depthWrite: false }),   // a projekt színe
    new THREE.ShaderMaterial({ vertexShader: phVS, fragmentShader: phFS, transparent: true, depthWrite: false }),              // helyőrző
  ];
  warmExtra.push(...mats.map(m => new THREE.Mesh(pg, m)));
  // a széthúzott / betűnkénti szöveg lapjai (csúcsszínnel, mip-eltolással)
  warmExtra.push(new THREE.Mesh(wg, clipped(basic({ vertexColors: true }), null, LOD_BIAS)));
}
