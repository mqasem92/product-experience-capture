'use strict';
// Saving a complete file, naming recordings, the default appearance.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { serve, launch, toolbar } = require('../lib.js');
const PKG = require('../pxcap.js');
const wait = ms => new Promise(r => setTimeout(r, ms)), shots = path.join(__dirname, '../.out'); fs.mkdirSync(shots, { recursive: true });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>';
const base = X => X.sw.url().replace('background/worker.js', '');
const row = (X, rec) => X.sw.evaluate(r => PXC.db.get('recordings', [r]), rec);

// a product whose icons are on another site: the page sees them, the extension is refused until `open`
async function product(icons = ['/i.svg?v=1', '/i.svg?v=2'], extra = '') {
  const S = { open: false, asked: [] };
  const C = await serve(new Proxy({}, { get: (t, p) => typeof p === 'string' && p.startsWith('/') ? async (req, u) => {
    const page = !/empty/.test(req.headers['sec-fetch-dest'] || ''); if (!page) S.asked.push(req.url);
    if (!page && S.slow) await wait(S.slow);
    const ok = page || S.open || S.slow; return { status: ok ? 200 : 403, type: /css/.test(p) ? 'text/css' : 'image/svg+xml', body: /css/.test(p) ? (S.css || 'b{top:0}') : svg.replace('red', u.searchParams.get('v') === '2' ? 'blue' : 'red'), headers: { 'cache-control': 'no-store' } };
  } : undefined }));
  const A = await serve({ '/': '<!doctype html><title>Orders – Überblick</title>' + extra.replaceAll('SITE', C.url) + icons.map(i => '<img src="' + C.url + i + '">').join('') + '<button id="k" onclick="document.body.append(1)">Go</button>' });
  return Object.assign(S, { url: A.url, site: C.url, close: async () => { await A.close(); await C.close(); } });
}
async function record(X, S, opt = {}) { const page = await X.ctx.newPage(); await page.goto(S.url + '/'); const rec = await X.start(page, opt); await wait(1300); await page.click('#k'); await wait(300); return { page, rec }; }
// permission prompts cannot be answered by a test: grant = what the user answers
async function library(X, q, S, { allowed = false, grant = true } = {}) {
  const p = await X.ctx.newPage(); p.files = []; p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('download', d => p.files.push(d));
  await p.exposeFunction('granted', () => { S.open = true; });
  await p.addInitScript(([allowed, grant]) => { if (!globalThis.chrome?.permissions) return; window.prompts = []; window.allowed = allowed; window.grant = grant; chrome.permissions.contains = async () => window.allowed; chrome.permissions.request = async o => { window.prompts.push(...o.origins); if (window.grant) { window.allowed = true; await window.granted(); } return window.grant; }; }, [allowed, grant]);
  await p.goto(base(X) + 'ui/recordings.html' + q); return p;
}
const got = async p => { for (let n = 0; n < 60 && !p.files.length; n++) await wait(100); return p.files.length; };
async function open(p) { const d = p.files.at(-1), f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-s-')), 'x.pxcap'); await d.saveAs(f); return Object.assign(PKG.open(f), { file: d.suggestedFilename() }); }

test('a complete recording is saved at once, without a question', async () => {
  const X = await launch(), S = await product(); S.open = true;
  try { const { rec } = await record(X, S); await X.stop(); const p = await library(X, '?rec=' + rec + '&save=1', S); assert.ok(await got(p)); assert.equal((await open(p)).manifest.missing.length, 0); assert.equal(await p.locator('#sure').evaluate(d => d.open), false); assert.deepEqual(await p.evaluate(() => window.prompts), []); assert.deepEqual(p.errors, []); }
  finally { await X.close(); await S.close(); }
});

test('missing files: asked before saving from the popup, the toolbar and the page; refusing keeps the question; Allow and save completes the file', async () => {
  const X = await launch(), S = await product();
  try {
    const { page, rec } = await record(X, S); await page.bringToFront(); const T = await toolbar(page); await T.click('stop'); for (let n = 0; n < 60 && !await T.box('save'); n++) await wait(100);
    // the popup and the toolbar lead to the same page and the same question
    const pop = await X.ctx.newPage(); await pop.goto(base(X) + 'ui/popup.html'); await pop.waitForSelector('#save'); for (const from of ['popup', 'toolbar']) {
      const [q] = await Promise.all([X.ctx.waitForEvent('page'), from === 'popup' ? pop.click('#save') : page.bringToFront().then(() => T.click('save'))]);
      const files = []; q.on('download', d => files.push(d)); await q.waitForSelector('#sure[open]'); assert.match(q.url(), new RegExp(rec), from); assert.match(await q.textContent('#sure'), /2 files are missing/); await wait(300); assert.equal(files.length, 0, 'nothing is saved yet: ' + from); await q.close();
    }
    const p = await library(X, '?rec=' + rec, S, { grant: false }); await p.waitForSelector('#make:not([disabled])'); await p.click('#make'); await p.waitForSelector('#sure[open]');
    assert.match(await p.textContent('#sure'), /127\.0\.0\.1.*Save without them.*Allow and save/s); await p.screenshot({ path: path.join(shots, 'missing.png') });
    await p.click('#get'); await wait(400); assert.ok(await p.locator('#sure').evaluate(d => d.open), 'refused: the question stays'); assert.deepEqual(await p.evaluate(() => window.prompts), ['http://127.0.0.1/*'], 'only the site that is needed');
    await p.keyboard.press('Escape'); await wait(400); assert.equal(p.files.length, 0); assert.equal((await row(X, rec)).saved || null, null); assert.equal(await p.locator('#make').isDisabled(), false);
    await p.evaluate(() => { window.grant = true; }); await p.click('#make'); await p.waitForSelector('#sure[open]'); await p.click('#get'); assert.ok(await got(p));
    const k = await open(p); assert.equal(k.manifest.missing.length, 0); const icons = Object.values(k.manifest.resources).filter(r => r.media_type === 'image/svg+xml'); assert.equal(new Set(icons.map(r => r.sha256)).size, 2, 'two addresses that differ only in their query stay two files'); assert.ok(!JSON.stringify(k.manifest).includes('v=1'));
    await wait(500); assert.equal(await p.locator('#lost').count(), 0); assert.match(await p.textContent('.rc.on'), /File saved$/); assert.deepEqual(p.errors, []);
  } finally { await X.close(); await S.close(); }
});

test('files of a site already allowed are fetched without a question', async () => {
  const X = await launch(), S = await product();
  try { const { rec } = await record(X, S); await X.stop(); S.open = true; const p = await library(X, '?rec=' + rec + '&save=1', S, { allowed: true }); assert.ok(await got(p)); assert.equal((await open(p)).manifest.missing.length, 0); assert.deepEqual(await p.evaluate(() => window.prompts), []); }
  finally { await X.close(); await S.close(); }
});

test('still missing after trying: saved only when confirmed, and the list says so', async () => {
  const X = await launch(), S = await product();
  try {
    const { rec } = await record(X, S); await X.stop(); const p = await library(X, '?rec=' + rec + '&save=1', S, { allowed: true });
    await p.waitForSelector('#sure[open]'); assert.match(await p.textContent('#sure'), /could not be downloaded.*Try again/s); assert.equal(p.files.length, 0);
    const n = S.asked.length; await p.click('#get'); await wait(900); assert.ok(S.asked.length > n); assert.ok(await p.locator('#sure').evaluate(d => d.open)); assert.equal(p.files.length, 0);
    await p.click('#without'); assert.ok(await got(p)); assert.equal((await open(p)).manifest.missing.filter(m => m.used_by_page).length, 2); await wait(400); assert.match(await p.textContent('#toast'), /without 2 files/); assert.match(await p.textContent('.rc.on'), /File saved without 2 files/);
    // recovered afterwards: the user is told, also after the page is opened again, until it is saved again
    await p.evaluate(() => { window.allowed = true; }); await p.click('#fetch'); await p.waitForSelector('#outdated'); assert.match(await p.textContent('.rc.on'), /Save again/); await p.reload(); await p.waitForSelector('#outdated'); await p.screenshot({ path: path.join(shots, 'again.png') });
    p.files.length = 0; await p.click('#make'); assert.ok(await got(p)); assert.equal((await open(p)).manifest.missing.length, 0); await wait(600); assert.equal(await p.locator('#outdated').count(), 0); assert.match(await p.textContent('.rc.on'), /File saved$/); assert.deepEqual(p.errors, []);
  } finally { await X.close(); await S.close(); }
});

test('saving waits for files still being collected', async () => {
  const X = await launch(), S = await product(['/i.svg?v=1']);
  try {
    const { rec } = await record(X, S); await X.stop(); S.slow = 10500;                        // longer than opening the page waits
    await X.sw.evaluate(async r => { for (const x of await PXC.db.all('resources', r)) if (x.error) await PXC.db.put('resources', [r, x.key], { key: x.key, pending: true, kind: 'file', request: { key: x.key, url: x.retry } }); }, rec);
    const p = await library(X, '?rec=' + rec + '&save=1', S); await wait(9500); assert.equal(p.files.length, 0); assert.ok(await got(p) || await got(p)); assert.equal((await open(p)).manifest.missing.length, 0); assert.deepEqual(await p.evaluate(() => window.prompts), []);
  } finally { await X.close(); await S.close(); }
});

test('a stylesheet imported by another counts as missing too, and is put in place once it can be had', async () => {
  const X = await launch(), S = await product([], '<style>@import url(SITE/a.css);p{top:0}</style>');
  try {
    S.css = 'b{left:77px}'; const { rec } = await record(X, S); await X.stop(); const p = await library(X, '?rec=' + rec + '&save=1', S); await p.waitForSelector('#sure[open]'); assert.match(await p.textContent('#sure'), /1 file is missing/);
    await p.click('#get'); assert.ok(await got(p)); const k = await open(p); assert.equal(k.manifest.missing.length, 0); assert.ok(Object.entries(k.manifest.resources).some(([key, r]) => r.kind === 'sheet' && /left:77px/.test(k.resource(key).buf || k.resource(key).text || JSON.stringify(k.resource(key)))));
  } finally { await X.close(); await S.close(); }
});

test('getting files for one recording does not touch the one that is running, nor start another', async () => {
  const X = await launch(), S = await product();
  try {
    const { rec } = await record(X, S); await X.stop(); const two = await X.ctx.newPage(); await two.goto(S.url + '/?b'); const now = await X.start(two, {}); await wait(1200);
    const before = await X.sw.evaluate(() => PXC.session()); const p = await library(X, '?rec=' + rec + '&save=1', S); await p.waitForSelector('#sure[open]'); await p.click('#get'); assert.ok(await got(p));
    const s = await X.sw.evaluate(() => PXC.session()); assert.deepEqual([s.rec, s.tabs, s.scope, !!s.paused], [now, before.tabs, before.scope, false]); await two.bringToFront(); await two.click('#k'); await wait(300); await X.stop(); assert.ok((await X.visits(now)).some(v => v.kind === 'action'));
  } finally { await X.close(); await S.close(); }
});

test('a name given before recording, automatic names, renaming; the id, the file name and the recorded content', async () => {
  const X = await launch(), S = await product([]);
  try {
    // the popup offers the name and passes it on
    const page = await X.ctx.newPage(); await page.goto(S.url + '/'); const tab = await X.sw.evaluate(async u => (await chrome.tabs.query({})).find(t => t.url === u), page.url());
    const pop = await X.ctx.newPage(); await pop.setViewportSize({ width: 324, height: 420 }); await pop.addInitScript(t => { chrome.tabs.query = async () => [t]; window.close = () => {}; chrome.permissions.request = async () => true; }, tab); await pop.goto(base(X) + 'ui/popup.html');
    await pop.waitForSelector('#name'); await pop.fill('#name', '  Create a   business term  '); await wait(1600); assert.equal(await pop.inputValue('#name'), '  Create a   business term  ', 'what is typed stays'); await pop.screenshot({ path: path.join(shots, 'popup-name.png') });
    await pop.press('#name', 'Enter'); await page.bringToFront(); for (let n = 0; n < 40 && !await X.sw.evaluate(() => PXC.session()); n++) await wait(100);
    await wait(2500); await page.click('#k'); await wait(300); const rec = await X.stop(); assert.equal((await row(X, rec)).name, 'Create a business term'); await pop.close();
    const p = await library(X, '?rec=' + rec, S); await p.waitForSelector('#make:not([disabled])'); assert.match(await p.textContent('.rc.on b'), /^Create a business term$/);
    const save = async () => { p.files.length = 0; await p.click('#make'); assert.ok(await got(p)); const k = await open(p); await wait(300); return k; };
    const a = await save(); assert.match(a.file, /^create-a-business-term-\d{8}-\d{4}\.pxcap$/); assert.equal(a.manifest.recording.title, 'Create a business term');
    const rename = async (t, key = 'Enter') => { await p.click('#rename'); await p.fill('#newName', t); await p.press('#newName', key); await p.waitForSelector('#rename'); };
    await rename('Dropped', 'Escape'); assert.equal((await row(X, rec)).name, 'Create a business term');
    await rename('إنشاء مصطلح / "v2"'); assert.match(await p.textContent('.rc.on b'), /إنشاء مصطلح/); await p.screenshot({ path: path.join(shots, 'renamed.png') });
    const b = await save(); assert.match(b.file, /^إنشاء-مصطلح-v2-\d{8}-\d{4}\.pxcap$/); assert.equal(b.manifest.recording.id, a.manifest.recording.id); assert.equal(b.manifest.recording.fingerprint, a.manifest.recording.fingerprint, 'a name does not change what was recorded'); assert.equal((await row(X, rec)).rec, rec);
    await rename(''); assert.equal((await row(X, rec)).name, undefined); const c = await save(); assert.match(c.file, /^orders-überblick-/); assert.match(c.manifest.recording.title, /^Orders/); assert.deepEqual(p.errors, []);
  } finally { await X.close(); await S.close(); }
});

test('light is the default for new installations; whoever used 0.3.0 keeps what they had', async () => {
  const X = await launch();
  try {
    const p = await X.ctx.newPage(); await p.emulateMedia({ colorScheme: 'dark' }); const dark = async () => { await p.goto(base(X) + 'ui/recordings.html?' + Math.random() + '#settings'); await p.waitForSelector('#set-toolbar'); return p.evaluate(() => document.documentElement.classList.contains('dark')); };
    const pressed = () => p.locator('.seg:not(#set-tabs) [aria-pressed=true]').textContent();
    assert.equal(await dark(), false); assert.equal(await pressed(), 'Light'); assert.deepEqual(await p.locator('.seg:not(#set-tabs) button').allTextContents(), ['System', 'Light', 'Dark']);
    const up = async (settings, d) => { await X.sw.evaluate(async ([s, d]) => { await chrome.storage.local.remove('settings'); if (s) await chrome.storage.local.set({ settings: s }); await PXC.upgraded(d); }, [settings, d]); return dark(); };
    const from = { reason: 'update', previousVersion: '0.3.0' };
    assert.equal(await up(null, { reason: 'install' }), false); assert.equal(await up(null, from), true); assert.equal(await pressed(), 'System'); assert.equal(await up({ theme: 'light', reload: false }, from), false); assert.equal(await up({ theme: 'dark' }, from), true); assert.equal(await up(null, { reason: 'update', previousVersion: '0.3.1' }), false);
    await X.sw.evaluate(() => PXC.db.put('recordings', ['old'], { rec: 'old', title: 'Old', started: 1, stopped: 2, extension: '0.3.0' })); assert.equal(await up(null, { reason: 'install' }), true); assert.equal(await up({ theme: 'light' }, { reason: 'install' }), false);
  } finally { await X.close(); }
});
