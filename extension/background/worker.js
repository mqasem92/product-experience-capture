/**
 * Service worker: the recording session. Chrome can stop it at any time, so every event is written to IndexedDB before it
 * is acknowledged, and the session itself lives in chrome.storage.session:
 *
 *   { rec, tabs, current, scope, started, paused?, pausedAt?, pausedMs, gap?, stopping? }      (pausedMs starts below zero when a recording is continued)
 *     tabs     the tabs being recorded: the first one, and those the user visits whose site is allowed (settings.tabs 'auto'),
 *              or tabs opened from them and tabs the user adds ('ask'). Never any other
 *     current  the recorded tab in front (a change of it is a tab switch)
 *     scope    the sites of this recording (match patterns); pages elsewhere are not recorded, even in a recorded tab
 */
import * as db from '../store/db.js';
import { Resources, sha256 } from './resources.js';
import { inScope } from '../ui/sites.js';
import { journey } from '../package/journey.js';

const SCRIPTS = ['content/serializer.js', 'content/toolbar.js', 'content/recorder.js', 'content/marker.js']   /* the toolbar first: it keeps its own clicks from everyone else */;
const session = async () => (await chrome.storage.session.get('session')).session || null;
// one at a time: several events can change the session at once
let editing = Promise.resolve();
const edit = fn => { const p = editing.then(async () => { const s = await session(), n = s && await fn(s); if (n) await chrome.storage.session.set({ session: n }); return n || s; }); editing = p.catch(() => {}); return p; };
const endSession = () => (editing = editing.then(() => chrome.storage.session.set({ session: null })));
let resources = null;
const resourcesFor = rec => (resources && resources.rec === rec ? resources : (resources = new Resources(rec, () => refresh(), () => halt(rec))));

// one event at a time, in the order received
let chain = Promise.resolve();
const queue = fn => { const p = chain.then(fn); chain = p.catch(e => console.error('pxc', e)); return p; };
const gzip = async text => new Blob([await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()]);
const toPage = (tabId, m, opt) => chrome.tabs.sendMessage(tabId, { to: 'page', ...m }, opt).catch(() => null);
const failed = (rec, where, message) => db.update('recordings', [rec], r => r && { ...r, errors: [...(r.errors || []), { where, message }] });
// a name the user gives a recording; without one, it goes by the title of the page it started on
const tidy = s => [...String(s || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/g, ' ').trim()].slice(0, 80).join('').trim() || undefined;
const kept = v => !['provisional', 'aside'].includes(v.kind);

