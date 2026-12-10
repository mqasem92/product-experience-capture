const $ = id => document.getElementById(id), ask = m => chrome.runtime.sendMessage(m);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let url = null; try { url = new URL(tab.url); } catch { /* no address */ }
const usable = url && /^https?:$/.test(url.protocol);
const related = usable && !/^[\d.]+$/.test(url.hostname) && url.hostname.split('.').length >= 3 ? url.hostname.split('.').slice(1).join('.') : null;

async function show() {
  const st = await ask({ t: 'status' }), s = st && st.session;
  document.body.classList.toggle('rec', !!s); $('idle').hidden = !!s; $('busy').hidden = !s; $('report').hidden = !st.last || !!s;
  if (s) { const n = Math.floor((Date.now() - s.started) / 1000); $('time').textContent = Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); $('actions').textContent = st.visits.filter(v => v.kind === 'action').length; }
}
$('site').textContent = usable ? url.hostname : 'This page cannot be recorded';
$('start').disabled = !usable; $('relatedRow').hidden = !related; $('relatedName').textContent = related ? '(*.' + related + ')' : '';
$('start').onclick = async () => {
  const origins = [url.origin.replace(/:\d+$/, '') + '/*', ...(related && $('related').checked ? ['*://*.' + related + '/*'] : [])], reload = $('reload').checked;
  // the popup may close while Chrome asks: the service worker then starts the recording itself
  ask({ t: 'await-permission', tabId: tab.id, reload, at: Date.now() });
  const had = await chrome.permissions.contains({ origins });
  if (!had && !await chrome.permissions.request({ origins })) { $('message').textContent = 'Site access is needed to record this page.'; return; }
  const r = await ask({ t: 'start', tabId: tab.id, reload, granted: !had }); if (r && r.error) { $('message').textContent = r.error; return; }
  await show(); if (!reload) window.close();
};
$('stop').onclick = async () => { $('stop').disabled = true; $('message').textContent = 'Saving the final screen…'; await ask({ t: 'stop' }); $('stop').disabled = false; $('message').textContent = 'Recording saved.'; show(); };
$('report').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('ui/report.html') });
show(); setInterval(show, 1000);
