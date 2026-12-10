'use strict';
// Clicks in the preview, marks managed while recording, continuing a chosen recording, shortcuts in the toolbar's tooltips.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { serve, launch, textOf, toolbar } = require('../lib.js');
const PKG = require('../pxcap.js');
const wait = ms => new Promise(r => setTimeout(r, ms)), shots = path.join(__dirname, '../.out'); fs.mkdirSync(shots, { recursive: true });
const doc = (t, body) => '<!doctype html><title>' + t + '</title><style>body{font:16px Arial;margin:20px}button{padding:8px}</style>' + body;
const WATCH = "<script>window.seen=[];for(const t of ['pointerdown','mousedown','click','keydown','mousemove','focusin','wheel'])document.addEventListener(t,()=>seen.push(t),true)</script>";
let X, A; const a = {};
test.before(async () => { A = await serve(a); X = await launch(); }); test.after(async () => { await X.close(); await A.close(); });
const base = () => X.sw.url().replace('background/worker.js', '');
async function begin(p, body, opt = {}) { a[p] = doc('T ' + p, body); const page = await X.ctx.newPage(); await page.goto(A.url + p); const rec = await X.start(page, opt); await wait(1300); return { page, rec }; }
async function pack(rec) { const p = await X.ctx.newPage(); await p.goto(base() + 'ui/report.html'); const s = await p.evaluate(async r => { const { build } = await import('/package/package.js'); const { blob } = await build(r); const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); }, rec); await p.close(); const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-s-')), 'x.pxcap'); fs.writeFileSync(f, Buffer.from(s, 'base64')); return PKG.open(f); }
// what is drawn for marking is in a closed shadow root
async function marking(page) {
  const c = await page.context().newCDPSession(page);
  const all = async () => { const { root } = await c.send('DOM.getDocument', { depth: -1, pierce: true }), out = []; const go = n => { out.push(n); for (const k of [...(n.shadowRoots || []), ...(n.children || [])]) go(k); }; go(root); return out; };
  const attr = (n, k) => { const l = n.attributes || []; for (let i = 0; i < l.length; i += 2) if (l[i] === k) return l[i + 1]; return null; }, text = n => (n.nodeValue || '') + (n.children || []).map(text).join('');
  const mid = async n => { try { const q = (await c.send('DOM.getBoxModel', { nodeId: n.nodeId })).model.border; return [(q[0] + q[4]) / 2, (q[1] + q[5]) / 2]; } catch { return null; } };
  const badges = async () => (await all()).filter(n => n.localName === 'b' && attr(n, 'title') === 'Edit');
  return { numbers: async () => (await badges()).map(text).sort(), badge: async k => { const n = (await badges()).find(n => text(n) === String(k)), [x, y] = await mid(n); await page.mouse.click(x, y); await wait(150); },
    press: async act => { const n = (await all()).find(n => attr(n, 'data-do') === act), [x, y] = await mid(n); await page.mouse.click(x, y); await wait(150); }, shows: async act => { const n = (await all()).find(n => attr(n, 'data-do') === act); return !!n && !!await mid(n); } };
}
const open = async () => { await X.sw.evaluate(() => PXC.mark()); await wait(700); };
const at = async (page, s) => { const r = await page.locator(s).boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 3 }); await wait(60); await page.mouse.down(); await page.mouse.up(); await wait(150); };
const stored = rec => X.sw.evaluate(async r => (await PXC.db.all('marks', r)).sort((a, b) => a.at - b.at).map(m => [m.target ? m.target.name : 'SCREEN', m.note]), rec);
const kinds = async rec => (await X.visits(rec)).map(v => v.kind).filter(k => k !== 'provisional');