// ---- what a recording holds: for the popup, the toolbar and the Recordings page ----
async function summary(rec, head) {
  const all = await db.all('visits', rec), visits = all.filter(v => !v.removed), res = await db.all('resources', rec), marks = await db.all('marks', rec), shas = new Set(), sizes = new Map();
  let bytes = 0;
  for (const v of visits) if (kept(v)) sizes.set(v.state, v.probe.gz);
  for (const n of sizes.values()) bytes += n;
  for (const r of res) if (r.sha && !shas.has(r.sha)) { shas.add(r.sha); bytes += r.kind === 'sheet' ? r.bytes * 0.2 : r.bytes; }
  // a file the page itself loaded but that could not be saved; files nobody used are not worth a warning
  const lost = res.filter(r => r.error && head.loaded && head.loaded[r.key] !== undefined && head.loaded[r.key] < 400).length;
  const good = await journey(all, marks), last = good.at(-1);
  return { rec, title: head.name || head.title, auto: head.title, outdated: !!head.outdated, without: head.without || 0, host: head.host, started: head.started, stopped: head.stopped, ms: head.ms || 0, saved: head.saved || null, interrupted: !!head.interrupted, full: !!head.full,
    screens: good.length, actions: good.filter(v => v.kind === 'action').length, marks: good.reduce((n, v) => n + v.marks.length, 0), bytes: Math.round(bytes), pending: res.filter(r => r.pending).length,
    last: last ? last.at : null, latest: last ? { kind: last.kind, action: last.action && { type: last.action.type, key: last.action.key, name: last.action.target && last.action.target.name } } : null,
    trail: good.slice(-8).map((v, i) => ({ n: Math.max(0, good.length - 8) + i + 1, marked: v.marks.length > 0 })),
    warnings: [...(lost ? [lost + ' file' + (lost > 1 ? 's' : '') + ' could not be saved'] : []), ...new Set((head.errors || []).map(e => 'Problem: ' + e.message)), ...new Set(good.flatMap(v => v.limits || []))] };
}
async function status() {
  const front = async () => { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }), a = t ? await addressOf(t) : ''; return isPage(a) ? new URL(a).origin + '/' : null; };
  const s = await session(), { last, fresh, toolbar } = await chrome.storage.local.get(['last', 'fresh', 'toolbar']), { pending } = await chrome.storage.session.get('pending');
  const rec = s ? s.rec : last, head = rec && await db.get('recordings', [rec]);
  const more = { count: (await db.list('recordings')).length, declined: !s && !!pending && Date.now() - pending.at < 300000, name: pending && pending.name || '', wanted: pending && pending.rec || null, hidden: !!(toolbar && toolbar.hidden) };
  if (!head) return { session: null, ...more };
  return { session: s, ...more, fresh: !s && fresh === rec, where: s ? await place(s) : null, at: s ? await front() : null, ...await summary(rec, head) };
}
async function recordings() {
  const s = await session(), out = [];
  for (const h of await db.list('recordings')) out.push({ ...await summary(h.rec, h), now: !!s && s.rec === h.rec });
  return out.sort((a, b) => b.started - a.started);
}
// ---- feedback: the badge and the floating toolbar ----
// where the user is: 'recorded' | 'site' (a recorded tab on a site outside this recording) | 'tab' (a tab that is not part of it)
async function place(s) {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t || (t.url || '').startsWith(chrome.runtime.getURL(''))) return 'recorded';
  const address = await addressOf(t), here = s.tabs.includes(t.id);
  if (here && inScope(s.scope, address)) return 'recorded';
  return here || (await auto() && !await reachable(s, t, address)) ? (isPage(address) && !!t.incognito === !!s.incognito ? 'site' : 'tab') : 'tab';
}
const count = async rec => (await journey(await db.all('visits', rec), await db.all('marks', rec))).length;
// the shortcuts as the user has them set
const keysNow = async () => Object.fromEntries((await chrome.commands.getAll()).map(c => [c.name, c.shortcut]));
const barOf = async s => ({ keys: await keysNow(), state: s.stopping ? 'saving' : s.paused ? 'paused' : 'recording', started: s.started, pausedMs: s.pausedMs, pausedAt: s.pausedAt, screens: await count(s.rec), files: resources ? resources.open : 0 });
async function bars(s, bar) { if (!s) return; const b = bar || await barOf(s); for (const t of s.tabs) toPage(t, { t: 'bar', bar: b }, { frameId: 0 }); }
const elapsed = s => (s.paused ? s.pausedAt : Date.now()) - s.started - s.pausedMs;
let flash = 0;
async function badge() {
  const s = await session();
  await bars(s);
  if (!s) { await chrome.action.setBadgeText({ text: '' }); await chrome.action.setTitle({ title: 'Product Experience Capture' }); return; }
  const n = await count(s.rec), w = await place(s), files = resources ? resources.open : 0;
  const [text, color, title] = s.stopping ? ['…', '#1565c0', 'Finishing: saving the last files'] : s.paused ? ['II', '#757575', 'Paused · ' + n + ' screens']
    : w === 'site' ? ['!', '#ef6c00', 'This site is not part of the recording: open this menu to include it'] : w === 'tab' ? [String(n), '#9e9e9e', 'This tab is not being recorded']
      : [n ? String(n) : 'REC', Date.now() < flash ? '#2e7d32' : files ? '#1565c0' : '#c62828', 'Recording · ' + n + ' screens' + (files ? ' · saving ' + files + ' files' : '')];
  await chrome.action.setBadgeText({ text }); await chrome.action.setBadgeBackgroundColor({ color }); await chrome.action.setTitle({ title });
}
let due = 0;
function refresh() { if (due) return; due = setTimeout(() => { due = 0; badge().catch(() => {}); }, 80); }
function captured() { flash = Date.now() + 700; refresh(); setTimeout(refresh, 800); }   // green for a moment: a screen was saved

