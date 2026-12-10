'use strict';
// Journeys across tabs and sites, pause and resume, manual capture, messages that disappear, focus markers, recovery, feedback.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { serve, launch, byId, textOf, flat } = require('../lib.js');
const PKG = require('../pxcap.js');
const html = (title, body) => '<!doctype html><html><head><meta charset="utf-8"><title>' + title + '</title><style>body{font:16px Arial;margin:20px}button{padding:8px;margin:4px}</style></head><body>' + body + '</body></html>';
const wait = ms => new Promise(r => setTimeout(r, ms));
let X, A, B, id, ext;
const a = {}, b = {};
test.before(async () => { A = await serve(a); B = await serve(b); X = await launch(); id = await X.sw.evaluate(async () => { await chrome.storage.local.set({ settings: { tabs: 'ask' } }); return chrome.runtime.id; });   /* tabs are added by the user here: tabs.test.js has the other way */ ext = await X.ctx.newPage(); await ext.goto('chrome-extension://' + id + '/ui/report.html'); });
test.after(async () => { await X.close(); await A.close(); await B.close(); });
// the package of a recording, opened as the reader opens it
async function pack(rec) {
  const s = await ext.evaluate(async r => { const { build } = await import('/package/package.js'); const { blob } = await build(r); const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); }, rec);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-s-')), 'x.pxcap'); fs.writeFileSync(f, Buffer.from(s, 'base64')); return PKG.open(f);
}
const call = (name, ...x) => ext.evaluate(([n, y]) => chrome.runtime.sendMessage({ t: n, ...y }), [name, x[0] || {}]);
const shape = p => p.visits.map(v => [v.tab, v.kind, v.action ? v.action.target.name : null]);
const idOf = (page) => X.sw.evaluate(async u => (await chrome.tabs.query({})).find(t => t.url === u).id, page.url());
async function openA(p, body) { a[p] = html(p, body); const page = await X.ctx.newPage(); await page.goto(A.url + p); return page; }

test('one journey across tabs and sites: opened tab, return, a tab the user adds; other tabs stay out', async () => {
  b['/shop'] = html('Shop', '<p id="s">Orders of the day</p>'); b['/next'] = html('Next', '<button id="n">Approve</button>');
  const page = await openA('/multi', '<a id="go" target="_blank" rel="noopener" href="' + B.url.replace('127.0.0.1', 'localhost') + '/shop">Open shop</a><button id="r" onclick="o.textContent=\'done\'">Refresh</button><p id="o"></p>');
  const rec = await X.start(page, {}); await wait(1200);
  const [two] = await Promise.all([X.ctx.waitForEvent('page'), page.click('#go')]); await two.waitForLoadState(); await two.bringToFront(); await wait(1500);
  await page.bringToFront(); await wait(500);                           // the shop was only looked at
  await page.click('#r'); await wait(300);
  const other = await X.ctx.newPage(); await other.goto(B.url + '/next'); await wait(300); await other.click('#n'); await wait(300);      // unrelated
  await page.bringToFront(); await wait(300);
  await other.bringToFront(); const t = await idOf(other); await X.sw.evaluate(t => PXC.include(t, []), t); await wait(1200); await other.click('#n'); await wait(300);
  await X.stop();
  const p = await pack(rec);
  assert.deepEqual(shape(p), [['t1', 'action', 'Open shop'], ['t2', 'switch', null], ['t1', 'action', 'Refresh'], ['t1', 'switch', null], ['t3', 'action', 'Approve'], ['t3', 'final', null]].slice(0, p.visits.length));
  assert.deepEqual(p.visits.map(v => v.observed.navigation || null).slice(0, 5), [null, 'tab', 'tab', null, 'tab']);
  assert.match(textOf(p.state(p.visits[1].state)), /Orders of the day/);
  assert.equal(textOf(byId(p.state(p.visits[3].state), 'o')), 'done', 'the result left behind is kept');
  await two.close(); await other.close(); await page.close();
});

test('a tab that was only looked at and then closed is kept; closing the last tab ends the recording', async () => {
  b['/peek'] = html('Peek', '<p>Peeked</p>');
  const page = await openA('/close', '<a id="go" target="_blank" href="' + B.url + '/peek">Peek</a>'), rec = await X.start(page, {}); await wait(1000);
  const [two] = await Promise.all([X.ctx.waitForEvent('page'), page.click('#go')]); await two.waitForLoadState(); await wait(1500); await two.close(); await page.bringToFront(); await wait(500);
  await page.close(); await wait(1500);
  assert.equal(await X.sw.evaluate(() => PXC.session()), null);
  const p = await pack(rec); assert.deepEqual(shape(p), [['t1', 'action', 'Peek'], ['t2', 'final', null]]);
});

