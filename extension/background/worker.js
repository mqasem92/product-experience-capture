/**
 * Service worker: the recording session. Chrome can stop it at any time, so every event is written to IndexedDB before it
 * is acknowledged, and the session itself lives in chrome.storage.session.
 */
import * as db from '../store/db.js';
import { Resources, sha256 } from './resources.js';

const SCRIPTS = ['content/serializer.js', 'content/recorder.js'];
const session = async () => (await chrome.storage.session.get('session')).session || null;
const setSession = s => chrome.storage.session.set({ session: s });
let resources = null;
const resourcesFor = rec => (resources && resources.rec === rec ? resources : (resources = new Resources(rec)));

// one event at a time, in the order received
let chain = Promise.resolve();
const queue = fn => { const p = chain.then(fn); chain = p.catch(e => console.error('pxc', e)); return p; };

const gzip = async text => new Blob([await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()]);
async function badge(s) {
  const n = s ? (await db.all('visits', s.rec)).filter(v => v.kind === 'action').length : 0;
  await chrome.action.setBadgeText({ text: s ? (n ? String(n) : 'REC') : '' });
  if (s) await chrome.action.setBadgeBackgroundColor({ color: '#c62828' });
}

async function saveSnap(s, m, tabId) {
  const raw = new TextEncoder().encode(m.tree), sha = await sha256(raw);
  const gz = await gzip(m.tree);
  if (!await db.has('states', [s.rec, sha])) await db.put('states', [s.rec, sha], gz);
  await db.put('visits', [s.rec, m.id], { id: m.id, at: m.at, state: sha, kind: 'provisional', url: m.url, title: m.title, viewport: m.viewport, limits: m.limits, changes: m.changes, why: m.why, probe: { ms: m.ms, nodes: m.nodes, stats: m.stats, raw: raw.byteLength, gz: gz.size, refs: m.refs.length } });
  if (m.loaded && m.loaded.length) await db.update('recordings', [s.rec], r => r && { ...r, loaded: { ...r.loaded, ...Object.fromEntries(m.loaded) } });
  const R = resourcesFor(s.rec);
  for (const x of m.sheets) R.sheet(x); for (const x of m.refs) R.file(x); for (const x of m.inline) R.bytes(x);
}

// Every full page load reports a first screen. The journey starts at the last one before the first action (sign-in and
// redirect pages come before it); after that a page load is simply the result of an action.
async function confirmInitial(s, m) {
  const visits = await db.all('visits', s.rec), begun = visits.some(v => v.id !== m.id && !['initial', 'aside', 'provisional'].includes(v.kind));
  const aside = id => db.update('visits', [s.rec, id], v => v && { ...v, kind: 'aside', reason: 'page load' });
  if (begun) return aside(m.id);
  for (const v of visits) if (v.kind === 'initial') await aside(v.id);
  await db.update('visits', [s.rec, m.id], v => v && { ...v, kind: 'initial', settle: m.settle });
}

let starting = null;   // Chrome's permission event and the popup can both ask for the same start
export const start = (tabId, opt) => (starting ??= begin(tabId, opt).finally(() => setTimeout(() => { starting = null; }, 500)));
async function begin(tabId, { reload = false } = {}) {
  const tab = await chrome.tabs.get(tabId), url = new URL(tab.url);
  const granted = (await chrome.permissions.getAll()).origins || [];
  const rec = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + crypto.randomUUID().slice(0, 4);
  await chrome.scripting.unregisterContentScripts({ ids: ['pxc'] }).catch(() => {});
  const matches = granted.filter(o => /^(https?|\*):\/\//.test(o) || o === '<all_urls>');
  if (matches.length) await chrome.scripting.registerContentScripts([{ id: 'pxc', js: SCRIPTS, matches, allFrames: true, matchOriginAsFallback: matches.includes('<all_urls>') || undefined, runAt: 'document_start', persistAcrossSessions: false }]);
  await db.put('recordings', [rec], { rec, title: tab.title, host: url.host, started: Date.now(), extension: chrome.runtime.getManifest().version });
  await setSession({ rec, tabId, started: Date.now() });
  if (reload) await chrome.tabs.reload(tabId);
  else {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: SCRIPTS, injectImmediately: true });
    await chrome.tabs.sendMessage(tabId, { to: 'page', t: 'start', initial: true }).catch(() => {});
  }
  await badge(await session());
  return rec;
}
export async function stop() {
  const s = await session(); if (!s) return null;
  await chrome.tabs.sendMessage(s.tabId, { to: 'page', t: 'state', kind: 'final' }, { frameId: 0 }).catch(() => {});
  await chain;
  await chrome.tabs.sendMessage(s.tabId, { to: 'page', t: 'stop' }).catch(() => {});
  await resourcesFor(s.rec).idle();
  await db.update('recordings', [s.rec], r => ({ ...r, stopped: Date.now() }));
  await setSession(null);
  await chrome.scripting.unregisterContentScripts({ ids: ['pxc'] }).catch(() => {});
  await chrome.storage.local.set({ last: s.rec });
  await badge(null);
  return s.rec;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || m.to === 'page' || sender.id !== chrome.runtime.id) return;
  const fromPage = !!sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''));
  (async () => {
    if (!fromPage) {
      if (m.t === 'start') { await setPending(null); return start(m.tabId, m); }
      if (m.t === 'await-permission') return setPending(m);
      if (m.t === 'stop') return stop();
      if (m.t === 'status') { const s = await session(); return { session: s, visits: s ? await db.all('visits', s.rec) : [], last: (await chrome.storage.local.get('last')).last }; }
      return null;
    }
    const s = await session();
    if (!s || sender.tab.id !== s.tabId) return { recording: false };
    if (m.t === 'hello') return { recording: true, initial: sender.frameId === 0 };
    return queue(async () => {
      if (m.t === 'snap') await saveSnap(s, m, sender.tab.id);
      else if (m.t === 'confirm' && m.kind === 'initial') await confirmInitial(s, m);
      else if (m.t === 'confirm') { await db.update('visits', [s.rec, m.id], v => v && { ...v, kind: m.kind, action: m.action, settle: m.settle }); await badge(s); }
      else if (m.t === 'aside') await db.update('visits', [s.rec, m.id], v => v && { ...v, kind: 'aside', reason: m.reason });
      else if (m.t === 'error') await db.update('recordings', [s.rec], r => r && { ...r, errors: [...(r.errors || []), { where: m.where, message: m.message }] });
      return true;
    });
  })().then(reply, e => reply({ error: String(e && e.message || e) }));
  return true;
});

// the popup closes when Chrome asks for site access: the start it asked for continues once access is given
const setPending = p => chrome.storage.session.set({ pendingStart: p });
chrome.permissions.onAdded.addListener(async () => { const { pendingStart } = await chrome.storage.session.get('pendingStart'); if (pendingStart && Date.now() - pendingStart.at < 60000) { await setPending(null); await start(pendingStart.tabId, pendingStart); } });
chrome.tabs.onRemoved.addListener(async id => { const s = await session(); if (s && s.tabId === id) await stop(); });

globalThis.PXC = { start, stop, session, db, resourcesFor };   // reachable from tests and the report page
