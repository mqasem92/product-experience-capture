import { relatedSite, siteAccess } from './sites.js';
const $ = id => document.getElementById(id), ask = m => chrome.runtime.sendMessage(m);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let url = null; try { url = new URL(tab.url); } catch { /* no address */ }
const usable = url && /^https?:$/.test(url.protocol);
const related = usable ? relatedSite(url) : null;

async function show() {
  const st = await ask({ t: 'status' }), s = st && st.session;
  document.body.classList.toggle('rec', !!s); $('idle').hidden = !!s; $('busy').hidden = !s; $('report').hidden = $('export').hidden = !st.last || !!s;
  if (s) { const n = Math.floor((Date.now() - s.started) / 1000); $('time').textContent = Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); $('actions').textContent = st.visits.filter(v => v.kind === 'action').length; }
}
$('site').textContent = usable ? url.hostname : 'This page cannot be recorded';
$('start').disabled = !usable; $('relatedRow').hidden = !related; $('relatedName').textContent = related ? '(*.' + related + ')' : '';
$('start').onclick = async () => {
  const origins = siteAccess(url, $('related').checked), reload = $('reload').checked;
  $('message').textContent = '';
  try {
    // the popup may close while Chrome asks: the service worker then starts the recording itself
    ask({ t: 'await-permission', tabId: tab.id, reload, at: Date.now() });
    if (!await chrome.permissions.request({ origins })) { $('message').textContent = 'Site access is needed to record this page.'; return; }   // asks only if not yet given
    const r = await ask({ t: 'start', tabId: tab.id, reload }); if (r && r.error) throw new Error(r.error);
    await show(); if (!reload) window.close();
  } catch (e) { $('message').textContent = 'Recording could not start: ' + e.message; }
};
$('stop').onclick = async () => { $('stop').disabled = true; $('message').textContent = 'Saving the final screen…'; await ask({ t: 'stop' }); $('stop').disabled = false; $('message').textContent = 'Recording saved.'; show(); };
$('export').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('ui/export.html') });
$('report').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('ui/report.html') });
show(); setInterval(show, 1000);
