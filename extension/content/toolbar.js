/**
 * The floating recording toolbar (content script, top page only). It is drawn above the page without being part of it:
 *
 *   - its element is excluded from every capture (PXC.serializer.excluded), and takes no room in the page's layout
 *   - every event on it ends here, before the page and before the recorder: this script loads before the recorder, so its
 *     listeners come first. It never takes the keyboard focus, so menus and dialogs of the page stay as they are
 *   - Capture and Mark focus save the screen at once, here in the page
 *
 * The service worker sends what to show ({ to: 'page', t: 'bar', bar }); the user's choices are in chrome.storage.local:
 *   settings.toolbar, settings.theme; toolbar { x, y (shares of the free room), mini, hidden }
 */
(() => {
  const PXC = (globalThis.PXC ??= {});
  if (PXC.toolbar || window !== window.top) return;
  const ICONS = {
    capture: 'M4 8h3l1.6-2.5h6.8L17 8h3v11H4zM12 9.6a3.4 3.4 0 1 0 0 6.800a3.400 3.400 0 1 0 0-6.800', focus: 'M4 9V5.500A1.500 1.500 0 0 1 5.500 4H9M15 4h3.500A1.500 1.500 0 0 1 20 5.500V9M20 15v3.500a1.500 1.500 0 0 1-1.500 1.500H15M9 20H5.500A1.500 1.500 0 0 1 4 18.500V15M12 9.400a2.600 2.600 0 1 0 0 5.200a2.600 2.600 0 1 0 0-5.200',
    pause: 'M9 6v12M15 6v12', resume: 'M8 5.500v13l10.500-6.500z', stop: 'M9.500 7h5a2.500 2.500 0 0 1 2.500 2.500v5a2.500 2.500 0 0 1-2.500 2.500h-5a2.500 2.500 0 0 1-2.500-2.500v-5a2.500 2.500 0 0 1 2.500-2.500z', minimize: 'M6 12h12', hide: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
  };
  const CSS = `:host{all:initial!important;position:fixed!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important;right:auto!important;bottom:auto!important;width:max-content!important;height:max-content!important;max-width:none!important;max-height:none!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important;color-scheme:normal!important}
    :host([hidden]){display:none!important}*{box-sizing:border-box}
    .b{--s:#fff;--r:#f3f6f9;--i:#16202c;--f:#576575;--l:#e1e6eb;--l2:#c9d1d9;--rec:#d23a49;--mark:#6d45d4;--ok:#1b6e48;--okb:#e4f4eb;font:600 14px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;display:flex;align-items:center;gap:2px;background:var(--s);color:var(--i);border:1px solid var(--l2);border-radius:10px;padding:4px;box-shadow:0 6px 20px #16202c24;user-select:none;touch-action:none;cursor:grab;white-space:nowrap}
    .b.dark{--s:#212428;--r:#2a2e33;--i:#eceff2;--f:#a4adb7;--l:#353a40;--l2:#4a5159;--rec:#f0707c;--mark:#b39df3;--ok:#78cfa0;--okb:#1f3a2d;box-shadow:0 8px 24px #0008}.b.drag{cursor:grabbing}.b.mini{opacity:.88}.b.mini:hover{opacity:1}
    .t{display:flex;align-items:center;gap:9px;min-height:32px;padding:0 8px 0 10px;font-variant-numeric:tabular-nums}.dot{width:9px;height:9px;border-radius:50%;background:var(--rec);animation:br 2s ease-in-out infinite}@keyframes br{50%{opacity:.4}}.pz{width:9px;height:11px;border:solid var(--f);border-width:0 3px}.n{min-width:26px;border-radius:5px;background:var(--r);border:1px solid var(--l);font-size:12px;line-height:20px;text-align:center;padding:0 5px;transition:background .25s,color .25s,border-color .25s}.snap .n{background:var(--okb);border-color:var(--ok);color:var(--ok)}
    button{all:unset;box-sizing:border-box;cursor:pointer;position:relative}.ic{width:32px;height:32px;border-radius:6px;display:grid;place-items:center}.ic:hover,.w:hover{background:var(--r)}button.off{opacity:.35;pointer-events:none}.focus{color:var(--mark)}.stop{color:var(--rec)}.stop path{fill:currentColor}svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}.sep{width:1px;height:18px;background:var(--l);margin:0 4px}
    .ic:hover::after{content:attr(data-tip);position:absolute;bottom:42px;left:50%;transform:translateX(-50%);background:#2b2f34;color:#fff;border-radius:5px;padding:2px 9px;font-size:12px;font-weight:500;pointer-events:none}.up .ic:hover::after{bottom:auto;top:42px}
    .card{padding:10px 12px;gap:10px;font-size:13.5px}.card small{display:block;font-size:13px;font-weight:400;color:var(--f)}.go,.w{border-radius:6px;min-height:36px;padding:0 14px;display:inline-flex;align-items:center}.go{background:#0176d3;color:#fff}.go:hover{background:#014f8f}.w{border:1px solid var(--l2)}.spin{width:17px;height:17px;border-radius:50%;border:2px solid var(--l);border-top-color:#0176d3;animation:sp .9s linear infinite}@keyframes sp{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
  const make = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  function icon(name) { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICONS[name]); s.append(p); return s; }

  let bar = null, set = { toolbar: true, theme: 'light' }, at = {}, host = null, root = null, spot = null, spotAt = '', box = null, marking = false, drag = null, timer = 0, drawn = '';
  const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };
  const darkQuery = matchMedia('(prefers-color-scheme:dark)');
  const remember = x => { at = { ...at, ...x }; if (alive()) chrome.storage.local.set({ toolbar: at }).catch(() => {}); };
  const time = () => { const n = Math.max(0, Math.floor(((bar.state === 'paused' ? bar.pausedAt : Date.now()) - bar.started - bar.pausedMs) / 1000)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); };
  const wanted = () => bar && !marking && set.toolbar !== false && (!at.hidden || /^(done|full)$/.test(bar.state)) && bar.state !== 'gone';

  // ---- placing it: above everything, also above an open dialog or popover (whatever is outside those is out of reach) ----
  function parent() { const open = [...document.querySelectorAll('dialog:modal, [popover]:popover-open')].filter(e => e !== host && !PXC.serializer.excluded.has(e) && (e.localName === 'dialog' && e.matches(':modal') || /^(|auto|hint)$/.test(e.getAttribute('popover') ?? 'x'))); return open.at(-1) || document.documentElement; }
  function mount() {
    if (!host) {
      host = document.createElement('div'); PXC.serializer.excluded.add(host);
      root = host.attachShadow({ mode: 'closed' }); const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); spot = new CSSStyleSheet(); root.adoptedStyleSheets = [sheet, spot];
      box = make('div', 'b'); box.setAttribute('role', 'toolbar'); box.setAttribute('aria-label', 'Recording'); root.append(box);
      host.setAttribute('popover', 'manual');
    }
    const to = parent();
    if (!host.isConnected || host.parentNode !== to) { to.append(host); try { host.showPopover(); } catch { /* the highest z-index then */ } }
  }
  function place() {
    if (!host) return; const r = box.getBoundingClientRect(), W = Math.max(0, innerWidth - r.width - 16), H = Math.max(0, innerHeight - r.height - 16);
    const x = 8 + W * Math.min(1, Math.max(0, at.x ?? 0.5)), y = 8 + H * Math.min(1, Math.max(0, at.y ?? 0.98));
    const css = `:host{left:${x}px!important;top:${y}px!important}`; if (css !== spotAt) spot.replaceSync(spotAt = css);   // in here: nothing the page could see or override
    box.classList.toggle('up', y < 60);
  }
  const button = (act, cls, tip, ...kids) => { const b = make('button', cls, ...kids); b.dataset.act = act; if (tip) { b.dataset.tip = tip; b.setAttribute('aria-label', tip); } return b; };
  function content() {
    const s = bar.state, b = (act, name, tip, cls = '', off = false) => button(act, 'ic ' + cls + (off ? ' off' : ''), tip, icon(name));
    if (s === 'full') return ['card', make('span', '', 'Recording stopped: no space left', make('small', '', 'What you recorded is safe.')), b('dismiss', 'hide', 'Close')];
    if (s === 'saving') return ['card', make('span', 'spin'), make('span', '', bar.files ? 'Saving ' + bar.files + (bar.files === 1 ? ' file' : ' files') : 'Saving')];
    if (s === 'done') return ['card', make('span', '', 'Recording ready', make('small', '', bar.screens + (bar.screens === 1 ? ' screen, ' : ' screens, ') + Math.max(0.1, bar.bytes / 1e6).toFixed(1) + ' MB')), button('save', 'go', '', 'Save file'), button('review', 'w', '', 'Review'), b('dismiss', 'hide', 'Close')];
    const p = s === 'paused', now = make('span', 'now', time()), t = make('span', 't', make('i', p ? 'pz' : 'dot'), now, make('span', 'n', String(bar.screens)));
    t.setAttribute('aria-label', (p ? 'Paused, ' : 'Recording, ') + bar.screens + ' screens');
    if (at.mini) return ['mini', button('expand', '', '', t)];
    const tip = (label, key) => label + (bar.keys && bar.keys[key] ? ' (' + bar.keys[key] + ')' : '');
    return ['', t, b('capture', 'capture', tip('Capture this screen', 'capture'), '', p), b('mark', 'focus', tip('Mark focus', 'mark'), 'focus', p), b(p ? 'resume' : 'pause', p ? 'resume' : 'pause', tip(p ? 'Resume' : 'Pause', 'pause')), b('stop', 'stop', 'Stop', 'stop'), make('span', 'sep'), b('mini', 'minimize', 'Minimize'), b('hide', 'hide', 'Hide')];
  }
  function draw() {
    if (!wanted()) { if (host) host.remove(); drawn = ''; return; }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', draw, { once: true }); return; }
    mount();
    const dark = set.theme === 'dark' || set.theme !== 'light' && darkQuery.matches, key = JSON.stringify([bar.state, bar.screens, bar.files && bar.state === 'saving', at.mini, dark, bar.keys]);
    if (key !== drawn) {
      const more = drawn && bar.state === 'recording' && box.dataset.n !== String(bar.screens);
      const [cls, ...kids] = content(); box.className = 'b ' + cls + (dark ? ' dark' : ''); box.replaceChildren(...kids); box.dataset.n = bar.screens; drawn = key;
      if (more) { box.classList.add('snap'); setTimeout(() => box.classList.remove('snap'), 700); }
    }
    const now = box.querySelector('.now'); if (now) now.textContent = time();
    if (!drag) place();
  }
  function tick() {
    if (!alive()) { bar = null; clearInterval(timer); timer = 0; if (host) host.remove(); return; }       // the extension was updated or removed
    draw();
  }
  let closing = 0;
  function show(b) {
    bar = b; clearTimeout(closing); if (bar && bar.state === 'done') closing = setTimeout(() => show(null), 30000); if (bar && !timer) timer = setInterval(tick, 500); if (!bar && timer) { clearInterval(timer); timer = 0; }
    draw();
  }

  // ---- what it does ----
  const worker = m => chrome.runtime.sendMessage(m).catch(() => null);
  const act = {
    capture() { const R = PXC.recorder; if (R) R.confirm(R.take('manual'), 'manual'); },
    mark() { if (PXC.marker) PXC.marker.open(); },
    pause() { worker({ t: 'do', what: 'pause' }); }, resume() { worker({ t: 'do', what: 'resume' }); },
    stop() { show({ ...bar, state: 'saving', files: 0 }); worker({ t: 'do', what: 'stop' }); },
    save() { worker({ t: 'do', what: 'save' }); show(null); }, review() { worker({ t: 'do', what: 'review' }); show(null); }, dismiss() { show(null); },
    mini() { remember({ mini: true }); draw(); }, expand() { remember({ mini: false }); draw(); }, hide() { remember({ hidden: true }); draw(); },
  };

  // ---- events: those on the toolbar end here ----
  const under = e => { const x = root.elementFromPoint(e.clientX, e.clientY); return x && x.closest('button:not(.off)'); };
  function handle(e) {
    if (!host || !host.isConnected || !e.isTrusted) return;
    const mine = e.composedPath()[0] === host || e.target === host;
    if (drag && e.type === 'pointermove') {
      e.stopImmediatePropagation();
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.moved = true; box.classList.add('drag'); const W = innerWidth - drag.w - 16, H = innerHeight - drag.h - 16;
      at.x = W > 0 ? Math.min(1, Math.max(0, (e.clientX - drag.dx - 8) / W)) : 0.5; at.y = H > 0 ? Math.min(1, Math.max(0, (e.clientY - drag.dy - 8) / H)) : 1; place(); return;
    }
    if (drag && /^(pointerup|pointercancel)$/.test(e.type)) {
      e.stopImmediatePropagation(); const d = drag; drag = null; box.classList.remove('drag');
      if (d.moved) remember({ x: at.x, y: at.y }); else if (e.type === 'pointerup' && mine) { const b = under(e); if (b && b.dataset.act === d.act) act[b.dataset.act](); }
      swallow = performance.now(); return;
    }
    if (mine && !drag && e.type === 'pointerover') mount();       // a menu or dialog may have opened since
    if (drag || mine || /^(mouseup|click|auxclick|dblclick)$/.test(e.type) && performance.now() - swallow < 60) {
      e.stopImmediatePropagation(); if (e.cancelable && !/^(wheel|pointermove|mousemove)$/.test(e.type)) e.preventDefault();
      if (e.type === 'pointerdown' && e.button === 0 && e.isPrimary && !(e.ctrlKey && /^Mac/.test(navigator.platform))) { const r = host.getBoundingClientRect(), b = under(e); try { host.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, act: b && b.dataset.act }; }
    }
  }
  let swallow = 0;
  for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'pointermove', 'pointerover', 'pointerout', 'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseout', 'click', 'auxclick', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'dragstart', 'selectstart', 'focusin', 'gotpointercapture', 'lostpointercapture']) window.addEventListener(t, handle, { capture: true, passive: false });
  window.addEventListener('resize', () => { if (bar) draw(); });
  darkQuery.addEventListener('change', () => { if (bar) draw(); });

  PXC.toolbar = { marking(on) { marking = on; if (bar) draw(); } };          // out of the way while marking
  chrome.runtime.onMessage.addListener(m => { if (m.to === 'page' && m.t === 'bar') show(m.bar); });
  chrome.storage.onChanged.addListener((c, area) => { if (area !== 'local') return; if (c.settings) set = { ...set, ...c.settings.newValue }; if (c.toolbar && !drag) at = { ...c.toolbar.newValue }; if (bar && (c.settings || c.toolbar)) draw(); });
  chrome.storage.local.get(['settings', 'toolbar']).then(x => { set = { ...set, ...x.settings }; at = { ...x.toolbar }; return worker({ t: 'bar' }); }).then(b => { if (b && !b.error && !bar) show(b); }, () => {});
})();