// ---- events of the recorded pages ----
async function saveSnap(s, m, tab) {
  const raw = new TextEncoder().encode(m.tree), sha = await sha256(raw);
  const gz = await gzip(m.tree);
  if (!await db.has('states', [s.rec, sha])) await db.put('states', [s.rec, sha], gz);
  await db.put('visits', [s.rec, m.id], { id: m.id, at: m.at, tab, state: sha, kind: 'provisional', url: m.url, title: m.title, viewport: m.viewport, limits: m.limits, changes: m.changes, why: m.why, probe: { ms: m.ms, nodes: m.nodes, stats: m.stats, raw: raw.byteLength, gz: gz.size, refs: m.refs.length } });
  if (m.loaded && m.loaded.length) await db.update('recordings', [s.rec], r => r && { ...r, loaded: { ...r.loaded, ...Object.fromEntries(m.loaded) } });
  const R = resourcesFor(s.rec);
  for (const x of m.sheets) R.add('sheet', x); for (const x of m.refs) R.add('file', x); for (const x of m.inline) R.add('bytes', x);
}
const setAside = (s, id, reason) => db.update('visits', [s.rec, id], v => v && { ...v, kind: 'aside', reason });

// Every full page load reports a first screen. The journey starts at the last one before the first action (sign-in and
// redirect pages come before it); after that a page load is simply the result of an action.
async function confirmInitial(s, m) {
  const visits = await db.all('visits', s.rec), begun = visits.some(v => v.id !== m.id && kept(v) && v.kind !== 'initial');
  if (begun) return setAside(s, m.id, 'page load');
  for (const v of visits) if (v.kind === 'initial') await setAside(s, v.id, 'page load');
  await db.update('visits', [s.rec, m.id], v => v && { ...v, kind: 'initial', settle: m.settle });
}
async function confirm(s, m) {
  if (m.kind === 'initial') return confirmInitial(s, m);
  const me = await db.get('visits', [s.rec, m.id]); if (!me) return;
  if (['switch', 'pause'].includes(m.kind)) {     // the screen that is left: only when it shows something not recorded yet
    const before = (await db.all('visits', s.rec)).filter(v => kept(v) && v.tab === me.tab && v.at < me.at).sort((a, b) => a.at - b.at).at(-1);
    if (before && before.state === me.state) return setAside(s, m.id, 'nothing new');
  }
  await db.update('visits', [s.rec, m.id], v => v && { ...v, kind: m.kind, action: m.action, settle: m.settle, ...(s.gap ? { resumed: true } : {}) });
  if (s.gap) await edit(x => ({ ...x, gap: false }));
  captured();
}

// ---- tabs ----
const inject = async tabId => { await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: SCRIPTS, injectImmediately: true }); };
async function register(scope) {
  await chrome.scripting.unregisterContentScripts({ ids: ['pxc'] }).catch(() => {});
  if (scope.length) await chrome.scripting.registerContentScripts([{ id: 'pxc', js: SCRIPTS, matches: scope, allFrames: true, matchOriginAsFallback: scope.includes('<all_urls>') || undefined, runAt: 'document_start', persistAcrossSessions: false }]);
}
// The screen a tab shows when the journey leaves it: the result of its last action, or a page that was only looked at.
async function leave(s, tabId, kind) {
  if (await toPage(tabId, { t: 'state', kind, now: true }, { frameId: 0 })) return;
  await chain;                                                                    // the tab is closed, or on another site
  const seen = (await db.all('visits', s.rec)).filter(v => v.tab === tabId && v.kind !== 'provisional').sort((a, b) => a.at - b.at).at(-1);
  if (seen && seen.kind === 'aside' && seen.reason === 'page load') { await db.update('visits', [s.rec, seen.id], v => ({ ...v, kind })); captured(); }
}
async function front(tabId) {
  const s0 = await session(), came = await admit(tabId);
  const ready = came ? attach(tabId, s0 && s0.rec) : null;
  if (came && !(await chrome.tabs.get(tabId).catch(() => ({}))).active) return ready;      // left again meanwhile
  let from = null;
  const s = await edit(s => { if (s.paused || s.stopping || s.current === tabId || !s.tabs.includes(tabId)) return null; from = s.current; return { ...s, current: tabId }; });
  if (s && from !== null && from !== tabId) await leave(s, from, 'switch');
  await ready; refresh(); notice(tabId);
}
// A tab that a page of a recorded tab opened (a link, a pop-up) joins; the click that opened it already leads there, so
// nothing is left behind. Chrome names every tab's "opener", even that of a new tab the user opens for something else:
// only the navigation event tells them apart. Safari lacks that event: there such a tab joins as any other tab does.
chrome.webNavigation.onCreatedNavigationTarget?.addListener(d => { edit(s => s.tabs.includes(d.sourceTabId) ? { ...s, born: [...(s.born || []), d.tabId] } : null); });
async function join(tab) {
  for (let n = 0; n < 5; n++) { const s = await session(); if (!s || (s.born || []).includes(tab.id)) break; await new Promise(r => setTimeout(r, 80)); }
  return edit(s => { if (s.tabs.includes(tab.id) || !(s.born || []).includes(tab.id) || !inScope(s.scope, tab.url)) return null; return { ...s, tabs: [...s.tabs, tab.id], ...(tab.active ? { current: tab.id } : {}) }; });
}

