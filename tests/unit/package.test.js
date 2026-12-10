'use strict';
const test = require('node:test'), assert = require('node:assert'), path = require('path'), { pathToFileURL } = require('url');
globalThis.indexedDB = {};
test('the files a stored screen refers to are found however it is cut into pieces', async () => {
  const { keysIn, keysOf } = await import(pathToFileURL(path.join(__dirname, '../../extension/package/package.js')).href);
  let text = ''; for (let i = 0; i < 4000; i++) text += 'ü'.repeat(i % 37) + (i % 2 ? '"css":"' + (i * 7919).toString(16).padStart(28, '0') + '"' : 'url(asset:~' + (i * 104729).toString(16).padStart(28, 'a') + '~#x)');
  const gz = new Blob([await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()]);
  const got = await keysOf(gz); assert.equal(got.size, 4000); assert.deepEqual([...got].sort(), [...keysIn(text)].sort());
});