test('files of a site without access are offered before saving, and join the package once allowed', async () => {
  let open = false; const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>', icons = {};
  const C = await serve(icons); icons['/i.svg'] = () => ({ body: svg, type: 'image/svg+xml', status: open ? 200 : 403 });
  // the page is shown the file; the extension is refused it at first
  icons['/i.svg'] = req => ({ body: svg, type: 'image/svg+xml', status: open || /image/.test(req.headers['sec-fetch-dest'] || '') ? 200 : 403, headers: { 'cache-control': 'no-store' } });
  const page = await openA('/icons', '<img src="' + C.url + '/i.svg?v=1"><button id="k">Go</button>'), rec = await X.start(page, {}); await wait(1200); await page.click('#k'); await wait(300); await X.stop();
  const p = await X.ctx.newPage(); await p.addInitScript(() => { chrome.permissions.request = async o => { window.asked = o.origins; return true; }; });
  await p.goto('chrome-extension://' + id + '/ui/recordings.html?rec=' + rec); await p.waitForSelector('#lost'); assert.match(await p.textContent('#lost'), /1 file could not be saved/);
  open = true; await p.click('#fetch'); await p.waitForFunction(() => !document.getElementById('lost')); assert.equal((await p.evaluate(() => window.asked)).length, 1);
  const q = await pack(rec); assert.equal(q.manifest.missing.length, 0); assert.ok(Object.values(q.manifest.resources).some(r => r.media_type === 'image/svg+xml')); assert.ok(!JSON.stringify(q.manifest).includes('v=1'));
  await p.close(); await page.close(); await C.close();
});

test('a recorded tab that goes to a site outside the recording is not captured there, and says so', async () => {
  b['/out'] = html('Out', '<button id="x">Private</button>');
  const page = await openA('/scope', '<a id="go" href="' + B.url.replace('127.0.0.1', 'localhost') + '/out">Leave</a>');
  const rec = await X.start(page, { origins: ['http://127.0.0.1/*'] }); await wait(1000);
  await page.click('#go'); await page.waitForSelector('#x'); await wait(1200); await page.click('#x'); await wait(300);
  assert.equal((await X.sw.evaluate(() => PXC.status())).where, 'site');
  await page.goBack(); await wait(1500); await X.stop();
  const p = await pack(rec); assert.deepEqual(p.visits.map(v => v.kind), ['action', 'final']); assert.ok(!JSON.stringify((await X.visits(rec)).map(v => v.url)).includes('/out'));
  await page.close();
});

test('pause and resume, manual capture', async () => {
  const page = await openA('/pause', '<button id="one" onclick="o.textContent=\'first\'">One</button><button id="two" onclick="o.textContent=\'hidden\'">Two</button><button id="three" onclick="o.textContent=\'third\'">Three</button><p id="o"></p>');
  const rec = await X.start(page, {}); await wait(1000); await page.click('#one'); await wait(300);
  await call('pause'); assert.equal((await call('status')).session.paused, true);
  await page.click('#two'); await page.reload(); await wait(800); await page.click('#two'); await wait(300);
  await page.bringToFront(); await call('resume'); await wait(400);
  await call('capture'); await page.click('#three'); await wait(300); await page.bringToFront(); assert.equal(await call('capture'), true); await wait(200);
  await X.stop(); const p = await pack(rec);
  assert.deepEqual(shape(p), [['t1', 'action', 'One'], ['t1', 'pause', null], ['t1', 'action', 'Three'], ['t1', 'final', null]], 'same screens are not repeated');
  assert.deepEqual(p.visits.map(v => textOf(byId(p.state(v.state), 'o'))), ['', 'first', 'hidden', 'third']);
  assert.deepEqual(p.visits.map(v => !!v.resumed), [false, false, true, false]);
  await page.close();
});

test('a message that disappears is captured; one that stays is not repeated', async () => {
  const page = await openA('/toast', `<button id="s" onclick="t.textContent='Saved successfully';setTimeout(()=>t.textContent='',1200)">Save</button><button id="e" onclick="t.textContent='Name is required'">Check</button><button id="n">Next</button><div id="t" role="status"></div>`);
  const rec = await X.start(page, {}); await wait(1000); await page.click('#s'); await wait(1800); await page.click('#e'); await wait(800); await page.click('#n'); await wait(300); await X.stop();
  const p = await pack(rec); assert.deepEqual(shape(p).map(x => x[1] + ' ' + x[2]), ['action Save', 'outcome null', 'action Check', 'action Next', ...(p.visits.length > 4 ? ['final null'] : [])]);
  assert.equal(textOf(byId(p.state(p.visits[1].state), 't')), 'Saved successfully');
  await page.close();
});

