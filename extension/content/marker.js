/**
 * Marking what matters (content script, added to the top page when the user asks). Clicking an element marks it, with an
 * optional note. Marks are not actions: while marking, the page receives no pointer or key events and action detection is off.
 * The screen is captured before anything is drawn, and everything drawn here is left out of every capture.
 *
 * Opened again on the same screen, it shows the marks made there: a click on a number (or on a marked element) edits or deletes it.
 * Which marks those are is remembered in the page; the stored ones decide what still exists.
 *
 *   PXC.marker.open() · PXC.marker.close()
 */
(() => {
  const PXC = globalThis.PXC;
  if (!PXC || !PXC.recorder || PXC.marker) return;
  const R = PXC.recorder, S = PXC.serializer;
  const up = n => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
  let ui = null, dark = false;   // { host, root, snap, into, marks, at (element under the pointer), widened, note (mark being annotated) }
  let memory = [];               // every mark made in this page: { mark, el, visit, rec, url, actions, exact, loose, pos }

  const CSS = `:host{all:initial!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:hidden!important;z-index:2147483647!important;cursor:crosshair;display:block!important;pointer-events:auto!important}
    *{box-sizing:border-box;font:14px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}[hidden]{display:none!important}.ui{--s:#fff;--r:#f3f6f9;--i:#16202c;--f:#576575;--l2:#c9d1d9;display:contents}.ui.dark{--s:#212428;--r:#2a2e33;--i:#eceff2;--f:#a4adb7;--l2:#4a5159}
    .box{position:fixed;border:2px solid #7f56e8;background:#7f56e814;border-radius:4px;pointer-events:none}.box.done{background:none}.box.done b{position:absolute;left:-10px;top:-10px;width:20px;height:20px;border-radius:50%;background:#7f56e8;color:#fff;text-align:center;font-weight:700;font-size:11.5px;line-height:20px;pointer-events:auto;cursor:pointer}.box.all{inset:3px;border-style:dashed}.box.all b{left:8px;top:8px}
    .bar,.note{position:fixed;background:var(--s);color:var(--i);border:1px solid var(--l2);border-radius:10px;box-shadow:0 6px 20px #16202c33;cursor:default}.bar{left:50%;bottom:24px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:6px 6px 6px 14px;white-space:nowrap}.bar strong{font-weight:600}.bar span{color:var(--f);font-size:13px}.bar span:empty{display:none}
    button{border:1px solid var(--l2);border-radius:6px;padding:5px 12px;background:none;color:inherit;font-weight:600;cursor:pointer}button:hover{background:var(--r)}button.del{color:#c62f3e;margin-right:auto}.dark button.del{color:#f0707c}button.go,button.go:hover{background:#6d45d4;border-color:#6d45d4;color:#fff}.note{width:288px;padding:12px}.note p{margin:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}textarea{width:100%;height:56px;border:1px solid var(--l2);border-radius:6px;padding:7px 9px;margin:8px 0;color:var(--i);background:var(--r);resize:none;outline-color:#7f56e8}.note div{display:flex;gap:8px;justify-content:flex-end}`;
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

  function under(x, y) {
    let el = document.elementsFromPoint(x, y).find(e => e !== ui.host);
    for (let r; el && (r = S.shadowOf(el));) { const d = r.elementFromPoint(x, y); if (!d || d === el || d === ui.host) break; el = d; }
    // the smallest thing worth naming: not a letter, an icon's path or an inline run
    while (el && up(el) && (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || el.getBoundingClientRect().width < 8)) el = up(el);
    return el && !/^(html|body)$/.test(el.localName) ? el : null;
  }
  const place = (box, el) => { const r = el.getBoundingClientRect(); Object.assign(box.style, { left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px', display: 'block' }); };
  function draw() {
    if (!ui) return;
    if (ui.at && ui.at.isConnected && !ui.note) place(ui.hover, ui.at); else ui.hover.style.display = 'none';
    ui.marks.forEach((m, i) => { m.badge.textContent = String(i + 1); });
    for (const m of ui.marks) if (m.el) { if (m.el.isConnected) place(m.box, m.el); else m.box.style.display = 'none'; }
    ui.count.textContent = ui.marks.length ? ui.marks.length + ' marked (click a number to edit)' : '';
  }
  function add(el) {
    const twin = ui.marks.find(m => m.el === (el || null)); if (twin) return annotate(twin);       // marked already: the note is edited instead
    const id = crypto.randomUUID().slice(0, 8), vp = innerWidth * innerHeight, d = el && R.describe(el);
    const r = el && el.getBoundingClientRect();
    if (d) { d.id = String(S.idOf(el)); d.control = undefined; d.rect = [r.left, r.top, r.width, r.height].map(Math.round); d.name = (el.getAttribute('aria-label') || el.innerText || el.textContent || d.name || '').replace(/\s+/g, ' ').trim().slice(0, 80); }
    const mark = { id, scope: !el ? 'screen' : ui.widened || r.width * r.height > 0.08 * vp ? 'region' : 'element', ...(d ? { target: d } : {}), note: '', at: Date.now() };
    // exactly the screen that was marked before: the marks stay together
    if (!ui.into && !ui.snap.done) R.confirm(ui.snap, 'moment');
    const m = outlined({ mark, el: el || null, visit: ui.into || ui.snap.id, fresh: true });
    R.send({ t: 'mark', visit: m.visit, mark }); ui.marks.push(m); annotate(m); draw();
  }
  function outlined(m) { m.box = make('div', 'box done' + (m.el ? '' : ' all')); m.badge = make('b'); m.badge.title = 'Edit'; m.box.append(m.badge); ui.wrap.prepend(m.box); return m; }

  // ---- the marks of this screen, when marking is opened again ----
  function stateOf(snap) {
    const t = (snap.shot.text || JSON.stringify(snap.shot.tree)).replace(/"data-pxc-scroll":"[^"]*",?/g, ''), ID = /"data-capture-id":"(\d+)"/g;
    return { exact: S.hash(location.href + t), loose: S.hash(location.href + t.replace(ID, '')), ids: [...t.matchAll(ID)].map(m => m[1]) };
  }
  const elementOf = (snap, id) => { for (const r of id ? snap.shot.roots : []) for (const e of r.querySelectorAll('*')) if (String(S.idOf(e)) === id) return e; return null; };
  async function restore(u) {
    await new Promise(r => setTimeout(r, 0)); if (ui !== u) return;
    u.state = stateOf(u.snap); memory = memory.filter(m => m.rec === PXC.rec);
    // the same screen: it shows the same, or nothing was done since and what was marked is still there
    let found = memory.filter(m => m.loose === u.state.loose || m.actions === R.actions && m.url === location.href && (!m.el || m.el.isConnected && m.el.checkVisibility?.() !== false));
    if (!found.length) return;
    const there = await R.send({ t: 'marks', ids: found.map(m => m.mark.id) }); if (ui !== u) return;
    if (Array.isArray(there)) { const by = new Map(there.map(x => [x.id, x])); memory = memory.filter(m => !found.includes(m) || by.has(m.mark.id)); found = found.filter(m => by.has(m.mark.id)); for (const m of found) m.mark.note = by.get(m.mark.id).note || ''; }
    u.into = found.find(m => m.exact === u.state.exact)?.visit || null;
    const shown = [];
    for (const m of found.sort((a, b) => a.mark.at - b.mark.at)) {
      if (m.mark.target && !m.el.isConnected) m.el = elementOf(u.snap, u.state.ids[m.pos]) || m.el;    // the page drew it anew
      if (m.mark.target && !m.el.isConnected || [...shown, ...u.marks].some(x => x.el === m.el)) continue;
      shown.push(outlined(m));
    }
    u.marks.unshift(...shown); draw();
  }
  function remember(u) {
    const fresh = u.marks.filter(m => m.fresh); if (fresh.length) u.state ||= stateOf(u.snap);
    for (const m of u.marks) { m.actions = R.actions; m.url = location.href; }
    for (const m of fresh) { Object.assign(m, { fresh: false, rec: PXC.rec, exact: u.state.exact, loose: u.state.loose, pos: m.mark.target ? u.state.ids.indexOf(m.mark.target.id) : -1 }); memory.push(m); }
  }
  function annotate(m) {
    ui.note = m; const n = ui.noteBox; n.hidden = false; n.querySelector('p').textContent = m.el ? m.mark.target.name || 'Marked' : 'The whole screen'; ui.text.value = m.mark.note || '';
    const old = !m.fresh || m.known; m.known = true; ui.del.hidden = !old; ui.skip.textContent = old ? 'Cancel' : 'No note';
    const r = m.el ? m.el.getBoundingClientRect() : { left: innerWidth / 2 - 160, bottom: innerHeight / 2 - 70 };
    n.style.left = Math.max(8, Math.min(innerWidth - 296, r.left)) + 'px'; n.style.top = Math.max(8, Math.min(innerHeight - 220, r.bottom + 8)) + 'px';
    ui.text.focus({ preventScroll: true }); draw();
  }
  function noted(keep) {
    const m = ui.note; if (!m) return; ui.note = null; ui.noteBox.hidden = true;
    const text = ui.text.value.trim(); if (keep && text !== (m.mark.note || '')) { m.mark.note = text; R.send({ t: 'mark', visit: m.visit, mark: m.mark }); }
    draw();
  }
  function remove(m) { if (!m) return; if (ui.note === m) { ui.note = null; ui.noteBox.hidden = true; } ui.marks = ui.marks.filter(x => x !== m); memory = memory.filter(x => x !== m); m.box.remove(); R.send({ t: 'unmark', id: m.mark.id, visit: m.visit }); draw(); }
  const undo = () => remove(ui.marks.findLast(m => m.fresh));
  const press = b => ({ done: close, screen: () => add(null), save: () => noted(true), skip: () => noted(false), del: () => remove(ui.note) })[b.dataset.do]();

  // every event is handled here, before the page: events outside our own controls have no effect, those inside reach no one else
  const TYPES = ['pointerdown', 'pointerup', 'pointermove', 'pointerover', 'pointerout', 'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseout', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'dragstart', 'wheel', 'keydown', 'keypress', 'keyup', 'focusin', 'focusout', 'focus', 'blur', 'beforeinput', 'input', 'change'];
  function handle(e) {
    if (!ui || !e.isTrusted) return;
    e.stopImmediatePropagation();
    const own = e.clientX !== undefined && /pointer|mouse|click|wheel/.test(e.type) ? ui.root.elementFromPoint(e.clientX, e.clientY) : null, panel = own && own.closest('.bar,.note'), badge = own && own.closest('b');
    if (e.type === 'pointermove') { if (!ui.note) { const el = under(e.clientX, e.clientY); if (!panel && !badge && el !== ui.base) { ui.base = ui.at = el; ui.widened = false; } else if (panel || badge) ui.at = ui.base = null; draw(); } return; }
    if (e.type === 'wheel') { if (!panel) { e.preventDefault(); scroll(e); } return; }
    if (e.type === 'keydown') {
      const b = ui.root.activeElement; if (b && b.localName === 'button' && /^(Enter| )$/.test(e.key)) { e.preventDefault(); press(b); return; }
      if (ui.note) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); noted(true); } else if (e.key === 'Escape') { e.preventDefault(); noted(false); } return; }
      e.preventDefault();
      if (e.key === 'Escape') close(); else if (e.key === 'ArrowUp') widen(1); else if (e.key === 'ArrowDown') widen(-1); else if (/^s$/i.test(e.key)) add(null); else if (/^(Backspace|z)$/i.test(e.key)) undo();
      return;
    }
    if (e.type === 'click' && panel) { const b = own.closest('button'); if (b && e.detail) press(b); return; }
    if (e.type === 'click' && !e.detail) { e.preventDefault(); return; }          // made by a key: handled there
    if (e.type === 'click' && badge && !e.button) { e.preventDefault(); const m = ui.marks.find(x => x.badge === badge); if (ui.note) noted(true); if (m) annotate(m); return; }
    if (panel) return;                                             // selecting and typing in the note
    if (/^(key|focus|blur|beforeinput|input|change)/.test(e.type)) return;
    if (e.cancelable) e.preventDefault();
    if (e.type === 'click' && !e.button) { if (ui.note) noted(true); else if (ui.at) add(ui.at); }
  }
  function widen(by) {
    if (!ui.base) return; const path = []; for (let x = ui.base, area = -1; x && !/^(html|body)$/.test(x.localName); x = up(x)) { const r = x.getBoundingClientRect(); if (r.width * r.height > area * 1.02) { path.push(x); area = r.width * r.height; } }
    const i = Math.max(0, Math.min(path.length - 1, path.indexOf(ui.at) + by)); ui.at = path[i]; ui.widened = i > 0; draw();
  }
  function scroll(e) {
    const dx = e.deltaX * (e.deltaMode ? 30 : 1), dy = e.deltaY * (e.deltaMode ? 30 : 1);
    for (let x = under(e.clientX, e.clientY); x; x = up(x)) { const s = getComputedStyle(x); if (dy && x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(s.overflowY) || dx && x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(s.overflowX)) { const t = x.scrollTop, l = x.scrollLeft; x.scrollBy({ left: dx, top: dy, behavior: 'instant' }); if (x.scrollTop !== t || x.scrollLeft !== l) return draw(); } }
    window.scrollBy({ left: dx, top: dy, behavior: 'instant' }); draw();
  }

  function open() {
    if (ui) return;
    const snap = R.take('mark'); R.hold(true); PXC.toolbar?.marking(true);   // the screen first: drawing may close a menu
    const host = document.createElement('div'), root = host.attachShadow({ mode: 'closed' }); S.excluded.add(host);
    const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet]; const wrap = make('div', 'ui' + (dark ? ' dark' : ''));
    const hover = make('div', 'box'), bar = make('div', 'bar'), noteBox = make('div', 'note'), text = make('textarea'), count = make('span');
    const button = (label, act, cls) => { const b = make('button', cls, label); b.dataset.do = act; return b; };
    bar.append(make('strong', '', 'Click what matters'), make('span', '', '↑ ↓ wider or narrower'), count, button('Whole screen', 'screen'), button('Done', 'done', 'go'));
    text.placeholder = 'Why it matters (optional)'; const row = make('div'); const del = button('Delete', 'del', 'del'), skip = button('No note', 'skip'); row.append(del, skip, button('Save', 'save', 'go')); noteBox.append(make('p'), text, row); noteBox.hidden = true;
    wrap.append(hover, bar, noteBox); root.append(wrap);
    ui = { host, root, wrap, snap, into: null, marks: [], del, skip, at: null, base: null, hover, count, noteBox, text, note: null };
    for (const t of TYPES) window.addEventListener(t, handle, { capture: true, passive: false });
    window.addEventListener('scroll', draw, true);
    host.setAttribute('popover', 'manual');
    (document.querySelector('dialog:modal') || document.documentElement).append(host);   // an open dialog makes everything outside it unreachable
    try { host.showPopover(); } catch { /* the highest z-index then */ }
    try { window.focus(); } catch { /* keys need a click first */ }
    draw(); restore(ui);
  }
  function close() {
    if (!ui) return; if (ui.note) noted(true);
    const u = ui; remember(u); ui = null; for (const m of u.marks) m.box.remove();
    for (const t of TYPES) window.removeEventListener(t, handle, { capture: true });
    window.removeEventListener('scroll', draw, true);
    u.host.remove(); R.hold(false); PXC.toolbar?.marking(false);
    if (!u.snap.done) { u.snap.done = true; R.send({ t: 'aside', id: u.snap.id, reason: 'nothing marked' }); }
  }
  const look = t => { dark = t === 'dark' || t !== 'light' && matchMedia('(prefers-color-scheme:dark)').matches; };
  look(); chrome.storage.local.get('settings').then(x => look(x.settings && x.settings.theme), () => {}); chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c.settings) look(c.settings.newValue.theme); });
  PXC.marker = { open, close };
  chrome.runtime.onMessage.addListener((m, _s, reply) => { if (m.to === 'page' && m.t === 'mark') { open(); reply(true); } });
})();
