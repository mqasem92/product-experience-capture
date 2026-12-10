/**
 * Making a recording complete before it is saved as a file.
 *   settle(rec, tell)    waits for files still being collected; tell(n) = how many are left
 *   retry(rec, lost)     asks once more for what build() found missing
 *   blocked(lost)        the sites among them the user has not allowed yet, as patterns
 */
import * as db from '../store/db.js';
import { Resources } from '../background/resources.js';
const LIMIT = 60000, within = p => Promise.race([p, new Promise(r => setTimeout(r, LIMIT))]);

export async function settle(rec, tell = () => {}) {
  const left = () => db.all('resources', rec).then(l => l.filter(r => r.pending).length);
  if (!await left()) return;
  const R = new Resources(rec, () => { if (R.open) tell(R.open); });
  await R.restore(); await within(R.idle().catch(() => {}));
}
export async function retry(rec, lost) {
  const R = new Resources(rec), jobs = lost.filter(x => x.again).map(x => R[x.again.kind](x.again.request));
  await within(Promise.all(jobs).then(() => R.idle()).catch(() => {}));
}
export const siteOf = address => { try { const u = new URL(address); return /^https?:$/.test(u.protocol) ? u.protocol + '//' + u.hostname + '/*' : null; } catch { return null; } };
export const sitesOf = lost => [...new Set(lost.map(x => siteOf(x.address)).filter(Boolean))];
export async function blocked(lost) { const out = []; for (const s of sitesOf(lost)) if (!await chrome.permissions.contains({ origins: [s] })) out.push(s); return out; }