// ---- tabs that join by themselves: those the user visits, on sites the user allowed ----
const auto = async () => { const { settings } = await chrome.storage.local.get('settings'); return !settings || settings.tabs !== 'ask'; };
const isPage = address => /^https?:/.test(address || '');
// Chrome tells the address of a tab only where access was given; webNavigation tells it everywhere. It is looked at, never kept
const addressOf = async tab => tab.url || await chrome.webNavigation.getFrame({ tabId: tab.id, frameId: 0 }).then(f => f && f.url || '', () => '');
const pattern = address => { const u = new URL(address); return u.protocol + '//' + u.hostname + '/*'; };
const visited = async tab => !!tab && tab.active && (await chrome.windows.getLastFocused().catch(() => ({}))).id === tab.windowId;
// may this tab be recorded? the same side of the incognito boundary, an ordinary page, a site the user allowed
async function reachable(s, tab, address) { return !!tab.incognito === !!s.incognito && isPage(address) && (inScope(s.scope, address) || await chrome.permissions.contains({ origins: [pattern(address)] }).catch(() => false)); }
/** → true when the tab, or its new site, has just become part of the recording */
async function admit(tabId) {
  const s = await session(); if (!s || s.paused || s.stopping || !await auto()) return false;
  const tab = await chrome.tabs.get(tabId).catch(() => null); if (!await visited(tab)) return false;
  const address = await addressOf(tab); if (s.tabs.includes(tabId) && inScope(s.scope, address) || !await reachable(s, tab, address)) return false;
  let came = false;
  const n = await edit(x => { if (x.rec !== s.rec || x.paused || x.stopping) return null; came = true; return { ...x, tabs: [...new Set([...x.tabs, tabId])], scope: inScope(x.scope, address) ? x.scope : [...x.scope, pattern(address)] }; });
  if (came && n.scope.length !== s.scope.length) await register(n.scope);
  return came;
}
async function attach(tabId, rec) {
  try { await inject(tabId); await toPage(tabId, { t: 'start', rec, initial: true }); }
  catch { await edit(x => ({ ...x, tabs: x.tabs.filter(t => t !== tabId) })); }              // a page no extension may enter
}
// A site that is not allowed: the extension's window opens by itself and offers to include it, once for each site of a recording
async function notice(tabId) {
  const s = await session(); if (!s || s.paused || s.stopping || !await auto()) return;
  const look = async () => { const tab = await chrome.tabs.get(tabId).catch(() => null), a = tab ? await addressOf(tab) : ''; return isPage(a) && !!tab.incognito === !!s.incognito && await visited(tab) && !await reachable(s, tab, a) ? new URL(a).hostname : null; };
  const host = await look(); if (!host || (s.told || []).includes(host)) return;
  await new Promise(r => setTimeout(r, 1200));                                                // passing through, as in a sign-in
  const now = await session(); if (!now || now.rec !== s.rec || now.paused || (now.told || []).includes(host) || await look() !== host) return;
  await edit(x => ({ ...x, told: [...(x.told || []), host] }));
  await chrome.action.openPopup().catch(() => {});                                            // the badge shows "!" in any case
}
/** the user adds the tab in front (and its site) to the recording */
export async function include(tabId, origins = []) {
  const before = await session(); if (!before) return null;
  const s = await edit(s => ({ ...s, tabs: [...new Set([...s.tabs, tabId])], scope: [...new Set([...s.scope, ...origins])] }));
  if (origins.length) await register(s.scope);
  if (!s.paused) { await inject(tabId); await toPage(tabId, { t: 'start', rec: s.rec, initial: true }); }
  await front(tabId); refresh();
  return s.rec;
}

