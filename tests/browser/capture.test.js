'use strict';
const test = require('node:test'), assert = require('node:assert'), path = require('path'), fs = require('fs');
const { ROOT, serve, launch, flat, byId, textOf } = require('../lib.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const svg = c => ({ type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="' + c + '"/><circle cx="20" cy="20" r="14" fill="#fff"/></svg>' });
const html = (body, head = '') => '<!doctype html><html><head><meta charset="utf-8"><title>Fixture</title><style>body{font:16px Arial;margin:20px}button,input,select{font:16px Arial;margin:4px;padding:6px}</style>' + head + '</head><body>' + body + '</body></html>';
const wait = ms => new Promise(r => setTimeout(r, ms));
const acts = vs => vs.filter(v => v.kind === 'action');
let X, A, B, page;
const routes = {}, other = {};

test.before(async () => { A = await serve(routes); B = await serve(other); X = await launch(); page = await X.ctx.newPage(); });
test.after(async () => { await X.close(); await A.close(); await B.close(); });
async function open(p, body, head) { routes[p] = html(body, head); await page.goto(A.url + p); }
async function begin(opt) { const rec = await X.start(page, opt); await page.waitForTimeout(1200); return rec; }
async function end() { const rec = await X.stop(); return { rec, visits: await X.visits(rec) }; }

test('the screen is captured as it was before the page reacted (60 replacements: on press, on click)', async () => {
  await open('/replace', '<div id="app"></div>', `<script>let n=0;function draw(){app.innerHTML='<p id="count">'+n+'</p><button id="b'+n+'">Go</button>';const b=app.querySelector('button');b.addEventListener(n%2?'pointerdown':'click',()=>{n++;draw();});}addEventListener('load',draw)</script>`);
  await begin();
  for (let i = 0; i < 60; i++) { await page.locator('button').click({ timeout: 5000 }); if (i % 2) await wait(1100); }
  await wait(1200);
  const { rec, visits } = await end(), a = acts(visits);
  assert.equal(a.length, 60);
  for (let i = 0; i < 60; i++) { const t = await X.tree(rec, a[i].state); assert.equal(textOf(byId(t, 'count')), String(i)); assert.equal(byId(t, 'b' + i).attrs['data-capture-id'], a[i].action.target.control); }
  assert.equal(textOf(byId(await X.tree(rec, visits.at(-1).state), 'count')), '60');
});

test('the screen survives immediate navigation (40 times: link, on click, on press)', async () => {
  routes['/nav'] = (q, u) => { const n = +u.searchParams.get('n'), next = '/nav?n=' + (n + 1); return html('<h1 id="n">' + n + '</h1>' + (n % 3 === 0 ? '<a id="go" href="' + next + '">Next</a>' : '<button id="go">Next</button>'), n % 3 ? '<script>addEventListener("load",()=>go.addEventListener("' + (n % 3 === 1 ? 'click' : 'pointerdown') + '",()=>{location.href="' + next + '"}))</script>' : ''); };
  await page.goto(A.url + '/nav?n=0'); await begin();
  for (let i = 0; i < 40; i++) { await page.locator('#go').click({ noWaitAfter: true }); await page.waitForFunction(n => document.readyState === 'complete' && document.getElementById('n').textContent === String(n), i + 1); }
  const { rec, visits } = await end(), a = acts(visits);
  assert.equal(a.length, 40);
  for (let i = 0; i < 40; i++) assert.equal(textOf(byId(await X.tree(rec, a[i].state), 'n')), String(i));
});

test('five actions in one second', async () => {
  await open('/fast', '<p id="c">0</p>' + [1, 2, 3, 4, 5].map(i => '<button id="b' + i + '">B' + i + '</button>').join(''), '<script>addEventListener("click",e=>{if(e.target.id[0]==="b")c.textContent=e.target.id})</script>');
  await begin();
  const pts = []; for (let i = 1; i <= 5; i++) { const b = await page.locator('#b' + i).boundingBox(); pts.push([b.x + 9, b.y + 9]); }
  const t0 = Date.now(); for (const p of pts) await page.mouse.click(...p); assert.ok(Date.now() - t0 < 1000);
  await wait(600);
  const { rec, visits } = await end(), a = acts(visits);
  assert.deepEqual(a.map(v => v.action.target.name), ['B1', 'B2', 'B3', 'B4', 'B5']);
  for (let i = 0; i < 5; i++) assert.equal(textOf(byId(await X.tree(rec, a[i].state), 'c')), i ? 'b' + i : '0');
});

