'use strict';
const test = require('node:test'), assert = require('node:assert'), path = require('path'), { pathToFileURL } = require('url');
globalThis.indexedDB = {};
const load = () => import(pathToFileURL(path.join(__dirname, '../../extension/background/resources.js')).href);
const run = async (css, imports = {}) => (await load()).processCss(css, 'https://a.test/css/main.css', u => 'asset:REF<' + u + '>', async u => { if (!(u in imports)) throw new Error('404'); return imports[u]; });

test('relative, quoted and bare references resolve against the stylesheet', async () => {
  const out = await run('a{background:url(../i/a.png)} b{background:url("b.png?x=1")} c{background:url(\'#id\')} d{background:url(data:image/png;base64,AA==)}');
  assert.match(out, /REF<https:\/\/a\.test\/i\/a\.png>/); assert.match(out, /REF<https:\/\/a\.test\/css\/b\.png\?x=1>/); assert.match(out, /url\('#id'\)/); assert.match(out, /url\(data:image\/png;base64,AA==\)/);
});
test('@import is inlined with its media and layer, in place, relative to itself', async () => {
  const out = await run('@import "sub/x.css" screen; @import url(y.css) layer(base); p{color:red}', { 'https://a.test/css/sub/x.css': 'q{background:url(z.png)}', 'https://a.test/css/y.css': 'r{top:0}' });
  assert.match(out, /@media screen\{q\{background:url\("asset:REF<https:\/\/a\.test\/css\/sub\/z\.png>"\)\}\}/); assert.match(out, /@layer base\{r\{top:0\}\}/); assert.doesNotMatch(out, /@import/);
});
test('an import that fails or repeats itself does not hang', async () => {
  assert.doesNotMatch(await run('@import "main.css"; p{}', { 'https://a.test/css/main.css': '@import "main.css"; p{}' }), /@import/);
  assert.match(await run('@import "gone.css"; p{top:0}'), /p\{top:0\}/);
});
test('one font format is kept', async () => {
  const out = await run('@font-face{font-family:A;src:local("A"),url(a.woff2) format("woff2"),url(a.woff) format("woff"),url(a.ttf);}');
  assert.match(out, /a\.woff2/); assert.match(out, /local/); assert.doesNotMatch(out, /a\.woff>|a\.ttf/);
});
test('script addresses are dropped', async () => assert.doesNotMatch(await run('a{background:url(javascript:alert(1))}'), /javascript/));
