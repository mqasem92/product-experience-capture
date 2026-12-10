'use strict';
// Tabs that join the recording by themselves (the default), and what stays out.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { serve, launch, textOf, toolbar } = require('../lib.js');
const PKG = require('../pxcap.js');
const wait = ms => new Promise(r => setTimeout(r, ms)), shots = path.join(__dirname, '../.out'); fs.mkdirSync(shots, { recursive: true });
const body = (t, x = '') => '<!doctype html><title>' + t + '</title><h1>' + t + '</h1><button id="k" onclick="o.textContent=+o.textContent+1">' + t + ' action</button><p id="o">0</p>' + x;
let A; test.before(async () => { A = await serve(new Proxy({}, { get: (t, p) => typeof p === 'string' && p[0] === '/' ? () => body(p.slice(1) || 'home', p === '/one' ? '<a id="bg" href="/linked" target="_blank">Link</a><a id="go" href="/opened" target="_blank">Open</a>' : '') : undefined })); }); test.after(() => A.close());
const SITES = ['http://127.0.0.1/*'], other = p => A.url.replace('127.0.0.1', 'localhost') + p;
const page = async (X, address) => { const p = await X.ctx.newPage(); await p.goto(address); return p; };
const session = X => X.sw.evaluate(() => PXC.session()), urls = async (X, rec) => [...new Set((await X.visits(rec)).map(v => new URL(v.url).pathname))];
async function pack(X, rec) { const p = await X.ctx.newPage(); await p.goto(X.sw.url().replace('background/worker.js', 'ui/report.html')); const s = await p.evaluate(async r => { const { build } = await import('/package/package.js'); const { blob } = await build(r); const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); }, rec); await p.close(); const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-s-')), 'x.pxcap'); fs.writeFileSync(f, Buffer.from(s, 'base64')); return PKG.open(f); }

test('tabs the user switches to or opens join; tabs never visited stay out, also when they load or are opened behind', async () => {
  const X = await launch({ sites: SITES });
  try {
    const unseen = await page(X, A.url + '/unseen'), two = await page(X, A.url + '/two'), one = await page(X, A.url + '/one'), rec = await X.start(one, { origins: SITES }); await wait(1300);
    await one.click('#k'); await wait(200);
    await two.bringToFront(); await wait(500); assert.ok(await (await toolbar(two)).host(), 'the toolbar is there'); await two.click('#k'); await wait(200);
    await unseen.reload(); await wait(700); await unseen.evaluate(() => document.getElementById('k').click()); await wait(300); assert.ok(!(await (await toolbar(unseen)).host()));
    const fresh = await X.ctx.newPage(); await fresh.goto(A.url + '/fresh'); await fresh.click('#k'); await wait(400);          // typed into a new tab, used at once
    await one.bringToFront(); await wait(300);
    const [behind] = await Promise.all([X.ctx.waitForEvent('page'), one.click('#bg', { modifiers: ['ControlOrMeta'] })]); await behind.waitForLoadState(); await wait(1200);
    assert.deepEqual((await urls(X, rec)).sort(), ['/fresh', '/one', '/two'], 'neither the unseen tab nor the one opened behind');
    const [opened] = await Promise.all([X.ctx.waitForEvent('page'), one.click('#go')]); await opened.waitForLoadState(); await wait(900); await opened.click('#k'); await wait(300);
    await behind.bringToFront(); await wait(600); await behind.click('#k'); await wait(300); assert.equal((await session(X)).rec, rec);
    const t = await toolbar(behind); await t.click('stop'); for (let i = 0; i < 100 && await session(X); i++) await wait(100);
    const k = await pack(X, rec); assert.equal(k.manifest.recording.id, rec); assert.deepEqual(k.visits.filter(v => v.action).map(v => [v.tab, v.action.target.name]), [['t1', 'one action'], ['t2', 'two action'], ['t3', 'fresh action'], ['t1', 'Link'], ['t1', 'Open'], ['t4', 'opened action'], ['t5', 'linked action']]);
    assert.deepEqual(k.visits.map(v => v.at), k.visits.map(v => v.at).sort((a, b) => a - b)); const tabs = k.visits.map(v => v.tab); k.visits.forEach((v, i) => { if (i && tabs[i] !== tabs[i - 1]) assert.equal(v.observed.navigation, 'tab'); });
    assert.ok(k.visits.some(v => v.tab === 't1' && !v.action && /one/.test(v.page.url) && /1/.test(textOf(k.state(v.state)))), 'the result left behind is kept'); assert.ok(!(await urls(X, rec)).includes('/unseen'));
  } finally { await X.close(); }
});

