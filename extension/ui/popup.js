/** The popup: one state at a time, drawn from the service worker's status. */
import { relatedSite, siteAccess } from './sites.js';
import { $, ask, el, icon, theme, settings, setSetting, many, mb, clock, when, words } from './common.js';
await theme();
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let url = null; try { url = new URL(tab.url); } catch { /* no address */ }
let usable = !!url && /^https?:$/.test(url.protocol); const set = await settings();
const keys = Object.fromEntries((await chrome.commands.getAll()).map(c => [c.name, c.shortcut]));
const say = t => { $('message').textContent = t; };
$('library').append(icon('library')); $('settings').append(icon('settings'));
const page = async q => { await chrome.tabs.create({ url: chrome.runtime.getURL('ui/recordings.html' + q) }); window.close(); };
$('library').onclick = () => page(''); $('settings').onclick = () => page('#settings');

// the popup may close while the browser asks for access: the service worker then continues by itself
async function withAccess(then, m) {
  ask({ t: 'await-permission', then, ...m, at: Date.now() });
  if (!await chrome.permissions.request({ origins: m.origins })) return show();      // asks only if not yet given
  await ask({ t: then, ...m }); window.close();
}
const act = fn => async e => { const b = e.currentTarget; say(''); b.disabled = true; try { await fn(); } catch (x) { say(x.message[0].toUpperCase() + x.message.slice(1) + '.'); } b.disabled = false; await show(); };
const start = rec => withAccess('start', { tabId: tab.id, reload: set.reload, origins: siteAccess(url, set.related), ...(rec ? { rec } : { name: typed }) });
const button = (cls, label, fn, ic, key, id) => el('button.' + cls.split(' ').join('.') + (id ? '#' + id : ''), { onclick: act(fn), ...(keys[key] ? { title: keys[key] } : {}) }, ic ? icon(ic) : null, label);
const facts = st => el('div.facts', null, [[st.screens, 'screen'], [st.actions, 'action'], [st.marks, 'mark']].map(([n, w]) => el('span', null, el('b#' + w + 's', null, String(n)), w + (n === 1 ? '' : 's'))), el('span', null, el('b', null, mb(st.bytes)), 'MB'));
let typed = '', seenTo = null, old = null, chosen = null, kept = [];   // old: an existing recording is continued
const nameField = () => el('input.name#name', { value: typed, maxLength: 80, placeholder: 'Recording name (optional)', 'aria-label': 'Recording name (optional)', autocomplete: 'off', oninput: e => { typed = e.target.value; }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) $('start').click(); } });
// a new recording, or one to go on with: those of this site first
const list = async () => { kept = (await ask({ t: 'recordings' })).filter(r => !r.now).sort((a, b) => (b.host === url.host) - (a.host === url.host) || b.started - a.started); if (!kept.some(r => r.rec === chosen)) chosen = kept.length ? kept[0].rec : null; };
const setMode = act(async () => { old = !old; if (old) await list(); drawn = ''; });
const setup = (st, label) => {
  if (!st.count) old = false;
  const b = button('go wide', label || (old ? 'Continue recording' : 'Start recording'), () => start(old ? chosen : undefined), null, null, 'start'); b.disabled = !!old && !chosen;
  return [st.count ? el('div.seg', { role: 'group', 'aria-label': 'What to record' }, [[false, 'New recording', 'modeNew'], [true, 'Continue existing', 'modeOld']].map(([v, t, id]) => el('button#' + id, { 'aria-pressed': String(!!old === v), onclick: e => { if (!!old !== v) setMode(e); } }, t))) : null,
    old ? el('select#existing', { 'aria-label': 'Recording to continue', onchange: e => { chosen = e.target.value; } }, kept.map(r => el('option', { value: r.rec, selected: r.rec === chosen, title: r.title }, (r.title.length > 42 ? r.title.slice(0, 40) + '…' : r.title) + ' · ' + when(r.started) + ' · ' + many(r.screens, 'screen')))) : nameField(), b];
};
const trail = st => { const first = st.trail.length ? st.trail[0].n : 1, t = el('div.trail', { 'aria-label': many(st.screens, 'screen') + ' captured' }, first > 1 ? el('span', null, '+' + (first - 1)) : null, st.trail.map((x, i) => el('i' + (x.marked ? '.m' : '') + (seenTo !== null && x.n > seenTo ? '.new' : ''), null, String(x.n)))); seenTo = st.screens; return t; };
const title = (t, sub) => [el('p.big#state', null, t), sub ? el('p.soft', null, sub) : null];

