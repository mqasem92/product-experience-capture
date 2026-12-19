/** The Recordings page: review, save, continue and delete recordings; and the settings (#settings). */
import * as db from '../store/db.js';
import { build, lacking } from '../package/package.js';
import { settle, retry, blocked, sitesOf } from '../package/complete.js';
import { journey } from '../package/journey.js';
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
function state(r) { return r.now ? ['w', 'Recording now'] : r.full ? ['w', 'Stopped: no space left'] : r.interrupted ? ['w', 'Interrupted, can be continued'] : r.outdated ? ['w', 'Save again: files were added'] : r.saved && r.without ? ['w', 'File saved without ' + many(r.without, 'file')] : r.saved ? ['k', 'File saved'] : ['w', 'Not saved as a file yet']; }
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
  const rec = cur;
  if (r.pending) { await Promise.race([settle(rec), new Promise(f => setTimeout(f, 8000))]); await load(); const now = list.find(x => x.rec === rec); if (now && now.pending < r.pending) await outdate(rec); if (cur !== rec) return; }
  await refresh();
}
// files the kept screens showed but that could not be saved: often their site was not allowed
async function lost() { return visits.length && (await db.all('resources', cur)).some(x => x.error || x.pending || x.lacks) ? lacking(cur) : []; }
// files were added after the recording was saved: the file saved earlier lacks them
const outdate = rec => db.update('recordings', [rec], r => r && r.saved ? { ...r, saved: null, outdated: true } : undefined);
const hosts = sites => { const l = sites.map(s => new URL(s.replace('*', '')).hostname); return l.slice(0, 3).join(', ') + (l.length > 3 ? ' and ' + many(l.length - 3, 'other site') : ''); };

function draw() {
  const r = list.find(x => x.rec === cur), box = $('detail');
  const sites = sitesOf(missing);
  preview = null;
  const shot = el('div.shot'), over = el('div.marks');
  const tools = [el('button.gh.icon#delete', { title: 'Delete recording', 'aria-label': 'Delete recording', onclick: run(() => remove(r)) }, icon('trash')), r.interrupted ? el('button.gh#continue', { onclick: run(() => again(r)) }, 'Continue') : null, el('button.go#make', { onclick: run(() => save(r)), disabled: !visits.length }, icon('save'), 'Save file')];
  box.replaceChildren(el('div.top', null, el('div', null, title(r), el('p.soft', null, [r.ms ? clock(r.ms) + ' long' : null, many(visits.length, 'screen'), many(visits.reduce((n, v) => n + v.marks.length, 0), 'mark'), mb(r.bytes) + ' MB'].filter(Boolean).join(', '))), ...tools.filter(Boolean)),
    ...(r.outdated ? [el('div.note#outdated', null, el('b', null, 'Save this recording again'), 'Missing files were added. The file you saved earlier does not include them.')] : []),
    ...(missing.length && sites.length ? [el('div.note#lost', null, el('b', null, missing.length === 1 ? '1 file could not be saved' : missing.length + ' files could not be saved'), el('span#what', null, 'The page showed them, for example as icons. They come from ' + hosts(sites) + '.'), el('br'), el('button.go#fetch', { onclick: run(() => fetchLost(sites)) }, 'Allow and get them'))] : []),
    ...(visits.length ? [el('div.view', null, el('div.frame', null, shot, over), el('div.steps', null, visits.map((v, i) => el('button' + (v.marks.length ? '.m' : ''), { onclick: () => pick(i), 'aria-label': 'Screen ' + (i + 1) + ': ' + said(v) + (v.marks.length ? ', marked' : '') }, el('b', null, String(i + 1)), el('span', null, said(v))))))] : [el('div.empty', null, el('h2', null, 'No screens'), el('p.soft', null, 'Nothing was captured in this recording.'))]),
    el('div.info'));
  if (visits.length) { preview = new Preview(cur, shot); pick(at); }
}
function title(r) {
  const box = el('div.title'), show = () => box.replaceChildren(el('p.big', null, name(r)), el('button.ic#rename', { title: 'Rename', 'aria-label': 'Rename', onclick: edit }, icon('edit')));
  function edit() {
    let over = false;
    const end = keep => run(async () => { if (over) return; over = true; if (keep && input.value !== name(r)) { await ask({ t: 'rename', rec: r.rec, name: input.value.trim() === r.auto ? '' : input.value }); await load(); Object.assign(r, list.find(x => x.rec === r.rec)); drawList(); } show(); })();
    const input = el('input#newName', { value: name(r), maxLength: 80, placeholder: r.auto || '', 'aria-label': 'Recording name', onblur: () => end(true), onkeydown: e => { if (e.isComposing) return; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(e.key === 'Enter').then(() => box.querySelector('#rename').focus()); } } });
    box.replaceChildren(input); input.focus(); input.select();
  }
  show(); return box;
}
const said = v => words({ kind: v.kind, action: v.action && { ...v.action, name: v.action.target && v.action.target.name } });
// where the screen was clicked, as recorded: the element (blue outline) and, since 0.3.2, the point. Without evidence: nothing
function taps(p, doc, a) {
  if (!a || !a.target || a.target.in_frame || !(a.type === 'click' || a.type === 'select' && a.at)) return [];
  const t = a.target, r = t.rect, box = id => { const b = id && p.find(doc, String(id)); return b && b.width && b.height ? b : null; }, on = box(t.control || t.id), seen = box(t.shown) || on;
  // the point is placed within the element it was recorded in, so that it stays on it whatever the preview's size
  const dot = a.at && (on && r && r[2] && r[3] ? [on.left + (a.at[0] - r[0]) / r[2] * on.width, on.top + (a.at[1] - r[1]) / r[3] * on.height] : a.at.map(n => n * p.scale));
  return [seen && el('i.tap', { style: `left:${seen.left}px;top:${seen.top}px;width:${seen.width}px;height:${seen.height}px` }), dot && el('i.dot', { style: `left:${dot[0]}px;top:${dot[1]}px` })].filter(Boolean);
}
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
  over.replaceChildren(...taps(p, doc, v.action), ...v.marks.map((m, n) => { const b = m.target ? p.find(doc, m.target.id) : { left: 2, top: 2, width: W - 4, height: over.clientHeight - 4 }; return b ? el('span', { style: `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px` }, el('b', null, String(n + 1))) : null; }).filter(Boolean));
});
async function refresh() { gone = await read(); missing = await lost(); await load(); drawList(); if (preview) { preview.close(); preview = null; } draw(); }
async function removeScreen(v) { for (const id of v.ids) await db.update('visits', [cur, id], x => x && { ...x, removed: true }); await touched(); await refresh(); toast('Screen removed', 'Undo', run(async () => { for (const id of v.ids) await db.update('visits', [cur, id], x => x && { ...x, removed: undefined }); await refresh(); })); }
async function restore() { for (const v of await db.all('visits', cur)) if (v.removed) await db.update('visits', [cur, v.id], x => ({ ...x, removed: undefined })); await touched(); await refresh(); }
async function removeMark(m) { const { target, ...rest } = m; await db.remove('marks', [cur, m.id]); await touched(); await refresh(); toast('Mark removed', 'Undo', run(async () => { await db.put('marks', [cur, m.id], { ...rest, ...(target ? { target } : {}) }); await refresh(); })); }
const touched = () => db.update('recordings', [cur], r => r && { ...r, saved: null });

