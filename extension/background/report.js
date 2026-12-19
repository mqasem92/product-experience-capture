/** Feasibility measurements of one recording (Phase 0): numbers only, no content. */
import * as db from '../store/db.js';
const pct = (l, p) => { const s = [...l].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)].toFixed(1) : null; };
const dist = l => ({ n: l.length, median: pct(l, 0.5), p95: pct(l, 0.95), max: pct(l, 1) });
export async function report(rec) {
  const visits = await db.all('visits', rec), res = await db.all('resources', rec), states = await db.all('states', rec), blobs = await db.all('blobs', rec), head = await db.get('recordings', [rec]);
  const by = (l, f) => l.reduce((a, x) => ((a[f(x)] = (a[f(x)] || 0) + 1), a), {});
  const host = u => { try { return new URL(u).host; } catch { return '-'; } };
  const bad = res.filter(r => r.error), seen = head && head.loaded;
  // what the page itself did with a file: loaded it, failed as well, or never asked for it (declared but unused, e.g. a font)
  const page = r => !seen ? 'unknown' : !(r.key in seen) ? 'not requested' : seen[r.key] >= 400 ? 'failed too' : 'loaded';
  // where each missing file is referred to: the stylesheets that name it
  const sheets = [];
  if (bad.length) for (const r of res) if (r.kind === 'sheet' && !r.error) sheets.push([r.url || 'a style in the page', await (await db.get('blobs', [rec, r.sha])).text()]);
  const gone = bad.map(r => ({ error: r.error, url: r.url, page: page(r), in: [...new Set(sheets.filter(([, t]) => t.includes('asset:~' + r.key + '~')).map(([u]) => u))].slice(0, 2) }));
  const used = res.filter(r => page(r) === 'loaded');
  return { rec, version: head && head.extension, browser: navigator.userAgent.replace(/.*Firefox\/(\S+).*/, 'Firefox $1').replace(/^(?!.*Chrom).*Version\/(\S+).*Safari\/.*/, 'Safari $1').replace(/.*Chrome\/(\S+).*/, '$1'), visits: by(visits, v => v.kind), actions: by(visits.filter(v => v.action), v => v.action.type),
    click_delay_ms: dist(visits.map(v => v.probe.ms.total)), serialize_ms: dist(visits.map(v => v.probe.ms.serialize)), elements: dist(visits.map(v => v.probe.nodes)), shadow_roots: dist(visits.map(v => v.probe.stats.shadowRoots)),
    frames: { same_site: Math.max(0, ...visits.map(v => v.probe.stats.frames)), other_site: Math.max(0, ...visits.map(v => v.probe.stats.crossFrames)), clicks_inside: visits.filter(v => v.action && v.action.target && v.action.target.in_frame).length }, canvas: Math.max(0, ...visits.map(v => v.probe.stats.canvas)),
    limits: by(visits.flatMap(v => v.limits || []), x => x), files: { wanted: res.length, captured: res.length - bad.length, missing: by(bad, r => r.error + ' @ ' + host(r.url)), page: by(bad, page), used_by_page: seen ? { wanted: used.length, captured: used.filter(r => !r.error).length } : undefined },
    size_mb: { distinct_states: states.length, states: +(states.reduce((s, b) => s + b.size, 0) / 1e6).toFixed(2), files: +(blobs.reduce((s, b) => s + b.size, 0) / 1e6).toFixed(2) }, storage_mb: +(((await navigator.storage.estimate()).usage || 0) / 1e6).toFixed(1), errors: (head && head.errors) || [], missing_files: gone };
}
