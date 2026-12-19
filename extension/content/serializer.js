/**
 * DOM serializer (content script, isolated world): one synchronous, read-only snapshot of the page.
 *
 *   PXC.serializer.snapshot()  → { tree, sheets, refs, inline, limits, roots, nodes, stats, ms }
 *     tree    the document as capture.v1 nodes (docs/PXCAP-FORMAT.md); every element carries data-capture-id
 *     sheets  [{ key, url?, text?, base }]  stylesheets; a <style> node refers to one with `css: key`
 *     refs    [{ key, url }]                files to fetch; attributes refer to them as asset:~key~
 *     inline  [{ key, dataUrl }]            bytes already at hand (canvas pixels, long data: URIs)
 *     limits  what could not be captured exactly
 *   PXC.serializer.idOf(el)    the element's id: the same in every snapshot of the same document
 *
 * The page is never changed and nothing is sent anywhere from here. It is synchronous: it runs before the page reacts to
 * the user's action. Passwords, card fields, hidden-input values, scripts and event handlers are never included.
 * The approach (a synchronous tree walk reading live form values, shadow roots, stylesheets and scroll positions) follows
 * Playwright's trace snapshotter (https://github.com/microsoft/playwright, Apache-2.0); the code is written for this project.
 */
(() => {
  const PXC = (globalThis.PXC ??= {});
  if (PXC.serializer) return;

  const ids = new WeakMap();
  let nextId = 1;
  const idOf = n => { let i = ids.get(n); if (!i) { i = nextId++; ids.set(n, i); } return i; };
  const excluded = new WeakSet();          // our own overlay elements

  // 106-bit content key (two cyrb53 runs): local and synchronous; files are identified by SHA-256 once stored
  function hash(s) {
    const run = seed => {
      let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
      for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
      a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
      b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
      return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
    };
    return run(0) + run(7);
  }

  // ---- sensitive data: never leaves the page ----
  const SECRET_NAME = /passw|passcode|secret|token|api.?key|\bcvv\b|\bcvc\b|card.?num|security.?code|\bssn\b|\bpin\b|\botp\b/i;
  const SECRET_AUTOFILL = /^(cc-|current-password|new-password|one-time-code)/;
  function isSecret(el) {
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'password' || el.type === 'password') return true;
    if (SECRET_AUTOFILL.test((el.getAttribute('autocomplete') || '').trim().split(/\s+/).pop() || '')) return true;
    return SECRET_NAME.test([el.name, el.id, el.getAttribute('aria-label'), el.getAttribute('placeholder')].filter(Boolean).join(' '));
  }
  const MASK = '••••••••';
  const JWT = /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/g;
  const SECRET_PARAM = /^(.*[_-])?(token|code|state|session(id)?|sid|auth|key|apikey|sig|signature|password|pwd|secret|jwt|saml\w*|nonce|ticket|credential)s?$/i;
  function redactUrl(u) {
    try {
      const x = new URL(u, document.baseURI);
      x.username = ''; x.password = '';
      for (const k of [...x.searchParams.keys()]) if (SECRET_PARAM.test(k)) x.searchParams.set(k, 'redacted');
      if (/[#&](access_token|id_token|code|token)=/i.test(x.hash)) x.hash = '';
      return x.href.replace(JWT, 'redacted');
    } catch { return ''; }
  }

  // ---- stylesheets ----
  const sheetCache = new WeakMap();        // sheet or <style> → { mark, key, text }
  const rulesOf = sheet => { try { return sheet.cssRules; } catch { return null; } };
  const ruleText = rules => { let s = ''; for (const r of rules) s += r.cssText + '\n'; return s; };
  const markOf = rules => rules.length + ':' + (rules.length ? rules[rules.length - 1].cssText.length + ':' + rules[0].cssText.length : 0);

  function addSheet(ctx, key, sheet) { if (!ctx.sheets.has(key)) ctx.sheets.set(key, { key, ...sheet }); return key; }
  function constructedKey(ctx, sheet) {
    const rules = rulesOf(sheet); if (!rules || !rules.length) return null;
    const mark = markOf(rules); let c = sheetCache.get(sheet);
    if (!c || c.mark !== mark) { const text = ruleText(rules); c = { mark, text, key: hash(text + '|' + ctx.base) }; sheetCache.set(sheet, c); }
    return addSheet(ctx, c.key, { text: c.text, base: ctx.base });
  }
  function styleKey(ctx, el) {
    const text = el.textContent || '', rules = el.sheet ? rulesOf(el.sheet) : null;
    const mark = text.length + '|' + (rules ? markOf(rules) : '');
    let c = sheetCache.get(el);
    if (!c || c.mark !== mark) {
      // the authored text, unless script added rules to the sheet (CSS-in-JS): then the live rules
      let use = text;
      if (rules && rules.length) {
        let authored = -1;
        if (text.trim()) { try { const probe = new CSSStyleSheet(); probe.replaceSync(text); authored = probe.cssRules.length + (text.match(/@import\b/g) || []).length; } catch { authored = rules.length; } }
        if (authored !== rules.length) use = ruleText(rules);
      }
      c = { mark, text: use, key: hash(use + '|' + ctx.base) };
      sheetCache.set(el, c);
    }
    return c.text.trim() ? addSheet(ctx, c.key, { text: c.text, base: ctx.base }) : null;
  }
  function linkKey(ctx, el) {
    if (!/\bstylesheet\b/i.test(el.rel) || /\balternate\b/i.test(el.rel) || !el.href || el.disabled) return null;
    if (/^https?:/.test(el.href)) return addSheet(ctx, hash(el.href), { url: el.href, base: el.href });
    const rules = el.sheet && rulesOf(el.sheet);      // blob: or data: stylesheet
    return rules ? addSheet(ctx, hash(el.href), { text: ruleText(rules), base: ctx.base }) : null;
  }

  // ---- files ----
  function asset(ctx, url) {
    if (!url) return '';
    if (/^data:/i.test(url)) {
      if (url.length < 1500) return url;
      const key = hash(url); ctx.inline.set(key, { key, dataUrl: url }); return 'asset:~' + key + '~';
    }
    let x; try { x = new URL(url, ctx.base); } catch { return ''; }
    if (!/^(https?|blob):$/.test(x.protocol)) return '';
    const frag = x.hash; x.hash = '';
    const key = hash(x.href); if (!ctx.refs.has(key)) ctx.refs.set(key, { key, url: x.href });
    return 'asset:~' + key + '~' + frag;
  }
  const cssUrls = (ctx, text) => text.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)/g, (m, a, b, c) => {
    const u = a ?? b ?? c; if (!u || u.startsWith('#')) return m;
    return 'url("' + asset(ctx, u) + '")';
  });
  function pixels(ctx, el, w, h, what) {   // a canvas, or an image drawn onto a detached one
    try {
      let c = el;
      if (el.localName !== 'canvas') { c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(el, 0, 0, w, h); }
      const dataUrl = c.toDataURL('image/png'), key = hash(dataUrl);
      ctx.inline.set(key, { key, dataUrl });
      return 'asset:~' + key + '~';
    } catch { ctx.limits.add(what + ' could not be read'); return ''; }
  }

  // ---- attributes ----
  const DROP = new Set(['nonce', 'integrity', 'srcdoc', 'srcset', 'sizes', 'imagesrcset', 'ping', 'formaction', 'action', 'loading', 'crossorigin', 'autofocus', 'autoplay', 'target', 'http-equiv', 'content']);
  const LONG_OK = new Set(['class', 'style', 'd', 'points', 'transform', 'values', 'title', 'alt', 'aria-label']);
  const SVG = 'http://www.w3.org/2000/svg';

  // what to do with an attribute depends on its name alone: decided once per name
  const KEEP = 0, OMIT = 1, SPECIAL = 2, kinds = new Map();
  function kindOf(k) {
    let v = kinds.get(k);
    if (v === undefined) {
      v = /^on/i.test(k) || DROP.has(k) || k === 'data-capture-id' || !/^[A-Za-z_:@#*.\[\]()-][^\s"'<>\/=]*$/.test(k) ? OMIT : /^(style|src|poster|data|href|xlink:href)$/.test(k) ? SPECIAL : KEEP;
      kinds.set(k, v);
    }
    return v;
  }

  function attributes(el, tag, ctx) {
    const out = { 'data-capture-id': String(idOf(el)) };
    for (const k of el.getAttributeNames()) {                    // much faster than el.attributes
      const kind = kindOf(k); if (kind === OMIT) continue;
      const v = el.getAttribute(k);
      if (kind === KEEP) {
        if (v.length < 30) out[k] = v;                           // shorter than any token
        else if (v.length <= 2000 || LONG_OK.has(k)) out[k] = v.includes('eyJ') ? v.replace(JWT, 'redacted') : v;   // longer: application data, not presentation
        continue;
      }
      if (k === 'style') { out.style = v.includes('url(') ? cssUrls(ctx, v) : v; continue; }
      if (k === 'src' || k === 'poster' || k === 'data') { if (tag === 'img' || k === 'poster' || (tag === 'input' && el.type === 'image')) out[k] = asset(ctx, v); continue; }
      if (k === 'href' || k === 'xlink:href') {
        if (el.namespaceURI === SVG && tag !== 'a') { out[k] = v.startsWith('#') ? v : asset(ctx, v); continue; }
        if (/^\s*javascript:/i.test(v)) continue;
        out[k] = v.startsWith('#') ? v : redactUrl(v); continue;
      }
    }
    return out;
  }

  const SKIP = new Set(['script', 'noscript', 'base', 'meta', 'object', 'embed', 'template', 'source', 'track']);
  const CAN_HOST = /-|^(article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/;
  const noRoot = new WeakSet();            // plain elements asked once: the question is slow, and they rarely get a closed root later
  // closed roots: Chromium's chrome.dom.openOrClosedShadowRoot(el); in Firefox a property of the element, seen only by extensions
  const closedRoot = globalThis.chrome?.dom?.openOrClosedShadowRoot ? el => chrome.dom.openOrClosedShadowRoot(el) : el => el.openOrClosedShadowRoot || null;
  const shadowOf = el => {
    if (el.shadowRoot) return el.shadowRoot;
    if (noRoot.has(el) || !CAN_HOST.test(el.localName)) return null;
    let r = null; try { r = closedRoot(el); } catch { /* not a host */ }
    if (!r && !el.localName.includes('-')) noRoot.add(el);
    return r;
  };

  function frameDocument(el) { try { return el.contentDocument && el.contentDocument.documentElement ? el.contentDocument : null; } catch { return null; } }

  function children(parent, ctx, out) {
    for (let c = parent.firstChild; c; c = c.nextSibling) { const n = node(c, ctx); if (n) out.push(n); }
    return out;
  }
  const styleNode = (key, id, media) => ({ type: 2, tag: 'style', is_style: true, css: key, attrs: media ? { 'data-capture-id': id, media } : { 'data-capture-id': id }, children: [] });

  function node(el, ctx) {
    if (el.nodeType === 3) return { type: 3, text: el.data };
    if (el.nodeType !== 1 || excluded.has(el)) return null;
    const tag = el.localName;
    if (SKIP.has(tag)) return null;
    ctx.nodes++;

    if (tag === 'link' || tag === 'style') {
      const key = tag === 'link' ? linkKey(ctx, el) : styleKey(ctx, el);
      return key ? styleNode(key, String(idOf(el)), el.sheet && el.sheet.disabled ? 'not all' : el.getAttribute('media')) : null;
    }

    const attrs = attributes(el, tag, ctx), out = { type: 2, tag, attrs, children: [] };
    if (el.firstElementChild && el.namespaceURI !== SVG && (el.scrollTop || el.scrollLeft)) attrs['data-pxc-scroll'] = Math.round(el.scrollLeft) + ',' + Math.round(el.scrollTop);

    switch (tag) {
      case 'input': {
        const t = el.type;
        if (t === 'hidden' || t === 'file') delete attrs.value;
        else if (t === 'checkbox' || t === 'radio') { delete attrs.checked; if (el.checked) attrs.checked = ''; }
        else if (el.value || 'value' in attrs) attrs.value = isSecret(el) ? (el.value ? MASK : '') : el.value;
        return out;
      }
      case 'textarea': if (el.value) out.children = [{ type: 3, text: isSecret(el) ? MASK : el.value }]; return out;
      case 'option': delete attrs.selected; if (el.selected) attrs.selected = ''; break;
      case 'img': {
        const src = el.currentSrc || el.src || '';
        attrs.src = /^blob:/.test(src) && el.complete && el.naturalWidth ? pixels(ctx, el, el.naturalWidth, el.naturalHeight, 'an image') : asset(ctx, src);
        if (!attrs.src) delete attrs.src;
        return out;
      }
      case 'canvas': {
        const r = el.getBoundingClientRect();
        if (el.width && el.height && r.width && r.height) {
          const src = pixels(ctx, el, el.width, el.height, 'a canvas');
          if (src) { out.tag = 'img'; attrs.src = src; attrs['data-pxc-canvas'] = ''; attrs.style = (attrs.style ? attrs.style + ';' : '') + 'width:' + r.width + 'px;height:' + r.height + 'px'; delete attrs.width; delete attrs.height; ctx.stats.canvas++; }
        }
        return out;
      }
      case 'video': if (el.getBoundingClientRect().width > 0) ctx.limits.add('a video is shown as its poster'); return out;
      case 'iframe': case 'frame': {
        const r = el.getBoundingClientRect(); if (r.width < 10 || r.height < 10) return out;
        const d = frameDocument(el);
        if (!d) { ctx.stats.crossFrames++; ctx.limits.add('a frame from another site'); return out; }
        ctx.stats.frames++;
        const base = ctx.base; ctx.base = d.baseURI; out.frame = documentTree(d, ctx); ctx.base = base;
        out.frame_size = [Math.round(r.width), Math.round(r.height)];
        return out;
      }
    }

    // top layer (modal dialogs, popovers): no script reopens them offline, so their on-screen box is made explicit
    if (tag === 'dialog' || el.hasAttribute('popover')) {
      const is = s => { try { return el.matches(s); } catch { return false; } };
      const modal = is(':modal'), pop = is(':popover-open');
      if (modal || pop) {
        const r = el.getBoundingClientRect(), bg = modal ? getComputedStyle(el, '::backdrop').backgroundColor : '';
        delete attrs.popover;
        attrs.style = (attrs.style ? attrs.style + ';' : '') + 'position:fixed;margin:0;right:auto;bottom:auto;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;box-sizing:border-box;z-index:2147483646' + (bg ? ';box-shadow:0 0 0 200vmax ' + bg : '');
      }
    }

    const root = shadowOf(el);
    if (root) {
      out.is_shadow_host = true; ctx.roots.push(root);
      const kids = children(root, ctx, []);
      for (const s of root.adoptedStyleSheets || []) { const key = constructedKey(ctx, s); if (key) kids.push(styleNode(key, 's' + key.slice(0, 8) + idOf(root))); }
      for (const k of kids) k.is_shadow = true;          // only the shadow root's own children carry the flag
      out.children.push(...kids);
    }
    children(el, ctx, out.children);
    if (tag === 'head') {
      const doc = el.ownerDocument;
      for (const s of doc.adoptedStyleSheets || []) { const key = constructedKey(ctx, s); if (key) out.children.push(styleNode(key, 'a' + key.slice(0, 8) + idOf(doc))); }
    }
    return out;
  }

  function documentTree(doc, ctx) {
    ctx.roots.push(doc);
    const kids = doc.doctype ? [{ type: 1 }] : [], html = node(doc.documentElement, ctx);
    if (html) kids.push(html);
    return { type: 0, children: kids };
  }

  function snapshot() {
    const t0 = performance.now();
    const ctx = { base: document.baseURI, sheets: new Map(), refs: new Map(), inline: new Map(), limits: new Set(), roots: [], nodes: 0, stats: { frames: 0, crossFrames: 0, canvas: 0 } };
    const tree = documentTree(document, ctx);
    return { tree, sheets: [...ctx.sheets.values()], refs: [...ctx.refs.values()], inline: [...ctx.inline.values()], limits: [...ctx.limits], roots: ctx.roots, nodes: ctx.nodes, stats: { ...ctx.stats, shadowRoots: ctx.roots.length - 1 - ctx.stats.frames }, ms: performance.now() - t0 };
  }

  PXC.serializer = { snapshot, idOf, isSecret, redactUrl, hash, excluded, shadowOf };
})();