// ---- controls ----
let starting = null;   // Chrome's permission event and the popup can both ask for the same start
export const start = (tabId, opt) => (starting ??= begin(tabId, opt).finally(() => setTimeout(() => { starting = null; }, 500)));
async function begin(tabId, { reload = false, origins = null, rec: again = null, name = '' } = {}) {
  if (again && !await db.get('recordings', [again])) throw new Error('that recording no longer exists');
  const tab = await chrome.tabs.get(tabId), url = new URL(tab.url);
  const granted = ((await chrome.permissions.getAll()).origins || []).filter(o => /^(https?|\*):\/\//.test(o) || o === '<all_urls>');
  const scope = !origins ? granted : await auto() ? [...new Set([...origins, ...granted])] : origins;
  const rec = again || new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + crypto.randomUUID().slice(0, 4);
  await register(scope);
  const old = again && await db.get('recordings', [again]), { toolbar } = await chrome.storage.local.get('toolbar');
  await chrome.storage.local.set({ last: rec, fresh: null, toolbar: { ...toolbar, hidden: false } }); await setPending(null);
  await chrome.storage.session.set({ session: { rec, tabs: [tabId], current: tabId, scope: scope.length ? scope : [url.protocol + '//' + url.hostname + '/*'], incognito: !!tab.incognito, started: Date.now(), pausedMs: -(old && old.ms || 0), ...(again ? { gap: true } : {}) } });
  if (again) await db.update('recordings', [rec], r => ({ ...r, interrupted: false, full: false, saved: null, outdated: undefined, without: undefined, stopped: undefined }));
  else await db.put('recordings', [rec], { rec, title: tab.title, name: tidy(name), host: url.host, started: Date.now(), extension: chrome.runtime.getManifest().version });
  if (reload) await chrome.tabs.reload(tabId);
  else { await inject(tabId); await toPage(tabId, { t: 'start', rec, initial: true }); }
  refresh();
  return rec;
}
export async function pause() {
  const s = await session(); if (!s || s.paused || s.stopping) return null;
  if (s.current !== null) await leave(s, s.current, 'pause');
  await chain;
  await edit(x => ({ ...x, paused: true, pausedAt: Date.now() }));
  for (const t of s.tabs) await toPage(t, { t: 'stop' });
  refresh(); return true;
}
export async function resume() {
  const s = await edit(s => s.paused ? { ...s, paused: false, pausedMs: s.pausedMs + Date.now() - s.pausedAt, gap: true } : null); if (!s || s.paused) return null;
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (t && s.tabs.includes(t.id)) await edit(x => ({ ...x, current: t.id }));
  for (const id of s.tabs) { await inject(id).catch(() => {}); await toPage(id, { t: 'start', rec: s.rec }); }   // a tab on another site stays out
  if (t) await front(t.id);
  refresh(); return true;
}
const recordedTab = async () => { const s = await session(), [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); if (!s) throw new Error('nothing is being recorded'); if (s.paused) throw new Error('the recording is paused'); return t && s.tabs.includes(t.id) ? t.id : s.current; };
export async function capture() { const r = await toPage(await recordedTab(), { t: 'state', kind: 'manual' }, { frameId: 0 }); if (!r) throw new Error('this page cannot be captured'); await chain; return true; }
export async function mark() {
  const tabId = await recordedTab();
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content/marker.js'], injectImmediately: true });
  await toPage(tabId, { t: 'mark' }, { frameId: 0 }); return true;
}
let stopping = null;
export const stop = () => (stopping ??= finish().finally(() => { stopping = null; }));
async function finish() {
  const s = await session(); if (!s) return null;
  if (!s.stopping && !s.paused) { await edit(x => ({ ...x, stopping: true })); refresh(); for (const t of [...new Set([s.current, ...s.tabs.slice().reverse()])]) if (t !== null && await toPage(t, { t: 'state', kind: 'final' }, { frameId: 0 })) break; }
  await edit(x => ({ ...x, stopping: true })); refresh();
  await chain;
  for (const t of s.tabs) await toPage(t, { t: 'stop' });
  const R = resourcesFor(s.rec); await R.restore();
  await Promise.race([R.idle().catch(() => {}), new Promise(r => setTimeout(r, 60000))]);
  if (!await session()) return s.rec;                             // out of space meanwhile
  await db.update('recordings', [s.rec], r => ({ ...r, stopped: Date.now(), ms: elapsed(s) }));
  await chrome.storage.local.set({ last: s.rec, fresh: s.rec });
  await endSession();
  const sum = await summary(s.rec, await db.get('recordings', [s.rec]));
  await bars(s, { state: sum.screens ? 'done' : 'gone', rec: s.rec, screens: sum.screens, bytes: sum.bytes });
  await chrome.scripting.unregisterContentScripts({ ids: ['pxc'] }).catch(() => {});
  await badge();
  return s.rec;
}
// The computer is out of space: the recording ends with what was saved, and can be continued later.
async function halt(rec) {
  const s = await session(); if (!s || s.rec !== rec) return;
  await endSession();
  for (const t of s.tabs) toPage(t, { t: 'stop' });
  await bars(s, { state: 'full' });
  await chrome.scripting.unregisterContentScripts({ ids: ['pxc'] }).catch(() => {});
  await chrome.storage.local.set({ last: rec, fresh: null }).catch(() => {});
  await db.update('recordings', [rec], r => r && { ...r, stopped: Date.now(), ms: elapsed(s), interrupted: true, full: true }).catch(() => {});
  await badge();
}
export async function discard(rec) {
  const s = await session(); if (s && s.rec === rec) return null;
  await db.discard(rec);
  const rest = (await db.list('recordings')).sort((a, b) => a.started - b.started).at(-1);
  const { last, fresh } = await chrome.storage.local.get(['last', 'fresh']);
  await chrome.storage.local.set({ last: last === rec ? (rest ? rest.rec : null) : last, fresh: fresh === rec ? null : fresh }); return true;
}

// ---- recovery ----
// The worker starts again in the middle of a recording: files it was saving are taken up again. The browser was closed, or
// the extension reloaded, during a recording: what was saved is kept as the last recording, which can be continued.
async function recover() {
  const s = await session();
  if (s) { await resourcesFor(s.rec).restore(); if (s.stopping) stop(); refresh(); return; }
  if (starting) return;
  for (const r of await db.list('recordings')) if (!r.stopped && !starting) { const now = await session(); if (now && now.rec === r.rec) continue; const visits = (await db.all('visits', r.rec)).sort((a, b) => a.at - b.at); await db.update('recordings', [r.rec], x => x && { ...x, stopped: Date.now(), ms: Math.max(x.ms || 0, ((visits.at(-1) || {}).at || x.started) - x.started), interrupted: true }); await chrome.storage.local.set({ last: r.rec }); }
}
recover().catch(e => console.error('pxc', e));

// ---- messages ----
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.to === 'page' || sender.id !== chrome.runtime.id) return;
  const fromPage = !!sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''));
  (async () => {
    if (!fromPage) {
      if (m.t === 'start') { await setPending(null); return start(m.tabId, m); }
      if (m.t === 'include') { await setPending(null); return include(m.tabId, m.origins); }
      if (m.t === 'await-permission') return setPending(m);
      const run = { stop, pause, resume, capture, mark, status, recordings, seen: () => chrome.storage.local.set({ fresh: null }), settled: () => setPending(null), discard: () => discard(m.rec), rename: () => db.update('recordings', [m.rec], r => r && { ...r, name: tidy(m.name) }) }[m.t];
      return run ? run() : null;
    }
    let s = await session();
    // the floating toolbar
    if (m.t === 'bar') return s && s.tabs.includes(sender.tab.id) && inScope(s.scope, sender.tab.url || sender.url) ? barOf(s) : null;
    if (m.t === 'do' && s && s.tabs.includes(sender.tab.id)) { const f = { pause, resume, stop }[m.what]; return f ? f() : null; }
    if (m.t === 'do' && /^(save|review)$/.test(m.what)) { const { fresh } = await chrome.storage.local.get('fresh'); if (fresh) await chrome.tabs.create({ url: chrome.runtime.getURL('ui/recordings.html?rec=' + fresh + (m.what === 'save' ? '&save=1' : '')) }); return true; }
    if (m.t === 'do') return null;
    if (s && m.t === 'hello' && await auto()) { if (await admit(sender.tab.id)) front(sender.tab.id); s = await session(); }      // it may have joined meanwhile by another way
    else if (s && !s.tabs.includes(sender.tab.id) && s.tabs.includes(sender.tab.openerTabId) && !await auto()) s = await join(sender.tab);
    if (!s || !s.tabs.includes(sender.tab.id) || s.paused || ![sender.url, sender.tab.url].some(u => inScope(s.scope, u))) return { recording: false };
    if (m.t === 'hello') { refresh(); return { recording: true, rec: s.rec, initial: sender.frameId === 0 }; }
    return queue(async () => {
      try {
        if (m.t === 'snap') await saveSnap(s, m, sender.tab.id);
        else if (m.t === 'confirm') await confirm(await session() || s, m);
        else if (m.t === 'aside') await setAside(s, m.id, m.reason);
        else if (m.t === 'mark') { await db.put('marks', [s.rec, m.mark.id], { ...m.mark, visit: m.visit }); captured(); }
        else if (m.t === 'marks') return (await db.all('marks', s.rec)).filter(x => m.ids.includes(x.id)).map(x => ({ id: x.id, note: x.note }));
        else if (m.t === 'unmark') {
          await db.remove('marks', [s.rec, m.id]);
          // a screen kept only for its marks goes when the last of them does
          const v = m.visit && await db.get('visits', [s.rec, m.visit]); if (v && v.kind === 'moment' && !(await db.all('marks', s.rec)).some(x => x.visit === m.visit)) await setAside(s, m.visit, 'marks removed');
          refresh();
        }
        else if (m.t === 'error') await failed(s.rec, m.where, m.message);
      } catch (e) { if (db.isFull(e)) { await halt(s.rec); return { recording: false }; } await failed(s.rec, m.t, String(e && e.message || e)).catch(() => {}); throw e; }
      return true;
    });
  })().then(reply, e => reply({ error: String(e && e.message || e) }));
  return true;
});

