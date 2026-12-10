'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { commands } = require('../../extension/manifest.json');

test('shortcuts: the same keys on Windows and Mac, none that macOS takes for screenshots', () => {
  for (const [name, { suggested_key: k }] of Object.entries(commands)) {
    const onMac = (k.mac || k.default).replace(/^Ctrl/, 'Command');   // what Chromium makes of "Ctrl" on a Mac
    assert.doesNotMatch(onMac, /^Command\+Shift\+[3-6]$/, name);
    assert.equal(onMac.replace('MacCtrl', 'Ctrl'), k.default, name);
  }
});
