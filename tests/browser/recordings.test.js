'use strict';
// The recordings: kept across upgrades, a full computer, the Recordings page and the settings, the popup's states.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { serve, launch, textOf, toolbar, ROOT } = require('../lib.js');
const PKG = require('../pxcap.js');
const wait = ms => new Promise(r => setTimeout(r, ms)), shots = path.join(__dirname, '../.out'); fs.mkdirSync(shots, { recursive: true });
const BODY = '<!doctype html><title>Orders</title><style>body{font:16px Arial}</style><h1 id="h">Orders</h1><input id="i" aria-label="Name"><button id="b" onclick="h.textContent=\'Saved\'">Save</button><button id="c" onclick="h.textContent=\'Closed\'">Close</button>';
let A; test.before(async () => { A = await serve({ '/': BODY }); }); test.after(() => A.close());
const url = X => X.sw.url().replace('background/worker.js', '');
async function record(X) { const page = await X.ctx.newPage(); await page.goto(A.url + '/'); const rec = await X.start(page, {}); await wait(1200); await page.click('#b'); await wait(300); await page.click('#c'); await wait(300); return { page, rec }; }
const kept = v => !['provisional', 'aside'].includes(v.kind);

test('one version everywhere, a fixed identity, and nothing asked for beyond what is needed', () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));
  assert.equal(m.version, require('../../package.json').version); assert.ok(m.key); assert.deepEqual([...m.permissions].sort(), ['activeTab', 'scripting', 'storage', 'unlimitedStorage', 'webNavigation']); assert.equal(m.host_permissions, undefined);
});

test('an upgrade and another folder keep every recording', async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-up-'));
  let X = await launch({ profile }), id = url(X); const { rec } = await record(X); await X.stop(); await X.close();
  X = await launch({ profile, change: m => { m.version = '9.9.9'; } });                       // a new folder, a new version
  try { await wait(800); assert.equal(url(X), id, 'the same identity'); const p = await X.ctx.newPage(); await p.goto(id + 'ui/recordings.html'); await p.waitForSelector('.shot iframe'); assert.equal(await p.evaluate(() => chrome.runtime.getManifest().version), '9.9.9'); assert.equal((await X.visits(rec)).filter(kept).length, 4); }
  finally { await X.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
});

test('no space left: the recording ends, what was saved stays and exports, the user is told, and it can continue', async () => {
  const X = await launch();
  try {
    const { page, rec } = await record(X);
    await X.sw.evaluate(() => { const real = IDBObjectStore.prototype.put; globalThis.undo = () => { IDBObjectStore.prototype.put = real; }; IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'states' || this.name === 'visits') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, v, k); }; });
    await page.click('#b'); await wait(900); await page.screenshot({ path: path.join(shots, 'full.png') });
    assert.equal(await X.sw.evaluate(() => PXC.session()), null); assert.ok(await (await toolbar(page)).host(), 'the toolbar says so');
    const st = await X.sw.evaluate(() => PXC.status()); assert.ok(st.full); assert.equal(st.screens, 2);
    const p = await X.ctx.newPage(); await p.goto(url(X) + 'ui/popup.html'); await p.waitForSelector('#state'); assert.match(await p.textContent('#state'), /no space left/); await p.close();
    await X.sw.evaluate(() => undo()); await page.bringToFront();
    await X.start(page, { rec }); await wait(900); await page.click('#c'); await wait(300); await X.stop();
    const v = (await X.visits(rec)).filter(kept); assert.ok(v.length > 3); assert.ok(v.some(x => x.resumed)); const s2 = await X.sw.evaluate(() => PXC.status()); assert.ok(!s2.full && !s2.interrupted); assert.ok(s2.ms > 2000);
  } finally { await X.close(); }
});

