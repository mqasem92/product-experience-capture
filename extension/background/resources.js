/**
 * Resource collection (service worker): the files a captured screen refers to, each stored once by SHA-256.
 * Requests are read-only GETs of files the page itself uses; results stay in this browser.
 *
 *   new Resources(rec, changed, full)   changed(): the number of open files changed; full(): the computer is out of space
 *     .file({ key, url })                 an image, font, sprite…
 *     .sheet({ key, url?, text?, base })  a stylesheet: its url()s become asset:~key~ and are collected, @import is inlined
 *     .bytes({ key, dataUrl })            bytes the page already handed over
 *     .add(kind, request)                 any of these, remembered until it is done (the worker may be stopped meanwhile)
 *     .restore()                          takes up what an earlier worker did not finish
 *     .idle()                             resolves when nothing is pending;  .open counts what is
 */
import * as db from '../store/db.js';

const LIMIT = 6, TIMEOUT = 20000, MAX = 32 * 1024 * 1024;
export async function sha256(buf) { const d = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); }

// the same key as content/serializer.js hash()
export function hash(s) {
  const run = seed => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
  };
  return run(0) + run(7);
}
// the stored address is informative only: query and fragment can hold signatures or tokens
const shown = u => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return ''; } };

const URL_RE = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|((?:[^)"'\s\\]|\\.)+))\s*\)/g;
const IMPORT_RE = /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^)"'\s;]+))\s*\)?\s*([^;]*);/g;

// keep the one font format Chrome would choose: several formats of one face are the same drawing
export function oneFormat(css) {
  return css.replace(/@font-face\s*\{[^}]*\}/gi, face => face.replace(/src\s*:\s*([^;}]*url\([^;}]*)/gi, (m, list) => {
    if (/url\(\s*["']?data:/i.test(list)) return m;
    const parts = list.split(/,(?![^(]*\))/).map(s => s.trim()).filter(Boolean);
    const best = parts.find(p => /woff2/i.test(p)) || parts.find(p => /woff/i.test(p));
    return best ? 'src:' + [...parts.filter(p => /^local\(/i.test(p)), best].join(',') : m;
  }));
}

/** css → css with absolute references replaced by asset tokens; `ref(url)` gives the token, `load(url)` an imported sheet's text */
export async function processCss(css, base, ref, load, depth = 0) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^﻿/, '').replace(/@charset\s+"[^"]*"\s*;/gi, '');
  if (/@import/i.test(css)) {
    const jobs = []; css.replace(IMPORT_RE, (m, a, b, c, cond) => { jobs.push({ m, url: a || b || c, cond: cond.trim() }); return m; });
    for (const j of jobs) {
      let text = '';
      try { const u = new URL(j.url, base).href; if (depth < 5) text = await processCss(await load(u), u, ref, load, depth + 1); } catch { text = ''; }
      const layer = j.cond.match(/^layer(?:\(([^)]*)\))?/), media = j.cond.replace(/^layer(?:\([^)]*\))?/, '').replace(/supports\([^)]*\)/, '').trim();
      if (layer) text = '@layer ' + (layer[1] || '') + '{' + text + '}';
      if (media) text = '@media ' + media + '{' + text + '}';
      css = css.replace(j.m, () => text);
    }
  }
  css = oneFormat(css);
  // custom elements are never defined offline: rules that hide undefined elements must not match
  css = css.replace(/:not\(\s*:defined\s*\)/g, ':not(*)').replace(/:defined\b/g, ':is(*)');
  return css.replace(URL_RE, (m, a, b, c) => {
    const u = (a ?? b ?? c).replace(/\\(.)/g, '$1').trim();
    if (!u || /^(#|data:|asset:)/i.test(u)) return m;
    try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? 'url("' + ref(x.href) + '")' : 'url("")'; } catch { return 'url("")'; }
  });
}

export class Resources {
  constructor(rec, changed = () => {}, full = () => {}) { this.rec = rec; this.full = full; this.open = 0; this.changed = changed; this.seen = new Map(); this.running = 0; this.queue = []; this.waiters = []; }

