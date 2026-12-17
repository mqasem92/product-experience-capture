/** Shared by the extension's pages: the theme, settings, icons, small builders and wording. */
export const DEFAULTS = { reload: true, related: false, toolbar: true, tabs: 'auto', theme: 'light' };
export const settings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get('settings')).settings });
export const setSetting = async (k, v) => { await chrome.storage.local.set({ settings: { ...await settings(), [k]: v } }); };

const query = matchMedia('(prefers-color-scheme:dark)');
export async function theme() { const t = (await settings()).theme; document.documentElement.classList.toggle('dark', t === 'dark' || t !== 'light' && query.matches); }
query.addEventListener('change', theme);
chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.settings) theme(); });

export const $ = id => document.getElementById(id);
export const ask = async m => { const r = await chrome.runtime.sendMessage(m); if (r && r.error) throw new Error(r.error); return r; };

const PATHS = { edit: 'M5 19l1-4L15.500 5.500l3 3L9 18zM13.500 7.500l3 3', capture: 'M4 8h3l1.6-2.5h6.8L17 8h3v11H4zM12 9.6a3.400 3.400 0 1 0 0 6.800a3.400 3.400 0 1 0 0-6.800', focus: 'M4 9V5.500A1.500 1.500 0 0 1 5.500 4H9M15 4h3.500A1.500 1.500 0 0 1 20 5.500V9M20 15v3.500a1.500 1.500 0 0 1-1.500 1.500H15M9 20H5.500A1.500 1.500 0 0 1 4 18.500V15M12 9.400a2.600 2.600 0 1 0 0 5.200a2.600 2.600 0 1 0 0-5.200', pause: 'M9 6v12M15 6v12', resume: 'M8 5.500v13l10.500-6.500z', stop: 'M9.500 7h5a2.500 2.500 0 0 1 2.500 2.500v5a2.500 2.500 0 0 1-2.500 2.500h-5a2.500 2.500 0 0 1-2.500-2.500v-5a2.500 2.500 0 0 1 2.500-2.500z', settings: 'M4 7h8.800M17.200 7H20M4 17h2.800M11.200 17H20M15 4.800a2.200 2.200 0 1 0 0 4.400a2.200 2.200 0 1 0 0-4.400M9 14.800a2.200 2.200 0 1 0 0 4.400a2.200 2.200 0 1 0 0-4.400', check: 'M5 12.500l4.500 4.500L19 7.500', library: 'M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 4.500h10', save: 'M12 4v11M7.500 11l4.500 4.500L16.500 11M5 20h14', trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13', close: 'M6.500 6.500l11 11M17.500 6.500l-11 11' };
export function icon(name) { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i' + (name === 'stop' ? ' fill' : '')); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[name]); s.append(p); return s; }
/** el('button.go#id', { onclick, title… }, …children); text is always text, never HTML */
export function el(spec, props, ...kids) {
  const [, tag, rest] = spec.match(/^([a-z0-9]*)(.*)$/), e = document.createElement(tag || 'div');
  for (const [, k, n] of rest.matchAll(/([.#])([\w-]+)/g)) if (k === '.') e.classList.add(n); else e.id = n;
  for (const [k, v] of Object.entries(props || {})) if (v !== undefined && v !== null && v !== false) { if (k in e && k !== 'role') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false)); return e;
}
export const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
export const mb = n => (n ? Math.max(0.1, n / 1e6) : 0).toFixed(n < 1e8 ? 1 : 0);
export const clock = ms => { const n = Math.max(0, Math.floor(ms / 1000)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
export function when(at) { const d = new Date(at), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5), t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return (days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })) + ', ' + t; }
/** what led on from a screen, in words: { kind, action: { type, key, name } } */
export function words(v) {
  const a = v.action, n = a && a.name ? ' “' + (a.name.length > 60 ? a.name.slice(0, 58) + '…' : a.name) + '”' : '';
  if (a) return { click: 'Clicked', enter: 'Typed in', select: 'Chose in', drag: 'Dragged', key: 'Pressed ' + (a.key === ' ' ? 'Space' : a.key) + (n ? ' in' : '') }[a.type] + (n || (a.type === 'key' ? '' : ' something'));
  return { manual: 'Captured by you', moment: 'Marked by you', outcome: 'A message appeared', switch: 'Left for another tab', pause: 'Recording paused', final: 'Final screen', initial: 'First screen' }[v.kind] || 'Screen';
}