test('the Recordings page: preview, notes, removing with undo, saving, deleting', async () => {
  const X = await launch();
  try {
    const { page, rec } = await record(X); await X.sw.evaluate(() => PXC.mark()); await wait(300); await page.keyboard.press('s'); await page.keyboard.type('First note'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await wait(300); await X.stop();
    const p = await X.ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(url(X) + 'ui/recordings.html?rec=' + rec); await p.waitForSelector('.shot iframe');
    const shown = async () => p.frameLocator('.shot iframe').locator('#h').textContent(), steps = p.locator('.steps button');
    const n = await steps.count(); assert.equal(n, 3); assert.equal(await shown(), 'Orders'); await steps.nth(2).click(); await wait(500); assert.equal(await shown(), 'Closed'); await p.screenshot({ path: path.join(shots, 'recordings.png') });
    await p.keyboard.press('ArrowLeft'); await wait(400); assert.equal(await shown(), 'Saved'); await steps.nth(2).click(); await wait(400);
    await p.fill('.mn input', 'Second note'); await p.keyboard.press('Tab'); await wait(200);
    await steps.nth(1).click(); await wait(300); await p.click('#removeScreen'); await wait(600); assert.equal(await steps.count(), 2); await p.click('#toast button'); await wait(600); assert.equal(await steps.count(), 3);
    await steps.nth(1).click(); await wait(300); await p.click('#removeScreen'); await wait(600);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#make')]), f = path.join(os.tmpdir(), 'pxc-' + Date.now() + '.pxcap'); await d.saveAs(f);
    const k = PKG.open(f); fs.rmSync(f); assert.equal(k.visits.length, 2); assert.equal(k.visits[1].resumed, true); assert.deepEqual(k.marks.map(m => m.note), ['Second note']); assert.match(textOf(k.state(k.visits[1].state)), /Closed/);
    await wait(300); assert.match(await p.textContent('.rc.on'), /File saved/);
    await p.click('#restore'); await wait(600); assert.equal(await steps.count(), 3); assert.match(await p.textContent('.rc.on'), /Not saved/);
    await p.click('.mn .ic', { timeout: 2000 }).catch(async () => { await steps.nth(2).click(); await wait(300); await p.click('.mn .ic'); }); await wait(500); assert.equal(await p.locator('.mn').count(), 0);
    await p.click('#delete'); await p.click('#yes'); await wait(600); assert.match(await p.textContent('#detail'), /No recordings yet/);
    for (const s of ['visits', 'states', 'resources', 'blobs', 'marks', 'recordings']) assert.equal(await X.sw.evaluate(async s => (await PXC.db.list(s)).length, s), 0, s);
    assert.deepEqual(errors, []);
  } finally { await X.close(); }
});

test('settings are remembered and used; a page that is recorded cannot run anything in the preview', async () => {
  const X = await launch();
  try {
    const p = await X.ctx.newPage(); await p.goto(url(X) + 'ui/recordings.html#settings'); await p.waitForSelector('#set-toolbar');
    assert.deepEqual(await p.locator('.tg').evaluateAll(l => l.map(x => x.getAttribute('aria-checked'))), ['true', 'false', 'true'], 'reload on, related sites off, toolbar on');
    await p.click('#set-toolbar'); await p.getByRole('button', { name: 'Dark' }).click(); await wait(200); await p.reload(); await p.waitForSelector('#set-toolbar');
    assert.equal(await p.getAttribute('#set-toolbar', 'aria-checked'), 'false'); assert.ok(await p.evaluate(() => document.documentElement.classList.contains('dark'))); await p.click('#set-toolbar');
    const bad = await serve({ '/': '<!doctype html><title>x</title><p id="x">content</p><img src="nope" onerror="window.ran=1"><svg onload="window.ran=1"></svg><iframe srcdoc="<p>in</p><script>parent.ran=1</script>"></iframe><a href="javascript:1">l</a><style>body{background:url(http://127.0.0.1:1/x)}</style>' });
    const page = await X.ctx.newPage(); await page.goto(bad.url); const rec = await X.start(page, {}); await wait(1200); await X.stop();
    const asked = []; p.on('request', r => /^https?:/.test(r.url()) && asked.push(r.url())); await p.goto(url(X) + 'ui/recordings.html?rec=' + rec); await p.waitForSelector('.shot iframe'); await wait(1200); assert.equal(await p.frameLocator('.shot iframe').locator('#x').textContent(), 'content');
    assert.ok(!(await p.evaluate(() => window.ran || document.querySelector('.shot iframe').contentWindow.ran))); assert.deepEqual(asked.filter(u => !u.startsWith(bad.url)), []); await bad.close();
  } finally { await X.close(); }
});

test('the popup follows the recording, light and dark', async () => {
  const X = await launch();
  try {
    const look = async (name) => { for (const c of ['light', 'dark']) { await pop.emulateMedia({ colorScheme: c }); await wait(900); await pop.screenshot({ path: path.join(shots, 'popup-' + name + '-' + c + '.png') }); } return pop.textContent('body'); };
    const pop = await X.ctx.newPage(); await pop.setViewportSize({ width: 324, height: 420 }); await pop.goto(url(X) + 'ui/popup.html'); assert.match(await look('unusable'), /can’t be recorded/);
    const { page, rec } = await record(X); let t = await look('recording'); assert.match(t, /Recording/); assert.match(t, /Latest: Clicked “Close”/); assert.match(t, /All saved/); assert.equal((await pop.textContent('#screens')), '2');
    await pop.click('#pause'); await wait(600); assert.match(await look('paused'), /Paused/); await pop.click('#pause'); await wait(600); assert.equal((await X.sw.evaluate(() => PXC.session())).paused, false);
    await page.bringToFront(); await pop.bringToFront(); await pop.click('#stop'); await pop.waitForSelector('#save'); t = await look('done'); assert.match(t, /Recording ready/);
    await pop.click('#new'); await wait(400); assert.doesNotMatch(await pop.textContent('#main'), /Recording ready/); assert.ok(rec);
  } finally { await X.close(); }
});