// Saving: first whatever can still be had is fetched; a file that would lack something is only saved when the user says so.
async function save(r) {
  if (saving) return; saving = true; const rec = r.rec, say = t => { const b = $('make'); if (b && cur === rec) { b.disabled = true; b.replaceChildren(t); } };
  let gained = false;
  try {
    say('Saving…'); await settle(rec, n => say('Getting ' + many(n, 'file') + '…')); say('Saving…');
    let out = await build(rec), tried = new Set();
    while (out.lost.length) {
      const todo = out.lost.filter(x => x.again && !tried.has(x.key));     // a stylesheet that arrives can name more files
      if (todo.length && tried.size < 2000) {
        todo.forEach(x => tried.add(x.key)); say('Getting ' + many(todo.length, 'file') + '…'); const before = out.lost.map(x => x.key); await retry(rec, todo); say('Saving…');
        out = await build(rec); if (before.some(k => !out.lost.some(x => x.key === k))) { gained = true; await outdate(rec); } continue;
      }
      const choice = await choose(out.lost, await blocked(out.lost));
      if (!choice) return; if (choice === 'without') break; tried = new Set();
    }
    const { blob, name: file, summary } = out, a = el('a', { href: URL.createObjectURL(blob), download: file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    const early = !!(list.find(x => x.rec === rec) || r).saved || !!(await db.get('recordings', [rec])).outdated;
    await db.update('recordings', [rec], x => x && { ...x, saved: Date.now(), outdated: undefined, without: out.lost.length || undefined }); await ask({ t: 'seen' });
    toast('Saved to Downloads as ' + file + ' (' + mb(summary.bytes) + ' MB)' + (out.lost.length ? ', without ' + many(out.lost.length, 'file') : gained && early ? '. Use it in place of the file you saved earlier' : ''));
  } finally { saving = false; if (gained && cur === rec) await refresh(); else { await load(); drawList(); if (!list.find(x => x.rec === cur)?.outdated) $('outdated')?.remove(); } const c = $('make'); if (c) { c.disabled = !visits.length; c.replaceChildren(icon('save'), 'Save file'); } }
}
// what to do about missing files: 'get' | 'without' | null (do not save)
const choose = (lost, sites) => new Promise(r => {
  const d = $('sure'), end = v => { d.close(); r(v); }, one = lost.length === 1, can = lost.some(x => x.again);
  const get = run(async () => { if (!sites.length || await chrome.permissions.request({ origins: sites })) end('get'); });
  d.replaceChildren(el('button.ic', { 'aria-label': 'Do not save', title: 'Do not save', onclick: () => end(null) }, icon('close')),
    el('p.big', null, (one ? '1 file is' : lost.length + ' files are') + ' missing from this recording'),
    el('p.soft', null, 'Some icons or images will not appear. ' + (sites.length ? (one ? 'It comes from ' : 'They come from ') + hosts(sites) + '.' : (one ? 'It' : 'They') + ' could not be downloaded.')),
    el('div', null, el('button#without', { className: can ? 'gh' : 'go', autofocus: !can, onclick: () => end('without') }, one ? 'Save without it' : 'Save without them'), can ? el('button.go#get', { autofocus: true, onclick: get }, sites.length ? 'Allow and save' : 'Try again') : null));
  d.oncancel = () => r(null); d.showModal();
});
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
  const rec = cur, n = missing.length; $('fetch').disabled = true; $('fetch').textContent = 'Getting them…';
  await retry(rec, missing); if (cur !== rec) return;
  const left = (await lacking(rec)).length; if (left < n) await outdate(rec);
  await refresh(); toast(left ? many(left, 'file') + ' could not be saved from there either' : n === 1 ? 'The file is saved now' : 'All ' + n + ' files are saved now');
}

// ---- settings ----
async function drawSettings() {
  const s = await settings(), perms = ((await chrome.permissions.getAll()).origins || []).filter(o => /^https?:|^\*:|<all_urls>/.test(o)), keys = await chrome.commands.getAll(), all = await ask({ t: 'recordings' }), busy = all.some(r => r.now);
  const toggle = (k, title, sub) => el('div.sr', null, el('div', null, el('b', null, title), el('small', null, sub)), el('button.tg', { id: 'set-' + k, role: 'switch', 'aria-checked': String(s[k]), 'aria-label': title, onclick: run(async e => { const v = e.currentTarget.getAttribute('aria-checked') !== 'true'; e.currentTarget.setAttribute('aria-checked', String(v)); await setSetting(k, v); }) }));
  const row = (title, sub, ...x) => el('div.sr', null, el('div', null, el('b', null, title), sub ? el('small', null, sub) : null), ...x);
  const key = n => { const c = keys.find(x => x.name === n); return c && c.shortcut ? el('kbd', null, c.shortcut) : el('small', null, 'Not set'); };
  $('settings').replaceChildren(
    el('h2', null, 'Recording'), toggle('reload', 'Reload the page before recording', 'Starts every recording from a clean page. Unsaved text in the page is lost.'), toggle('related', 'Include related sites', 'For example other parts of the product under the same address. The browser still asks first.'), toggle('toolbar', 'Show the floating toolbar', 'Never appears in a recording.'),
    row('Tab recording behavior', s.tabs === 'ask' ? 'A tab you switch to is recorded when you add it.' : 'Tabs you switch to or open join the recording, on the sites you allowed. Tabs you do not visit stay out.', el('span.seg#set-tabs', null, [['auto', 'Automatically include tabs'], ['ask', 'Ask before including tabs']].map(([k, l]) => el('button', { 'aria-pressed': String(s.tabs === k), onclick: run(async () => { await setSetting('tabs', k); await drawSettings(); }) }, l)))),
    el('h2', null, 'Appearance'), row('Theme', null, el('span.seg', null, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => el('button', { 'aria-pressed': String(s.theme === k), onclick: run(async () => { await setSetting('theme', k); await drawSettings(); }) }, l)))),
    el('h2', null, 'Keyboard shortcuts'), row('Mark focus', null, key('mark')), row('Capture this screen', null, key('capture')), row('Pause or resume', null, key('pause')), row('', 'Shortcuts are changed in the browser’s extension settings.', location.protocol === 'safari-web-extension:' ? el('span') : el('button.lk', { onclick: () => chrome.commands.openShortcutSettings ? chrome.commands.openShortcutSettings() : chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }) }, 'Change')),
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
