/**
 * One recording → a .pxcap package (docs/PXCAP-FORMAT.md): build(rec) → { blob, name, summary, lost }.
 * Only confirmed visits, and only the files their screens use, are written.
 *   lost          files the page showed that the package lacks: [{ key, address?, again? }]; again = how to ask for it once more
 *   lacking(rec)  the same list, without making the package
 */
import * as db from '../store/db.js';
import { entry, gzipEntry, zip } from './zip.js';
import { journey } from './journey.js';
import { sha256, hash } from '../background/resources.js';

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg', 'font/woff2': 'woff2', 'font/woff': 'woff', 'application/font-woff2': 'woff2', 'application/font-woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf', 'text/css': 'css' };
// copied letter by letter: a piece of a string would keep the whole screen in memory
export const keysIn = text => new Set([...text.matchAll(/asset:~([0-9a-f]+)~/g), ...text.matchAll(/"css":"([0-9a-f]+)"/g)].map(m => [...m[1]].join('')));
// the same for a stored screen, read piece by piece: whole screens pile up in memory faster than the browser clears them
export async function keysOf(gz) {
  const out = new Set(), reader = gz.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
  for (let rest = ''; ;) { const { value, done } = await reader.read(); if (done) return out; const text = rest + value; for (const k of keysIn(text)) out.add(k); rest = text.slice(-120); }
}
// e.g. "Microsoft Edge 158"; a plain Chromium names only itself; Firefox tells no brands: "Firefox 153"
function browserName() { const l = (navigator.userAgentData && navigator.userAgentData.brands || []).filter(b => !/not.?a.?brand/i.test(b.brand.replace(/[^a-z]/gi, ''))), b = l.find(x => x.brand !== 'Chromium') || l[0], f = navigator.userAgent.match(/Firefox\/(\d+)/), s = !/Chrom|Firefox/.test(navigator.userAgent) && navigator.userAgent.match(/Version\/(\d+).*Safari\//); return b ? b.brand + ' ' + b.version : f ? 'Firefox ' + f[1] : s ? 'Safari ' + s[1] : 'Chromium ' + (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1]; }
const json = x => new TextEncoder().encode(JSON.stringify(x));

export const lacking = rec => build(rec, true);
export async function build(rec, check = false) {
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
    todo.push(...await keysOf(gz));
  }
  const resources = {}, missing = [], lost = [], written = new Set(), shown = key => head.loaded ? key in head.loaded && head.loaded[key] < 400 : undefined;
  const lack = (key, url, reason, address, again) => { const used = shown(key); missing.push({ key, url, reason, used_by_page: used }); if (used !== false) lost.push({ key, address, again }); };
  while (todo.length) {
    const key = todo.pop(); if (used.has(key)) continue; used.add(key);
    const r = rows.get(key);
    if (!r || r.error || !r.sha) {
      // an address without its query would be another file
      const again = !r ? null : r.pending ? { kind: r.kind, request: r.request } : (a => a && { kind: r.kind === 'sheet' ? 'sheet' : 'file', request: { key, url: a } })(r.retry || (r.url && hash(r.url) === key ? r.url : null));
      lack(key, r && r.url, r && r.error || 'not collected', again && again.request.url, again); continue;
    }
    for (const x of r.lacks || []) lack(x.key, x.url, x.error, x.retry, { kind: 'sheet', request: r.request });
    if (check) { if (r.kind === 'sheet') todo.push(...keysIn(await (await db.get('blobs', [rec, r.sha])).text())); continue; }
    const ext = EXT[r.mime] || 'bin', blob = await db.get('blobs', [rec, r.sha]), data = new Uint8Array(await blob.arrayBuffer());
    resources[key] = { sha256: r.sha, file: 'res/' + r.sha + '.' + ext, media_type: r.mime, bytes: data.length, kind: r.kind, url: r.url };
    if (!written.has(resources[key].file)) { written.add(resources[key].file); entries.push(await entry(resources[key].file, data, /woff|png|jpg|gif|webp|avif/.test(ext))); }
    if (r.kind === 'sheet') todo.push(...keysIn(new TextDecoder().decode(data)));
  }
  if (check) return lost;
  const timeline = json({ schema_name: 'pxcap-timeline', schema_version: '1', visits: visits.map((v, i) => ({
    id: 'v' + (i + 1), state: v.state, kind: v.kind === 'initial' ? 'manual' : v.kind, at: v.at, tab: v.tabName, ...(v.resumed ? { resumed: true } : {}), page: { url: v.url, title: v.title }, viewport: v.viewport,
    ...(v.action ? { action: v.action } : {}), observed: { ...(v.navigation ? { navigation: v.navigation } : {}), ...(v.changes && v.changes.length ? { changes: v.changes } : {}), ...(v.settle ? { settled: v.settle.settled } : {}) }, ...(v.limits && v.limits.length ? { limits: v.limits } : {}) })) });
  entries.unshift(await entry('timeline.json', timeline));
  // identifies what was recorded; author notes (intent.json) are not part of it
  const fingerprint = await sha256(new TextEncoder().encode([await sha256(timeline), ...Object.values(resources).map(r => r.sha256).sort()].join('\n')));
  entries.unshift(await entry('manifest.json', json({ schema_name: 'pxcap', schema_version: '1.1', notice: 'Recorded screens: may contain original business data. Share only with people who may see it.', recording: { id: rec, title: head.name || head.title, host: head.host, started: head.started, stopped: head.stopped, fingerprint },
    recorder: { name: 'Product Experience Capture', version: head.extension, browser: browserName() }, states, resources, missing, limits: [...new Set(visits.flatMap(v => v.limits || []))] })));
  const marks = visits.flatMap((v, i) => v.marks.map(m => ({ id: m.id, visit: 'v' + (i + 1), scope: m.scope, ...(m.target ? { target: m.target } : {}), ...(m.note ? { note: m.note } : {}) })));
  if (marks.length) entries.push(await entry('intent.json', json({ schema_name: 'pxcap-intent', schema_version: '1', marks })));
  const blob = zip(entries);
  const title = [...(head.name || head.title || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')].slice(0, 60).join('').replace(/^-+|-+$/g, '') || 'recording';
  return { blob, lost, name: title + '-' + rec.slice(0, 8) + '-' + rec.slice(8, 12) + '.pxcap', summary: { title: head.name || head.title, actions: visits.filter(v => v.action).length, screens: visits.length, marks: marks.length, tabs: new Set(visits.map(v => v.tab)).size, bytes: blob.size, missing: lost.length, limits: [...new Set(visits.flatMap(v => v.limits || []))] } };
}
