/** The Recordings page: review, save, continue and delete recordings; and the settings (#settings). */
import * as db from '../store/db.js';
import { build } from '../package/package.js';
import { journey } from '../package/journey.js';
import { Resources } from '../background/resources.js';
import { Preview } from './preview.js';
import { siteAccess } from './sites.js';
import { $, ask, el, icon, theme, settings, setSetting, many, mb, clock, when, words } from './common.js';
await theme();
const param = new URLSearchParams(location.search);
let list = [], cur = param.get('rec'), at = 0, visits = [], preview = null, saving = false;

// ---- small things ----
let toastDue;
function toast(text, label, fn) { const t = $('toast'); t.replaceChildren(el('span', null, text), ...(label ? [el('button', { onclick: () => { t.hidden = true; fn(); } }, label)] : [])); t.hidden = false; clearTimeout(toastDue); toastDue = setTimeout(() => { t.hidden = true; }, 6000); }
const sure = (title, text, yes) => new Promise(r => { const d = $('sure'), end = v => () => { d.close(); r(v); }; d.replaceChildren(el('p.big', null, title), el('p.soft', null, text), el('div', null, el('button.gh', { onclick: end(false) }, 'Keep it'), el('button.danger#yes', { onclick: end(true) }, yes))); d.oncancel = () => r(false); d.showModal(); });
const problem = e => toast('That did not work: ' + (e && e.message || e));
const run = fn => async (...a) => { try { await fn(...a); } catch (e) { problem(e); } };
const name = r => r.title || r.host || 'Recording';

// ---- the list ----
async function load() { list = await ask({ t: 'recordings' }); if (!list.some(r => r.rec === cur)) { cur = (list.find(r => !r.now) || list[0] || {}).rec; at = 0; } }
function state(r) { return r.now ? ['w', 'Recording now'] : r.full ? ['w', 'Stopped: no space left'] : r.interrupted ? ['w', 'Interrupted, can be continued'] : r.saved ? ['k', 'File saved'] : ['w', 'Not saved as a file yet']; }
function drawList() {
  $('list').replaceChildren(...list.map(r => { const [c, t] = state(r); return el('button.rc' + (r.rec === cur ? '.on' : ''), { 'aria-current': r.rec === cur ? 'true' : null, onclick: run(async () => { cur = r.rec; at = 0; await open(); }) }, el('b', null, name(r)), el('small', null, when(r.started)), el('small.' + c, null, t)); }));
}

// ---- one recording ----
async function read() { const all = await db.all('visits', cur); visits = await journey(all, await db.all('marks', cur), async sha => { const gz = await db.get('states', [cur, sha]); return gz ? JSON.parse(await new Response(gz.stream().pipeThrough(new DecompressionStream('gzip'))).text()) : null; }); at = Math.max(0, Math.min(at, visits.length - 1)); return all.filter(v => v.removed).length; }
let gone = 0, missing = [];
async function open() {
  await load(); drawList(); const r = list.find(x => x.rec === cur), box = $('detail');
  if (preview) { preview.close(); preview = null; }
  $('library').classList.toggle('none', !list.length);
  if (!r) { $('list').replaceChildren(); box.replaceChildren(el('div.empty', null, el('img', { src: '../icons/128.png', alt: '' }), el('h2', null, 'No recordings yet'), el('p.soft', null, 'Open the product you want to record, then choose Start recording in the extension.'))); return; }
  if (r.now) { box.replaceChildren(el('div.empty', null, el('h2', null, 'This recording is still running'), el('p.soft', null, 'Stop it from the toolbar or the extension, then review it here.'))); return; }
  if (r.pending) await Promise.race([finish(), new Promise(f => setTimeout(f, 8000))]);
  gone = await read(); missing = await lost(); draw();
}
// files a stopped worker had not finished
async function finish() { const R = new Resources(cur); await R.restore(); await R.idle(); }
// files the page showed but the recording had no access to: their sites can be allowed now
async function lost() { const head = await db.get('recordings', [cur]), seen = head.loaded || {}; return (await db.all('resources', cur)).filter(x => x.error && (x.retry || x.url) && seen[x.key] < 400); }
const siteOf = r => { try { const u = new URL(r.retry || r.url); return /^https?:$/.test(u.protocol) ? u.protocol + '//' + u.hostname + '/*' : null; } catch { return null; } };

