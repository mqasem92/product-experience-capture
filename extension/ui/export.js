import { build } from '../package/package.js';
import * as db from '../store/db.js';
const $ = id => document.getElementById(id), make = (t, text) => { const e = document.createElement(t); if (text) e.textContent = text; return e; };
const rec = new URLSearchParams(location.search).get('rec') || (await chrome.storage.local.get('last')).last;

async function save() {
  try {
    if (!rec) throw new Error('there is no recording yet');
    $('status').textContent = 'Preparing the package…';
    const { blob, name, summary: s } = await build(rec), a = $('save');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    $('status').textContent = 'Saved as ' + name + ' in your downloads.'; $('again').hidden = false;
    const facts = [['Page', s.title], ['Actions', s.actions], ['Screens', s.screens], ...(s.tabs > 1 ? [['Tabs', s.tabs]] : []), ...(s.marks ? [['Marks', s.marks]] : []), ['Size', (s.bytes / 1e6).toFixed(1) + ' MB'], ...(s.missing ? [['Files not captured', s.missing]] : []), ...s.limits.map(l => ['Note', l])];
    $('facts').replaceChildren(...facts.flatMap(([k, v]) => [make('dt', k), make('dd', String(v))])); $('facts').hidden = false;
  } catch (e) { $('status').textContent = 'The package could not be created: ' + e.message; }
}
const marks = rec ? (await db.all('marks', rec)).sort((a, b) => a.at - b.at) : [];
if (!marks.length) await save();
else {
  const visits = new Map((await db.all('visits', rec)).map(v => [v.id, v]));
  $('status').textContent = 'Ready to save.'; $('review').hidden = false; $('make').onclick = save;
  $('marks').replaceChildren(...marks.map(m => {
    const li = make('li'), note = make('textarea'), del = make('button', 'Remove');
    note.value = m.note || ''; note.placeholder = 'Note (optional)'; note.setAttribute('aria-label', 'Note');
    note.onchange = () => db.update('marks', [rec, m.id], x => x && { ...x, note: note.value.trim() });
    del.onclick = async () => { await db.remove('marks', [rec, m.id]); li.remove(); };
    li.append(make('strong', m.target ? m.target.name || m.target.tag : 'The whole screen'), make('small', (visits.get(m.visit) || {}).title || ''), note, del); return li;
  }));
}
