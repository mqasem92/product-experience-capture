/**
 * Draws a captured screen from what was stored: the same content the package holds. No script runs and nothing is requested:
 * the frame is sandboxed, and the page's content policy allows only files of this extension and stored ones.
 *
 *   const p = new Preview(rec, container); await p.show(visit, width); p.close();
 */
import * as db from '../store/db.js';
import { keysIn } from '../package/package.js';

const SVG = 'http://www.w3.org/2000/svg', MATH = 'http://www.w3.org/1998/Math/MathML';
const text = gz => new Response(gz.stream().pipeThrough(new DecompressionStream('gzip'))).text();

export class Preview {
  constructor(rec, box) { this.rec = rec; this.box = box; this.urls = new Map(); this.files = new Map(); this.sheets = new Map(); this.turn = 0; }
  close() { this.turn++; for (const u of this.urls.values()) if (u) URL.revokeObjectURL(u); this.urls.clear(); this.files.clear(); this.sheets.clear(); this.box.replaceChildren(); }
  // asked for once, and waited for by every screen that uses it
  file(key) { if (!this.files.has(key)) this.files.set(key, this.load(key)); return this.files.get(key); }
  async load(key) {
    const r = await db.get('resources', [this.rec, key]), b = r && r.sha && await db.get('blobs', [this.rec, r.sha]); if (!b) return;
    if (r.kind === 'sheet') { const css = await b.text(); this.sheets.set(key, css); await Promise.all([...keysIn(css)].map(k => this.file(k))); }
    else this.urls.set(key, URL.createObjectURL(r.mime && b.type !== r.mime ? b.slice(0, b.size, r.mime) : b));
  }
  put(s) { return s.replace(/asset:~([0-9a-f]+)~/g, (_, k) => this.urls.get(k) || ''); }
  build(n, doc, ns) {
    if (n.type === 3) return doc.createTextNode(n.text || '');
    if (n.type !== 2) return null;
    const tag = String(n.tag).toLowerCase(); if (/^(script|base|meta|object|embed)$/.test(tag)) return null;
    if (n.is_style) { const s = doc.createElement('style'); if (n.attrs && n.attrs.media) s.setAttribute('media', n.attrs.media); s.textContent = this.put(this.sheets.get(n.css) || ''); return s; }
    const space = tag === 'svg' ? SVG : tag === 'math' ? MATH : ns, e = doc.createElementNS(space || 'http://www.w3.org/1999/xhtml', space ? n.tag : tag);
    for (const [k, v] of Object.entries(n.attrs || {})) { if (/^on|^srcdoc$/i.test(k)) continue; const val = this.put(String(v)); if (String(v).startsWith('asset:~') && val.startsWith('#')) continue; try { e.setAttribute(k, val); } catch { /* not a valid name */ } }
    if (n.frame) { this.frames.push([e, n.frame]); e.removeAttribute('src'); e.setAttribute('sandbox', 'allow-same-origin'); return e; }
    const inner = tag === 'foreignobject' ? null : space; let root = null;
    for (const c of n.children || []) {
      const x = this.build(c, doc, inner); if (!x) continue;
      if (c.is_shadow) { try { root ??= e.attachShadow({ mode: 'open' }); root.append(x); } catch { e.append(x); } } else e.append(x);
    }
    if (n.attrs && n.attrs['data-pxc-scroll']) this.scrolls.push([e, n.attrs['data-pxc-scroll']]);
    return e;
  }
  write(doc, tree) { const h = (tree.children || []).find(c => c.type === 2), e = h && this.build(h, doc, null); if (e) doc.replaceChild(doc.adoptNode(e), doc.documentElement); }
  /** → the frame's document, or null when another screen was asked for meanwhile */
  async show(v, width) {
    const turn = ++this.turn, gz = await db.get('states', [this.rec, v.state]); if (!gz) throw new Error('this screen is missing from storage');
    const json = await text(gz); await Promise.all([...keysIn(json)].map(k => this.file(k))); if (turn !== this.turn) return null;
    const f = document.createElement('iframe'), W = v.viewport.width, H = v.viewport.height, k = width / W;
    f.setAttribute('sandbox', 'allow-same-origin'); f.setAttribute('inert', ''); f.tabIndex = -1; f.title = 'The captured screen';
    f.style.cssText = `position:absolute;left:0;top:0;border:0;background:#fff;width:${W}px;height:${H}px;transform-origin:0 0;transform:scale(${k})`;
    f.srcdoc = '<!doctype html><title></title>'; const loaded = new Promise(r => { f.onload = r; });
    this.box.style.width = width + 'px'; this.box.style.height = Math.round(H * k) + 'px'; this.box.replaceChildren(f); await loaded; if (turn !== this.turn) return null;
    this.frames = []; this.scrolls = []; const doc = f.contentDocument; this.write(doc, JSON.parse(json));
    for (let i = 0; i < this.frames.length && i < 30; i++) { const [e, tree] = this.frames[i]; const d = e.contentDocument; if (d) this.write(d, tree); }
    for (const [e, at] of this.scrolls) { const [x, y] = at.split(',').map(Number); e.scrollTo({ left: x, top: y, behavior: 'instant' }); }
    this.scale = k; return doc;
  }
  /** where an element of the screen is, in the box: { left, top, width, height } or null */
  find(doc, id) {
    const look = r => { const d = r.querySelector('[data-capture-id="' + CSS.escape(id) + '"]'); if (d) return d; for (const e of r.querySelectorAll('*')) if (e.shadowRoot) { const x = look(e.shadowRoot); if (x) return x; } return null; };
    const e = look(doc); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left * this.scale, top: r.top * this.scale, width: r.width * this.scale, height: r.height * this.scale };
  }
}