function draw() {
  const r = list.find(x => x.rec === cur), box = $('detail');
  const sites = [...new Set(missing.map(siteOf).filter(Boolean))];
  preview = null;
  const shot = el('div.shot'), over = el('div.marks');
  const tools = [el('button.gh.icon#delete', { title: 'Delete recording', 'aria-label': 'Delete recording', onclick: run(() => remove(r)) }, icon('trash')), r.interrupted ? el('button.gh#continue', { onclick: run(() => again(r)) }, 'Continue') : null, el('button.go#make', { onclick: run(() => save(r)), disabled: !visits.length }, icon('save'), 'Save file')];
  box.replaceChildren(el('div.top', null, el('div', null, el('p.big', null, name(r)), el('p.soft', null, [r.ms ? clock(r.ms) + ' long' : null, many(visits.length, 'screen'), many(visits.reduce((n, v) => n + v.marks.length, 0), 'mark'), mb(r.bytes) + ' MB'].filter(Boolean).join(', '))), ...tools.filter(Boolean)),
    ...(missing.length && sites.length ? [el('div.note#lost', null, el('b', null, missing.length === 1 ? '1 file could not be saved' : missing.length + ' files could not be saved'), el('span#what', null, 'The page showed them, for example as icons. They come from ' + sites.map(s => new URL(s.replace('*', '')).hostname).join(', ') + '.'), el('br'), el('button.go#fetch', { onclick: run(() => fetchLost(sites)) }, 'Allow and get them'))] : []),
    ...(visits.length ? [el('div.view', null, el('div.frame', null, shot, over), el('div.steps', null, visits.map((v, i) => el('button' + (v.marks.length ? '.m' : ''), { onclick: () => pick(i), 'aria-label': 'Screen ' + (i + 1) + ': ' + said(v) + (v.marks.length ? ', marked' : '') }, el('b', null, String(i + 1)), el('span', null, said(v))))))] : [el('div.empty', null, el('h2', null, 'No screens'), el('p.soft', null, 'Nothing was captured in this recording.'))]),
    el('div.info'));
  if (visits.length) { preview = new Preview(cur, shot); pick(at); }
}
const said = v => words({ kind: v.kind, action: v.action && { ...v.action, name: v.action.target && v.action.target.name } });
const pick = run(async i => {
  at = i; const v = visits[i], p = preview, buttons = [...document.querySelectorAll('.steps button')];
  buttons.forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); buttons[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const R = list.find(x => x.rec === cur);
  document.querySelector('.info').replaceChildren(
    el('div', null, el('h3', null, 'Screen ' + (i + 1) + ' of ' + visits.length), el('p.soft', null, said(v)), ...(v.limits || []).map(l => el('p.fine', null, 'Note: ' + l + '.')),
      visits.length > 1 ? el('button.lk#removeScreen', { onclick: run(() => removeScreen(v)) }, 'Remove this screen') : null, gone ? el('div', null, el('button.lk#restore', { onclick: run(restore) }, 'Bring back removed screens')) : null),
    el('div', null, el('h3', null, v.marks.length ? 'Marked on this screen' : 'Nothing marked on this screen'), ...v.marks.map((m, n) => {
      const input = el('input', { value: m.note || '', placeholder: 'Add a note (optional)', onchange: () => db.update('marks', [cur, m.id], x => x && { ...x, note: input.value.trim() }).then(() => { m.note = input.value.trim(); }, problem) });
      return el('div.mn', null, el('b', null, String(n + 1)), el('label', null, m.target ? m.target.name || 'Marked' : 'The whole screen', input), el('button.ic', { 'aria-label': 'Remove mark', title: 'Remove mark', onclick: run(() => removeMark(m)) }, icon('close')));
    })));
  const W = Math.max(320, Math.min(document.querySelector('.view').clientWidth - 40, Math.max(320, (innerHeight - 400)) * v.viewport.width / v.viewport.height)), over = document.querySelector('.marks'); over.replaceChildren(); document.querySelector('.frame').style.width = W + 'px';
  const doc = await p.show(v, W); if (!doc || p !== preview) return;
  await new Promise(f => setTimeout(f, 60));
  over.replaceChildren(...v.marks.map((m, n) => { const b = m.target ? p.find(doc, m.target.id) : { left: 2, top: 2, width: W - 4, height: over.clientHeight - 4 }; return b ? el('span', { style: `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px` }, el('b', null, String(n + 1))) : null; }).filter(Boolean));
});
async function refresh() { gone = await read(); await load(); drawList(); if (preview) { preview.close(); preview = null; } draw(); }
async function removeScreen(v) { for (const id of v.ids) await db.update('visits', [cur, id], x => x && { ...x, removed: true }); await touched(); await refresh(); toast('Screen removed', 'Undo', run(async () => { for (const id of v.ids) await db.update('visits', [cur, id], x => x && { ...x, removed: undefined }); await refresh(); })); }
async function restore() { for (const v of await db.all('visits', cur)) if (v.removed) await db.update('visits', [cur, v.id], x => ({ ...x, removed: undefined })); await touched(); await refresh(); }
async function removeMark(m) { const { target, ...rest } = m; await db.remove('marks', [cur, m.id]); await touched(); await refresh(); toast('Mark removed', 'Undo', run(async () => { await db.put('marks', [cur, m.id], { ...rest, ...(target ? { target } : {}) }); await refresh(); })); }
const touched = () => db.update('recordings', [cur], r => r && { ...r, saved: null });