function view(st) {
  const s = st.session;
  if (s) {
    if (s.stopping) return [...title('Saving your recording', (st.pending ? many(st.pending, 'file') + ' left. ' : '') + 'You can keep working.'), el('div.prog', null, el('i'))];
    const away = usable && st.where !== 'recorded' ? st.where : null, off = s.paused || !!away;
    const b = (cls, label, t, ic, key, id, dis) => { const x = button(cls, label, t, ic, key, id); x.disabled = !!dis; return x; };
    return [el('div.row', null, el('span.chip#state', null, el(s.paused ? 'i.pz' : 'i.dot'), s.paused ? 'Paused' : 'Recording'), el('span.time#time')), trail(st),
      el('p.latest', null, s.paused ? 'Nothing is captured until you resume' : st.latest ? 'Latest: ' + words(st.latest) : 'Waiting for your first action'),
      away ? el('div.note#outside', null, el('b', null, away === 'tab' ? 'This tab isn’t being recorded' : 'This site isn’t being recorded'), url.hostname + (away === 'tab' ? '. New tabs stay out until you add them.' : (set.tabs === 'ask' ? ' is outside this recording.' : ' needs your permission first.')), el('br'), button('go', away === 'tab' ? 'Record this tab too' : 'Include this site', () => withAccess('include', { tabId: tab.id, origins: siteAccess(url, set.related) }), null, null, 'include')) : null,
      !usable && st.where === 'tab' ? el('div.note#restricted', null, el('b', null, 'This page can’t be recorded'), 'Go on in another tab: the recording continues there.') : null,
      st.warnings.some(w => /^Problem/.test(w)) ? el('div.note', null, el('b', null, 'Something could not be saved'), 'The recording goes on. See Recordings afterwards.') : null,
      facts(st),
      el('div.pair', null, b('gh', 'Capture', async () => { await ask({ t: 'capture' }); say('Screen captured.'); }, 'capture', 'capture', 'capture', off), b('gh focus', 'Mark focus', async () => { await ask({ t: 'mark' }); window.close(); }, 'focus', 'mark', 'mark', off),
        s.paused ? b('gh', 'Resume', () => ask({ t: 'resume' }), 'resume', 'pause', 'pause') : b('gh', 'Pause', () => ask({ t: 'pause' }), 'pause', 'pause', 'pause'), b('danger', 'Stop', () => { const p = ask({ t: 'stop' }); return Promise.race([p, new Promise(r => setTimeout(r, 200))]); }, 'stop', null, 'stop')),
      el('div.saved', null, st.pending ? el('span', null, 'Saving ' + many(st.pending, 'file')) : el('span.all', null, icon('check'), 'All saved'), st.hidden || !set.toolbar ? el('button.lk', { onclick: act(async () => { await setSetting('toolbar', true); set.toolbar = true; const { toolbar } = await chrome.storage.local.get('toolbar'); await chrome.storage.local.set({ toolbar: { ...toolbar, hidden: false } }); window.close(); }) }, 'Show toolbar') : null)];
  }
  if (st.full) return [...title('Recording stopped: no space left', 'Your ' + many(st.screens, 'screen') + ' ' + (st.screens === 1 ? 'is' : 'are') + ' safe.'), button('go wide', 'Free up space', () => page('')), el('div.pair', null, button('gh', 'Review', () => page('?rec=' + st.rec)), usable ? button('gh', 'Continue', () => start(st.rec)) : null), usable ? el('p.fine', null, el('button.lk', { onclick: act(() => start()) }, 'Start a new recording')) : null];
  if (st.fresh) return [el('div.row', null, el('div', null, ...title('Recording ready', clock(st.ms) + ' on ' + st.host)), el('span.okc', null, icon('check'))), trail(st), st.warnings.length ? el('p.latest', { title: st.warnings.join('. ') }, st.warnings.join('. ')) : null, facts(st),
    ...(st.screens ? [(() => { const b = button('go', 'Save file', () => page('?rec=' + st.rec + '&save=1'), 'save', null, 'save'); b.style.width = '100%'; return b; })()] : []), el('div.pair', null, button('gh', 'Review', () => page('?rec=' + st.rec), null, null, 'review'), button('gh', 'New recording', () => ask({ t: 'seen' }), null, null, 'new'))];
  if (!usable) return title('This page can’t be recorded', 'Open the product you want to record, then come back here.');
  if (st.declined) return [...title('Access is needed to record', 'The browser asks before ' + url.hostname + ' can be recorded.'), ...setup(st, 'Ask again'), el('p.fine', null, 'Nothing was recorded.')];
  return [...title('Ready to record', url.hostname), st.interrupted ? el('div.note', null, el('b', null, 'A recording was interrupted'), many(st.screens, 'screen') + ' of “' + st.title + '” ' + (st.screens === 1 ? 'is' : 'are') + ' safe. ', el('button.lk', { onclick: () => page('?rec=' + st.rec) }, 'Open it')) : null,
    ...setup(st), el('p.fine', null, (set.reload ? 'The page reloads first. ' : '') + 'Everything stays on this computer.')];
}
let st = null, drawn = '', first = true;
async function show() {
  try { st = await ask({ t: 'status' }); } catch { return; }
  if (!url && st.session && st.at) { url = new URL(st.at); usable = true; }      // opened by itself: Chrome does not tell the address then
  if (st.declined && first) { first = false; typed = st.name; if (st.wanted && usable) { chosen = st.wanted; await list(); old = chosen === st.wanted; } } first = false;
  const key = JSON.stringify(st), focus = document.activeElement && document.activeElement.id;
  if (key !== drawn) { drawn = key; document.body.className = !st.session ? '' : st.session.stopping ? 'saving' : st.session.paused ? 'paused' : 'rec'; $('main').replaceChildren(...view(st).filter(Boolean)); if (focus && $(focus)) $(focus).focus(); }
  const s = st.session; if (s && $('time')) $('time').textContent = clock((s.paused ? s.pausedAt : Date.now()) - s.started - s.pausedMs);
}
await show(); setInterval(show, 700);
