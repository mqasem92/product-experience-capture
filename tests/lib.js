'use strict';
// Shared test helpers: fixture servers, the extension loaded in Chromium with site access granted, and reading recordings.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');

async function serve(routes) {
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), h = routes[u.pathname];
    if (!h) { res.writeHead(404); return res.end(); }
    const r = typeof h === 'function' ? await h(req, u) : h;
    const o = typeof r === 'string' || Buffer.isBuffer(r) ? { body: r } : r;
    res.writeHead(o.status || 200, { 'content-type': o.type || 'text/html; charset=utf-8', ...(o.headers || {}) }); res.end(o.body || '');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + server.address().port, port: server.address().port, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}

// PXC_BROWSER: chromium (default), msedge, or the path of another Chromium browser (Brave, Vivaldi…). Branded Chrome refuses to load extensions this way.
const browser = () => { const b = process.env.PXC_BROWSER || 'chromium'; return /[\/]/.test(b) ? { executablePath: b } : { channel: b }; };
async function launch({ viewport = { width: 1440, height: 900 }, realManifest = false, sites = ['<all_urls>'], profile = null, change = null } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-test-')), ext = path.join(tmp, 'ext');
  fs.cpSync(process.env.PXC_EXTENSION || path.join(ROOT, 'extension'), ext, { recursive: true });
  // permission prompts cannot be answered by a test: access is granted in the test copy only
  const mf = path.join(ext, 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8')); if (!realManifest) { m.host_permissions = sites; delete m.optional_host_permissions; } if (change) change(m); fs.writeFileSync(mf, JSON.stringify(m));
  const ctx = await chromium.launchPersistentContext(profile || path.join(tmp, 'profile'), { ...browser(), headless: true, viewport, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  let sw = ctx.serviceWorkers().find(s => s.url().endsWith("/background/worker.js")) || await ctx.waitForEvent('serviceworker');
  const X = {
    ctx, get sw() { return sw; },
    async start(page, opt = {}) { await page.bringToFront(); return sw.evaluate(async ([u, o]) => { const t = (await chrome.tabs.query({})).find(t => t.url === u); return PXC.start(t.id, o); }, [page.url(), opt]); },
    stop: () => sw.evaluate(() => PXC.stop()),
    visits: rec => sw.evaluate(async r => (await PXC.db.all('visits', r)).sort((a, b) => a.at - b.at), rec),
    resources: rec => sw.evaluate(r => PXC.db.all('resources', r), rec),
    async tree(rec, sha) { const b = await sw.evaluate(async ([r, s]) => { const x = await PXC.db.get('states', [r, s]); return btoa([...new Uint8Array(await x.arrayBuffer())].map(c => String.fromCharCode(c)).join('')); }, [rec, sha]); return JSON.parse(zlib.gunzipSync(Buffer.from(b, 'base64')).toString('utf8')); },
    async blob(rec, sha) { const b = await sw.evaluate(async ([r, s]) => { const x = await PXC.db.get('blobs', [r, s]), a = new Uint8Array(await x.arrayBuffer()); let t = ''; for (let i = 0; i < a.length; i += 8192) t += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(t); }, [rec, sha]); return Buffer.from(b, 'base64'); },
    async close() { await ctx.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); },
  };
  return X;
}
const flat = (n, out = []) => { out.push(n); for (const c of n.children || []) flat(c, out); if (n.frame) flat(n.frame, out); return out; };
const byId = (tree, id) => flat(tree).find(n => n.attrs && n.attrs.id === id);
const textOf = n => (n.type === 3 ? n.text : (n.children || []).map(textOf).join(''));
module.exports = { ROOT, serve, launch, flat, byId, textOf };
// the floating toolbar is in a closed shadow root: found through the browser's debugging protocol
async function toolbar(page) {
  const c = await page.context().newCDPSession(page);
  const find = async test => { const { root } = await c.send('DOM.getDocument', { depth: -1, pierce: true }); const look = n => { if (test(n)) return n; for (const k of [...(n.shadowRoots || []), ...(n.children || []), ...(n.contentDocument ? [n.contentDocument] : [])]) { const f = look(k); if (f) return f; } return null; }; return look(root); };
  const attr = (n, k) => { const i = (n.attributes || []).indexOf(k); return i % 2 ? null : i < 0 ? null : n.attributes[i + 1]; };
  const rect = async n => { if (!n) return null; try { const { model } = await c.send('DOM.getBoxModel', { nodeId: n.nodeId }), q = model.border; return { x: (q[0] + q[2]) / 2, y: (q[1] + q[5]) / 2, width: model.width, height: model.height }; } catch { return null; } };
  const T = { host: async () => rect(await find(n => attr(n, 'role') === 'toolbar')), box: async act => rect(await find(n => attr(n, 'data-act') === act)), over: async act => { const r = await T.box(act); if (!r) throw new Error('no button ' + act); await page.mouse.move(r.x, r.y); }, click: async act => { await T.over(act); await page.mouse.down(); await page.mouse.up(); } };
  return T;
}
module.exports.toolbar = toolbar;
