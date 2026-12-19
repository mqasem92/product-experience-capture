# Development

Plain JavaScript, Manifest V3. No build step, no runtime dependencies: what is in `extension/` is what runs.

## Definition of done

A change is done when **all** of this is true:

- [ ] It does what was asked, and nothing else.
- [ ] A test fails without it and passes with it, where a test is possible.
- [ ] The [tests for the changed part](TESTING.md#which-tests-for-which-change) pass.
- [ ] **Every affected document is updated, in the same commit as the code.**
- [ ] No private data in code, tests, documents or pictures.

**The documentation rule, permanent.** Documentation stays aligned with the implementation. This holds for every feature, fix, architectural change, configuration change and release.

1. Updating documentation is part of the work, not a follow-up.
2. Code and its documentation are committed together.
3. Diagrams, specifications, guides, compatibility, test results, known limitations and changelog must be true.
4. What is outdated or superseded is corrected or removed, not left beside the new.
5. **Never describe something proposed as implemented.** Ideas belong under [Deferred](DECISIONS.md#deferred).
6. Evidence keeps its kind: run, simulated, read, or open ([Windows and macOS](COMPATIBILITY.md#how-we-know)).

The same rule is in [CLAUDE.md](../CLAUDE.md), so that Claude Code sessions follow it.

### Which document for which change

| Change | Update |
|---|---|
| Anything a user sees: wording, button, setting, shortcut | [User guide](USER-GUIDE.md); `release-files/INSTALL.txt` if it is mentioned there |
| A bug a user could meet | [Troubleshooting](TROUBLESHOOTING.md); [History](HISTORY.md#bugs-worth-remembering) if it teaches something |
| A part, message, store or flow | [Architecture](ARCHITECTURE.md), with its diagram |
| The content of a package | [Format](PXCAP-FORMAT.md) and `tests/pxcap.js` |
| A permission, or what is saved or masked | [Security](SECURITY.md) |
| Speed or memory | [Performance](PERFORMANCE.md) |
| A test added or removed | [Testing](TESTING.md) |
| A system or browser | [Windows, macOS, Firefox and Safari](COMPATIBILITY.md) |
| A choice between real alternatives | [Decisions](DECISIONS.md) |
| A limit found or lifted | [README](../README.md#known-limitations) |
| What the interface looks like or says, or what it does in a store's words | [Store listing](../store-listing/LISTING.md); its screenshots made again (`node scripts/store-screenshots.js`) |
| A release | [CHANGELOG.txt](../release-files/CHANGELOG.txt), [validation record](TESTING.md#validation-record), [History](HISTORY.md), the version in [docs/README.md](README.md) |

## Set up

You need Node.js 24 or later and Git; on Windows 11, or macOS 14 or later ([details](COMPATIBILITY.md#prerequisites-for-development)). The repository is public, so cloning needs no sign-in; releasing does (`gh auth login`).

```sh
git clone https://github.com/mqasem92/product-experience-capture.git
cd product-experience-capture
npm ci                             # Playwright, the only development dependency
npx playwright install chromium    # the browser the tests use
npm run test:unit                  # seconds: is everything in place?
```

**Load the extension:** `chrome://extensions`, Developer mode, **Load unpacked**, select the folder `extension`. In Firefox: `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on…**, select `extension/manifest.json`; **Reload** there after a change. Its background script: **Inspect** on the same page. In Safari on a Mac: **Settings > Developer > Add Temporary Extension…**, select the folder `extension`; **Reload** in **Settings > Extensions** after a change; its background script: in the **Develop** menu.

> The development copy has the same identity as the released one. Load only one of them per browser profile. A separate profile keeps your own recordings out of it.

**After a change:** press **Reload** on the extensions page, and reload the page you record. Extension pages need only be reopened.

## The source

```
extension/
  manifest.json
  background/    worker.js (session, tabs, messages), resources.js (files), report.js
  content/       serializer.js, toolbar.js, recorder.js, marker.js: run inside recorded pages
  package/       journey.js, package.js, zip.js, complete.js: from a recording to a file
  store/         db.js: IndexedDB
  ui/            popup, recordings (with settings), report; preview, common, sites, theme
  icons/
release-files/   INSTALL, CHANGELOG and NOTICE, which go into the ZIP
scripts/         release.js builds and verifies the ZIP
tests/
  unit/          no browser
  browser/       the real extension against local test pages
  lib.js         servers, launching, reading recordings, the toolbar
  pxcap.js       reads a .pxcap independently of the extension's code
docs/            this documentation
```

Not in Git: `node_modules/`, `release/`, `tests/.out/` (pictures the tests take), recordings.

Where to start reading: the comment at the top of `background/worker.js`, then `content/recorder.js`, then [Architecture](ARCHITECTURE.md).

**Style:** match the surrounding code: compact, comments for reasons, names in plain words. Text shown to users is short and plain. Everything inserted into a page is text, never HTML.

## Changing it safely

| Never | Because |
|---|---|
| Change `key` or `browser_specific_settings.gecko.id` in the manifest | It is the extension's identity in Chromium, and in Firefox; recordings belong to it |
| Change a store's shape without a migration | Recordings must survive updates |
| Do work in `pointerdown` beyond the snapshot | It delays the user's click; the limit is 50 ms |
| Change the order of the content scripts | The toolbar must come before the recorder |
| Let anything drawn into the page miss `serializer.excluded` | It would appear in recordings |
| Answer from a session read before an `await` | It may have changed: read again, change it only through `edit()` |
| Assume the worker is alive, or keep state only in its memory | The browser stops it at any time |
| Add rules for one product | It must work for any |
| Invent a screen, a transition or an action | Recordings are evidence |
| Add a permission, library or request to a server | Ask the owner first |
| Loosen a limit so that a test passes | Find out why |

| Changing | Mind |
|---|---|
| What a snapshot holds | The preview, the format, and the privacy test (*nothing secret is stored*) |
| `hash()` | It exists twice, in `serializer.js` and `resources.js`, and must be the same |
| Site patterns | Chromium refuses a pattern for both schemes (`*://`) unless the manifest declares it |
| A download | Try it with cookies, without, and refused ([Files](ARCHITECTURE.md#files)) |
| A manifest shortcut | The Mac entry too ([why](COMPATIBILITY.md#shortcuts)) |
| A keyboard test | Keys that mean the same on a Mac ([table](COMPATIBILITY.md#keyboard-for-the-tests)) |

## Debugging

| To see | Open |
|---|---|
| The worker | `chrome://extensions` → the extension → **service worker** |
| Scripts in a page | The page's developer tools → Console → context **Product Experience Capture** |
| The popup | Right-click it → **Inspect** |
| Errors | `chrome://extensions` → **Errors**; recordings also keep their own (`errors`) |
| Stored recordings | Developer tools of the Recordings page → Application → IndexedDB → `pxc` |
| Measurements of the last recording | **Settings > About > Technical report** |
| What a test saw | `tests/.out/` |

In the worker's console, `PXC` gives access to it:

```js
await PXC.session()                                // the running session, or null
await PXC.status()                                 // what the popup shows
await PXC.db.list('recordings')
await PXC.db.all('visits', '20261210153012-4f1c')  // every screen, also those set aside, with the reason
(await PXC.db.all('resources', rec)).filter(r => r.error)
```

| Symptom | Look at |
|---|---|
| An action is missing | Its visit: `kind: 'aside'` and `reason` say why |
| A screen looks wrong | Missing files first (`error`, `lacks`), then `limits` |
| A tab stops recording | What the worker answered to `hello` |
| It fails only sometimes | Two events at once. Repeat the test under load; see [0.3.4](HISTORY.md#bugs-worth-remembering) |

Developer tools keep the worker alive: close them when testing recovery.

## Commits

Small, with code, tests and documents together. The message says what changed for the user, then why. Work from `main`; nothing is published until it is [released](RELEASING.md).

Use a GitHub noreply address as the author: `git config user.email <id>+<name>@users.noreply.github.com`.
