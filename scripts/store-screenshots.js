'use strict';
// Store screenshots: five pictures of 1280×800 of the real extension, recording an invented product with invented data.
//   node scripts/store-screenshots.js            → store-listing/screenshots/*.png
// Uses the test helpers (Chromium from Playwright, the extension loaded from extension/ or PXC_EXTENSION). Nothing real is
// shown: the product, its customers and its numbers are made up here. Look at every picture before it is used anyway.
const fs = require('fs'), path = require('path');
const { serve, launch, ROOT } = require('../tests/lib.js');
const OUT = path.join(ROOT, 'store-listing', 'screenshots'), W = 1280, H = 800, HOST = 'orders.acme.localhost';
const wait = ms => new Promise(r => setTimeout(r, ms));

const ROWS = [['SO-1042', 'Blue Harbor Bakery', '12 Mar', '1,240.00', 'Waiting'], ['SO-1041', 'Ridgeway Outfitters', '11 Mar', '3,980.50', 'Waiting'], ['SO-1040', 'Maple & Pine Studio', '11 Mar', '615.00', 'Approved'],
  ['SO-1039', 'Northgate Clinic Supplies', '10 Mar', '7,312.25', 'Approved'], ['SO-1038', 'Coral Bay Rentals', '9 Mar', '450.00', 'Shipped'], ['SO-1037', 'Summit Print Co.', '8 Mar', '2,105.75', 'Shipped']];
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Orders · Acme Orders</title><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.45 "Segoe UI",system-ui,sans-serif;color:#1f2933;background:#f4f6f8;display:flex;height:100vh}
nav{width:220px;background:#1e2a3a;color:#cfd8e3;padding:20px 0}nav b{display:block;color:#fff;font-size:17px;padding:0 22px 22px}nav a{display:block;padding:9px 22px;color:inherit;text-decoration:none}nav a.on{background:#2c3e55;color:#fff;border-left:3px solid #4f9cf9}
main{flex:1;padding:28px 36px;overflow:auto}h1{font-size:22px;margin:0 0 4px}.sub{color:#66788a;margin:0 0 22px}
.cards{display:flex;gap:16px;margin-bottom:22px}.card{flex:1;background:#fff;border-radius:10px;padding:16px 18px;box-shadow:0 1px 2px #0001}.card span{color:#66788a;font-size:12px}.card b{display:block;font-size:22px;margin-top:4px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 1px 2px #0001}th,td{text-align:left;padding:12px 16px;border-bottom:1px solid #edf0f3}th{font-size:12px;color:#66788a;font-weight:600;background:#fafbfc}
tr.row{cursor:pointer}tr.row:hover{background:#f5f9ff}.st{padding:2px 9px;border-radius:10px;font-size:12px}.Waiting{background:#fff4e0;color:#9a5b00}.Approved{background:#e3f6ea;color:#1d7a3e}.Shipped{background:#e7eefc;color:#2a55b0}
aside{width:340px;background:#fff;border-left:1px solid #e3e8ee;padding:26px;display:none}aside.open{display:block}aside h2{margin:0 0 4px;font-size:18px}dl{display:grid;grid-template-columns:110px 1fr;gap:8px 10px;margin:18px 0}dt{color:#66788a}dd{margin:0}
button{font:inherit;border:0;border-radius:6px;padding:9px 16px;cursor:pointer}.pri{background:#2f6fde;color:#fff}.sec{background:#eef1f4;color:#1f2933;margin-left:8px}textarea{width:100%;height:70px;font:inherit;border:1px solid #d5dbe1;border-radius:6px;padding:8px}
.foot{margin-top:16px;color:#8a99a8;font-size:12px}</style></head><body>
<nav><b>Acme Orders</b><a href="#">Dashboard</a><a class="on" href="#">Orders</a><a href="#">Customers</a><a href="#">Products</a><a href="#">Reports</a></nav>
<main><h1>Orders</h1><p class="sub">Review and approve incoming orders</p>
<div class="cards"><div class="card"><span>Waiting for approval</span><b id="waiting">2</b></div><div class="card"><span>Approved this week</span><b>14</b></div><div class="card"><span>Value this week</span><b>€ 48,210</b></div></div>
<table><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Amount (€)</th><th>Status</th></tr></thead><tbody>
${ROWS.map(r => `<tr class="row" id="${r[0]}" data-c="${r[1]}" data-a="${r[3]}"><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td><span class="st ${r[4]}">${r[4]}</span></td></tr>`).join('')}
</tbody></table><p class="foot">Sample product with invented data</p></main>
<aside id="detail"><h2 id="dh"></h2><div class="sub" id="dc"></div><dl><dt>Amount</dt><dd id="da"></dd><dt>Payment</dt><dd>Invoice, 30 days</dd><dt>Delivery</dt><dd>Standard, 3–5 days</dd><dt>Status</dt><dd id="ds"></dd></dl>
<label for="cm">Comment for the customer</label><textarea id="cm"></textarea><p><button class="pri" id="approve">Approve order</button><button class="sec" id="close">Close</button></p></aside>
<script>
let cur=null;for(const r of document.querySelectorAll('tr.row'))r.onclick=()=>{cur=r;dh.textContent='Order '+r.id;dc.textContent=r.dataset.c;da.textContent='€ '+r.dataset.a;ds.textContent=r.querySelector('.st').textContent;detail.className='open';};
approve.onclick=()=>{const s=cur.querySelector('.st');if(s.textContent==='Waiting'){s.textContent='Approved';s.className='st Approved';waiting.textContent=String(+waiting.textContent-1);}ds.textContent='Approved';};
close.onclick=()=>{detail.className='';};
</script></body></html>`;

// a picture of the extension's window (popup) as the browser shows it: its own page, the product's tab in front
async function popup(X, base, tab) {
  const p = await X.ctx.newPage(); await p.setViewportSize({ width: 324, height: 600 });
  await p.addInitScript(t => { chrome.tabs.query = async () => [t]; window.close = () => {}; }, tab);
  await p.goto(base + 'ui/popup.html'); await p.waitForSelector('#state'); await wait(900);
  const h = await p.evaluate(() => Math.ceil(document.querySelector('main').getBoundingClientRect().bottom + 16)); await p.setViewportSize({ width: 324, height: Math.min(h, 600) }); await wait(300);
  const png = await p.screenshot(); await p.close(); return png;
}
// the product as it is, with the extension's window where the browser opens it: top right
async function compose(X, product, pop, file) {
  const c = await X.ctx.newPage(); await c.setViewportSize({ width: W, height: H });
  await c.setContent(`<body style="margin:0;width:${W}px;height:${H}px;overflow:hidden;background:url(data:image/png;base64,${product.toString('base64')})"><img src="data:image/png;base64,${pop.toString('base64')}" style="position:absolute;top:10px;right:18px;border-radius:8px;box-shadow:0 8px 28px #0005,0 0 0 1px #0002"></body>`);
  await wait(200); await c.screenshot({ path: file }); await c.close();
}
const size = f => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const A = await serve({ '/': PAGE }), X = await launch({ viewport: { width: W, height: H }, sites: ['http://' + HOST + '/*'] });
  const shot = n => path.join(OUT, n);
  try {
    const base = X.sw.url().replace('background/worker.js', ''), page = await X.ctx.newPage(); await page.goto('http://' + HOST + ':' + A.port + '/'); await wait(500);
    const tab = await X.sw.evaluate(async u => (await chrome.tabs.query({})).find(t => t.url === u), page.url());

    await compose(X, await page.screenshot(), await popup(X, base, tab), shot('1-ready-to-record.png'));                         // 1. ready

    await page.bringToFront(); const rec = await X.start(page, {}); await wait(1500);
    await page.click('#SO-1042'); await wait(500); await page.fill('#cm', 'Thank you, your order ships on Monday.'); await wait(300); await page.click('#approve'); await wait(500);
    await page.click('#SO-1041'); await wait(700);
    await compose(X, await page.screenshot(), await popup(X, base, tab), shot('2-recording.png'));                              // 2. recording: toolbar and window
    await page.bringToFront(); await wait(400);

    await X.sw.evaluate(() => PXC.mark()); await wait(500);                                                                      // 3. marking
    const r = await page.locator('#approve').boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 }); await wait(100);
    await page.mouse.down(); await page.mouse.up(); await wait(150); await page.keyboard.type('Approval is the step we want to simplify'); await wait(400);
    await page.screenshot({ path: shot('3-mark-focus.png') });
    await page.keyboard.press('Enter'); await wait(200); await page.keyboard.press('Escape'); await wait(300);
    await page.click('#approve'); await wait(500); await X.stop(); await wait(500);

    const p = await X.ctx.newPage(); await p.setViewportSize({ width: W, height: H });                                           // 4. review
    await p.goto(base + 'ui/recordings.html?rec=' + rec); await p.waitForSelector('.shot iframe'); await wait(800);
    const steps = p.locator('.steps button');                                                                                   // the marked screen
    for (let i = 0; i < await steps.count(); i++) { await steps.nth(i).click(); await wait(700); if (await p.getByText('Marked on this screen', { exact: true }).count()) break; }
    await wait(800);
    await p.screenshot({ path: shot('4-review.png') });
    await p.goto(base + 'ui/recordings.html#settings'); await p.waitForSelector('#set-toolbar'); await wait(500);
    await p.getByRole('heading', { name: 'Sites you allowed' }).evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(500);              // 5. settings and allowed sites
    await p.screenshot({ path: shot('5-settings-and-sites.png') });
  } finally { await X.close(); await A.close(); }
  for (const f of fs.readdirSync(OUT).filter(f => f.endsWith('.png'))) { const [w, h] = size(path.join(OUT, f)); if (w !== W || h !== H) throw new Error(f + ' is ' + w + '×' + h); console.log(f + ' ' + w + '×' + h); }
})().catch(e => { console.error(e); process.exit(1); });
