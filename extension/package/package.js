/**
 * One recording → a .pxcap package (docs/PXCAP-FORMAT.md): build(rec) → { blob, name, summary }.
 * Only confirmed visits, and only the files their screens use, are written.
 */
import * as db from '../store/db.js';
import { entry, gzipEntry, zip } from './zip.js';
import { journey } from './journey.js';
import { sha256 } from '../background/resources.js';

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'font/woff2': 'woff2', 'font/woff': 'woff', 'application/font-woff2': 'woff2', 'application/font-woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf', 'text/css': 'css' };
// copied letter by letter: a piece of a string would keep the whole screen in memory
export const keysIn = text => new Set([...text.matchAll(/asset:~([0-9a-f]+)~/g), ...text.matchAll(/"css":"([0-9a-f]+)"/g)].map(m => [...m[1]].join('')));
// e.g. "Microsoft Edge 158"; a plain Chromium names only itself
function browserName() { const l = (navigator.userAgentData && navigator.userAgentData.brands || []).filter(b => !/not.?a.?brand/i.test(b.brand.replace(/[^a-z]/gi, ''))), b = l.find(x => x.brand !== 'Chromium') || l[0]; return b ? b.brand + ' ' + b.version : 'Chromium ' + (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1]; }
const json = x => new TextEncoder().encode(JSON.stringify(x));

export async function build(rec) {
  const head = await db.get('recordings', [rec]), all = await db.all('visits', rec);
  if (!head) throw new Error('no such recording');
  const stored = async sha => { const gz = await db.get('states', [rec, sha]); if (!gz) throw new Error('a captured screen is missing from storage'); return gz; };
  const textOf = gz => new Response(gz.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const visits = await journey(all, await db.all('marks', rec), async sha => JSON.parse(await textOf(await stored(sha))));
  if (!visits.length) throw new Error('this recording has no screens');
  const rows = new Map((await db.all('resources', rec)).map(r => [r.key, r]));

  const entries = [], states = {}, used = new Set(), todo = [];
  for (const sha of new Set(visits.map(v => v.state))) {
    const gz = await stored(sha), e = await gzipEntry('states/' + sha + '.json', gz);
    entries.push(e); states[sha] = { bytes: e.size };
    todo.push(...keysIn(await textOf(gz)));
  }
  const resources = {}, missing = [], written = new Set();
  while (todo.length) {
    const key = todo.pop(); if (used.has(key)) continue; used.add(key);
    const r = rows.get(key);
    if (!r || r.error || !r.sha) { missing.push({ key, url: r && r.url, reason: r && r.error || 'not collected', used_by_page: head.loaded ? key in head.loaded && head.loaded[key] < 400 : undefined }); continue; }
    const ext = EXT[r.mime] || 'bin', blob = await db.get('blobs', [rec, r.sha]), data = new Uint8Array(await blob.arrayBuffer());
    resources[key] = { sha256: r.sha, file: 'res/' + r.sha + '.' + ext, media_type: r.mime, bytes: data.length, kind: r.kind, url: r.url };
    if (!written.has(resources[key].file)) { written.add(resources[key].file); entries.push(await entry(resources[key].file, data, /woff|png|jpg|gif|webp|avif/.test(ext))); }
    if (r.kind === 'sheet') todo.push(...keysIn(new TextDecoder().decode(data)));
  }
  const timeline = json({ schema_name: 'pxcap-timeline', schema_version: '1', visits: visits.map((v, i) => ({
    id: 'v' + (i + 1), state: v.state, kind: v.kind === 'initial' ? 'manual' : v.kind, at: v.at, tab: v.tabName, ...(v.resumed ? { resumed: true } : {}), page: { url: v.url, title: v.title }, viewport: v.viewport,
    ...(v.action ? { action: v.action } : {}), observed: { ...(v.navigation ? { navigation: v.navigation } : {}), ...(v.changes && v.changes.length ? { changes: v.changes } : {}), ...(v.settle ? { settled: v.settle.settled } : {}) }, ...(v.limits && v.limits.length ? { limits: v.limits } : {}) })) });
  entries.unshift(await entry('timeline.json', timeline));
  // identifies what was recorded; author notes (intent.json) are not part of it
  const fingerprint = await sha256(new TextEncoder().encode([await sha256(timeline), ...Object.values(resources).map(r => r.sha256).sort()].join('\n')));
  entries.unshift(await entry('manifest.json', json({ schema_name: 'pxcap', schema_version: '1.1', notice: 'Recorded screens: may contain original business data. Share only with people who may see it.', recording: { id: rec, title: head.title, host: head.host, started: head.started, stopped: head.stopped, fingerprint },
    recorder: { name: 'Product Experience Capture', version: head.extension, browser: browserName() }, states, resources, missing, limits: [...new Set(visits.flatMap(v => v.limits || []))] })));
  const marks = visits.flatMap((v, i) => v.marks.map(m => ({ id: m.id, visit: 'v' + (i + 1), scope: m.scope, ...(m.target ? { target: m.target } : {}), ...(m.note ? { note: m.note } : {}) })));
  if (marks.length) entries.push(await entry('intent.json', json({ schema_name: 'pxcap-intent', schema_version: '1', marks })));
  const blob = zip(entries);
  const title = (head.title || 'recording').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'recording';
  return { blob, name: title + '-' + rec.slice(0, 8) + '-' + rec.slice(8, 12) + '.pxcap', summary: { title: head.title, actions: visits.filter(v => v.action).length, screens: visits.length, marks: marks.length, tabs: new Set(visits.map(v => v.tab)).size, bytes: blob.size, missing: missing.filter(m => m.used_by_page !== false).length, limits: [...new Set(visits.flatMap(v => v.limits || []))] } };
}