test('typed values reach the next kept screen even when one between is set aside', async () => {
  const page = await openA('/typed', '<label>Name <input id="i"></label><div style="height:80px"></div><button id="b" onclick="o.textContent=i.value">Go</button><p id="o"></p>');
  const rec = await X.start(page, {}); await wait(1000); await page.click('#i'); await page.keyboard.type('Customer'); await page.mouse.click(700, 60); await wait(1200); await page.click('#b'); await wait(300); await X.stop();
  const p = await pack(rec); assert.deepEqual(p.visits.map(v => (v.observed.changes || []).map(c => c.label + ':' + c.before + '>' + c.after)), [[], ['Name:>Customer'], []]);
  await page.close();
});

const overview = `<h1>Customer</h1><section id="def" style="width:500px;padding:20px;border:1px solid #999"><h2>Definition</h2><p id="dt">A person who buys.</p></section><section id="own" style="width:500px;padding:20px"><h2>Owners</h2></section><button id="edit">Edit</button>
  <script>window.seen=[];for(const t of ['pointerdown','mousedown','click','keydown','mousemove','focusin','wheel'])document.addEventListener(t,()=>seen.push(t),true)</script>`;
test('focus markers: three marks with notes on one screen; the page notices nothing, no action is recorded, no screen is added', async () => {
  const page = await openA('/marks', overview), rec = await X.start(page, {}); await wait(1000);
  await X.sw.evaluate(() => PXC.mark()); await wait(400);
  const mid = async s => { const r = await page.locator(s).boundingBox(); await page.mouse.move(r.x + 30, r.y + r.height / 2, { steps: 3 }); await wait(60); };
  await mid('#dt'); await page.keyboard.press('ArrowUp'); await page.mouse.down(); await page.mouse.up(); await wait(100); await page.keyboard.type('Explain why it matters'); await page.keyboard.press('Enter');
  await mid('#own h2'); await page.mouse.down(); await page.mouse.up(); await page.keyboard.press('Escape');
  await page.keyboard.press('s'); await wait(50); await page.keyboard.type('Show everything'); await page.keyboard.press('Enter');
  await mid('#edit'); await page.mouse.down(); await page.mouse.up(); await page.keyboard.press('Escape'); await page.keyboard.press('z');
  await wait(200); await page.screenshot({ path: path.join(__dirname, '../.out/marking.png') });
  await page.keyboard.press('Escape'); await wait(300);
  assert.deepEqual(await page.evaluate(() => seen), []); assert.equal(await page.evaluate(() => document.querySelectorAll('[popover]').length), 1, 'only the toolbar is left');
  await page.click('#edit'); await wait(300); await X.stop();
  const p = await pack(rec);
  assert.deepEqual(shape(p)[0], ['t1', 'action', 'Edit']); assert.ok(p.visits.length <= 2);
  assert.deepEqual(p.marks.map(m => [m.visit, m.scope, m.note || '', m.target ? m.target.name.slice(0, 10) : null]), [['v1', 'region', 'Explain why it matters', 'Definition'], ['v1', 'element', '', 'Owners'], ['v1', 'screen', 'Show everything', null]]);
  const t = p.state(p.visits[0].state); assert.equal(flat(t).find(n => n.attrs && n.attrs['data-capture-id'] === p.marks[0].target.id).attrs.id, 'def');
  await page.close();
});