// The theme of 0.3.0 was System unless chosen otherwise: it stays so for who used it. New installations start with Light.
export async function upgraded({ reason, previousVersion }) { if (!(reason === 'update' && previousVersion === '0.3.0') && !(await db.list('recordings')).some(r => r.extension === '0.3.0')) return; /* a browser may call it an installation */ const { settings } = await chrome.storage.local.get('settings'); if (!settings || !settings.theme) await chrome.storage.local.set({ settings: { ...settings, theme: 'system' } }); }
chrome.runtime.onInstalled.addListener(d => { upgraded(d); }); upgraded({}).catch(() => {});

// the popup closes when the browser asks for site access: what it asked for continues once access is given
const setPending = p => chrome.storage.session.set({ pending: p });
chrome.permissions.onAdded.addListener(async () => { const { pending: p } = await chrome.storage.session.get('pending'); if (p && Date.now() - p.at < 60000 && await chrome.permissions.contains({ origins: p.origins || [] })) { await setPending(null); await (p.then === 'include' ? include(p.tabId, p.origins) : start(p.tabId, p)); } });
chrome.tabs.onActivated.addListener(({ tabId }) => { front(tabId); });
chrome.windows.onFocusChanged.addListener(async w => { if (w === chrome.windows.WINDOW_ID_NONE) return; const [t] = await chrome.tabs.query({ active: true, windowId: w }); if (t) front(t.id); });
chrome.tabs.onUpdated.addListener((id, c, tab) => { if (!c.status) return; refresh(); visited(tab).then(v => { if (v) front(id); }); });
chrome.tabs.onRemoved.addListener(async id => {
  const s = await session(); if (!s || !s.tabs.includes(id)) return;
  if (!s.paused && s.current === id) await leave(s, id, 'switch');
  const n = await edit(x => ({ ...x, tabs: x.tabs.filter(t => t !== id), current: x.current === id ? null : x.current }));
  if (n && !n.tabs.length) await stop();
});
chrome.commands.onCommand.addListener(async c => { try { const s = await session(); if (!s) return; if (c === 'pause') await (s.paused ? resume() : pause()); else if (c === 'capture') await capture(); else if (c === 'mark') await mark(); } catch (e) { console.warn('pxc', e); } });

globalThis.PXC = { start, stop, pause, resume, capture, mark, include, discard, status, recover, upgraded, session, db, resourcesFor };   // reachable from tests and the report page
