import { report } from '../background/report.js';
const { last } = await chrome.storage.local.get('last');
const r = last ? await report(last) : { error: 'no recording yet' };
document.getElementById('out').textContent = JSON.stringify(r, null, 2);
document.getElementById('copy').onclick = async () => { await navigator.clipboard.writeText(JSON.stringify(r)); document.getElementById('done').textContent = 'Copied'; };
