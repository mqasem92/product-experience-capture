/** ZIP writer: zip([{ name, data: Uint8Array, store? }]) → Blob. Names are ASCII; no ZIP64 (a package stays far below 4 GB). */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const deflate = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

export async function zip(entries) {
  const parts = [], central = []; let offset = 0;
  for (const e of entries) {
    const name = new TextEncoder().encode(e.name), packed = e.store ? null : await deflate(e.data);
    const deflated = packed && packed.length < e.data.length, body = deflated ? packed : e.data;
    const head = (sig, size) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); return v; };
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 4, deflated ? 8 : 0, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, crc32(e.data), true); v.setUint32(o + 14, body.length, true); v.setUint32(o + 18, e.data.length, true); v.setUint16(o + 22, name.length, true); };
    const l = head(0x04034b50, 30); common(l, 4);
    const c = head(0x02014b50, 46); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, offset, true);
    parts.push(l.buffer, name, body); central.push(c.buffer, name); offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, x) => n + x.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}