test('a site that is not allowed: nothing is captured, the user is told once, and can include it', async () => {
  const X = await launch({ sites: SITES });
  try {
    const two = await page(X, other('/private')), one = await page(X, A.url + '/one'); await X.sw.evaluate(() => { globalThis.opened = 0; chrome.action.openPopup = async () => { opened++; }; });
    const rec = await X.start(one, { origins: SITES }); await wait(1300);
    await two.bringToFront(); await wait(1900); await two.click('#k'); await wait(200);
    const st = await X.sw.evaluate(() => PXC.status()); assert.equal(st.where, 'site'); assert.equal(st.at, other('/')); assert.equal(await X.sw.evaluate(() => chrome.action.getBadgeText({})), '!'); assert.equal(await X.sw.evaluate(() => opened), 1); assert.ok(!(await session(X)).tabs.includes(await X.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id)));
    await one.bringToFront(); await wait(400); assert.equal((await X.sw.evaluate(() => PXC.status())).where, 'recorded'); await two.bringToFront(); await wait(1800); assert.equal(await X.sw.evaluate(() => opened), 1, 'once');
    assert.ok(!JSON.stringify(await X.visits(rec)).includes('/private'));
    // the window that opened by itself: Chrome hides the tab's address from it
    const pop = await X.ctx.newPage(); await pop.setViewportSize({ width: 324, height: 420 }); await pop.addInitScript(([at]) => { const send = chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage = async m => { const r = await send(m); if (m.t === 'status') { r.where = 'site'; r.at = at; } else window.sent = [...(window.sent || []), m]; return r; }; chrome.tabs.query = async () => [{ id: 77, active: true }]; window.close = () => {}; chrome.permissions.request = async () => true; }, [other('/')]);
    await pop.goto(X.sw.url().replace('background/worker.js', 'ui/popup.html')); await pop.waitForSelector('#outside'); assert.match(await pop.textContent('#outside'), /localhost needs your permission/); await pop.screenshot({ path: path.join(shots, 'popup-permission.png') }); await pop.click('#include'); await wait(300); assert.deepEqual((await pop.evaluate(() => sent)).find(m => m.t === 'include').origins, ['http://localhost/*']); await pop.close();
    // passing through quickly says nothing; a page that is no web page is no site
    const three = await X.ctx.newPage(); await three.goto('chrome://version'); await wait(500); assert.equal((await X.sw.evaluate(() => PXC.status())).where, 'tab'); await X.stop();
  } finally { await X.close(); }
});

test('paused, another profile side, ask first, and a site allowed meanwhile', async () => {
  const X = await launch();
  try {
    const two = await page(X, other('/two')), one = await page(X, A.url + '/one'), rec = await X.start(one, { origins: SITES }); await wait(1300);
    const idOf = p => X.sw.evaluate(async u => (await chrome.tabs.query({})).find(t => t.url === u).id, p.url()), has = async p => (await session(X)).tabs.includes(await idOf(p)), patch = x => X.sw.evaluate(async x => chrome.storage.session.set({ session: { ...await PXC.session(), ...x } }), x);
    await X.sw.evaluate(() => PXC.pause()); await two.bringToFront(); await wait(500); assert.equal(await has(two), false, 'paused'); await X.sw.evaluate(() => PXC.resume()); await wait(600); assert.equal(await has(two), true, 'after resuming'); assert.equal((await session(X)).rec, rec);
    await two.click('#k'); await wait(300);
    const three = await X.ctx.newPage(); await one.bringToFront(); await wait(200); await patch({ incognito: true }); await three.goto(A.url + '/three'); await three.bringToFront(); await wait(500); assert.equal(await has(three), false, 'incognito and ordinary tabs do not mix'); await one.bringToFront(); await wait(200); await patch({ incognito: false });
    await X.sw.evaluate(() => chrome.storage.local.set({ settings: { tabs: 'ask' } })); await three.bringToFront(); await wait(500); assert.equal(await has(three), false, 'ask first'); assert.equal((await X.sw.evaluate(() => PXC.status())).where, 'tab');
    await X.sw.evaluate(async id => PXC.include(id, []), await idOf(three)); await wait(300); assert.equal(await has(three), true); await X.stop();
    const k = await pack(X, rec); assert.ok(k.visits.some(v => v.resumed)); assert.ok(k.visits.some(v => v.action && v.action.target.name === 'two action'));
  } finally { await X.close(); }
});

test('the setting: automatic by default, remembered', async () => {
  const X = await launch();
  try {
    const p = await X.ctx.newPage(); await p.goto(X.sw.url().replace('background/worker.js', 'ui/recordings.html#settings')); await p.waitForSelector('#set-tabs'); const on = () => p.textContent('#set-tabs [aria-pressed=true]');
    assert.equal(await on(), 'Automatically include tabs'); await p.screenshot({ path: path.join(shots, 'settings-tabs.png') }); await p.getByRole('button', { name: 'Ask before including tabs' }).click(); await wait(300); assert.equal(await on(), 'Ask before including tabs'); await p.reload(); await p.waitForSelector('#set-tabs'); assert.equal(await on(), 'Ask before including tabs');
  } finally { await X.close(); }
});

test('a tab that joins while its page is being answered keeps recording', async () => {
  const X = await launch({ sites: SITES });
  try {
    const one = await page(X, A.url + '/one'), rec = await X.start(one, { origins: SITES }); await wait(1200);
    // the answer to the page's first message takes a moment; the tab joins meanwhile because the user came to it
    await X.sw.evaluate(() => { const real = chrome.storage.local.get.bind(chrome.storage.local); globalThis.late = 0; chrome.storage.local.get = async q => { const by = new Error().stack; if (q === 'settings' && /admit/.test(by)) await new Promise(r => setTimeout(r, 400)); else if (q === 'settings' && !/notice|place|begin|status/.test(by)) { late++; await new Promise(r => setTimeout(r, 900)); } return real(q); }; });
    const p = await X.ctx.newPage(); await p.goto(A.url + '/fresh'); await wait(2400); assert.ok(await X.sw.evaluate(() => late) > 0); assert.equal((await session(X)).tabs.length, 2);
    await p.click('#k'); await wait(300); await X.stop(); assert.ok((await X.visits(rec)).some(v => v.kind === 'action' && v.url.endsWith('/fresh')));
  } finally { await X.close(); }
});