  // the full address of a file that failed (retry) stays in this browser: it is never part of a package
  once(key, job, kind, url) {
    if (!this.seen.has(key)) this.seen.set(key, (async () => {
      const old = await db.get('resources', [this.rec, key]);
      if (old && !old.error && !old.pending && !old.lacks) return old;
      this.open++; this.changed();
      try { return await job(); } catch (e) { const r = { key, kind, error: String(e && e.message || e), ...(url ? { url: shown(url), retry: url } : {}) }; if (old && old.sha) return old; await db.put('resources', [this.rec, key], r).catch(() => {}); if (db.isFull(e)) this.full(); return r; } finally { this.open--; this.changed(); }
    })());
    return this.seen.get(key);
  }
  async add(kind, x) {
    if (this.seen.has(x.key)) return;
    const todo = (async () => { const old = await db.get('resources', [this.rec, x.key]); if (!old) await db.put('resources', [this.rec, x.key], { key: x.key, pending: true, kind, request: x }); })();
    this.seen.set('?' + x.key, todo); await todo;                   // counted as open by idle()
    return this[kind](x);
  }
  async restore() { for (const r of await db.all('resources', this.rec)) if (r.pending && !this.seen.has(r.key)) this[r.kind](r.request); }
  async slot(fn) {
    if (this.running >= LIMIT) await new Promise(r => this.queue.push(r));
    this.running++;
    try { return await fn(); } finally { this.running--; const n = this.queue.shift(); if (n) n(); }
  }
  async fetch(url) {
    return this.slot(async () => {
      let res, buf;
      const get = (credentials, cache = 'force-cache') => fetch(url, { credentials, cache, signal: AbortSignal.timeout(TIMEOUT) });
      // Where this extension has access it asks as the page does, with the user's sign-in. Elsewhere the server decides who may
      // read the file: a public one allows any site ("*"), and the browser then refuses, and logs, a request with cookies. So
      // those are asked without first, and again with the sign-in only if that did not give the file.
      const host = new URL(url), access = await chrome.permissions.contains({ origins: [host.protocol + '//' + host.hostname + '/*'] }).catch(() => false);
      const [first, second] = access ? ['include', 'omit'] : ['omit', 'include'], signIn = r => !access && (r.status === 401 || r.status === 403);
      try {
        res = await get(first).catch(e => { if (e.name === 'TimeoutError') throw e; return get(second); });
        if (signIn(res)) res = await get(second, 'reload').catch(() => res);      // the refusal may be in the browser's cache
        if (res.ok) buf = await res.arrayBuffer();
      } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'timeout' : 'blocked or unreachable'); }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      if (buf.byteLength > MAX) throw new Error('larger than 32 MB');
      const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      // a sign-in page in place of a file
      if (mime === 'text/html' && !/\.html?$/i.test(new URL(url).pathname)) throw new Error('answered with a web page');
      return { buf, mime };
    });
  }
  async store(key, url, buf, mime, kind, more) {
    const sha = await sha256(buf);
    if (!await db.has('blobs', [this.rec, sha])) await db.put('blobs', [this.rec, sha], new Blob([buf], { type: mime }));
    const r = { key, kind, url: shown(url || ''), sha, mime, bytes: buf.byteLength, ...more };
    await db.put('resources', [this.rec, key], r);
    return r;
  }
  file({ key, url }) { return this.once(key, async () => { const { buf, mime } = await this.fetch(url); return this.store(key, url, buf, mime, 'file'); }, 'file', url); }
  bytes({ key, dataUrl }) { return this.once(key, async () => { const res = await fetch(dataUrl), buf = await res.arrayBuffer(); return this.store(key, '', buf, (res.headers.get('content-type') || 'image/png').split(';')[0], 'file'); }); }
  sheet({ key, url, text, base }) {
    return this.once(key, async () => {
      const load = async u => new TextDecoder().decode((await this.fetch(u)).buf);
      const kids = [], lacks = [];                                   // lacks: stylesheets it imports that could not be had
      const css = await processCss(text ?? await load(url), base || url, u => {
        const i = u.indexOf('#'), bare = i < 0 ? u : u.slice(0, i), k = hash(bare);
        kids.push(this.file({ key: k, url: bare }));
        return 'asset:~' + k + '~' + (i < 0 ? '' : u.slice(i));
      }, u => load(u).catch(e => { lacks.push({ key: hash(u.split('#')[0]), url: shown(u), error: e.message, retry: u }); throw e; }));
      await Promise.all(kids);                                      // the sheet counts as saved once its files are
      return this.store(key, url, new TextEncoder().encode(css), 'text/css', 'sheet', lacks.length ? { lacks, request: { key, url, text, base } } : {});
    }, 'sheet', url);
  }
  async idle() { let n; do { n = this.seen.size; await Promise.all(this.seen.values()); } while (n !== this.seen.size); }
}
