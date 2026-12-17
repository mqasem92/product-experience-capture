'use strict';
// Files a page shows: asked for without cookies where the extension has no access, with them where it has; and a preview
// that is complete however fast the user moves through the screens.
const test = require('node:test'), assert = require('node:assert');
const { serve, launch } = require('../lib.js');
const wait = ms => new Promise(r => setTimeout(r, ms)), ui = X => X.sw.url().replace('background/worker.js', 'ui/');
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
// a page that always contains a message, hidden by its stylesheet alone
const shell = css => '<!doctype html><title>Console</title><link rel="stylesheet" href="' + css + '"><div id="old">You are using an unsupported browser</div><button id="k" onclick="document.body.append(1)">Go</button>';

test('a public server is asked once and without cookies; one that wants a sign-in still gets them', async () => {
  const asked = [], own = req => !/empty/.test(req.headers['sec-fetch-dest'] || '');
  const file = fn => (req, u) => { if (own(req)) return { type: 'image/svg+xml', body: svg }; asked.push([u.pathname, /sid=1/.test(req.headers.cookie || '')]); return fn(req); };
  const B = await serve({ '/public.svg': file(() => ({ type: 'image/svg+xml', body: svg, headers: { 'access-control-allow-origin': '*' } })),
    '/signin.svg': file(req => ({ status: /sid=1/.test(req.headers.cookie || '') ? 200 : 403, type: 'image/svg+xml', body: svg, headers: { 'access-control-allow-origin': req.headers.origin || '*', 'access-control-allow-credentials': 'true', vary: 'Origin' } })),
    '/closed.svg': file(() => ({ type: 'image/svg+xml', body: svg })) });
  const at = B.url.replace('127.0.0.1', 'localhost');
  const A = await serve({ '/': ['/public.svg', '/signin.svg', '/closed.svg'].map(p => '<img src="' + at + p + '">').join(''), '/own': '<img src="/own.svg"><button>x</button>',
    '/own.svg': req => { if (!own(req)) asked.push(['/own.svg', /sid=1/.test(req.headers.cookie || '')]); return { type: 'image/svg+xml', body: svg }; } });
  const X = await launch({ sites: ['http://127.0.0.1/*'] });
  try {
    await X.ctx.addCookies([{ name: 'sid', value: '1', domain: 'localhost', path: '/' }, { name: 'sid', value: '1', domain: '127.0.0.1', path: '/' }]);
    const page = await X.ctx.newPage(); await page.goto(A.url + '/'); const rec = await X.start(page); await wait(1500); await page.goto(A.url + '/own'); await wait(1000); await page.click('button'); await wait(300); await X.stop();
    assert.deepEqual(asked.filter(a => a[0] === '/public.svg'), [['/public.svg', false]]);
    assert.deepEqual(asked.filter(a => a[0] === '/own.svg'), [['/own.svg', true]], 'a site with access is asked as the page asks it');
    const got = Object.fromEntries((await X.resources(rec)).map(r => [new URL(r.url).pathname, !!r.sha])); assert.equal(got['/public.svg'], true); assert.equal(got['/closed.svg'], false, 'a real failure is still reported');
    const tries = asked.filter(a => a[0] === '/signin.svg'); assert.equal(tries[0][1], false); assert.equal(tries.length, 2, 'asked again as the signed-in user'); if (tries[1][1]) assert.equal(got['/signin.svg'], true);      // a browser may hold back cookies of other sites
  } finally { await X.close(); await A.close(); await B.close(); }
});

test('preview: a screen opened while another is still loading is complete', async () => {
  const A = await serve({ '/': shell('/main.css'), '/main.css': { type: 'text/css', body: '#old{display:none}' } }), X = await launch();
  try {
    const page = await X.ctx.newPage(); await page.goto(A.url + '/'); const rec = await X.start(page); await wait(1200); await page.click('#k'); await wait(300); await X.stop();
    const p = await X.ctx.newPage(); await p.goto(ui(X) + 'report.html');
    const shown = await p.evaluate(async rec => {
      const text = Blob.prototype.text; Blob.prototype.text = async function () { await new Promise(r => setTimeout(r, 600)); return text.call(this); };
      const { Preview } = await import('/ui/preview.js'), db = await import('/store/db.js'), l = (await db.all('visits', rec)).filter(v => v.kind !== 'aside').sort((a, b) => a.at - b.at), box = document.body.appendChild(document.createElement('div'));
      const q = new Preview(rec, box), first = q.show(l[0], 500); await new Promise(r => setTimeout(r, 200)); const doc = await q.show(l[1], 500);
      return [await first, doc.defaultView.getComputedStyle(doc.getElementById('old')).display];
    }, rec);
    assert.deepEqual(shown, [null, 'none']);
  } finally { await X.close(); await A.close(); }
});

test('including a site asks for its related sites too, as starting on it does, only when the setting is on (off by default)', async () => {
  const C = await serve({ '/main.css': { type: 'text/css', body: '#old{display:none}' } });
  const A = await serve({ '/': '<p>start</p>', '/console': shell('http://cdn.product.localhost:' + C.port + '/main.css') });
  const app = 'http://app.product.localhost', run = async sites => {
    const X = await launch({ sites });
    try {
      const two = await X.ctx.newPage(); await two.goto(app + ':' + A.port + '/console'); const one = await X.ctx.newPage(); await one.goto(A.url + '/');
      const rec = await X.start(one); await wait(1200); await two.bringToFront(); await wait(900); await two.click('#k'); await wait(400); await X.stop();
      return (await X.resources(rec)).filter(r => r.kind === 'sheet').map(r => !!r.sha);
    } finally { await X.close(); }
  };
  try {
    assert.deepEqual(await run(['http://127.0.0.1/*', app + '/*']), [false], 'the exact site alone is not enough');
    assert.deepEqual(await run(['http://127.0.0.1/*', app + '/*', 'http://*.product.localhost/*']), [true]);
    const X = await launch(); try {
      for (const related of [undefined, true, false]) {                    // undefined: never chosen, the default
        await X.sw.evaluate(r => chrome.storage.local.set({ settings: r === null ? {} : { related: r } }), related ?? null);
        const pop = await X.ctx.newPage(); await pop.addInitScript(u => { const send = chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage = async m => m.t === 'status' ? { session: { rec: 'x', tabs: [], started: Date.now(), pausedMs: 0 }, where: 'site', at: u, trail: [], warnings: [], screens: 0, actions: 0, marks: 0, bytes: 0 } : send(m); chrome.tabs.query = async () => [{ id: 77, active: true }]; window.close = () => {}; chrome.permissions.request = async o => { window.asked = o.origins; return false; }; }, app + '/');
        await pop.goto(ui(X) + 'popup.html'); await pop.click('#include'); await pop.waitForFunction(() => window.asked); assert.deepEqual(await pop.evaluate(() => asked), [app + '/*', ...(related ? ['http://*.product.localhost/*'] : [])]); await pop.close();
      }
    } finally { await X.close(); }
  } finally { await A.close(); await C.close(); }
});
