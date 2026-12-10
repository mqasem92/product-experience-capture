'use strict';
// The floating toolbar: never in a capture, never an action, never noticed by the page; open menus and dialogs stay open.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { serve, launch, textOf, flat, toolbar } = require('../lib.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let X, A; const a = {};
test.before(async () => { A = await serve(a); X = await launch(); });
test.after(async () => { await X.close(); await A.close(); });
const doc = body => '<!doctype html><title>T</title><style>body{font:16px Arial}</style>' + body;
const WATCH = `<script>window.seen=[];for(const t of ['pointerdown','pointerup','pointermove','mousedown','mouseup','mousemove','click','contextmenu','focusin','focusout','blur','wheel','pointerover','mouseover'])for(const o of [window,document])o.addEventListener(t,e=>seen.push(t),true)</script>`;
async function open(p, body, opt = {}) { a[p] = doc(body); const page = await X.ctx.newPage(); await page.goto(A.url + p); const rec = await X.start(page, { reload: true, ...opt }); await page.waitForTimeout(1800); return { page, rec, T: await toolbar(page) }; }
const trees = async (rec, kinds) => Promise.all((await X.visits(rec)).filter(v => !kinds || kinds.includes(v.kind)).map(async v => [v.kind, JSON.stringify(await X.tree(rec, v.state)).replace(/\\?"data-capture-id\\?":\\?"[^"]*"/g, '')]));

test('captured screens are the same with and without it, and nothing of it is in them', async () => {
  const body = '<h1>Orders</h1><dialog id="d"><p>Details</p></dialog><button id="o" onclick="d.showModal()">Open</button>', out = [];
  for (const on of [true, false]) {
    await X.sw.evaluate(v => chrome.storage.local.set({ settings: { toolbar: v } }), on);
    const { page, rec, T } = await open('/same', body); assert.equal(!!await T.host(), on);
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
    await page.click('#o'); await wait(900); await X.sw.evaluate(() => PXC.capture()); await X.stop(); out.push([await trees(rec, ['initial', 'action', 'manual', 'final']), size]); await page.close();
  }
  await X.sw.evaluate(() => chrome.storage.local.set({ settings: {} }));
  assert.deepEqual(out[0], out[1]); assert.ok(out[0][0].length >= 3);
});

test('using it adds no action, reaches nothing of the page, and takes no focus', async () => {
  const { page, rec, T } = await open('/quiet', WATCH + '<input id="i"><button id="b">B</button>');
  await page.focus('#i'); const before = (await X.visits(rec)).length;
  await page.mouse.move(700, 500); await T.over('capture'); await page.evaluate(() => { seen.length = 0; });
  await T.click('capture'); await wait(500); await page.mouse.wheel(0, 0);
  assert.deepEqual(await page.evaluate(() => seen.filter(t => t !== 'wheel')), []); assert.equal(await page.evaluate(() => document.activeElement.id), 'i');
  await T.click('mini'); await wait(300); await T.click('expand'); await wait(300);
  const r = await T.box('pause'); await page.mouse.click(r.x, r.y, { button: 'right' });
  assert.deepEqual(await page.evaluate(() => seen.filter(t => /down|up|click|menu|focus|blur/.test(t))), []);
  const v = (await X.visits(rec)).filter(x => !['provisional', 'aside'].includes(x.kind)); assert.deepEqual(v.map(x => x.kind), ['initial', 'manual']); assert.equal((await X.visits(rec)).length, before + 1);
  await X.stop(); await page.close();
});

const menus = {
  'a menu that closes on a click elsewhere': ['<button id="o">Menu</button><div id="m" hidden>MENU ITEM</div><script>o.onclick=e=>{m.hidden=false;e.stopPropagation()};for(const t of ["pointerdown","mousedown","click"])window.addEventListener(t,e=>{if(!m.contains(e.target)&&e.target!==o)m.hidden=true},true)</script>', () => !m.hidden],
  'a dropdown that closes when it loses the focus': ['<button id="o">Menu</button><div id="m" hidden>MENU ITEM</div><script>o.onclick=()=>{m.hidden=false};o.onblur=()=>{m.hidden=true}</script>', () => !m.hidden],
  'a modal dialog that closes on its backdrop': ['<button id="o" onclick="m.showModal()">Open</button><dialog id="m">MENU ITEM</dialog><script>m.onclick=e=>{if(e.target===m)m.close()}</script>', () => m.open],
  'a native popover': ['<button id="o" popovertarget="m">Open</button><div id="m" popover>MENU ITEM</div>', () => m.matches(':popover-open')],
};
for (const [name, [body, isOpen]] of Object.entries(menus)) test('it keeps open: ' + name, async () => {
  const { page, rec, T } = await open('/menu', body); await page.click('#o'); await wait(150); assert.ok(await page.evaluate(isOpen));
  await T.click('capture'); await wait(400); assert.ok(await page.evaluate(isOpen), 'after Capture');
  await T.click('mark'); await wait(400); await page.screenshot({ path: path.join(__dirname, '../.out/toolbar-mark.png') }); await page.keyboard.press('s'); await page.keyboard.type('note'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await wait(300);
  assert.ok(await page.evaluate(isOpen), 'after Mark focus'); assert.ok(await T.host(), 'the toolbar is back');
  await X.stop(); const vis = await X.visits(rec), shown = vis.filter(v => v.kind === 'manual' || v.kind === 'moment'); assert.deepEqual(shown.map(v => v.kind).sort(), ['manual', 'moment']);
  for (const v of shown) assert.match(textOf(await X.tree(rec, v.state)), /MENU ITEM/);
  assert.equal(vis.filter(v => v.kind === 'action').length, 1); await page.close();
});

test('dragging, minimizing and hiding survive a page change; pause, resume and stop work; a strict page is no obstacle', async () => {
  a['/two'] = { type: 'text/html', body: doc('<p>two</p>'), headers: { 'content-security-policy': "default-src 'none'; style-src 'none'; require-trusted-types-for 'script'" } };
  const { page, T } = await open('/one', WATCH + '<p>one</p>');
  const from = await T.host(), g = await T.box('pause'); await page.evaluate(() => { seen.length = 0; });
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(300, 200, { steps: 8 }); await page.mouse.up(); await wait(200);
  const to = await T.host(); assert.ok(to.y < from.y - 300); assert.ok(!(await X.sw.evaluate(() => PXC.session())).paused, 'a drag is not a press');
  assert.deepEqual(await page.evaluate(() => seen.filter(t => /down|up|click/.test(t))), []);
  await page.goto(A.url + '/two'); await wait(1500); const again = await T.host(); assert.ok(Math.abs(again.x - to.x) < 3 && Math.abs(again.y - to.y) < 3, 'the same place'); assert.ok(again.height < 60 && again.width > 200, 'it keeps its look under a strict policy');
  await T.click('mini'); await wait(300); assert.ok((await T.host()).width < 150); await page.reload(); await wait(1200); assert.ok((await T.host()).width < 150); await T.click('expand'); await wait(300);
  await T.click('pause'); await wait(600); assert.ok((await X.sw.evaluate(() => PXC.session())).paused); await T.click('resume'); await wait(600); assert.ok(!(await X.sw.evaluate(() => PXC.session())).paused);
  await T.click('hide'); await wait(300); assert.equal(await T.host(), null); await page.reload(); await wait(1200); assert.equal(await T.host(), null);
  await X.sw.evaluate(async () => { const { toolbar } = await chrome.storage.local.get('toolbar'); await chrome.storage.local.set({ toolbar: { ...toolbar, hidden: false } }); }); await wait(700);
  await T.click('stop'); for (let i = 0; i < 100 && await X.sw.evaluate(() => PXC.session()); i++) await wait(100); await wait(800);
  await page.screenshot({ path: path.join(__dirname, '../.out/toolbar-done.png') });
  const [rev] = await Promise.all([X.ctx.waitForEvent('page'), T.click('review')]); await rev.waitForSelector('.shot iframe'); assert.match(rev.url(), /recordings\.html\?rec=/); await rev.close(); await wait(600); assert.equal(await T.host(), null); await page.close();
});
