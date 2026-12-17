'use strict';
// Builds and verifies the release ZIP.   npm run package -- [--browser msedge|<path>]… [--private <file>] [--store <file>] [--no-tests]
//
// Only the folders listed here go in. The ZIP is then extracted, compared, scanned for private data, and the browser tests
// run on what was extracted: in Chromium, and in each --browser. It takes its name only when all of that passed.
// --store <file>: the ZIP for a browser store (…-store.zip): manifest.json at the top, no text files, and in its manifest no
// `key` (the store gives the identity) and `author` set to the e-mail address in <file>, a file kept outside the repository.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync, spawnSync } = require('child_process'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), EXT = path.join(ROOT, 'extension'), NAME = 'product-experience-capture';
const ALLOWED = { 'manifest.json': /./, background: /\.js$/, content: /\.js$/, package: /\.js$/, store: /\.js$/, ui: /\.(js|css|html)$/, icons: /\.png$/ };
const args = process.argv.slice(2), browsers = args.flatMap((x, i) => x === '--browser' ? [args[i + 1]] : []), pv = args.indexOf('--private'), st = args.indexOf('--store');
const SPEED = 'delay added to a click', IDENTITY = 'an upgrade and another folder keep every recording';
const fail = m => { console.error('NOT RELEASED: ' + m); process.exit(1); };
// every file, except what macOS leaves in folders
const files = (dir, base = '') => fs.readdirSync(path.join(dir, base), { withFileTypes: true }).filter(e => !/^(\.DS_Store$|\._)/.test(e.name)).flatMap(e => e.isDirectory() ? files(dir, path.posix.join(base, e.name)) : [path.posix.join(base, e.name)]).sort();
(async () => {
  const version = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version;
  if (version !== require('../package.json').version) fail('manifest.json and package.json name different versions');
  if (!fs.readFileSync(path.join(ROOT, 'release-files/CHANGELOG.txt'), 'utf8').includes('\n' + version + '\n')) fail('CHANGELOG.txt does not describe ' + version);
  const list = files(EXT), bad = list.filter(f => !(ALLOWED[f.split('/')[0]] || /^$/).test(f)); if (bad.length) fail('not part of a release: ' + bad.join(', '));
  const author = st < 0 ? null : (fs.readFileSync(args[st + 1], 'utf8').split(/\r?\n/).map(x => x.trim()).find(Boolean) || '');
  if (author !== null && !/^[^\s@"\\]+@[^\s@"\\]+\.[a-z]{2,}$/i.test(author)) fail('the --store file must hold one e-mail address');
  if (author && /@example\.(com|org|net)$/i.test(author)) console.warn('PLACEHOLDER author ' + author + ': build only, not for submission');
  // [name in the ZIP, contents]. A store ZIP has no top folder, and its manifest gives the store what it asks for
  const read = f => /\.txt$/.test(f) ? Buffer.from(fs.readFileSync(f, 'utf8').replace(/\r?\n/g, '\r\n')) : fs.readFileSync(f);
  const storeManifest = () => { const m = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')); delete m.key; return Buffer.from(JSON.stringify({ ...m, author: { email: author } }, null, 2) + '\n'); };
  const all = author === null ? [...list.map(f => [NAME + '/' + f, read(path.join(EXT, f))]), ...['INSTALL.txt', 'CHANGELOG.txt', 'NOTICE.txt'].map(f => [NAME + '/' + f, read(path.join(ROOT, 'release-files', f))])]
    : list.map(f => [f, f === 'manifest.json' ? storeManifest() : read(path.join(EXT, f))]);
  // private data: this computer's user, the author's name and address, any e-mail address or user folder, and --private words
  const git = k => { try { return execFileSync('git', ['config', k], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return ''; } };
  const words = [os.userInfo().username, git('user.name'), git('user.email')].filter(x => x.length > 3).map(x => new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  words.push(/[\w.+-]+@[\w-]+\.(com|org|net|io)\b/i, /[A-Z]:[\\/]+Users[\\/]/i, /(^|[^\w.-])\/Users\/\w/m, ...(pv < 0 ? [] : fs.readFileSync(args[pv + 1], 'utf8').split(/\r?\n/).filter(Boolean).map(x => new RegExp(x, 'i'))));
  // the one exception: the author's address, where it was put (the store manifest's author field)
  for (const [f, b] of all) { let t = b.toString('latin1'); if (author && f === 'manifest.json') t = t.split(JSON.stringify(author)).join('""'); for (const w of words) { const m = t.match(w); if (m) fail('private data in ' + f + ': ' + m[0]); } }

  const { entry, zip } = await import(pathToFileURL(path.join(EXT, 'package/zip.js')).href), entries = [];
  for (const [f, b] of all) entries.push(await entry(f, b));
  const out = path.join(ROOT, 'release'), file = path.join(out, NAME + '-' + version + (author === null ? '' : '-store') + '.zip'), tmp = file + '.unverified.zip', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-release-'));
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(tmp, Buffer.from(await zip(entries).arrayBuffer()));
  if (process.platform === 'win32') execFileSync('powershell', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:PXC_ZIP -DestinationPath $env:PXC_DIR'], { env: { ...process.env, PXC_ZIP: tmp, PXC_DIR: dir } }); else execFileSync('unzip', ['-q', tmp, '-d', dir]);
  const got = files(dir); if (got.join() !== all.map(([f]) => f).sort().join()) fail('the ZIP does not hold what it should');
  for (const [f, b] of all) if (!fs.readFileSync(path.join(dir, f)).equals(b)) fail(f + ' changed in the ZIP');
  const extracted = author === null ? path.join(dir, NAME) : dir;
  if (!args.includes('--no-tests')) for (const b of ['chromium', ...browsers]) {
    const tests = fs.readdirSync(path.join(ROOT, 'tests/browser')).filter(f => /\.test\.js$/.test(f)).map(f => path.join(ROOT, 'tests/browser', f));
    const run = (...x) => spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...x], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PXC_BROWSER: b, PXC_EXTENSION: extracted } });
    // a store ZIP has no `key`: its identity comes from the store, so the test of the fixed identity does not apply to it
    const r = run('--test-skip-pattern=' + SPEED, ...(author === null ? [] : ['--test-skip-pattern=' + IDENTITY]), ...tests), n = k => (r.stdout.match(new RegExp('^ℹ ' + k + ' (\\d+)', 'm')) || [])[1];
    console.log(path.basename(b) + ': ' + n('pass') + ' of ' + n('tests') + ' tests passed');
    if (r.status) { console.log(r.stdout.slice(r.stdout.indexOf('failing tests')).slice(0, 4000)); fail('tests in ' + b); }
    // speed: alone, in a fresh browser; what else the computer does can spoil a measurement, never improve it
    let quick = false; for (let i = 1; i <= 3 && !quick; i++) { const s = run('--test-name-pattern=' + SPEED, path.join(ROOT, 'tests/browser/capture.test.js')), w = s.stdout.replace(/\s+/g, ' ').match(/ with \{[^}]*\}/); quick = s.status === 0; console.log('  click delay, try ' + i + ':' + (w ? w[0] : ' not measured') + (quick ? '' : ' (over the limit)')); }
    if (!quick) fail('click delay in ' + b);
  }
  fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(file, { force: true }); fs.renameSync(tmp, file);
  console.log('released ' + file + ' (' + Math.round(fs.statSync(file).size / 1024) + ' KB, ' + all.length + ' files)');
})().catch(e => fail(e.stack));
