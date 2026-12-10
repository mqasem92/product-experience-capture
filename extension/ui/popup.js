import { relatedSite, siteAccess } from './sites.js';
const $ = id => document.getElementById(id), ask = async m => { const r = await chrome.runtime.sendMessage(m); if (r && r.error) throw new Error(r.error); return r; };
const own = new URLSearchParams(location.search).has('window');                 // the small status window
let [tab] = own ? [] : await chrome.tabs.query({ active: true, currentWindow: true });
let url = null; try { url = new URL(tab.url); } catch { /* no address */ }
const usable = !!url && /^https?:$/.test(url.protocol), related = usable ? relatedSite(url) : null;
const mb = n => (n / 1e6).toFixed(n < 1e7 ? 1 : 0), many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const say = t => { $('message').textContent = t; };
let st = null;

async function show() {
  try { st = await ask({ t: 'status' }); } catch { return; }
  const s = st.session, now = Date.now();
  document.body.className = !s ? '' : s.stopping ? 'saving' : s.paused ? 'paused' : 'rec';
  $('idle').hidden = !!s || own; $('busy').hidden = !s; $('done').hidden = !!s || !st.rec;
  $('state').textContent = !s ? 'Product Experience Capture' : s.stopping ? 'Finishing' : s.paused ? 'Paused' : 'Recording';
  $('time').textContent = '';
  if (s) {
    const n = Math.floor(((s.paused ? s.pausedAt : now) - s.started - s.pausedMs) / 1000); $('time').textContent = Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
    $('screens').textContent = st.screens; $('actions').textContent = st.actions; $('marks').textContent = st.marks; $('size').textContent = mb(st.bytes);
    const ago = st.last ? Math.round((now - st.last) / 1000) : null;
    $('activity').className = st.pending ? 'work' : '';
    $('activity').textContent = (st.pending ? 'Saving ' + many(st.pending, 'file') + '…' : st.screens ? 'Everything is saved.' : 'Waiting for your first action.') + (ago !== null ? ' Last screen ' + (ago < 2 ? 'just now' : ago < 90 ? ago + ' s ago' : Math.round(ago / 60) + ' min ago') + '.' : '');
    $('warnings').hidden = !st.warnings.length; $('warnings').replaceChildren(...st.warnings.map(w => { const l = document.createElement('li'); l.textContent = w; return l; }));
    const out = !own && usable && !s.stopping && st.where !== 'recorded';
    $('outside').hidden = !out; if (out) { $('outsideText').textContent = (st.where === 'tab' ? 'This tab is not part of the recording: ' : 'This site is not part of the recording: ') + url.hostname; $('include').textContent = st.where === 'tab' ? 'Record this tab too' : 'Include this site'; }
    $('pause').textContent = s.paused ? 'Resume' : 'Pause';
    const off = s.paused || s.stopping || (!own && st.where !== 'recorded'); $('capture').disabled = $('mark').disabled = off; $('pause').disabled = $('stop').disabled = !!s.stopping; $('window').hidden = own;
  } else if (st.rec) {
    $('lastTitle').textContent = st.interrupted ? 'A recording was interrupted' : 'Ready to export';
    $('lastFacts').textContent = [st.title, many(st.screens, 'screen'), many(st.actions, 'action'), mb(st.bytes) + ' MB', ...st.warnings].join(' · ');
    $('continue').hidden = !st.interrupted || !usable; $('export').disabled = !st.screens;
  }
}
const act = (id, fn) => { $(id).onclick = async () => { say(''); try { await fn(); } catch (e) { say(e.message[0].toUpperCase() + e.message.slice(1) + '.'); } await show(); }; };
// the popup may close while Chrome asks for access: the service worker then continues by itself
async function withAccess(then, m) {
  const origins = m.origins; ask({ t: 'await-permission', then, ...m, at: Date.now() });
  if (!await chrome.permissions.request({ origins })) throw new Error('site access is needed to record this page');      // asks only if not yet given
  await ask({ t: then, ...m });
}
$('site').textContent = usable ? url.hostname : 'This page cannot be recorded';
$('start').disabled = !usable; $('relatedRow').hidden = !related; $('relatedName').textContent = related ? '(*.' + related + ')' : '';
const here = () => siteAccess(url, $('related').checked);
act('start', async () => { const reload = $('reload').checked; await withAccess('start', { tabId: tab.id, reload, origins: here() }); if (!reload) window.close(); });
act('continue', async () => { await withAccess('start', { tabId: tab.id, origins: here(), rec: st.rec }); window.close(); });
act('include', async () => { await withAccess('include', { tabId: tab.id, origins: siteAccess(url, false) }); window.close(); });
act('capture', async () => { await ask({ t: 'capture' }); say('Screen captured.'); });
act('mark', async () => { await ask({ t: 'mark' }); if (!own) window.close(); });
act('pause', () => ask({ t: st.session && st.session.paused ? 'resume' : 'pause' }));
act('stop', async () => { say('Saving the final screen…'); const p = ask({ t: 'stop' }); await new Promise(r => setTimeout(r, 150)); show(); await p; say('Recording saved.'); });
act('discard', async () => { if (confirm('Discard this recording? It cannot be brought back.')) await ask({ t: 'discard', rec: st.rec }); });
$('window').onclick = async () => { await chrome.windows.create({ url: chrome.runtime.getURL('ui/popup.html?window=1'), type: 'popup', width: 340, height: 430 }); window.close(); };
$('export').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('ui/export.html?rec=' + st.rec) });
$('report').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('ui/report.html') });
chrome.commands.getAll().then(l => { const k = n => (l.find(c => c.name === n) || {}).shortcut; const t = [['capture', 'capture'], ['mark', 'mark'], ['pause', 'pause']].filter(([n]) => k(n)).map(([n, w]) => k(n) + ' ' + w); $('keys').textContent = t.length ? 'Keys: ' + t.join(' · ') : ''; });
show(); setInterval(show, 700);
