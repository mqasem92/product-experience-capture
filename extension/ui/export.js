import { build } from '../package/package.js';
const $ = id => document.getElementById(id);
const rec = new URLSearchParams(location.search).get('rec') || (await chrome.storage.local.get('last')).last;
try {
  if (!rec) throw new Error('there is no recording yet');
  const { blob, name, summary: s } = await build(rec), a = $('save');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  $('status').textContent = 'Saved as ' + name + ' in your downloads.'; $('again').hidden = false;
  const facts = [['Page', s.title], ['Actions', s.actions], ['Screens', s.screens], ['Size', (s.bytes / 1e6).toFixed(1) + ' MB'], ...(s.missing ? [['Files not captured', s.missing]] : []), ...s.limits.map(l => ['Note', l])];
  $('facts').replaceChildren(...facts.flatMap(([k, v]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = k; d.textContent = v; return [t, d]; })); $('facts').hidden = false;
} catch (e) { $('status').textContent = 'The package could not be created: ' + e.message; }
