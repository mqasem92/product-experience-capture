# Windows, macOS, Firefox and Safari

The same ZIP and the same source run on both. Nothing is compiled.

**On a real Mac, the project's owner tested the extension by hand, and it worked** (reported 2026-12-17). The macOS version, chip, browser and extension version of that test, and exactly which steps it covered, were not recorded. **The automated tests have not been run on a Mac.**

## How we know

Four kinds of evidence, not to be mixed:

| | Meaning |
|---|---|
| **Run** | It ran on that system |
| **By hand** | A person used it on that system; no automated test |
| **Simulated** | It ran on Windows, with the browser reporting itself as a Mac |
| **Read** | Established by reading the code and the vendors' documentation |
| **Open** | Not yet established on a real Mac |

| | Windows 11 | macOS |
|---|---|---|
| Install, record, save | Run | **By hand**, by the owner: worked. Which browser was not recorded |
| Microsoft Edge, Brave | Run, up to 1.0.0; 1.0.1 was not run there | Read · **Open** |
| Google Chrome | Run by hand by the project's owner (Chrome refuses automated loading) | Read · possibly the owner's manual test (browser not recorded) |
| Vivaldi, Opera, other Chromium | Not tested | Not tested |
| Permission questions, real shortcuts | Run by hand | Part of the owner's manual test, as far as it used them (not recorded) |
| Shortcuts assigned as in the manifest | Run | Read: Chromium accepts the Mac entry (loading one with an invalid entry is refused) · **Open** |
| A changed default moves, a user's own shortcut stays | Run, by changing the default on Windows | Simulated that way · **Open** |
| Control+click is the right click | Run: it stays a click | Simulated · **Open** |
| Fresh clone, `npm ci`, automated tests, packaging | Run | Read · **Open**: the automated tests have not been run on a Mac |
| Apple Silicon and Intel | | Read: Playwright ships Chromium for both · **Open** |
| Click speed, memory | [Measured](PERFORMANCE.md) | **Open** |

