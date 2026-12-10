'use strict';
// Reads a .pxcap file for the tests and checks what docs/PXCAP-FORMAT.md promises: names, versions, and every hash.
const fs = require('fs'), zlib = require('zlib'), crypto = require('crypto'), assert = require('node:assert');
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const ENTRY = /^(manifest\.json|timeline\.json|intent\.json|states\/[0-9a-f]{64}\.json|res\/[0-9a-f]{64}\.[a-z0-9]+)$/;

function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); assert.ok(end >= 0, 'a ZIP file');
  const out = new Map(); let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), packed = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24), name = buf.toString('utf8', p + 46, p + 46 + buf.readUInt16LE(p + 28)), at = buf.readUInt32LE(p + 42);
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(start, start + packed), data = method ? zlib.inflateRawSync(raw) : raw;
    assert.equal(data.length, size, name); assert.equal(zlib.crc32(data), crc, name + ': checksum'); assert.ok(!out.has(name), name + ' appears twice');
    out.set(name, data); p += 46 + buf.readUInt16LE(p + 28) + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}
function open(file) {
  const zip = unzip(fs.readFileSync(file)), json = n => JSON.parse(zip.get(n).toString('utf8'));
  for (const [n, data] of zip) { assert.match(n, ENTRY); const m = n.match(/[0-9a-f]{64}/); if (m) assert.equal(sha256(data), m[0], n); }
  const manifest = json('manifest.json'), { visits } = json('timeline.json'), marks = zip.has('intent.json') ? json('intent.json').marks : [];
  assert.equal(manifest.schema_name, 'pxcap'); assert.match(manifest.schema_version, /^1\./);
  assert.equal(new Set(visits.map(v => v.id)).size, visits.length); for (const v of visits) assert.ok(zip.has('states/' + v.state + '.json'), v.id);
  for (const m of marks) assert.ok(visits.some(v => v.id === m.visit), m.id); for (const r of Object.values(manifest.resources)) assert.ok(zip.has(r.file), r.file);
  return { manifest, visits, marks, warnings: [], state: sha => json('states/' + sha + '.json'), resource: key => manifest.resources[key] ? { buf: zip.get(manifest.resources[key].file) } : null };
}
module.exports = { open };