async function save(r) {
  if (saving) return; saving = true; const b = $('make'); if (b) { b.disabled = true; b.replaceChildren('Saving…'); }
  try {
    const { blob, name: file, summary } = await build(r.rec), a = el('a', { href: URL.createObjectURL(blob), download: file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    await db.update('recordings', [r.rec], x => x && { ...x, saved: Date.now() }); await ask({ t: 'seen' });
    await load(); drawList(); toast('Saved to Downloads as ' + file + ' (' + mb(summary.bytes) + ' MB)');
  } finally { saving = false; const c = $('make'); if (c) { c.disabled = false; c.replaceChildren(icon('save'), 'Save file'); } }
}
async function remove(r) {
  if (!await sure('Delete “' + name(r) + '”?', r.saved ? 'The file you saved stays where it is.' : 'It has not been saved as a file and cannot be brought back.', 'Delete')) return;
  await ask({ t: 'discard', rec: r.rec }); cur = null; await open(); toast('Recording deleted');
}
// the recording goes on in the tab that shows its site, or in a new one where it ended
async function again(r) {
  const last = visits.at(-1), u = new URL(last ? last.url : 'https://' + r.host), s = await settings(), origins = siteAccess(u, s.related);
  if (!await chrome.permissions.request({ origins })) return;
  if ((await ask({ t: 'status' })).session) throw new Error('another recording is running');
  const open = (await chrome.tabs.query({})).filter(t => { try { return new URL(t.url).host === u.host; } catch { return false; } }).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  let tab = open || await chrome.tabs.create({ url: u.href }); if (open) { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); }
  for (let n = 0; n < 60 && (tab.status !== 'complete' || !/^http/.test(tab.url || '')); n++) { await new Promise(f => setTimeout(f, 250)); tab = await chrome.tabs.get(tab.id); }
  await ask({ t: 'start', tabId: tab.id, origins, rec: r.rec });
}
async function fetchLost(sites) {
  if (!await chrome.permissions.request({ origins: sites })) return;
  $('fetch').disabled = true; $('fetch').textContent = 'Getting them…';
  const R = new Resources(cur); await Promise.all(missing.map(x => R[x.kind === 'sheet' ? 'sheet' : 'file']({ key: x.key, url: x.retry || x.url }))); await R.idle();
  const n = missing.length; await refreshLost(); toast(missing.length ? many(missing.length, 'file') + ' could not be saved from there either' : n === 1 ? 'The file is saved now' : 'All ' + n + ' files are saved now'); await touched();
}
async function refreshLost() { missing = await lost(); await refresh(); }

// ---- settings ----
async function drawSettings() {
  const s = await settings(), perms = ((await chrome.permissions.getAll()).origins || []).filter(o => /^https?:|^\*:|<all_urls>/.test(o)), keys = await chrome.commands.getAll(), all = await ask({ t: 'recordings' }), busy = all.some(r => r.now);
  const toggle = (k, title, sub) => el('div.sr', null, el('div', null, el('b', null, title), el('small', null, sub)), el('button.tg', { id: 'set-' + k, role: 'switch', 'aria-checked': String(s[k]), 'aria-label': title, onclick: run(async e => { const v = e.currentTarget.getAttribute('aria-checked') !== 'true'; e.currentTarget.setAttribute('aria-checked', String(v)); await setSetting(k, v); }) }));
  const row = (title, sub, ...x) => el('div.sr', null, el('div', null, el('b', null, title), sub ? el('small', null, sub) : null), ...x);
  const key = n => { const c = keys.find(x => x.name === n); return c && c.shortcut ? el('kbd', null, c.shortcut) : el('small', null, 'Not set'); };
  $('settings').replaceChildren(
    el('h2', null, 'Recording'), toggle('reload', 'Reload the page before recording', 'Starts every recording from a clean page. Unsaved text in the page is lost.'), toggle('related', 'Include related sites', 'For example other parts of the product under the same address. The browser still asks first.'), toggle('toolbar', 'Show the floating toolbar', 'Never appears in a recording.'),
    el('h2', null, 'Appearance'), row('Theme', null, el('span.seg', null, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => el('button', { 'aria-pressed': String(s.theme === k), onclick: run(async () => { await setSetting('theme', k); await drawSettings(); }) }, l)))),
    el('h2', null, 'Keyboard shortcuts'), row('Mark focus', null, key('mark')), row('Capture this screen', null, key('capture')), row('Pause or resume', null, key('pause')), row('', 'Shortcuts are changed in the browser’s extension settings.', el('button.lk', { onclick: () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }) }, 'Change')),
    el('h2', null, 'Sites you allowed'), ...(perms.length ? perms.map(o => row(o.replace(/^https?:\/\/|\/\*$/g, '').replace('*.', 'All sites under '), o.startsWith('http:') ? 'Not encrypted (http)' : null, el('button.lk', { disabled: busy, title: busy ? 'Not while recording' : '', onclick: run(async () => { await chrome.permissions.remove({ origins: [o] }); await drawSettings(); }) }, 'Remove'))) : [row('None yet', 'The browser asks when you first record a site.')]),
    el('h2', null, 'Storage'), row('Stored on this computer', many(all.length, 'recording') + ', ' + mb(all.reduce((n, r) => n + r.bytes, 0)) + ' MB. Nothing is deleted or sent anywhere by itself.', el('a.lk', { href: '#recordings' }, 'Manage')),
    el('h2', null, 'About'), row('Version ' + chrome.runtime.getManifest().version, 'Record only products and data you are authorized to capture.', el('a.lk', { href: 'report.html' }, 'Technical report')));
}

// ---- moving between the two ----
async function route() {
  const s = location.hash === '#settings'; $('settings').hidden = !s; $('library').hidden = s; $('toSettings').classList.toggle('on', s); $('toRecordings').classList.toggle('on', !s); document.title = s ? 'Settings' : 'Recordings';
  if (s) await drawSettings(); else await open();
}
addEventListener('hashchange', run(route));
addEventListener('keydown', e => { if ($('library').hidden || !/^Arrow(Left|Right)$/.test(e.key) || /INPUT|TEXTAREA/.test(e.target.tagName) || !visits.length || !preview) return; const n = Math.max(0, Math.min(visits.length - 1, at + (e.key === 'ArrowRight' ? 1 : -1))); if (n !== at) pick(n); });
let sized; addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => { if (preview && !$('library').hidden) pick(at); }, 200); });
await run(route)();
if (param.get('save') && list.some(r => r.rec === cur && !r.now)) { history.replaceState(null, '', 'recordings.html?rec=' + cur); await run(() => save(list.find(r => r.rec === cur)))(); }