test('typing, dialogs, selects, keys: values, before and after', async () => {
  await open('/form', `<button id="new">New</button><dialog id="dlg"><label>Name <input id="name"></label><label>Second <input id="second" value="old"></label>
    <label>Type <select id="type"><option>Alpha</option><option>Beta</option></select></label><label><input type="checkbox" id="chk"> Active</label><button id="save">Save</button></dialog><p id="out"></p>`,
    '<script>addEventListener("load",()=>{document.getElementById("new").onclick=()=>dlg.showModal();save.onclick=()=>{out.textContent="Saved "+document.getElementById("name").value;dlg.close()}})</script>');
  await begin();
  await page.click('#new'); await page.click('#name'); await page.keyboard.type('Customer'); await page.keyboard.press('Tab'); await page.keyboard.type('X');
  await page.focus('#type'); await page.keyboard.press('ArrowRight'); await wait(1200);   // on a Mac, the down arrow would open the list
  await page.click('#chk'); await page.click('#save'); await wait(500);
  const { rec, visits } = await end(), a = acts(visits);
  assert.deepEqual(a.map(v => v.action.type + ':' + v.action.target.name), ['click:New', 'click:Name', 'enter:Second', 'select:Type', 'click:Active', 'click:Save']);
  const at = async i => X.tree(rec, a[i].state);
  assert.equal(byId(await at(1), 'name').attrs.value, undefined);
  assert.equal(byId(await at(2), 'name').attrs.value, 'Customer'); assert.equal(byId(await at(2), 'second').attrs.value, 'old');
  const sel = async i => byId(await at(i), 'type').children.filter(c => c.attrs && 'selected' in c.attrs).map(textOf)[0];
  assert.equal(await sel(3), 'Alpha'); assert.equal(await sel(4), 'Beta');
  assert.equal(byId(await at(4), 'chk').attrs.checked, undefined); assert.equal(byId(await at(5), 'chk').attrs.checked, '');
  assert.match(byId(await at(5), 'dlg').attrs.style, /position:fixed/);
  const ch = a.flatMap(v => v.changes.map(c => [c.label, c.before, c.after]));
  assert.deepEqual(ch, [['Name', '', 'Customer'], ['Second', 'old', ch[1][2]], ['Type', 'Alpha', 'Beta'], ['Active', false, true]]);
  assert.equal(textOf(byId(await X.tree(rec, visits.at(-1).state), 'out')), 'Saved Customer');
});

test('nothing secret is stored', async () => {
  routes['/login'] = html(`<input id="u" value="sam"><input id="p" type="password"><input type="hidden" name="csrf" value="SEKRET2"><input id="apiToken"><input autocomplete="cc-number" id="cc">
    <a href="/x?access_token=SEKRET3&page=2">link</a><div data-auth="eyJhbGciOiJI.eyJzdWIiOiIxMjM0.SEKRET4xx"></div><button id="go" onclick="window.k='SEKRET5'">Go</button><script>window.boot={t:"SEKRET6"}</script>`);
  await page.goto(A.url + '/login?token=SEKRET1&ok=1');
  await begin();
  for (const [f, v] of [['#p', 'SEKRET7'], ['#apiToken', 'SEKRET8'], ['#cc', 'SEKRET9']]) { await page.click(f); await page.keyboard.type(v); }
  await page.click('#go'); await wait(400);
  const { rec, visits } = await end();
  let all = JSON.stringify(visits) + JSON.stringify(await X.resources(rec)); for (const v of visits) all += JSON.stringify(await X.tree(rec, v.state));
  assert.deepEqual(all.match(/SEKRET\w*/g), null); assert.match(all, /"sam"/); assert.match(all, /page=2/);
});

test('clicks: empty area set aside, plain element with an effect kept, double events not doubled', async () => {
  await open('/noise', '<div id="plain" style="padding:20px;background:#eee">plain</div><div id="empty" style="height:200px"></div><label id="l"><input type="checkbox" id="c">tick</label><p id="o"></p>', '<script>addEventListener("load",()=>plain.addEventListener("click",()=>o.textContent="done"))</script>');
  await begin();
  await page.click('#empty'); await wait(1300); await page.click('#plain'); await wait(1300); await page.click('#l', { position: { x: 40, y: 8 } }); await wait(400);
  const { visits } = await end();
  assert.equal(acts(visits).length, 2); assert.equal(visits.filter(v => v.kind === 'aside').length, 1);
});