test('preview: the click where it happened, in blue; marks in violet; nothing where there is no evidence', async () => {
  const { page, rec } = await begin('/clicks', '<button id="b" style="position:absolute;left:300px;top:200px;width:400px;height:100px" onclick="o.textContent=1">Wide button</button><p id="m">Marked</p><input id="i"><p id="o"></p>');
  await open(); await at(page, '#m'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait(200);
  await page.mouse.click(340, 280); await wait(300); await page.keyboard.press('Enter'); await wait(1300); await X.stop();
  const v = (await X.visits(rec)).filter(v => v.kind === 'action'); assert.deepEqual(v[0].action.at, [340, 280]); assert.equal(v[1].action.type, 'key'); assert.equal(v[1].action.at, undefined, 'a key has no place');
  const p = await X.ctx.newPage(); await p.setViewportSize({ width: 1100, height: 800 }); await p.goto(base() + 'ui/recordings.html?rec=' + rec); await p.waitForSelector('.marks .dot');
  const look = () => p.evaluate(() => { const f = document.querySelector('.frame').getBoundingClientRect(), k = f.width / 1440, r = s => { const e = document.querySelector('.marks ' + s); if (!e) return null; const b = e.getBoundingClientRect(); return [(b.left - f.left) / k, (b.top - f.top) / k, b.width / k, b.height / k, getComputedStyle(e).borderTopColor]; }; return { dot: r('.dot'), tap: r('.tap'), mark: r('span') }; });
  const near = (x, y, d) => assert.ok(Math.abs(x - y) <= d, x + ' is not near ' + y);
  for (const w of [1100, 1500]) { await p.setViewportSize({ width: w, height: 800 }); await wait(1200); const s = await look(); near(s.dot[0] + s.dot[2] / 2, 340, 4); near(s.dot[1] + s.dot[3] / 2, 280, 4); near(s.tap[0], 300, 4); near(s.tap[2], 400, 5); assert.equal(s.tap[4], 'rgb(1, 118, 211)'); assert.equal(s.mark[4], 'rgb(127, 86, 232)'); }
  await p.screenshot({ path: path.join(shots, 'clicks.png') });
  await p.locator('.steps button').nth(1).click(); await wait(700); assert.deepEqual(await look(), { dot: null, tap: null, mark: null });
  // a recording made before: the element is known, the point is not
  await X.sw.evaluate(async ([r, id]) => PXC.db.update('visits', [r, id], x => { const { at, ...a } = x.action; return { ...x, action: a }; }), [rec, v[0].id]); await p.reload(); await p.waitForSelector('.marks .tap'); assert.equal((await look()).dot, null);
  await X.sw.evaluate(async ([r, id]) => PXC.db.update('visits', [r, id], x => ({ ...x, action: { ...x.action, target: { ...x.action.target, id: '99999', control: null } } })), [rec, v[0].id]); await p.reload(); await p.waitForSelector('.marks span'); assert.equal((await look()).tap, null);
  const k = await pack(rec); assert.equal(k.visits.length, v.length + 1); await p.close(); await page.close();
});

test('marks: shown again on the same screen, numbered on, edited, deleted, never doubled; the page and the recording notice nothing', async () => {
  const { page, rec } = await begin('/again', WATCH + '<h1 id="x">Alpha</h1><p id="y">Beta</p><p id="z">Gamma</p><button id="go" onclick="z.textContent=\'Changed\'">Go</button>'), M = await marking(page);
  await page.evaluate(() => { seen.length = 0; });
  await open(); await at(page, '#x'); await page.keyboard.type('first'); await page.keyboard.press('Enter'); await at(page, '#y'); await page.keyboard.press('Escape'); assert.deepEqual(await M.numbers(), ['1', '2']); await page.keyboard.press('Escape'); await wait(300);
  assert.deepEqual(await M.numbers(), [], 'hidden when marking ends'); assert.equal(await page.evaluate(() => document.querySelectorAll('[popover]').length), 1);
  await open(); assert.deepEqual(await M.numbers(), ['1', '2']); await at(page, '#z'); await page.keyboard.type('third'); await page.keyboard.press('Enter'); assert.deepEqual(await M.numbers(), ['1', '2', '3']); await page.screenshot({ path: path.join(shots, 'marks-again.png') });
  await page.keyboard.press('Escape'); await wait(200); await open(); assert.deepEqual(await M.numbers(), ['1', '2', '3'], 'again and again');
  await at(page, '#x'); assert.ok(await M.shows('del')); await page.screenshot({ path: path.join(shots, 'marks-edit.png') }); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('ArrowRight'); await page.keyboard.type(' edited'); await page.keyboard.press('Enter'); await wait(200);
  assert.deepEqual(await stored(rec), [['Alpha', 'first edited'], ['Beta', ''], ['Gamma', 'third']], 'no second mark on one element');
  await M.badge(2); await M.press('del'); await wait(300); assert.deepEqual(await M.numbers(), ['1', '2']); assert.deepEqual((await stored(rec)).map(m => m[0]), ['Alpha', 'Gamma']);
  await M.badge(2); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Delete'); await page.keyboard.press('Enter'); await wait(200); assert.deepEqual(await stored(rec), [['Alpha', 'first edited'], ['Gamma', '']], 'a note can be emptied');
  await page.keyboard.press('s'); await page.keyboard.type('all'); await page.keyboard.press('Enter'); await page.keyboard.press('s'); await page.keyboard.press('Escape'); assert.deepEqual(await M.numbers(), ['1', '2', '3']);
  await page.keyboard.press('Escape'); await wait(200); assert.deepEqual(await page.evaluate(() => seen), []); assert.deepEqual((await X.visits(rec)).filter(v => v.kind === 'action'), []);
  await page.click('#go'); await wait(300); await page.keyboard.press('Shift'); await open(); assert.deepEqual(await M.numbers(), [], 'another screen'); await page.keyboard.press('Escape'); await wait(200);
  await X.stop(); const k = await pack(rec); assert.deepEqual(k.visits.map(v => v.kind), ['action', 'final']); assert.deepEqual(k.marks.map(m => [m.visit, m.note || '']), [['v1', 'first edited'], ['v1', ''], ['v1', 'all']]);
  for (const v of k.visits) assert.doesNotMatch(textOf(k.state(v.state)), /Click what matters|click a number|Delete/); await page.close();
});

test('marks: on coming back to the same screen, also when the page drew it anew; not after a reload or in a new recording; deleting the last leaves no trace', async () => {
  const { page, rec } = await begin('/back', '<div id="root"></div><script>const R=()=>{root.innerHTML="<h2 class=t>Title</h2><button class=n>Next</button>";root.querySelector(".n").onclick=()=>{root.innerHTML="<p>Other</p><button class=n>Back</button>";root.querySelector(".n").onclick=R}};R()</script>'), M = await marking(page);
  await open(); await at(page, '.t'); await page.keyboard.type('here'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await wait(200);
  await page.click('.n'); await wait(300); await open(); assert.deepEqual(await M.numbers(), []); await page.keyboard.press('Escape'); await wait(200);
  await page.click('.n'); await wait(300); await page.mouse.move(600, 400); await open(); assert.deepEqual(await M.numbers(), ['1']); await M.badge(1); await M.press('del'); await page.keyboard.press('Escape'); await wait(300);
  assert.deepEqual(await stored(rec), []); await open(); assert.deepEqual(await M.numbers(), []); await at(page, '.t'); await page.keyboard.press('Escape'); await page.keyboard.press('z'); await page.keyboard.press('Escape'); await wait(300); assert.ok(!(await kinds(rec)).includes('moment'), 'no screen is left behind');
  await open(); await at(page, '.t'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait(300);
  await X.sw.evaluate(() => PXC.pause()); await wait(300); await page.bringToFront(); await X.sw.evaluate(() => PXC.resume()); await wait(400); await open(); assert.deepEqual(await M.numbers(), ['1'], 'after a pause'); await page.keyboard.press('Escape');
  await X.stop(); const other = await X.start(page, {}); await wait(1200); await open(); assert.deepEqual(await M.numbers(), [], 'a new recording'); await page.keyboard.press('Escape'); await X.stop(); assert.notEqual(other, rec); await page.close();
});

test('marking again keeps menus and dialogs open, and shows the marks inside them', async () => {
  const { page, rec } = await begin('/dialog', '<button id="o" onclick="d.showModal()">Open</button><dialog id="d" onclick="if(event.target===d)d.close()"><p id="q">In the dialog</p></dialog>'), M = await marking(page);
  await page.click('#o'); await wait(200); await open(); await at(page, '#q'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait(200); await open(); assert.deepEqual(await M.numbers(), ['1']); await M.badge(1); await page.keyboard.type('why'); await M.press('save'); await page.keyboard.press('Escape'); await wait(200);
  assert.equal(await page.evaluate(() => d.open), true); await X.stop(); assert.deepEqual(await stored(rec), [['In the dialog', 'why']]); assert.equal((await X.visits(rec)).filter(v => v.kind === 'action').length, 1); await page.close();
});

test('popup: a new recording or a chosen one to continue; same id, everything kept, in order, with the boundary', async () => {
  const Y = await launch(), was = X; X = Y;
  try {
    const one = await begin('/one', '<button id="k" onclick="o.textContent=+o.textContent+1">K</button><p id="o">0</p>', { name: 'First' }); await one.page.click('#k'); await wait(300); await X.stop(); await X.sw.evaluate(() => chrome.storage.local.set({ fresh: null }));
    const two = await begin('/two', '<p>two</p>', { name: 'Second' }); await wait(200); await X.stop(); await X.sw.evaluate(() => chrome.storage.local.set({ fresh: null }));
    const before = await X.visits(one.rec);
    const tab = await X.sw.evaluate(async u => (await chrome.tabs.query({})).find(t => t.url === u), one.page.url());
    const pop = await X.ctx.newPage(); await pop.setViewportSize({ width: 324, height: 420 }); const errs = []; pop.on('pageerror', e => errs.push(e.message)); await pop.addInitScript(t => { chrome.tabs.query = async () => [t]; window.close = () => {}; chrome.permissions.request = async () => true; }, tab); await pop.goto(base() + 'ui/popup.html'); await pop.waitForSelector('#modeOld');
    assert.equal(await pop.getAttribute('#modeNew', 'aria-pressed'), 'true'); assert.ok(await pop.isVisible('#name')); await pop.fill('#name', 'Typed'); await pop.screenshot({ path: path.join(shots, 'popup-new.png') });
    await pop.click('#modeOld'); await pop.waitForSelector('#existing'); assert.equal(await pop.locator('#name').count(), 0); assert.deepEqual((await pop.locator('#existing option').allTextContents()).map(t => t.split(' · ')[0]), ['Second', 'First']);
    await pop.click('#modeNew'); await pop.waitForSelector('#name'); assert.equal(await pop.inputValue('#name'), 'Typed'); await pop.click('#modeOld'); await pop.waitForSelector('#existing');
    await pop.selectOption('#existing', one.rec); await wait(1600); assert.equal(await pop.inputValue('#existing'), one.rec, 'the choice stays'); await pop.screenshot({ path: path.join(shots, 'popup-continue.png') }); assert.equal(await pop.textContent('#start'), 'Continue recording');
    await pop.click('#start'); await one.page.bringToFront(); for (let n = 0; n < 40 && !await X.sw.evaluate(() => PXC.session()); n++) await wait(100); assert.equal((await X.sw.evaluate(() => PXC.session())).rec, one.rec);
    await wait(2500); await one.page.click('#k'); await wait(300); assert.equal(await X.stop(), one.rec); assert.deepEqual(errs, []);
    const after = await X.visits(one.rec); assert.deepEqual(after.slice(0, before.length).map(v => [v.id, v.at, v.kind]), before.map(v => [v.id, v.at, v.kind]));
    const k = await pack(one.rec); assert.equal(k.manifest.recording.id, one.rec); assert.equal(k.manifest.recording.title, 'First'); assert.deepEqual(k.visits.map(v => [v.kind, !!v.resumed]), [['action', false], ['pause', false], ['action', true], ['final', false]]); assert.deepEqual(k.visits.map(v => v.at), k.visits.map(v => v.at).sort((x, y) => x - y));
    assert.equal((await X.sw.evaluate(() => PXC.db.list('recordings'))).length, 2);
    await assert.rejects(X.sw.evaluate(id => PXC.start(id, { rec: 'gone' }), tab.id), /no longer exists/); assert.equal(await X.sw.evaluate(() => PXC.session()), null);
  } finally { X = was; await Y.close(); }
});

test('toolbar tooltips: the action and its shortcut as the user has it', async () => {
  const { page } = await begin('/tips', '<p>x</p>'), T = await toolbar(page), c = await page.context().newCDPSession(page);
  const tip = async act => { const { root } = await c.send('DOM.getDocument', { depth: -1, pierce: true }); const look = n => { const l = n.attributes || []; if (l.includes('data-act') && l[l.indexOf('data-act') + 1] === act) return l[l.indexOf('data-tip') + 1]; for (const k of [...(n.shadowRoots || []), ...(n.children || [])]) { const f = look(k); if (f) return f; } return null; }; return look(root); };
  const set = async m => { await X.sw.evaluate(m => { chrome.commands.getAll = async () => Object.entries(m).map(([name, shortcut]) => ({ name, shortcut })); }, m); await page.reload(); await wait(1200); };
  await set({ capture: 'Alt+Shift+C', mark: 'Ctrl+Shift+9', pause: '' });
  assert.equal(await tip('capture'), 'Capture this screen (Alt+Shift+C)'); assert.equal(await tip('mark'), 'Mark focus (Ctrl+Shift+9)'); assert.equal(await tip('pause'), 'Pause', 'no shortcut set'); assert.equal(await tip('stop'), 'Stop');
  await T.over('capture'); await wait(200); await page.screenshot({ path: path.join(shots, 'tip.png') });
  await X.sw.evaluate(() => { chrome.commands.getAll = async () => [{ name: 'capture', shortcut: 'F8' }]; }); await X.sw.evaluate(() => PXC.capture()); await wait(1200); assert.equal(await tip('capture'), 'Capture this screen (F8)', 'a change shows while recording');
  await X.stop(); await page.close();
});
