'use strict';
// The real manifest: Chrome must accept the site access the popup asks for (it rejects an undeclared pattern at once; an accepted one waits for the user).
const test = require('node:test'), assert = require('node:assert'), { launch } = require('../lib.js');

test('Chrome accepts the site access the popup asks for', async () => {
  const X = await launch({ realManifest: true });
  try {
    const id = await X.sw.evaluate(() => chrome.runtime.id);
    const outcome = async (address, pattern) => {
      const p = await X.ctx.newPage(); await p.goto('chrome-extension://' + id + '/ui/report.html');
      await p.evaluate(async ([a, pat]) => {
        const { siteAccess } = await import('/ui/sites.js'), b = document.createElement('button'); b.id = 'ask'; document.body.append(b);
        window.result = 'asking';
        b.onclick = () => chrome.permissions.request({ origins: pat ? [pat] : siteAccess(new URL(a), true) }).then(r => { window.result = 'answered ' + r; }, e => { window.result = 'rejected: ' + e.message; });
      }, [address, pattern]);
      await p.evaluate(() => { document.getElementById('ask').style.cssText = 'position:fixed;top:0;left:0;width:50px;height:50px'; });
      await p.click('#ask'); await p.waitForTimeout(700);
      const r = await p.evaluate(() => window.result); await p.close(); return r;
    };
    assert.match(await outcome('https://x.test/', '*://*.y.test/*'), /^rejected: Only permissions specified/);     // proves the check can fail
    for (const a of ['https://na1.dm.example.com/app?x=1', 'https://example.com/', 'http://localhost:3000/a', 'http://10.1.2.3:8080/', 'https://a.b.example.co.uk/'])
      assert.doesNotMatch(await outcome(a), /^rejected/, a);
  } finally { await X.close(); }
});

test('recording works with access to the one site only, beside a frame of another site, with and without reload', async () => {
  const { serve } = require('../lib.js');
  const B = await serve({ '/': '<p>other</p>' }), A = await serve({ '/': () => '<title>t</title><button id="b">Go</button><iframe src="http://localhost:' + B.port + '/" width="200" height="80"></iframe>' });
  const X = await launch({ sites: ['http://127.0.0.1/*'] });
  try {
    for (const reload of [false, true]) {
      const page = await X.ctx.newPage(); await page.goto(A.url + '/');
      await X.start(page, { reload }); await page.waitForTimeout(1800); await page.click('#b'); await page.waitForTimeout(300);
      const visits = await X.visits(await X.stop());
      assert.deepEqual(visits.map(v => v.kind), ['initial', 'action', 'final'], 'reload ' + reload);
      assert.ok(visits[1].limits.includes('a frame from another site')); await page.close();
    }
  } finally { await X.close(); await A.close(); await B.close(); }
});
