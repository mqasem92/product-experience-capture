/**
 * ZIP writer. Entries are prepared one at a time, so a large recording is never held in memory as a whole:
 *   await entry(name, data, store?)   bytes (Uint8Array)
 *   await gzipEntry(name, blob)       something already stored as gzip: its compressed bytes are used as they are
 *   zip(entries) → Blob
 * Names are ASCII; no ZIP64 (a package stays far below 4 GB).
 */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const deflate = u8 => new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).blob();

export async function entry(name, data, store = false) {
  const packed = store ? null : await deflate(data), deflated = !!packed && packed.size < data.length;
  return { name, crc: crc32(data), size: data.length, deflated, body: deflated ? packed : new Blob([data]) };
}
export async function gzipEntry(name, gz) {
  const head = new Uint8Array(await gz.slice(0, 10).arrayBuffer()), tail = new DataView(await gz.slice(-8).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b || head[2] !== 8 || head[3] !== 0) throw new Error('unexpected stored format');
  return { name, crc: tail.getUint32(0, true), size: tail.getUint32(4, true), deflated: true, body: gz.slice(10, gz.size - 8) };
}
export function zip(entries) {
  const parts = [], central = []; let offset = 0;
  for (const e of entries) {
    const name = new TextEncoder().encode(e.name);
    const head = (sig, size) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); return v; };
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 4, e.deflated ? 8 : 0, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, e.crc, true); v.setUint32(o + 14, e.body.size, true); v.setUint32(o + 18, e.size, true); v.setUint16(o + 22, name.length, true); };
    const l = head(0x04034b50, 30); common(l, 4);
    const c = head(0x02014b50, 46); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, offset, true);
    parts.push(l.buffer, name, e.body); central.push(c.buffer, name); offset += 30 + name.length + e.body.size;
  }
  const size = central.reduce((n, x) => n + x.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}