test('focus markers inside an open dialog; a screen that changes afterwards keeps its marks; an unused marking leaves nothing', async () => {
  const page = await openA('/dlg', '<button id="o" onclick="d.showModal()">Open</button><dialog id="d"><p id="q">Why this matters to us</p><button id="c" onclick="d.close();w.textContent=\'new\'">Close</button></dialog><p id="w">old</p><button id="z" onclick="w.textContent=\'newer\'">Z</button>');
  const rec = await X.start(page, {}); await wait(1000); await page.click('#o'); await wait(200); await X.sw.evaluate(() => PXC.mark()); await wait(300);
  const r = await page.locator('#q').boundingBox(); await page.mouse.move(r.x + 20, r.y + 8, { steps: 3 }); await wait(60); await page.mouse.down(); await page.mouse.up(); await wait(100); await page.keyboard.type('In a dialog'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await wait(200);
  assert.equal(await page.evaluate(() => d.open), true, 'Escape reached only the marking');
  await page.evaluate(() => { q.textContent = 'Changed by the product'; }); await page.click('#c'); await wait(200);
  await X.sw.evaluate(() => PXC.mark()); await wait(300); await page.keyboard.press('Escape'); await wait(200); await page.click('#z'); await wait(200); await X.stop();
  const p = await pack(rec); assert.deepEqual(shape(p).map(x => x[1]), ['action', 'moment', 'action', 'action', 'final']);
  assert.deepEqual(p.marks.map(m => [m.visit, m.note]), [['v2', 'In a dialog']]); assert.match(textOf(p.state(p.visits[1].state)), /Why this matters/);
  await page.close();
});

test('feedback: counts, size, what is being saved, readiness', async () => {
  const page = await openA('/fb', '<link rel="stylesheet" href="/slow.css"><button id="k" onclick="document.body.append(\'x\')">K</button>');
  let free; a['/slow.css'] = async () => { if (free) await free; return { type: 'text/css', body: 'b{top:0}' }; }; let go; free = new Promise(r => { go = r; });
  const loading = page.reload().catch(() => {}); await wait(300); const rec = await X.start(page, {}).catch(() => null); go(); await loading; await wait(1500);
  await page.click('#k'); await wait(300);
  const s = await call('status'); assert.ok(rec && s.session && s.screens >= 1 && s.actions === 1 && s.bytes > 0 && typeof s.pending === 'number' && Array.isArray(s.warnings));
  assert.match(await X.sw.evaluate(() => chrome.action.getBadgeText({})), /^\d+$/);
  const st = await X.ctx.newPage(), errs = []; st.on('pageerror', e => errs.push(e.message)); await st.goto('chrome-extension://' + id + '/ui/popup.html'); await wait(900);
  assert.equal(await st.locator('#state').textContent(), 'Recording'); assert.equal(await st.locator('#screens').textContent(), String(s.screens)); await st.setViewportSize({ width: 330, height: 430 }); await st.screenshot({ path: path.join(__dirname, '../.out/status.png') });
  await st.click('#stop'); await wait(1500); assert.equal(await st.locator('#state').textContent(), 'Recording ready'); assert.deepEqual(errs, []); await st.close();
  assert.equal(await X.sw.evaluate(() => chrome.action.getBadgeText({})), ''); await page.close();
});

test('recovery: the worker is stopped mid-recording; nothing is lost, and unfinished files are fetched', async () => {
  let n = 0; a['/late.svg'] = async () => { if (++n === 2) await wait(6000); return { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' , headers: { 'cache-control': 'no-store' } }; };
  const page = await openA('/rec', '<img src="/late.svg"><button id="k" onclick="o.textContent=+o.textContent+1">K</button><p id="o">0</p>'), rec = await X.start(page, {}); await wait(1200); await page.click('#k'); await wait(200);
  const cdp = await X.ctx.newCDPSession(ext); await cdp.send('ServiceWorker.enable');
  for (let i = 0; i < 3; i++) { await cdp.send('ServiceWorker.stopAllWorkers'); await wait(300); await page.click('#k'); await wait(250); }
  await call('stop');
  const p = await pack(rec); assert.equal(p.visits.filter(v => v.kind === 'action').length, 4); assert.deepEqual(p.visits.map(v => textOf(byId(p.state(v.state), 'o'))), ['0', '1', '2', '3', '4']);
  assert.deepEqual(p.manifest.missing, []); await page.close();
});

test('recovery: after the browser closed mid-recording, what was saved can be exported or continued; discarding removes it', async () => {
  const page = await openA('/crash', '<button id="k" onclick="o.textContent=+o.textContent+1">K</button><p id="o">0</p>');
  await page.bringToFront(); const t = await ext.evaluate(async u => (await chrome.tabs.query({})).find(x => x.url === u).id, page.url());
  const rec = await ext.evaluate(t => chrome.runtime.sendMessage({ t: 'start', tabId: t }), t); await wait(1200); await page.click('#k'); await wait(300);
  await ext.evaluate(() => chrome.storage.session.clear()); const cdp = await X.ctx.newCDPSession(ext); await cdp.send('ServiceWorker.enable'); await cdp.send('ServiceWorker.stopAllWorkers'); await wait(500);
  await call('status'); await wait(500); const s = await call('status'); assert.equal(s.interrupted, true); assert.equal(s.rec, rec);
  await page.reload(); await ext.evaluate(([t, r]) => chrome.runtime.sendMessage({ t: 'start', tabId: t, rec: r }), [t, rec]); await wait(1200); await page.click('#k'); await wait(300); await call('stop');
  const p = await pack(rec); assert.deepEqual(p.visits.map(v => [v.kind, !!v.resumed]), [['action', false], ['action', true], ['final', false]]);
  await call('discard', { rec }); const left = await ext.evaluate(async r => { const d = await import('/store/db.js'); return (await d.all('visits', r)).length + (await d.all('blobs', r)).length + (await d.all('states', r)).length; }, rec); assert.equal(left, 0); await page.close();
});
