# Testing

- [Commands](#commands)
- [Which tests for which change](#which-tests-for-which-change)
- [The tests](#the-tests)
- [What only a person can test](#what-only-a-person-can-test)
- [Validation record](#validation-record)

## Commands

```sh
npm run test:unit                                             # 7 tests, seconds
node --test tests/browser/tabs.test.js                        # one file
node --test --test-name-pattern="marks" tests/browser/refine.test.js     # some of its tests
npm test                                                      # all 70, one at a time, over 5 minutes
```

| Variable | |
|---|---|
| `PXC_BROWSER` | `chromium` (default), `msedge`, or the path of a Chromium browser. Not Google Chrome: it refuses to load extensions this way |
| `PXC_EXTENSION` | The folder to test, for example an extracted ZIP. Default `extension/` |

Several files at once: add `--test-concurrency=1`. Browsers side by side disturb each other's timing.

## Which tests for which change

**Run the least that could fail.** The full suite in three browsers takes about 20 minutes and belongs to a full release, not to a change.

| Changed | Run |
|---|---|
| Documents | None. Check links and facts |
| `serializer.js` | `capture`, `fidelity`, `toolbar` |
| `recorder.js` | `capture`, `session`, `platform` |
| `toolbar.js` | `toolbar`, `platform`, `refine` |
| `marker.js` | `refine`, `session` |
| `worker.js`: tabs, messages | `tabs`, `session` |
| `worker.js`: start, stop, recovery | `session`, `recordings`, `refine` |
| `resources.js`, `complete.js` | `css`, `fidelity`, `saving` |
| `journey.js`, `package.js`, `zip.js` | `package`, `saving`, `session`, `refine` |
| `db.js` | `recordings`, `saving` |
| `popup.js`, `sites.js` | `recordings`, `refine`, `permissions`, `tabs` |
| `recordings.js`, `preview.js` | `recordings`, `refine`, `saving`, `fidelity` |
| `manifest.json` | `platform` (both), `permissions`, `recordings` |
| `theme.css`, wording | `recordings`; look at the pictures in `tests/.out/` |
| `release.js` | `node scripts/release.js --no-tests`, and with `--store <file>`; plant an address in a copy to see the scan fail |
| `store-screenshots.js` | Run it; it checks 1280×800. Look at the pictures |

| Step up to | When |
|---|---|
| **Focused**, Chromium, on the ZIP | A patch release of isolated changes (as 1.0.1) |
| **Full**, Chromium, Edge and Brave, on the ZIP | A minor or major release; changes to capture, storage or tabs (as 1.0.0) |
| **Also by hand** | Changes to permissions, shortcuts, the toolbar; 30 minutes of recording when storage or the session changed |

**Principles**

- See a new test fail without the fix.
- A check that finds nothing must be shown to be able to find something.
- A test that fails sometimes is a finding: repeat it under load before calling it flaky.
- Test what is shipped: the extracted ZIP, not only the folder.
- Automated tests do not show that a real product *looks* right. A person does.

## The tests

| File | Tests | About |
|---|---|---|
| `unit/css` | 5 | Rewriting stylesheets |
| `unit/package` | 1 | Finding the files of a stored screen |
| `unit/platform` | 1 | Shortcuts on both systems |
| `browser/capture` | 10 | Screens before the page reacts, typing, secrets, fidelity, click delay |
| `browser/session` | 12 | Journeys, pause, messages, marks, recovery |
| `browser/saving` | 9 | Completeness before saving, names |
| `browser/toolbar` | 7 | Never captured, never noticed, menus stay open |
| `browser/recordings` | 6 | Version and permissions, updates, full disk, Recordings page, popup |
| `browser/refine` | 6 | Preview clicks, marks again, continuing, tooltips |
| `browser/tabs` | 5 | Tabs that join |
| `browser/fidelity` | 3 | Cookies, preview, related sites (off by default) |
| `browser/permissions` | 3 | The real manifest |
| `browser/platform` | 2 | Control+click |

70 in all: 7 unit, 63 in a browser.

**How it works.** [lib.js](../tests/lib.js) copies the extension to a temporary folder, grants site access in that copy's manifest, as tests cannot answer permission questions (except in `permissions.test.js`), and starts a browser without a window. Pages come from local servers. Recordings are read from IndexedDB, packages by [pxcap.js](../tests/pxcap.js).

## What only a person can test

**Firefox** is not part of the automated tests: Playwright loads extensions only in Chromium. What was run there, and what is left to a person: [Firefox](COMPATIBILITY.md#firefox). **Safari** is not part of the automated tests either: no automation loads extensions there. It was tested by hand by the owner on a Mac ([Safari](COMPATIBILITY.md#safari)).

Google Chrome, permission questions, real shortcuts, the look of real products, sign-in with company accounts, incognito, and [a real Mac](COMPATIBILITY.md#completing-the-validation-on-a-mac).

## Validation record

### Latest

| | 1.0.0: full regression | 1.0.1: focused | 1.0.2: full | 1.1.0: full | 1.2.0: focused |
|---|---|---|---|---| --- |
| Date | 2026-12-11 | 2026-12-11 | 2026-12-17 | 2026-12-19 | 2026-12-19 |
| On | The release ZIP | The release ZIP, from a fresh clone | The store ZIP and the ordinary ZIP, as packaging extracts them. In the working folder, not a fresh clone (the changes are not committed yet) | Both ZIPs, from a fresh clone of the release commit, as packaging extracts them | The three ZIPs, from a fresh clone of the release commit, as packaging extracts them |
| Chromium | 60 of 60 | 49 of 49: `css`, `package`, `platform` ×2, `tabs`, `refine`, `capture`, `toolbar`, `session` | Store ZIP 61 of 61 (the fixed-identity test does not apply to it). Ordinary ZIP 61 of 62: see the finding below. Unit 7 of 7 | Chromium ZIP 62 of 62. Unit 7 of 7 | Chromium ZIP 62 of 62. Unit 7 of 7. Earlier on the branch: the tests the change could break, 54 of 55 (the known tab finding; 0 of 4 against 1 of 4 on 1.1.0, alternating) |
| Edge | 60 of 60 | Not run | Store ZIP 61 of 61 | 62 of 62 | Not run |
| Brave | 60 of 60 | Not run | Store ZIP 61 of 61 | 62 of 62 | Not run |
| Click delay (p95, limit 50 ms) | Chromium 44, Brave 31, **Edge 51–73: over, accepted** | Chromium 28 | Store ZIP, first try each: Chromium 21, Edge 28, Brave 21. Ordinary ZIP: not reached | Chromium 54, then 48. **Edge 66–103 and Brave 52–58: over, accepted**; 1.0.2 was as slow on the same computer (below) | Chromium 33, first try |
| Update | From 0.3.0: recordings and theme kept | From 1.0.0: recordings, settings and own shortcuts kept | The upgrade test passed on the ordinary ZIP (earlier focused run). Not by hand. A store copy is a new installation | The upgrade test passed in each Chromium browser. Firefox: a newer copy loaded over the ZIP kept its recording | The upgrade test passed in Chromium |
| Fresh clone | Installs, tests and packages by itself | The same | Not done | Installs, tests and packages by itself | Installs, tests and packages by itself |
| Packaging | | | Both ZIPs built repeatedly, same bytes. Store ZIP: `manifest.json` at the top, no `key`, `author` set. The scan still refused an address planted in a copy, and the author's address outside the manifest | Built twice, same bytes. Code files equal the commit's; only `manifest.json` and the three text files differ. Chromium ZIP: `key` kept, nothing of Firefox. Firefox ZIP: gecko id kept, no `key`. With Firefox refusing any manifest that warns, the Firefox ZIP loaded, as a ZIP and extracted; the shared manifest was refused (`Warning processing key`), and so was the Chromium ZIP. A planted address was refused. The store ZIP still builds without `key` | Three ZIPs; code files equal the commit's. Chromium: `key`, no Firefox or Safari settings. Firefox: gecko id, no `key`, no Safari settings; loaded with warnings as errors. Safari: `browser_specific_settings.safari`, background script, no `key`, no gecko id |
| New test | | | Related sites off by default (`fidelity`): failed before the change, passes after | None: Playwright cannot load extensions in Firefox; [run there by script](COMPATIBILITY.md#firefox) | None: no automation loads extensions in Safari |
| Screenshots | | | Five, 1280×800, invented product; looked at | |  |
| Google Chrome | By hand, by the owner | Accepted by the owner | Not yet by hand for 1.0.2 | Not by hand for 1.1.0 | Not by hand for 1.2.0 |
| Firefox | | | | **By hand, by the owner, on a real product: worked** (2026-12-19, from the folder `extension`) | **By hand, by the owner: worked** (2026-12-19). By script on the branch: frames, closed shadow DOM, masking, recordings after a restart |
| Mac | Not run | Not run; [simulated and read](COMPATIBILITY.md#how-we-know) | **By hand, by the owner: worked** (reported 2026-12-17; macOS version, browser and extension version not recorded). Automated tests not run on a Mac | Not run | **Safari, by hand, by the owner on a MacBook: worked** (2026-12-19; versions not recorded). Recordings after Safari quits: not reported |

**Finding, 1.0.2, accepted by the owner as a [known limitation](../README.md#known-limitations), not yet explained:** in the ordinary ZIP's packaging run, *tabs the user switches to or opens join…* (`tabs.test.js`) lost one action: the click in a new tab the user opens and uses at once (`t3`, "fresh"). The tab itself joined; only that immediate click was missing. The test then passed 5 times of 5 on that ZIP, alone, and 3 times of 3 on the store ZIP, which has the same code: 1 failure in 10 runs. The tab code did not change in 1.0.2, so the cause predates it; it was not reproduced, and not tried under load. It resembles the 0.3.3 loss of a joining tab's actions ([History](HISTORY.md#bugs-worth-remembering)). The ordinary ZIP was therefore built with `--no-tests`; its extension files equal the store ZIP's apart from the manifest's `key` and `author`.

The 60 exclude the click-delay test, which is measured apart. For 1.0.0 the packaging command stopped at Edge's click delay; the owner waived it, and the remaining checks were run one by one. 1.0.1 was packaged with `--no-tests`, and its tests run separately on the ZIP. For 1.1.0 the packaging command stopped at Edge's click delay, after Chromium and Edge had passed every other test. Run alternately on the same computer the same day, 1.0.2 and 1.1.0 were equally slow: Edge median 58–69 against 58–66 ms, Brave 42–46 against 43–64 ms, over the limit every time. The owner accepted it; Brave's tests and the ZIPs were then checked one by one, and the ZIPs were built with `--no-tests`.

### By subject

| | Result | Version |
|---|---|---|
| **Capture before the page reacts** | 100 of 100: 60 replacements, 40 navigations | 0.1.0, and every full run since |
| **Fidelity** | 99.94–99.95 % similar on a test page, no request made | 0.1.0–1.0.0 |
| **Interaction accuracy** | Real use: every one of 25 clicked elements found in the exported screens | 0.1.0 |
| **Resource recovery** | First real run: 66 % of referenced files. Causes fixed; the next real recording lacked none. Public fonts: 14 of 14, error log empty | 0.1.0; 0.3.4 |
| **Long recording** | 30 minutes, 133 actions, 137 screens: nothing lost | 0.3.1 |
| **A tab joining while its page loads** | 3 of 24 runs lost actions; after the fix none of 30 | 0.3.4 |
| **Export, memory, click speed** | [Performance](PERFORMANCE.md) | |
| **Updates** | 0.3.0 → 0.3.2, 0.3.3, 0.3.4, 1.0.0; 1.0.0 → 1.0.1. A store copy is a new installation, not an update | |

### Accepted by the owner in real use

| | |
|---|---|
| Capture and export of a real enterprise product; a 71-screen recording | 0.1.0, 0.2.0 |
| Interface, toolbar, Recordings page | 0.3.0–0.3.2 |
| Recording across tabs | 0.3.3 |
| Release quality, after two reported observations were fixed | 0.3.4 |
| Use across different products: closed without further dedicated validation | 1.0.0 |
| macOS compatibility changes (not run on a Mac at the time) | 1.0.1 |
| Use on a real Mac, by hand (details not recorded) | Reported 2026-12-17 |
