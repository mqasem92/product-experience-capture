/**
 * Action detection (content script, every frame). Takes a snapshot before the page reacts to an action, and confirms it
 * as a visit once the action turns out to be meaningful. Active only in the tab being recorded.
 *
 * Messages to the service worker:
 *   { t: 'snap', id, … }                 a provisional snapshot, saved at once
 *   { t: 'confirm', id, kind, action }   it belongs to the journey
 *   { t: 'aside', id, reason }           not meaningful: kept apart until export
 */
(() => {
  const PXC = (globalThis.PXC ??= {});
  if (PXC.recorder) return;
  const S = PXC.serializer, MAC = /^Mac/.test(navigator.platform);
  let top; try { top = window.top.PXC && window.top.PXC.serializer ? window.top : null; } catch { top = null; }   // same-origin frames share the top page's snapshot
  const serializer = () => (top && top !== window && top.PXC.serializer) || S;
  // Firefox keeps the content scripts of each frame apart: a same-origin frame cannot reach the top page's PXC. There the top
  // page's recorder listens in the frame itself, so that its screens show the whole page, with the same element ids, as above.
  // The two agree through a synchronous event whose name the page cannot know (the extension's address differs per profile).
  const SIGNAL = 'pxc-' + chrome.runtime.getURL('').split('/')[2];
  let sameTop = false; try { sameTop = window !== window.top && !top && !!window.top.document; } catch { /* another site */ }
  // Firefox: a content script's global is not the window. Wherever a same-origin frame cannot reach the top page's PXC (Firefox,
  // possibly Safari), the frame asks the top page to adopt it, and the top page then also adopts frames on each start
  let adopting = globalThis !== window;
  let delegated = false;                     // this frame's events are handled by the top page's recorder
  const frames = new Set(), seenDocs = new WeakSet();     // top page: the same-origin frames it listens in
  // Encoding and sending a snapshot waits until the page has had the event; order is kept, and a page that leaves sends at once.
  // The worker may have been stopped: sending wakes it up, and a message it did not answer is sent once more (saving twice is harmless).
  async function post(m, again = true) {
    let r; try { r = await chrome.runtime.sendMessage(m); } catch { if (!chrome.runtime?.id) { stop(); return null; } if (!again) return null; await new Promise(f => setTimeout(f, 250)); return post(m, false); }
    if (r && r.recording === false) stop();
    return r;
  }
  const outbox = [];
  function send(m) { return new Promise(r => { outbox.push([m, r]); if (outbox.length === 1) setTimeout(flushOutbox, 0); }); }
  function flushOutbox() { for (const [m, r] of outbox.splice(0)) { if (m.t === 'snap') { const t = performance.now(), { shot, ...rest } = m; shot.text = rest.tree = JSON.stringify(shot.tree); shot.tree = null; rest.ms.encode = performance.now() - t; r(post(rest)); } else r(post(m)); } }

  const run = crypto.randomUUID().slice(0, 8);
  let count = 0, seq = 0, active = false, held = false, pending = null, keyed = null, lastConfirmed = null, roots = [document], sentSheets = new Set(), sentRefs = new Set();

  // which files the page itself loaded (address key → HTTP status; 0 = not told): tells a capture gap from a file nobody used
  let loaded = [];
  const note = e => { const u = e.name.split('#')[0]; if (/^https?:/.test(u)) loaded.push([S.hash(u), e.responseStatus ?? 0]); };
  try { new PerformanceObserver(l => l.getEntries().forEach(note)).observe({ type: 'resource', buffered: true }); } catch { /* measurement only */ }
  // top page: listen in every same-origin frame not handled yet, and tell its recorder to stand down
  function adopt(doc) {
    for (const f of doc.querySelectorAll('iframe,frame')) {
      let d = null; try { d = f.contentDocument; } catch { /* another site */ }
      const w = d && d.defaultView; if (!w) continue;
      if (!seenDocs.has(d)) {
        seenDocs.add(d); frames.add(w); if (active) listen(w, true);
        try { new w.PerformanceObserver(l => l.getEntries().forEach(note)).observe({ type: 'resource', buffered: true }); } catch { /* measurement only */ }
      }
      try { w.dispatchEvent(new CustomEvent(SIGNAL)); } catch { /* gone */ }      // also when its scripts came after ours
      adopt(d);
    }
  }

  // ---- field values: what changed since the previous snapshot ----
  const fields = new Map(), dirty = new Map();
  const valueOf = el => S.isSecret(el) ? null : el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.localName === 'select' ? [...el.selectedOptions].map(o => o.text.trim()).join(', ') : el.isContentEditable && !('value' in el) ? el.innerText.slice(0, 500) : el.value;
  const isField = el => el && el.nodeType === 1 && (/^(input|textarea|select)$/.test(el.localName) || el.isContentEditable);
  function noteField(el) { if (isField(el) && !fields.has(el)) fields.set(el, valueOf(el)); }
  function noteChange(el) {
    if (!isField(el)) return;
    const before = fields.has(el) ? fields.get(el) : undefined, after = valueOf(el);
    const secret = S.isSecret(el);
    if (secret || before !== after) dirty.set(el, { field: String(serializer().idOf(el)), kind: el.localName === 'input' ? el.type : el.localName, label: nameOf(el), ...(secret ? { redacted: true } : { before: before ?? null, after }) });
    else dirty.delete(el);
  }
  function flush() { const out = [...dirty.values()]; for (const el of dirty.keys()) fields.set(el, valueOf(el)); dirty.clear(); return out; }

  // ---- describing a target ----
  const up = n => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
  const clean = (s, n = 80) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  // a label's own words, without the content of the control inside it
  const words = n => n.nodeType === 3 ? n.data : /^(select|textarea|script|style)$/.test(n.localName) ? ' ' : [...n.childNodes].map(words).join('');
  function nameOf(el) {
    const by = el.getAttribute('aria-labelledby');
    const ref = by && by.split(/\s+/).map(i => el.getRootNode().getElementById?.(i)?.textContent).filter(Boolean).join(' ');
    const label = el.labels && el.labels[0] && words(el.labels[0]);
    return clean(el.getAttribute('aria-label') || ref || label || el.getAttribute('placeholder') || el.getAttribute('title') || (isField(el) ? el.name : el.innerText || el.textContent) || el.getAttribute('alt'));
  }
  const ROLES = /^(button|link|tab|menuitem|menuitemcheckbox|menuitemradio|option|treeitem|checkbox|radio|switch|combobox|searchbox|textbox|spinbutton|slider|gridcell|columnheader|row)$/;
  const isControl = el => /^(a|button|input|select|textarea|summary|option|label)$/.test(el.localName) && (el.localName !== 'a' || el.hasAttribute('href') || el.hasAttribute('role')) || ROLES.test(el.getAttribute('role') || '') || el.isContentEditable || (el.hasAttribute('tabindex') && el.tabIndex >= 0 && !/^(body|html|main|div|section)$/.test(el.localName)) || el.hasAttribute('onclick');
  function controlOf(el) {
    for (let e = el, n = 0; e && n < 12; e = up(e), n++) if (isControl(e)) return e;
    // the outermost element of a run that shows the hand cursor
    let best = null;
    for (let e = el, n = 0; e && n < 12 && getComputedStyle(e).cursor === 'pointer'; e = up(e), n++) best = e;
    return best;
  }
  function selectorOf(el) {
    const out = [];
    for (let e = el, n = 0; e && n < 5; e = up(e), n++) {
      let s = e.localName; const test = e.getAttribute('data-testid') || e.getAttribute('data-test-id');
      if (test) s += '[data-testid="' + test + '"]'; else if (e.id && !/\d{3,}|[:.]/.test(e.id)) s += '#' + e.id; else if (e.getAttribute('role')) s += '[role=' + e.getAttribute('role') + ']';
      out.unshift(s); if (/[#\[]data|#/.test(s)) break;
    }
    return out.join(' > ');
  }
  function describe(el) {
    const c = controlOf(el), id = x => String(serializer().idOf(x));
    const box = x => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
    // a control drawn by another element (a transparent checkbox under a styled box): what the user sees
    let seen = c || el; for (let n = 0; n < 3 && seen && getComputedStyle(seen).opacity < 0.05; n++) seen = up(seen);
    return { id: id(el), control: c ? id(c) : null, ...(seen && seen !== (c || el) ? { shown: id(seen) } : {}), tag: el.localName, role: (c || el).getAttribute('role') || (c || el).localName, name: nameOf(c || el), selector: selectorOf(c || el), rect: box(c || el), in_frame: window !== window.top || el.ownerDocument !== document || undefined };
  }
  function targetOf(e) {
    let el = e.composedPath()[0]; if (!el || el.nodeType !== 1) el = e.target; if (!el || el.nodeType !== 1) return null;
    // inside closed shadow roots the event stops at the host
    for (let r; e.clientX !== undefined && (r = S.shadowOf(el)) && !el.shadowRoot;) { const d = r.elementFromPoint(e.clientX, e.clientY); if (!d || d === el) break; el = d; }
    return el;
  }

  // ---- snapshots ----
  function take(why) {
    settleNews();
    const shot = serializer().snapshot();
    roots = shot.roots; watch();
    seq++; const id = run + '-' + ++count, t1 = performance.now();
    const sheets = shot.sheets.filter(s => !sentSheets.has(s.key)), refs = shot.refs.filter(r => !sentRefs.has(r.key));
    for (const s of sheets) sentSheets.add(s.key); for (const r of refs) sentRefs.add(r.key);
    const w = window.top === window ? window : (top || window);
    send({ t: 'snap', id, at: Date.now(), why, url: S.redactUrl(w.location.href), title: w.document.title, viewport: { width: w.innerWidth, height: w.innerHeight, dpr: w.devicePixelRatio },
      shot, sheets, refs, inline: shot.inline, limits: shot.limits, loaded: loaded.splice(0), changes: flush(), nodes: shot.nodes, stats: shot.stats, ms: { serialize: shot.ms, total: shot.ms + performance.now() - t1 } });
    return { id, at: performance.now(), shot };
  }
  // where a press landed, in the page's own pixels; a frame's own pixels would not be the screen's
  const spot = (p, el = p && p.el) => p && p.x !== undefined && window === window.top && !(el && el.ownerDocument !== document) ? { at: [Math.round(p.x), Math.round(p.y)] } : {};
  let actions = 0;
  function confirm(snap, kind, action) { if (!snap || snap.done) return; snap.done = true; if (kind === 'action') { actions++; lastConfirmed = { el: action && action.el, at: performance.now() }; newsLeft = 3; } if (action) delete action.el; send({ t: 'confirm', id: snap.id, kind, action }); }
  // ---- messages that disappear: an alert, status or toast that shows up after an action is captured, and belongs to the
  // journey if it is gone before the next screen is (if it is still there, that screen shows it) ----
  const LIVE = '[role=alert],[role=status],[aria-live=assertive],[aria-live=polite],[class*="toast" i],[class*="snackbar" i]', WAITING = /^(loading|please wait|saving|processing|searching|updating)\b/i;
  let news = null, newsDue = 0, newsLeft = 0, watched = [];
  const showing = el => el.isConnected && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false && el.getBoundingClientRect().height > 4;
  const said = el => clean(el.innerText, 200);
  const observer = new MutationObserver(list => {
    if (!active || held || newsDue || !newsLeft || !lastConfirmed || performance.now() - lastConfirmed.at > 15000) return;
    for (const m of list) {
      const at = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      let el = at && at.closest(LIVE);
      if (!el) for (const n of m.addedNodes) if (n.nodeType === 1 && (el = n.matches(LIVE) ? n : n.querySelector(LIVE))) break;
      if (!el || S.excluded.has(el)) continue;
      newsDue = setTimeout(() => {
        newsDue = 0; const text = el.isConnected ? said(el) : '';
        if (!active || held || !showing(el) || text.length < 3 || WAITING.test(text) || (news && news.el === el && news.text === text)) return;
        newsLeft--; const snap = take('outcome'); news = { el, text, snap };
      }, 350);
      return;
    }
  });
  function watch() { if (roots.length === watched.length && roots.every((r, i) => r === watched[i])) return; watched = [...roots]; observer.disconnect(); for (const r of roots) try { observer.observe(r, { subtree: true, childList: true, characterData: true }); } catch { /* a root that is gone */ } }
  function settleNews() {
    if (!news) return; const n = news; news = null;
    if (showing(n.el) && said(n.el) === n.text) { n.snap.done = true; send({ t: 'aside', id: n.snap.id, reason: 'the message is still shown' }); } else confirm(n.snap, 'outcome');
  }
  // an unclear action: meaningful if the screen visibly changed within a second
  function judge(snap, action, reason) {
    const url = location.href;
    setTimeout(() => {
      if (!active || snap.done) return;
      const changed = location.href !== url || JSON.stringify(serializer().snapshot().tree) !== snap.shot.text;
      if (changed) confirm(snap, 'action', action); else { snap.done = true; send({ t: 'aside', id: snap.id, reason }); }
    }, 900);
  }

  // ---- events (window, capture phase: before the page's own handlers) ----
  const on = {
    pointerdown(e) {
      if (!e.isTrusted || e.button !== 0 || !e.isPrimary || MAC && e.ctrlKey) return;   // on a Mac, Control+click is the right click
      const el = targetOf(e); if (!el) return;
      noteField(el); pending = take('pointerdown'); pending.el = el; pending.desc = describe(el); pending.x = e.clientX; pending.y = e.clientY;
    },
    pointerup(e) {
      if (!e.isTrusted || !pending || pending.done || pending.up) return;
      pending.up = true;
      // no click follows a drag, nor a press whose target the page replaced or removed
      const p = pending, drag = Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10;
      setTimeout(() => { if (!p.done) judge(p, drag ? { type: 'drag', target: p.desc, to: [e.clientX, e.clientY], el: p.el } : { type: 'click', target: p.desc, ...spot(p), el: p.el }, drag ? 'drag without effect' : 'press without effect'); }, 60);
    },
    click(e) {
      if (!e.isTrusted) return;
      const el = targetOf(e); if (!el) return;
      let snap = pending, desc;
      if (snap && snap.done && performance.now() - snap.at < 1500 && e.detail !== 0) return;       // a label's second click on its own control
      if (e.detail === 0 && keyed && !keyed.done && performance.now() - keyed.at < 1500) { snap = keyed; desc = describe(el); }   // Enter or Space on a control
      if (!snap || snap.done) { if (e.detail === 0 && keyed && keyed.done) return; snap = take('click'); if (e.detail) { snap.x = e.clientX; snap.y = e.clientY; } }
      desc = snap.desc || desc || describe(el);
      const action = { type: snap === keyed ? 'key' : 'click', ...(snap === keyed ? { key: keyed.key } : spot(snap, el)), target: desc, el };
      if (desc.control) confirm(snap, 'action', action); else judge(snap, action, 'click on an empty area');
    },
    keydown(e) {
      if (!e.isTrusted || e.repeat || e.isComposing) return;
      const el = targetOf(e) || document.activeElement; if (!el || el.nodeType !== 1) return;
      const combo = (e.ctrlKey || e.metaKey) && e.key.length === 1 && !/^[acvxz]$/i.test(e.key);
      const arrow = /^Arrow/.test(e.key) && (el.localName === 'select' || el.type === 'radio' || /^(tab|option|menuitem|combobox)$/.test(el.getAttribute('role') || ''));
      if (!combo && !arrow && !/^(Enter|Escape| )$/.test(e.key)) return;
      if (e.key === ' ' && isField(el) && !/^(checkbox|radio|button|submit)$/.test(el.type)) return;
      if (e.key === 'Enter' && (el.localName === 'textarea' || el.isContentEditable)) return;
      noteField(el);
      const committing = dirty.has(el);
      keyed = take('key'); keyed.key = combo ? (e.metaKey ? 'Meta+' : 'Ctrl+') + e.key.toUpperCase() : e.key; keyed.el = el; keyed.desc = describe(el);
      const snap = keyed, action = { type: 'key', key: keyed.key, target: keyed.desc, el };
      if (e.key === 'Enter' && isField(el) && committing) confirm(snap, 'action', action);       // commits the typed value
      else setTimeout(() => { if (!snap.done) judge(snap, action, 'key without effect'); }, 0);
    },
    // the page leaves while an action on a control is still unconfirmed: that action caused it
    pagehide() { const p = [pending, keyed].find(x => x && !x.done && x.desc && x.desc.control && performance.now() - x.at < 1500); if (p) confirm(p, 'action', { type: p === keyed ? 'key' : 'click', ...(p === keyed ? { key: p.key } : spot(p)), target: p.desc, el: p.el }); flushOutbox(); },
    focusin(e) { noteField(targetOf(e)); },
    beforeinput(e) {
      // a field reached without a click (Tab, script): its first edit opens the entry
      if (!e.isTrusted) return;
      const el = targetOf(e); if (!isField(el) || dirty.has(el)) return;
      noteField(el);
      if (lastConfirmed && lastConfirmed.el === el) return;
      const recent = pending && !pending.done && pending.el === el ? pending : null;
      const snap = recent || take('input'); confirm(snap, 'action', { type: 'enter', target: describe(el), el });
    },
    input(e) { noteChange(targetOf(e)); },
    change(e) {
      const el = targetOf(e); noteChange(el);
      // a native list shows no click: the snapshot from when it was opened belongs to this choice
      if (el && el.localName === 'select') { const snap = [pending, keyed].find(p => p && !p.done && p.el === el); if (snap) confirm(snap, 'action', { type: 'select', target: snap.desc, ...spot(snap), el }); }
    },
  };

  // ---- settling: initial, final and manual states ----
  async function settle({ quiet = 400, max = 8000 } = {}) {
    const t0 = performance.now(); let last = performance.now(); const beats = new Map();
    const mo = new MutationObserver(list => { for (const m of list) {
      if (S.excluded.has(m.target)) continue;
      const b = beats.get(m.target) || []; b.push(performance.now()); if (b.length > 6) b.shift(); beats.set(m.target, b);
      if (b.length >= 5) { const gaps = b.slice(1).map((x, i) => x - b[i]).filter(g => g > 30), avg = gaps.reduce((s, g) => s + g, 0) / (gaps.length || 1); if (gaps.length >= 4 && gaps.every(g => Math.abs(g - avg) < avg * 0.35)) continue; }   // a clock or poller
      last = performance.now(); } });
    for (const r of roots) { try { mo.observe(r, { subtree: true, childList: true, attributes: true, characterData: true }); } catch { /* a root that is gone */ } }
    const busy = () => {
      if (document.readyState === 'loading') return 'page loading';
      for (const r of roots) { const b = r.querySelector && r.querySelector('[aria-busy=true],[role=progressbar]:not([aria-valuenow="100"]),[class*="skeleton" i],[class*="spinner" i]'); if (b) { const q = b.getBoundingClientRect(); if (q.width > 4 && q.height > 4 && getComputedStyle(b).visibility === 'visible' && b.checkVisibility?.() !== false) return 'busy indicator'; } }
      if (document.fonts.status === 'loading') return 'fonts';
      for (const i of document.images) if (!i.complete && i.getBoundingClientRect().top < innerHeight && i.getBoundingClientRect().bottom > 0 && i.loading !== 'lazy') return 'images';
      for (const a of document.getAnimations()) { const t = a.effect && a.effect.getComputedTiming(); if (a.playState === 'running' && t && t.endTime !== Infinity && t.endTime < 5000) return 'animation'; }
      return null;
    };
    let why = null;
    while (performance.now() - t0 < max) { await new Promise(r => setTimeout(r, 100)); why = busy() || (performance.now() - last < quiet ? 'changes' : null); if (!why) break; }
    mo.disconnect();
    return { settled: !why, waiting_for: why || undefined, ms: Math.round(performance.now() - t0) };
  }

  function listen(w, yes) {
    for (const [k, f] of Object.entries(on)) {
      f.guard ??= e => { if (active && !held) try { f(e); } catch (err) { send({ t: 'error', where: k, message: String(err && err.message || err) }); } };
      try { if (yes) w.addEventListener(k, f.guard, { capture: true, passive: true }); else w.removeEventListener(k, f.guard, { capture: true }); } catch { /* a frame that is gone */ }
    }
  }
  function start(opt = {}) {
    if (active) return;
    reset();
    active = true;
    if (!delegated) listen(window, true);
    if (adopting && window === window.top) adopt(document);
    for (const w of frames) if (w.closed) frames.delete(w); else listen(w, true);
    if (opt.initial) initial();
  }
  function reset() { seq = 0; held = false; pending = keyed = lastConfirmed = news = null; sentSheets.clear(); sentRefs.clear(); dirty.clear(); fields.clear(); }   // a new recording gets every file again
  function initial() {
    if (window === window.top) settle().then(s => { if (!active || seq > 0) return; const snap = take('initial'); snap.done = true; send({ t: 'confirm', id: snap.id, kind: 'initial', settle: s }); });
  }
  function stop() { active = false; observer.disconnect(); watched = []; if (PXC.marker) PXC.marker.close(); listen(window, false); for (const w of frames) listen(w, false); }

  PXC.recorder = { start, stop, take, confirm, send, describe, get actions() { return actions; }, hold: on => { held = on; pending = keyed = null; } };   // for content/marker.js
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.to !== 'page') return;
    if (m.t === 'start') { PXC.rec = m.rec; start(m); reply(true); }
    else if (m.t === 'stop') { stop(); reply(true); }
    else if (m.t === 'state' && window === window.top) { if (!active) { reply(null); return; } (m.now ? Promise.resolve(undefined) : settle()).then(s => { const snap = take(m.kind); snap.done = true; send({ t: 'confirm', id: snap.id, kind: m.kind, settle: s }).then(() => reply({ done: true })); }); return true; }
  });
  if (window === window.top) window.addEventListener(SIGNAL, e => { e.stopImmediatePropagation(); adopting = true; adopt(document); }, true);
  if (sameTop) {
    window.addEventListener(SIGNAL, e => { e.stopImmediatePropagation(); if (!delegated) { delegated = true; listen(window, false); } }, true);
    try { window.top.dispatchEvent(new CustomEvent(SIGNAL)); } catch { /* the top page has gone */ }
  }
  // listen at once, so no early action is missed; stop if this tab is not being recorded
  start();
  send({ t: 'hello' }).then(r => { if (r && r.rec) PXC.rec = r.rec; if (!r || !r.recording) stop(); else if (r.initial) initial(); });
})();
