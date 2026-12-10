import { build } from '../package/package.js';
import * as db from '../store/db.js';
import { Resources } from '../background/resources.js';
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
// files the page showed but this extension had no access to: their sites can be allowed now
const head = rec && await db.get('recordings', [rec]), seen = (head && head.loaded) || {};
let lost = rec ? (await db.all('resources', rec)).filter(r => r.error && (r.retry || r.url) && seen[r.key] < 400) : [];
const sites = [...new Set(lost.flatMap(r => { try { const u = new URL(r.retry || r.url); return /^https?:$/.test(u.protocol) ? [u.protocol + '//' + u.hostname + '/*'] : []; } catch { return []; } }))];
if (lost.length && sites.length) {
  $('what').textContent = lost.length + (lost.length === 1 ? ' file' : ' files') + ' the page showed, such as icons, could not be saved. Site: ' + sites.map(s => new URL(s.replace('*', '')).hostname).join(', ') + '.';
  $('lost').hidden = false;
  $('fetch').onclick = async () => {
    if (!await chrome.permissions.request({ origins: sites })) return;
    $('fetch').disabled = true; $('status').textContent = 'Getting the files…';
    const files = new Resources(rec), done = await Promise.all(lost.map(r => files[r.kind === 'sheet' ? 'sheet' : 'file']({ key: r.key, url: r.retry || r.url })));
    lost = lost.filter((r, i) => done[i].error); await files.idle();
    $('fetch').disabled = false; $('what').textContent = lost.length ? lost.length + ' could not be saved from there either.' : 'All of them are saved now.'; $('fetch').hidden = !lost.length;
    $('status').textContent = 'Ready to save.';
  };
}
if (!marks.length && $('lost').hidden) await save();
else {
  const visits = new Map((await db.all('visits', rec)).map(v => [v.id, v]));
  $('status').textContent = 'Ready to save.'; $('review').hidden = false; $('marked').hidden = !marks.length; $('make').onclick = save;
  $('marks').replaceChildren(...marks.map(m => {
    const li = make('li'), note = make('textarea'), del = make('button', 'Remove');
    note.value = m.note || ''; note.placeholder = 'Note (optional)'; note.setAttribute('aria-label', 'Note');
    note.onchange = () => db.update('marks', [rec, m.id], x => x && { ...x, note: note.value.trim() });
    del.onclick = async () => { await db.remove('marks', [rec, m.id]); li.remove(); };
    li.append(make('strong', m.target ? m.target.name || m.target.tag : 'The whole screen'), make('small', (visits.get(m.visit) || {}).title || ''), note, del); return li;
  }));
}
