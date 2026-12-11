// Glass panel (jobb felső gomb): a Figma Glass effekt csúszkái + Forgás + Hullám beállítások
import { S, DEFAULTS } from './config.js';
import { canvas, U } from './scene.js';
import { WU } from './waves.js';
import { requestGeoRebuild, applyTints } from './pills.js';
import { requestCardRebuild } from './project.js';
import { bevelOf } from './glassgeo.js';

const panel = document.getElementById('panel'), panelBtn = document.getElementById('panelBtn');
const CTL = ['ang', 'int', 'refr', 'depth', 'thick', 'rim', 'disp', 'frost', 'splay', 'spin', 'react', 'wlight', 'wpush', 'wshift', 'wspeed', 'surge', 'pjTint', 'whug', 'whugw'];
function applySettings() {
  U.uLightAng.value = S.ang;
  U.uLightInt.value = S.int / 100;
  U.uRefr.value = S.refr / 100;
  U.uDisp.value = S.disp / 100;
  U.uFrost.value = S.frost / 100;
  U.uSplay.value = S.splay / 100;
  U.uThick.value = bevelOf(S.depth / 100) / bevelOf(0.55);   // Depth 55-nél 1 (a megszokott törés)
  U.uRim.value = S.rim / 100;
  U.uGlowOn.value = S.glow ? 1 : 0;
  document.getElementById('c-glow').checked = S.glow;
  U.uReal.value = S.realGlass ? 1 : 0;
  document.getElementById('c-real').checked = S.realGlass;
  document.getElementById('c-pjtext').checked = S.pjTextStill;
  document.getElementById('c-pjlight').checked = S.pjLight;
  document.getElementById('c-pjliquid').checked = S.pjLiquid;
  requestGeoRebuild();
  requestCardRebuild();                       // a projekt-kártyák (a galéria is) ugyanazt a peremet kapják
  document.getElementById('c-bpm').checked = S.bpmSync;
  WU.uStyle.value = S.wstyle;
  [0, 1, 2].forEach(v => document.getElementById('ws-' + v).setAttribute('aria-pressed', String(S.wstyle === v)));
  [0, 1, 2].forEach(v => document.getElementById('pm-' + v).setAttribute('aria-pressed', String(S.pjMode === v)));
  [0, 1].forEach(v => document.getElementById('cm-' + v).setAttribute('aria-pressed', String((S.cmpMode | 0) === v)));
  [0, 1, 2, 3, 4].forEach(v => document.getElementById('wt-' + v).setAttribute('aria-pressed', String((S.wTint | 0) === v)));
  applyTints();
  CTL.forEach(k => {
    const el = document.getElementById('c-' + k);
    el.value = S[k];
    el.nextElementSibling.textContent = k === 'ang' ? S[k] + '°' : (k === 'int' || k === 'pjTint' ? S[k] + '%' : S[k]);
  });
}
CTL.forEach(k => document.getElementById('c-' + k).addEventListener('input', e => { S[k] = +e.target.value; applySettings(); }));
document.getElementById('c-bpm').addEventListener('change', e => { S.bpmSync = e.target.checked; });
document.getElementById('c-glow').addEventListener('change', e => { S.glow = e.target.checked; applySettings(); });
document.getElementById('c-real').addEventListener('change', e => { S.realGlass = e.target.checked; applySettings(); });
document.getElementById('c-pjtext').addEventListener('change', e => { S.pjTextStill = e.target.checked; });
document.getElementById('c-pjlight').addEventListener('change', e => { S.pjLight = e.target.checked; });
document.getElementById('c-pjliquid').addEventListener('change', e => { S.pjLiquid = e.target.checked; });   // kockánként olvassa
[0, 1, 2].forEach(v => document.getElementById('ws-' + v).addEventListener('click', () => { S.wstyle = v; applySettings(); }));
[0, 1, 2].forEach(v => document.getElementById('pm-' + v).addEventListener('click', () => { S.pjMode = v; applySettings(); }));   // nyitott projektnél azonnal átépül
[0, 1].forEach(v => document.getElementById('cm-' + v).addEventListener('click', () => { S.cmpMode = v; applySettings(); }));   // a Water összehasonlító képe: kockánként olvassa
[0, 1, 2, 3, 4].forEach(v => document.getElementById('wt-' + v).addEventListener('click', () => { S.wTint = v; applySettings(); }));   // a Water pill színe hoverre
document.getElementById('reset').addEventListener('click', () => { Object.assign(S, DEFAULTS); applySettings(); });
// Másolás: az aktuális beállítások JSON-ként a vágólapra (ebből lesz az új DEFAULTS)
document.getElementById('copy').addEventListener('click', async e => {
  const btn = e.currentTarget, txt = JSON.stringify(S);
  try { await navigator.clipboard.writeText(txt); btn.textContent = 'Másolva'; }
  catch (_) { window.prompt('Másold ki és küldd el:', txt); }
  setTimeout(() => { btn.textContent = 'Másolás'; }, 1500);
});
panelBtn.addEventListener('click', () => {
  const open = panel.hidden;
  panel.hidden = !open; panelBtn.setAttribute('aria-expanded', String(open));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; panelBtn.setAttribute('aria-expanded', 'false'); } });
// a gomb rejtve van (Patrik: „ne zavarjon ott”): a panel Ctrl+X-re nyílik / csukódik. Szövegmezőben vagy kijelölt
// szövegnél nem nyúlunk hozzá, ott maradjon a kivágás.
document.addEventListener('keydown', e => {
  if (!e.ctrlKey || e.altKey || e.metaKey || (e.key !== 'x' && e.key !== 'X' && e.code !== 'KeyX')) return;
  const t = e.target;
  if (t && (t.isContentEditable || (t.tagName === 'INPUT' && !/^(range|checkbox|button)$/.test(t.type)) || t.tagName === 'TEXTAREA')) return;
  const sel = window.getSelection && window.getSelection();
  if (sel && String(sel).length) return;
  e.preventDefault();
  const open = panel.hidden;
  panel.hidden = !open; panelBtn.setAttribute('aria-expanded', String(open));
});
// a színpadra kattintás becsukja a panelt
canvas.addEventListener('pointerdown', () => {
  if (!panel.hidden) { panel.hidden = true; panelBtn.setAttribute('aria-expanded', 'false'); }
});
applySettings();
