// Kategória-szűrő a bal felső sarokban (Patrik: „bal felülre ennek a helyére egy bepipálható szűrőt szeretnék, és azt
// mutatná, amit meg akar nézni valaki, és kategóriánként van bontva, pl. print, video stb.”; előtte itt a „Patrik Madarász
// / Munkák / Válogatás” felirat volt). Felül a „Mind” sor (be van jelölve, ha nincs szűrés), alatta a kategóriák a
// PROJECTS sorrendjében, mellettük a projektek száma. Semmi bejelölve = mind látszik; a bejelöltek együtt (VAGY).
// A tornyot a pills.js setFilter-e rendezi át. Telefonon csak a fejléc látszik, koppintásra nyílik le a lista.
import { PROJECTS } from './config.js';
import { setFilter } from './pills.js';
import { tr, onLang } from './lang.js';

const root = document.getElementById('flt');
const cats = [...new Set(PROJECTS.map(p => p.cat))];
const count = c => PROJECTS.filter(p => p.cat === c).length;
const sel = new Set();

const head = document.createElement('button');
head.type = 'button'; head.className = 'flt-h'; head.setAttribute('aria-expanded', 'false');
const list = document.createElement('div');
list.className = 'flt-l'; list.id = 'fltList'; head.setAttribute('aria-controls', list.id);
root.append(head, list);

function row(label, n, all) {
  const l = document.createElement('label'); l.className = 'flt-i' + (all ? ' flt-all' : '');
  const inp = document.createElement('input'); inp.type = 'checkbox';
  const box = document.createElement('i'); box.setAttribute('aria-hidden', 'true');
  const t = document.createElement('span'); t.textContent = label;
  const c = document.createElement('em'); c.textContent = n;
  l.append(inp, box, t, c); list.append(l);
  return { inp, t };
}
const allRow = row('', PROJECTS.length, true);
const rows = cats.map(c => ({ c, ...row(c, count(c), false) }));

function sync() {
  allRow.inp.checked = sel.size === 0;
  rows.forEach(r => { r.inp.checked = sel.has(r.c); });
  head.querySelector('b').textContent = sel.size ? `(${sel.size})` : '';
  setFilter(sel);
}
allRow.inp.addEventListener('change', () => { sel.clear(); sync(); });
rows.forEach(r => r.inp.addEventListener('change', () => {
  if (r.inp.checked) sel.add(r.c); else sel.delete(r.c);
  if (sel.size === cats.length) sel.clear();       // mind bejelölve = nincs szűrés
  sync();
}));

// telefonon a fejléc nyitja / csukja a listát
head.addEventListener('click', () => {
  const open = !root.classList.contains('open');
  root.classList.toggle('open', open); head.setAttribute('aria-expanded', String(open));
});

function texts() {
  head.innerHTML = '';
  head.append(tr({ hu: 'Szűrő', en: 'Filter' }) + ' ', Object.assign(document.createElement('b'), { textContent: sel.size ? `(${sel.size})` : '' }));
  allRow.t.textContent = tr({ hu: 'Mind', en: 'All' });
  root.setAttribute('aria-label', tr({ hu: 'Projektek szűrése kategória szerint', en: 'Filter projects by category' }));
}
texts();
onLang(texts);
allRow.inp.checked = true;
