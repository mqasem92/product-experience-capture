'use strict';
// Builds and verifies the release ZIP.   npm run package -- [--browser msedge|<path>]… [--private <file>] [--no-tests]
//
// Only the folders listed here go in. The ZIP is then extracted, compared, scanned for private data, and the browser tests
// run on what was extracted: in Chromium, and in each --browser. It takes its name only when all of that passed.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync, spawnSync } = require('child_process'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), EXT = path.join(ROOT, 'extension'), NAME = 'product-experience-capture';
const ALLOWED = { 'manifest.json': /./, background: /\.js$/, content: /\.js$/, package: /\.js$/, store: /\.js$/, ui: /\.(js|css|html)$/, icons: /\.png$/ };
const args = process.argv.slice(2), browsers = args.flatMap((x, i) => x === '--browser' ? [args[i + 1]] : []), pv = args.indexOf('--private');
const SPEED = 'delay added to a click';
const fail = m => { console.error('NOT RELEASED: ' + m); process.exit(1); };
// every file, except what macOS leaves in folders
const files = (dir, base = '') => fs.readdirSync(path.join(dir, base), { withFileTypes: true }).filter(e => !/^(\.DS_Store$|\._)/.test(e.name)).flatMap(e => e.isDirectory() ? files(dir, path.posix.join(base, e.name)) : [path.posix.join(base, e.name)]).sort();
(async () => {
  const version = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version;
  if (version !== require('../package.json').version) fail('manifest.json and package.json name different versions');
  if (!fs.readFileSync(path.join(ROOT, 'release-files/CHANGELOG.txt'), 'utf8').includes('\n' + version + '\n')) fail('CHANGELOG.txt does not describe ' + version);
  const list = files(EXT), bad = list.filter(f => !(ALLOWED[f.split('/')[0]] || /^$/).test(f)); if (bad.length) fail('not part of a release: ' + bad.join(', '));
  const all = [...list.map(f => [f, path.join(EXT, f)]), ...['INSTALL.txt', 'CHANGELOG.txt', 'NOTICE.txt'].map(f => [f, path.join(ROOT, 'release-files', f)])];
  // private data: this computer's user, the author's name and address, any e-mail address or user folder, and --private words
  const git = k => { try { return execFileSync('git', ['config', k], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return ''; } };
  const words = [os.userInfo().username, git('user.name'), git('user.email')].filter(x => x.length > 3).map(x => new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  words.push(/[\w.+-]+@[\w-]+\.(com|org|net|io)\b/i, /[A-Z]:[\\/]+Users[\\/]/i, /(^|[^\w.-])\/Users\/\w/m, ...(pv < 0 ? [] : fs.readFileSync(args[pv + 1], 'utf8').split(/\r?\n/).filter(Boolean).map(x => new RegExp(x, 'i'))));
  for (const [f, p] of all) { const t = fs.readFileSync(p, 'latin1'); for (const w of words) { const m = t.match(w); if (m) fail('private data in ' + f + ': ' + m[0]); } }

  const { entry, zip } = await import(pathToFileURL(path.join(EXT, 'package/zip.js')).href), entries = [];
  for (const [f, p] of all) entries.push(await entry(NAME + '/' + f, /\.txt$/.test(f) ? Buffer.from(fs.readFileSync(p, 'utf8').replace(/\r?\n/g, '\r\n')) : fs.readFileSync(p)));
  const out = path.join(ROOT, 'release'), file = path.join(out, NAME + '-' + version + '.zip'), tmp = file + '.unverified.zip', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-release-'));
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(tmp, Buffer.from(await zip(entries).arrayBuffer()));
  if (process.platform === 'win32') execFileSync('powershell', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:PXC_ZIP -DestinationPath $env:PXC_DIR'], { env: { ...process.env, PXC_ZIP: tmp, PXC_DIR: dir } }); else execFileSync('unzip', ['-q', tmp, '-d', dir]);
  const got = files(dir); if (got.join() !== all.map(([f]) => NAME + '/' + f).sort().join()) fail('the ZIP does not hold what it should');
  for (const [f, p] of all) if (!/\.txt$/.test(f) && !fs.readFileSync(path.join(dir, NAME, f)).equals(fs.readFileSync(p))) fail(f + ' changed in the ZIP');
  if (!args.includes('--no-tests')) for (const b of ['chromium', ...browsers]) {
    const tests = fs.readdirSync(path.join(ROOT, 'tests/browser')).filter(f => /\.test\.js$/.test(f)).map(f => path.join(ROOT, 'tests/browser', f));
    const run = (...x) => spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...x], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PXC_BROWSER: b, PXC_EXTENSION: path.join(dir, NAME) } });
    const r = run('--test-skip-pattern=' + SPEED, ...tests), n = k => (r.stdout.match(new RegExp('^ℹ ' + k + ' (\\d+)', 'm')) || [])[1];
    console.log(path.basename(b) + ': ' + n('pass') + ' of ' + n('tests') + ' tests passed');
    if (r.status) { console.log(r.stdout.slice(r.stdout.indexOf('failing tests')).slice(0, 4000)); fail('tests in ' + b); }
    // speed: alone, in a fresh browser; what else the computer does can spoil a measurement, never improve it
    let quick = false; for (let i = 1; i <= 3 && !quick; i++) { const s = run('--test-name-pattern=' + SPEED, path.join(ROOT, 'tests/browser/capture.test.js')), w = s.stdout.replace(/\s+/g, ' ').match(/ with \{[^}]*\}/); quick = s.status === 0; console.log('  click delay, try ' + i + ':' + (w ? w[0] : ' not measured') + (quick ? '' : ' (over the limit)')); }
    if (!quick) fail('click delay in ' + b);
  }
  fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(file, { force: true }); fs.renameSync(tmp, file);
  console.log('released ' + file + ' (' + Math.round(fs.statSync(file).size / 1024) + ' KB, ' + all.length + ' files)');
})().catch(e => fail(e.stack));