Minimum Chromium is 121 (`minimum_chrome_version`; 120 refuses a manifest that also names Firefox's background script); that version itself was not tested.

## Firefox

The folder `extension` loads in Firefox 153 or later (`strict_min_version`), and so does the release's `-firefox` ZIP, whose manifest leaves out what only Chromium reads. As a temporary add-on, for local use. Not signed by Mozilla, not in its store, no automatic updates. One manifest serves both:

| | Chromium | Firefox |
|---|---|---|
| Background | `service_worker` | `scripts`, the same `worker.js` (each browser ignores the other's key) |
| Identity | `key` | `browser_specific_settings.gecko.id` = `product-experience-capture@local`. **Never change it**: recordings belong to it, as to `key` |
| Closed shadow roots | `chrome.dom.openOrClosedShadowRoot(el)` | `el.openOrClosedShadowRoot`, a property only extensions see |
| Same-origin frames | The frame's recorder uses the top page's snapshot | Frames cannot reach the top page's scripts: the top page's recorder listens in the frame ([how](ARCHITECTURE.md#frames-in-firefox)) |
| Browser in a package | `Microsoft Edge 158` | `Firefox 153` |
| Changing shortcuts | `chrome://extensions/shortcuts` | `commands.openShortcutSettings()` |

**How we know** (2026-12-19, Firefox 162 on Windows 11, headless, driven through WebDriver BiDi by a script outside the repository; the extension's own code, with site access granted in a test copy as `tests/lib.js` does):

| | |
|---|---|
| Loads as a temporary add-on; recording, actions, typing, password masked, stopping, package read by `tests/pxcap.js` with browser `Firefox 162` | Run |
| Closed shadow root captured | Run: missing before the fix, present after |
| Clicks and typing in same-origin frames, also a frame added during the recording: one action each, the whole page as the screen | Run: before the fix, the screen held the frame alone; then each click was recorded twice, until the order of loading was handled |
| Frame of another site: noted as a limit, clicks in it recorded | Run |
| Files: a stylesheet, font and image of another site; an image that needs the user's cookie | Run: all saved |
| Toolbar shown, never captured; a focus marker saved; shortcuts registered; badge | Run |
| The page sees nothing of the extension (no `PXC`, no messages) | Run |
| The background stopped while idle during a recording, then woken by the page | Run: session and actions kept |
| Firefox closed and the add-on loaded again: the same identity, recordings and settings kept | Run |
| Firefox closed during a recording: shown as interrupted afterwards, and continued | Run |
| Click delay | Run on small test pages only (35 ms at most); **not measured on a heavy page** |
| Permission questions, the window opening by itself on a site not allowed, real shortcuts, popup, Recordings page, preview, saving a file | **Open** beyond the owner's test: by hand ([how](USER-GUIDE.md#install-in-firefox)) |
| The release's `-firefox` ZIP: loads with Firefox refusing any manifest that warns; a newer copy loaded over it keeps the recordings | Run (the shared manifest is refused that way: `key`) |
| A real product, from the folder `extension` | **By hand, by the owner: worked** (2026-12-19) |
| macOS | **Open** |

## Safari

Since 1.2.0. **The owner tested by hand by the owner on a MacBook, successfully (reported 2026-12-19)**; which Safari and macOS versions, and which steps the test covered, were not recorded. Nothing was run in Safari by script: no automation loads extensions there. The rest of this section is read from Apple's documentation and MDN's compatibility data.

The release's `-safari` ZIP (and the folder `extension`) loads in Safari 26 or later on macOS (`browser_specific_settings.safari`), through **Settings > Developer > Add Temporary Extension…**, as a folder or a ZIP with `manifest.json` at the top. No Xcode project, no Apple developer account. The release's `-chromium` ZIP has a top folder and no `scripts`, so it is not the one for Safari.

| | Safari, as read | What the extension does |
|---|---|---|
| Background | Uses `background.scripts` when both it and `service_worker` are named; module scripts since 16.4 | The same `worker.js` as an event page, as in Firefox |
| Identity | Not documented for temporary extensions. `key` and `gecko.id` mean nothing to Safari, which ignores unknown keys | Nothing to set |
| `webNavigation.onCreatedNavigationTarget` | **Not supported** | Was called unguarded when the background started, which stopped it: the likely reason the extension did not load. Now skipped; a tab a recorded page opens joins as any other tab does, so in **Ask before including tabs** it waits for **Record this tab too** |
| Closed shadow roots | `chrome.dom.openOrClosedShadowRoot` since Safari 26 | The Chromium path; hence the minimum of 26 |
| Same-origin frames | Whether a frame's script reaches the top page's is not documented | Either way: if it cannot, the Firefox way is used ([how](ARCHITECTURE.md#frames-in-firefox)) |
| Badge colour | `setBadgeBackgroundColor` has no effect | The text still tells the state (`REC`, `II`, `!`, `…`); the green flash and colours are missing |
| Changing shortcuts | No `openShortcutSettings`; before Safari 26 not changeable | **Change** is not shown; the text points to the browser's settings |
| `MacCtrl` in shortcuts | Not listed for Safari | **Open**: the shortcuts may be different or missing |
| Site access | Per site, asked from the toolbar: once, for a day, or always | The same requests as in Chromium; how Safari's "for a day" interacts with a recording is **open** |
| Storage | IndexedDB; `unlimitedStorage` honoured since 16. One report of writes failing near 1.5 GB | Unchanged |
| Saving a file | Link with `download`, from the Recordings page | Unchanged; **open** |
| Browser in a package | | `Safari 26`, from the user agent |

**Temporary means removed.** Apple: "Safari removes temporary extensions after 24 hours or when you quit Safari", and "Allow unsigned extensions" resets on quit. **Whether the recordings come back when the extension is added again is not documented.** If Safari gives each new load another identity, they would not. This is the first thing to test on a Mac; until it is known, save each recording as a file before quitting Safari. Should they be lost, keeping them needs the extension installed for good, which in Safari means an app built with Xcode: to be decided by the owner.

**Firefox, for comparison** (run 2026-12-19, Firefox 162, the extension's identity not pinned): a finished recording was still there after Firefox was closed and the add-on loaded again, with default settings, with *Delete cookies and site data when Firefox is closed*, and with history cleared on closing. Under *Never remember history* every window is private, and the add-on does not run unless allowed there. **Remove** in `about:debugging` deletes the recordings. A loss the owner saw after a restart was not reproduced; its circumstances are not known.

| On a Mac | |
|---|---|
| Loads and records on a real product | **By hand, by the owner: worked** (from the folder `extension` of the branch, as a ZIP with `manifest.json` at the top) |
| Shortcuts, closed shadow DOM, frames, files of other sites, preview, saving a file | Part of the owner's test as far as it used them; not recorded one by one |
| **Recordings after Safari quits and the extension is added again** | **Open**: not reported |
| The `-safari` ZIP of the release itself | Its manifest checked by the packaging; not loaded in Safari (its code files are those tested) |
| Click delay | Open |

## Differences

### Shortcuts

Chromium turns `Ctrl` in a manifest into **Command** on a Mac, and macOS keeps Command+Shift+3, 4, 5 and 6 for screenshots. In 1.0.0, Pause was therefore Command+Shift+3: a Mac took a screenshot **and the recording went on**.

Since 1.0.1 the manifest names `MacCtrl+Shift+1`, `2` and `3` for macOS. All three moved, although only one collided: the same keys on every system, and nobody used to Command for two of them reaches for the third.

On an update the browser moves a default nobody changed, and keeps a shortcut the user set. `tests/unit/platform.test.js` guards the manifest.

### Control+click

On a Mac it is the right click, yet Chromium reports a press of the *left* button with Control held, and no click after it. The recorder would have taken that for a press the page swallowed, and recorded a click; the toolbar for a press on its button, such as Stop. Since 1.0.1 both ignore it on a Mac, recognized by `navigator.platform`.
On Windows, Ctrl+click remains a click.

### Keyboard, for the tests

| Key | Windows | Mac | In tests |
|---|---|---|---|
| Select all, open behind | Ctrl+A, Ctrl+click | Command+A, Command+click | `ControlOrMeta` |
| End | End of the line | Scrolls the page | Select all, then → |
| ↓ on a closed list | Next choice | Opens the list | → |

Read, not run: choosing from a native list by keyboard on a Mac, after it was open for about a second, is recorded as a changed value but not as an action of its own.

### Files

| | Windows | Mac |
|---|---|---|
| Unpacking in `scripts/release.js` | PowerShell `Expand-Archive` | `unzip`, part of macOS |
| What the system leaves in folders | `Thumbs.db`, `desktop.ini` (ignored by Git; packaging stops if one is in `extension/`) | `.DS_Store`, `._*` (ignored by Git and by packaging) |
| User folders the privacy scan finds | `C:\Users\…` | `/Users/…` |
| Line endings | Never converted (`* -text`); the text files in the ZIP get CRLF, which both can open | |

## Prerequisites for development

| | Windows | Mac |
|---|---|---|
| System | Windows 11 | macOS 14 or later, Apple Silicon or Intel |
| Node.js | 24 or later | 24 or later |
| Git | Yes | Yes (Xcode Command Line Tools, or Homebrew) |
| GitHub CLI `gh` | Only to release | Only to release |

The system versions are those Playwright supports.

## Commands

The same on both:

```sh
git clone https://github.com/mqasem92/product-experience-capture.git
cd product-experience-capture
npm ci
npx playwright install chromium
npm run test:unit
```

Only the path of another browser differs:

```sh
# Windows (Git Bash)
PXC_BROWSER="C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe" npm test
# Mac
PXC_BROWSER="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" npm test
```

```powershell
# Windows (PowerShell)
$env:PXC_BROWSER = 'msedge'; npm test; Remove-Item Env:PXC_BROWSER
```

## Completing the validation on a Mac

Done: the owner's manual test (above). Still to do, and to record with the Mac's chip, macOS version, browser and extension version:

1. Install the ZIP in Chrome. Record a short journey, using the three shortcuts, a Control+click on the page and one on the toolbar's Stop. Expect: no screenshot, no extra action, still recording. Save, and look at the preview.
2. The same in Edge and Brave.
3. On a development Mac: `npm ci`, `npx playwright install chromium`, `npm test`, `npm run package`.
4. Write the result into the table above and the [validation record](TESTING.md#validation-record); then update the statements in the [README](../README.md) and `release-files/INSTALL.txt`.