test('fidelity and files: shadow DOM, styles, images, canvas', async () => {
  await X.sw.evaluate(() => chrome.storage.local.set({ settings: { toolbar: false } }));      // the page is photographed for comparison
  other['/x.css'] = { type: 'text/css', body: '.x{color:#b00;border:3px solid #06c;padding:8px;background:url(bg.svg) no-repeat right}' }; other['/bg.svg'] = svg('#8a2be2'); other['/pic.svg'] = svg('#e67e22');
  routes['/imp.css'] = { type: 'text/css', body: '.imp{background:#cfe8cf;padding:6px}' }; routes['/main.css'] = { type: 'text/css', body: '@import "imp.css";.m{letter-spacing:2px}' };
  routes['/private.png'] = q => /sid=1/.test(q.headers.cookie || '') ? svg('#c0392b') : { status: 403 };
  routes['/generated.svg'] = () => svg('#16a085');
  await open('/rich', `<p class="x">cross-origin sheet</p><p class="imp m">imported</p><p class="js">scripted rule</p><x-open></x-open><x-closed></x-closed>
    <img id="i1" src="${B.url}/pic.svg"><img id="i2" src="/private.png"><img id="i3"><img id="i4"><img src="/gone.png" width="20" height="20" alt=""><canvas id="cv" width="120" height="50"></canvas><iframe id="fr" srcdoc="<p id=inner>inside frame</p>" width="200" height="60"></iframe>
    <div style="height:80px;overflow:auto" id="sc"><div style="height:400px;background:linear-gradient(#fff,#369)"></div></div><button id="go">Go</button>`,
    `<link rel="stylesheet" href="${B.url}/x.css"><link rel="stylesheet" href="/main.css"><style id="js"></style><script>document.cookie='sid=1';
    for(const [n,m] of [['x-open','open'],['x-closed','closed']]) customElements.define(n,class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:m});r.innerHTML='<style>b{color:#093}</style><b id="in-'+m+'">shadow '+m+'</b> <button>s</button>';const s=new CSSStyleSheet();s.replaceSync('b{background:#fe9;padding:4px;display:inline-block}');r.adoptedStyleSheets=[s];}});
    const d=new CSSStyleSheet();d.replaceSync('h1{color:red}.js{text-decoration:underline}');document.adoptedStyleSheets=[d];
    addEventListener('load',()=>{document.getElementById('js').sheet.insertRule('.js{background:#def;padding:10px}',0);const c=cv.getContext('2d');c.fillStyle='#36a';c.fillRect(5,5,100,30);
     const k=document.createElement('canvas');k.width=60;k.height=30;k.getContext('2d').fillRect(0,0,40,30);k.toBlob(b=>{i3.src=URL.createObjectURL(b)});i4.src='/generated.svg';})</script>`);
  await page.reload(); await page.waitForTimeout(400); await begin();
  const before = await page.screenshot();
  await page.click('#go'); await wait(400);
  const { rec, visits } = await end(), v = acts(visits)[0], tree = await X.tree(rec, v.state), res = await X.resources(rec);
  assert.deepEqual(res.filter(r => r.error).map(r => [r.error, new URL(r.url).pathname]), [['HTTP 404', '/gone.png']]);
  const nodes = flat(tree);
  for (const m of ['open', 'closed']) assert.ok(byId(tree, 'in-' + m), m + ' shadow root');
  assert.ok(byId(tree, 'inner'), 'same-origin frame');
  // the extension's own preview, at full size
  const p2 = await X.ctx.newPage(), asked = []; p2.on('request', r => { if (/^http/.test(r.url())) asked.push(r.url()); });
  await p2.setViewportSize(v.viewport); await p2.goto(X.sw.url().replace('background/worker.js', 'ui/report.html'));
  await p2.evaluate(async ([rec, id]) => { const { Preview } = await import('/ui/preview.js'), db = await import('/store/db.js'), v = await db.get('visits', [rec, id]), box = document.createElement('div'); document.body.replaceChildren(box); document.body.style.cssText = 'margin:0;padding:0;max-width:none;overflow:hidden'; box.style.cssText = 'position:fixed;left:0;top:0'; await new Preview(rec, box).show(v, v.viewport.width); }, [rec, v.id]);
  await p2.waitForTimeout(700);
  const after = await p2.screenshot();
  const same = await p2.evaluate(async ([a, b]) => { const px = async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; }; const A = await px(a), C = await px(b); let d = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - C[i]) + Math.abs(A[i + 1] - C[i + 1]) + Math.abs(A[i + 2] - C[i + 2]) > 30) d++; return 1 - d / (A.length / 4); }, [before.toString('base64'), after.toString('base64')]);
  fs.mkdirSync(path.join(ROOT, 'tests/.out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'tests/.out/before.png'), before); fs.writeFileSync(path.join(ROOT, 'tests/.out/after.png'), after);
  await p2.close();
  console.log('visual similarity', (same * 100).toFixed(2) + '%');
  assert.deepEqual(asked, []); assert.ok(same >= 0.995, 'similarity ' + same);
});

