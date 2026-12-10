'use strict';
// Control+click is the right click on a Mac. There it arrives as a press of the left button that no click follows: here the page
// removes what was pressed, which has the same effect, and the browser is told to call itself a Mac.
const test = require('node:test'), assert = require('node:assert/strict');
const { serve, launch, toolbar } = require('../lib.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const BODY = '<!doctype html><title>T</title><h1 id="h">Orders</h1><button id="menu">Menu</button><button id="plain">Plain</button><script>menu.onpointerdown=()=>{menu.remove();h.textContent="Context menu"}</script>';
let X, A;
test.before(async () => { A = await serve({ '/': BODY }); X = await launch(); });
test.after(async () => { await X.close(); await A.close(); });

for (const mac of [true, false]) test('Control+click on ' + (mac ? 'a Mac is not an action, and presses no toolbar button' : 'other systems is a click'), async () => {
  const page = await X.ctx.newPage();
  if (mac) { const c = await page.context().newCDPSession(page); await c.send('Emulation.setUserAgentOverride', { userAgent: await page.evaluate(() => navigator.userAgent), platform: 'MacIntel' }); }
  await page.goto(A.url + '/'); assert.equal(await page.evaluate(() => navigator.platform.startsWith('Mac')), mac);
  const rec = await X.start(page, { reload: true }); await wait(1800); const T = await toolbar(page), paused = async () => !!(await X.sw.evaluate(() => PXC.session())).paused;
  await page.keyboard.down('Control'); await page.locator('#menu').click(); await wait(1200); await T.click('pause'); await page.keyboard.up('Control'); await wait(600);
  assert.equal(await paused(), !mac); if (!mac) { await T.click('resume'); await wait(600); }
  await page.click('#plain'); await wait(300); await X.stop();
  assert.deepEqual((await X.visits(rec)).filter(v => v.kind === 'action').map(v => v.action.target.name), mac ? ['Plain'] : ['Menu', 'Plain']);
  await page.close();
});
