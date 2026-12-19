'use strict';
// Builds and verifies the release ZIPs.   npm run package -- [--browser msedge|<path>]… [--private <file>] [--store <file>] [--no-tests]
//
// From the one extension/ folder: …-chromium.zip, …-firefox.zip and …-safari.zip, which differ only in their manifest. Only the folders
// listed here go in. Each ZIP is scanned for private data, extracted and compared; the browser tests run on what was
// extracted from the Chromium ZIP: in Chromium, and in each --browser. The ZIPs take their names only when all of that passed.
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
  // One manifest serves development in every browser. Each package keeps only what its browser reads: Chromium its service
  // worker and `key` (its identity), Firefox its background script and gecko id (its identity), Safari its background script
  // and minimum version (Safari gives a temporary extension its identity itself)
  const read = f => /\.txt$/.test(f) ? Buffer.from(fs.readFileSync(f, 'utf8').replace(/\r?\n/g, '\r\n')) : fs.readFileSync(f);
  const source = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')), json = m => Buffer.from(JSON.stringify(m, null, 2) + '\n');
  const forChromium = ({ browser_specific_settings, ...m }) => ({ ...m, background: { service_worker: m.background.service_worker, type: m.background.type } });
  const forFirefox = ({ key, minimum_chrome_version, ...m }) => ({ ...m, background: { scripts: m.background.scripts, type: m.background.type }, browser_specific_settings: { gecko: m.browser_specific_settings.gecko } });
  const forSafari = ({ key, minimum_chrome_version, ...m }) => ({ ...m, background: { scripts: m.background.scripts, type: m.background.type }, browser_specific_settings: { safari: m.browser_specific_settings.safari } });
  // The Chromium ZIP has a top folder to select with Load unpacked; Firefox and Safari load their ZIP, or the folder it is
  // extracted to, only with manifest.json at the top. A store ZIP has no top folder and no text files, and its manifest gives the store what it asks for
  const packages = author !== null ? [{ suffix: 'store', top: '', texts: false, tests: true, manifest: (({ key, ...m }) => ({ ...m, author: { email: author } }))(forChromium(source)) }]
    : [{ suffix: 'chromium', top: NAME + '/', texts: true, tests: true, manifest: forChromium(source) }, { suffix: 'firefox', top: '', texts: true, tests: false, manifest: forFirefox(source) },
      { suffix: 'safari', top: '', texts: true, tests: false, manifest: forSafari(source) }];
  for (const p of packages) {
    const m = p.manifest, gecko = m.browser_specific_settings && m.browser_specific_settings.gecko;
    if (p.suffix === 'chromium' && (m.key !== source.key || gecko || m.background.scripts)) fail('the Chromium manifest must keep `key` and lose what only Firefox reads');
    if (p.suffix === 'safari' && (m.key || m.minimum_chrome_version || m.background.service_worker || gecko || !m.background.scripts || !m.browser_specific_settings.safari)) fail('the Safari manifest must keep its background script and minimum version, and lose what only Chromium and Firefox read');
    if (p.suffix === 'firefox' && (m.key || m.minimum_chrome_version || m.background.service_worker || m.browser_specific_settings.safari || !gecko || gecko.id !== source.browser_specific_settings.gecko.id)) fail('the Firefox manifest must keep its gecko id and lose what only Chromium reads');
    p.all = [...list.map(f => [p.top + f, f === 'manifest.json' ? json(m) : read(path.join(EXT, f))]), ...(p.texts ? ['INSTALL.txt', 'CHANGELOG.txt', 'NOTICE.txt'].map(f => [p.top + f, read(path.join(ROOT, 'release-files', f))]) : [])];
  }
  // private data: this computer's user, the author's name and address, any e-mail address or user folder, and --private words
  const git = k => { try { return execFileSync('git', ['config', k], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return ''; } };
  const words = [os.userInfo().username, git('user.name'), git('user.email')].filter(x => x.length > 3).map(x => new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  words.push(/[\w.+-]+@[\w-]+\.(com|org|net|io)\b/i, /[A-Z]:[\\/]+Users[\\/]/i, /(^|[^\w.-])\/Users\/\w/m, ...(pv < 0 ? [] : fs.readFileSync(args[pv + 1], 'utf8').split(/\r?\n/).filter(Boolean).map(x => new RegExp(x, 'i'))));
  // the one exception: the author's address, where it was put (the store manifest's author field)
  for (const p of packages) for (const [f, b] of p.all) { let t = b.toString('latin1'); if (author && f === 'manifest.json') t = t.split(JSON.stringify(author)).join('""'); for (const w of words) { const m = t.match(w); if (m) fail('private data in ' + p.suffix + ' ' + f + ': ' + m[0]); } }

  const { entry, zip } = await import(pathToFileURL(path.join(EXT, 'package/zip.js')).href), out = path.join(ROOT, 'release');
  fs.mkdirSync(out, { recursive: true });
  for (const p of packages) {
    const entries = []; for (const [f, b] of p.all) entries.push(await entry(f, b));
    p.file = path.join(out, NAME + '-' + version + '-' + p.suffix + '.zip'); p.tmp = p.file + '.unverified.zip'; p.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxc-release-'));
    fs.writeFileSync(p.tmp, Buffer.from(await zip(entries).arrayBuffer()));
    if (process.platform === 'win32') execFileSync('powershell', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:PXC_ZIP -DestinationPath $env:PXC_DIR'], { env: { ...process.env, PXC_ZIP: p.tmp, PXC_DIR: p.dir } }); else execFileSync('unzip', ['-q', p.tmp, '-d', p.dir]);
    const got = files(p.dir); if (got.join() !== p.all.map(([f]) => f).sort().join()) fail('the ' + p.suffix + ' ZIP does not hold what it should');
    for (const [f, b] of p.all) if (!fs.readFileSync(path.join(p.dir, f)).equals(b)) fail(p.suffix + ' ' + f + ' changed in the ZIP');
  }
  // Playwright loads extensions only in Chromium: the Firefox and Safari packages are tested by hand (docs/COMPATIBILITY.md)
  for (const p of packages) if (!p.tests) console.log(p.suffix + ': no automated browser tests; test it by hand');
  for (const p of packages.filter(p => p.tests)) if (!args.includes('--no-tests')) for (const b of ['chromium', ...browsers]) {
    const author_ = p.suffix === 'store' ? author : null, extracted = path.join(p.dir, p.top);
    const tests = fs.readdirSync(path.join(ROOT, 'tests/browser')).filter(f => /\.test\.js$/.test(f)).map(f => path.join(ROOT, 'tests/browser', f));
    const run = (...x) => spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...x], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PXC_BROWSER: b, PXC_EXTENSION: extracted } });
    // a store ZIP has no `key`: its identity comes from the store, so the test of the fixed identity does not apply to it
    const r = run('--test-skip-pattern=' + SPEED, ...(author_ === null ? [] : ['--test-skip-pattern=' + IDENTITY]), ...tests), n = k => (r.stdout.match(new RegExp('^ℹ ' + k + ' (\\d+)', 'm')) || [])[1];
    console.log(path.basename(b) + ': ' + n('pass') + ' of ' + n('tests') + ' tests passed');
    if (r.status) { console.log(r.stdout.slice(r.stdout.indexOf('failing tests')).slice(0, 4000)); fail('tests in ' + b); }
    // speed: alone, in a fresh browser; what else the computer does can spoil a measurement, never improve it
    let quick = false; for (let i = 1; i <= 3 && !quick; i++) { const s = run('--test-name-pattern=' + SPEED, path.join(ROOT, 'tests/browser/capture.test.js')), w = s.stdout.replace(/\s+/g, ' ').match(/ with \{[^}]*\}/); quick = s.status === 0; console.log('  click delay, try ' + i + ':' + (w ? w[0] : ' not measured') + (quick ? '' : ' (over the limit)')); }
    if (!quick) fail('click delay in ' + b);
  }
  for (const p of packages) {
    fs.rmSync(p.dir, { recursive: true, force: true }); fs.rmSync(p.file, { force: true }); fs.renameSync(p.tmp, p.file);
    console.log('released ' + p.file + ' (' + Math.round(fs.statSync(p.file).size / 1024) + ' KB, ' + p.all.length + ' files)');
  }
})().catch(e => fail(e.stack));