test('a file that changes later does not alter the earlier screen', async () => {
  let n = 0; routes['/v.svg'] = () => svg(n++ ? '#00f' : '#f00');
  await open('/ver', '<img id="i" src="/v.svg?1"><button id="go">Go</button>', '<script>addEventListener("load",()=>go.onclick=()=>i.src="/v.svg?2")</script>');
  await begin(); await page.click('#go'); await wait(500);
  const { rec, visits } = await end(), keys = [];
  for (const v of [acts(visits)[0], visits.at(-1)]) keys.push(byId(await X.tree(rec, v.state), 'i').attrs.src);
  assert.notEqual(keys[0], keys[1]);
});

test('delay added to a click on a heavy page', async () => {
  await open('/heavy', '<button id="go" style="position:fixed;top:0;left:0;z-index:9">Go</button><div id="r"></div>', `<script>customElements.define('x-c',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<style>i{color:#333}</style>'+'<div class="a b"><i>cell</i><span title="x">text</span></div>'.repeat(5)}});
    addEventListener('load',()=>{let s='';for(let i=0;i<1500;i++)s+='<div class="row r'+i+'" style="padding:2px" data-i="'+i+'"><svg width="12" height="12"><path d="M0 0h12v12z"/></svg><span class="c">Row '+i+'</span><a href="/x'+i+'">link</a><input value="'+i+'"></div>';for(let i=0;i<400;i++)s+='<x-c></x-c>';r.innerHTML=s;window.d=[];addEventListener('pointerdown',e=>d.push(performance.now()-e.timeStamp))})   /* bubbling: after the extension's capture listener, whichever was added first */</script>`);
  const measure = async () => { for (let i = 0; i < 30; i++) { await page.mouse.click(15, 15); await wait(150); } return page.evaluate(() => { const l = d.splice(0).sort((a, b) => a - b); return { median: l[15], p95: l[28], max: l[29] }; }); };
  const base = await measure(); await begin(); const rec = await measure();
  const { visits } = await end(), v = acts(visits);
  console.log('in-page ms', v.map(x => Math.round(x.probe.ms.serialize) + '/' + Math.round(x.probe.ms.total)).join(' '));
  console.log('elements', v[0].probe.nodes, 'shadow roots', v[0].probe.stats.shadowRoots, 'raw KB', v[0].probe.raw >> 10, 'gz KB', v[0].probe.gz >> 10, '\nwithout', base, '\nwith', rec);
  assert.equal(v.length, 30);
  assert.ok(rec.p95 <= 50, 'p95'); assert.ok(rec.max <= 150, 'max');
});

test('the popup and the feasibility report open without errors; the report holds no content', async () => {
  const id = await X.sw.evaluate(() => chrome.runtime.id), p = await X.ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto('chrome-extension://' + id + '/ui/popup.html'); await p.waitForTimeout(500);
  assert.equal(await p.locator('#state').textContent(), 'Recording ready'); await p.click('#new'); await p.waitForTimeout(300);
  assert.equal(await p.locator('#state').textContent(), 'This page can’t be recorded');
  await p.goto('chrome-extension://' + id + '/ui/report.html'); await p.waitForFunction(() => document.getElementById('out').textContent.length > 20);
  const r = JSON.parse(await p.locator('#out').textContent());
  assert.ok(r.visits.action > 0); assert.deepEqual(r.errors, []); assert.deepEqual(errors, []); assert.doesNotMatch(JSON.stringify(r), /Row \d|Fixture/);
  console.log(JSON.stringify(r)); await p.close();
});
