// Belépési pont: a modulok betöltése és a kockánkénti frissítés sorrendje
// (a Three.js az index.html-ből jön globális THREE-ként)
import { startLoop } from './scene.js';
import { updatePills } from './pills.js';
import { updateWaves } from './waves.js';
import './panel.js';
import { actx, updateAudio } from './audio.js';
import { plUpdate, updateTime } from './player.js';
import { updateProject } from './project.js';
import { updateCursor } from './cursor.js';
import { ctUpdate } from './contact.js';
import { lgUpdate } from './langswitch.js';
import { uiSlideUpdate } from './uislide.js';
import { fltUpdate } from './filter.js';             // kategória-szűrő bal fent
import { backUpdate, touchUpdate, iconsUpdate } from './backglass.js';
import { updateHero } from './hero.js';
import './perf.js';                                  // ?perf: teljesítmény-mérő (FPS, felbontás, szóló videók)
import { PROJECTS, START, DETAIL_TEST } from './config.js';
import { prefetchAll } from './preload.js';
import { warmUp } from './warmup.js';               // shaderek, textúrák előre (a betöltő álló szakaszában)
import { preloadHeap } from './heap.js';

// előtöltés (Patrik: „törekedjünk arra, hogy mindig jól be legyenek töltve a képek”): az oldal betöltése után ~6 mp-cel,
// tétlen időben, egyenként minden projekt képe (előbb a középen álló projekté)
const det = p => (p.detail ? Object.assign({}, DETAIL_TEST, p.detail) : DETAIL_TEST);
// (a modulok a betöltő végén futnak le, js/gate.js: addigra a load esemény már lefuthatott)
// a halom fizikája (Matter.js) is tétlen időben töltődik be: előtte az első projektnyitáskor, a nyitás közben futott le
const prefetchLater = () => setTimeout(() => {
  prefetchAll([det(PROJECTS[START]), ...PROJECTS.map(det)]);
  (window.requestIdleCallback || (f => setTimeout(f, 300)))(() => preloadHeap());
}, 6000);
if (document.readyState === 'complete') prefetchLater(); else addEventListener('load', prefetchLater);

startLoop(dt => {
  updatePills(dt);           // hover, görgetés, pillek
  updateWaves(dt);           // a hullámok Középre eltolása
  updateCursor(dt);          // egérfény (folyékony nyom, a kurzor kis fénye)
  updateAudio(dt);           // zenei reakció: hullámok, logó, pulzálás
  if (actx) updateTime();    // idősáv
  uiSlideUpdate();           // a sarokelemek becsúszása (a pillek felúszása után)
  plUpdate(dt);              // a lejátszó blobja
  ctUpdate(dt);              // a névjegy-blob jobb felül
  fltUpdate(dt);             // a kategória-szűrő bal fent
  lgUpdate(dt);              // a HU / EN váltó jobb alul
  backUpdate(dt);            // a Vissza gomb üvege
  touchUpdate(dt);           // a GET IN TOUCH gomb üvege (a projekt-oldal végén)
  iconsUpdate(dt);           // a lejátszó és a névjegy kis gombjai: a kurzor a formájukat veszi fel
  updateProject(dt);         // projekt-aloldal: domború sorok, galéria
  updateHero(dt);            // hero: a logó fénye a szövegen (a betöltő után, a pillek előtt)
});

// előmelegítés: a shaderek és a textúrák még a betöltő alatt; a betöltő csak ezután ér véget (intro.js)
warmUp().catch(e => console.warn('warmup', e)).finally(() => { const I = window.MPIntro; if (I && I.setReady) I.setReady(); });
