# Product Experience Capture

A browser extension that records product journeys. You work in a web application as usual; the extension keeps each screen
as it was when you acted, what you did, and what you marked as important, and saves it all as one compact `.pxcap` file.

Screens are kept as page content (HTML, styles, images, fonts), not as video or pictures, so a recording can be turned into
something else later. Everything stays on your computer.

- [What it does](#what-it-does)
- [Browsers](#browsers)
- [Install](#install)
- [Record](#record)
- [Save and share](#save-and-share)
- [Privacy and permissions](#privacy-and-permissions)
- [Known limitations](#known-limitations)
- [Development](#development)

## What it does

| | |
|---|---|
| **Records screens** | Each screen is captured as it was *before* the page reacted to your click or key, so open menus and dialogs are kept |
| **Records actions** | Clicks, typed values, choices, keys, and messages that disappear |
| **Follows you across tabs** | Tabs you visit join the recording, on sites you allowed |
| **Focus markers** | Point at what matters, with an optional note; edit or delete marks while recording |
| **Floating toolbar** | Time, screens, capture, mark, pause, stop. It never appears in a recording |
| **Continue a recording** | Add to an earlier recording; the break between the sessions is marked |
| **Review** | A preview of every screen, with your clicks (blue) and marks (violet); remove screens, edit notes |
| **One file** | `.pxcap`, described in [docs/PXCAP-FORMAT.md](docs/PXCAP-FORMAT.md) |

## Browsers

| Browser | |
|---|---|
| Chromium, Microsoft Edge, Brave | Every release passes the automated tests in each |
| Google Chrome | Supported. Chrome does not let tests load extensions, so it is checked by hand |
| Vivaldi, Opera, other Chromium browsers | Expected to work, not tested |

Version 120 or later, on Windows and macOS (Apple Silicon and Intel). Not for Firefox or Safari.

**macOS:** the same ZIP. The code was reviewed for macOS and the differences are covered by tests on Windows; it has **not yet been run on a Mac**.

## Install

1. Download `product-experience-capture-<version>.zip` from the repository's Releases, and extract it to a folder that will stay where it is.
   Windows: right-click it, **Extract All**. Mac: double-click it (Safari may have extracted it already).
2. Open `chrome://extensions` (`edge://extensions`, `brave://extensions`) and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder `product-experience-capture`, the one that contains `manifest.json`.
4. Pin the extension: the puzzle icon in the browser's toolbar, then the pin.

**Upgrade:** stop any recording, replace the contents of the folder, and press **Reload** on the extensions page.
Do not choose **Remove**: that deletes the recordings stored in the browser.

If Developer mode cannot be turned on, your company manages the browser: ask your IT team.

## Record

1. Open the product, click the extension, choose **Start recording**. A name is optional. The browser asks for access to the site the first time.
2. Work as usual. The toolbar shows the time and the number of screens; drag, minimize or hide it.
3. **Stop**.

| Action | Shortcut | |
|---|---|---|
| Mark focus | Ctrl+Shift+1 | Click what matters; type a note or skip it. Again on the same screen: click a number to edit or delete a mark |
| Capture | Ctrl+Shift+2 | Keeps the screen as it is now, for example a menu that opens on hover |
| Pause or resume | Ctrl+Shift+3 | Nothing is captured while paused |

On a Mac these are the **Control** key (⌃), not Command: ⌃⇧1, ⌃⇧2, ⌃⇧3. Shortcuts you set yourself are kept when you upgrade.

Shortcuts are changed in the browser's extension settings. To add to an earlier recording, choose **Continue existing** before you start.

## Save and share

**Save file** puts one `.pxcap` file in your downloads. If something on the screens could not be collected, for example icons from a site
you have not allowed, you are asked first; nothing incomplete is saved without your consent.

**Review** shows every screen before you save: rename the recording, edit notes, remove screens or marks.

> Record only products and data you are authorized to capture. A recording can hold the business data shown on the screens:
> share the file only with people who may see it.

## Privacy and permissions

- **Local.** No account, server, analytics or AI. Recordings are stored in the browser until you delete them.
- **Only what you start.** Nothing is captured unless you are recording.
- **Files of the page.** The extension downloads the styles, images and fonts the recorded pages show, from where the pages got them. On sites you
  allowed, it asks as the signed-in user; elsewhere, first without cookies.
- **Never saved:** passwords, card fields, hidden values, scripts, cookies, and token-like parts of addresses. Other text on the screen
  **is** saved, including names and account data.

### Automatic tab recording

By default, **a tab you switch to or open joins the recording if you have allowed its site, whichever site that is.** If you once allowed your
mail, visiting it while recording records it.

- Tabs you do not visit stay out. Incognito and ordinary tabs are never mixed.
- On a site you have not allowed, nothing is captured; the extension's window opens and offers to include it.
- **Pause** before you look at something private, remove sites under **Settings > Sites you allowed**, or choose
  **Settings > Tab recording behavior > Ask before including tabs**.

### Permissions

| Permission | Why |
|---|---|
| Access to a site | Asked for each site when you record it. With *Include related sites* on, also for the product's other addresses (`*.example.com`) |
| `scripting`, `activeTab` | To record the page you chose |
| `webNavigation` | To follow the tabs your pages open |
| `storage`, `unlimitedStorage` | To keep recordings on your computer |

## Known limitations

- **Frames:** content inside frames from other sites is not recorded, and clicks inside any frame are not shown in the preview.
- **Menus that open on hover** close when you reach for the toolbar: use the shortcut.
- **Long lists** that load as you scroll: only the rows shown are recorded. A video is shown as its poster.
- **Focus markers** do not reappear for editing after the page is reloaded; they stay in the recording.
- **A site allowed during a recording** is recorded from then on; what you did there before is not.
- **Speed:** the limit is 50 ms added to a click (95th percentile) on a page of 15,000 elements. On an otherwise idle computer: Chromium and Brave 24 to 45 ms,
  Edge 40 to 49 ms, with single runs above the limit. On a busy computer 195 to 300 ms was measured in every browser.
- **Memory:** saving 71 screens takes up to 170 MB for a moment, 213 screens up to 225 MB.
- **macOS:** not yet run on a Mac (see [Browsers](#browsers)).
- **Company-managed browsers** may not allow extensions outside their store.

## Development

Plain JavaScript, Manifest V3, no build step and no runtime dependencies. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it works.

```
extension/       the extension: load this folder as "unpacked"
release-files/   INSTALL, CHANGELOG and NOTICE, which go into the ZIP
scripts/         release.js builds and verifies the ZIP
tests/           unit and browser tests
docs/            architecture and file format
```

You need [Node.js](https://nodejs.org) 24 or later, on Windows 11, or macOS 14 or later (Apple Silicon or Intel). The commands are the same on both.

```sh
npm ci
npx playwright install chromium

npm test                 # everything; opens no windows, takes about 5 minutes
npm run test:unit        # seconds
npm run package          # release/product-experience-capture-<version>.zip, tested as extracted
```

The tests run in Chromium. For another browser, set `PXC_BROWSER` to `msedge` or to the path of a Chromium browser. To test the ZIP in several:

```sh
# Windows
npm run package -- --browser msedge --browser "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe"
# Mac
npm run package -- --browser msedge --browser "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
```

**A new version:** change it in `extension/manifest.json` and `package.json`, and describe it in `release-files/CHANGELOG.txt`; packaging refuses otherwise.
Never change `key` in the manifest: it is the extension's identity, and recordings depend on it.

## Rights

All rights reserved; no license is granted. Third-party notices: [release-files/NOTICE.txt](release-files/NOTICE.txt).
Independent of the makers of the products it records.
