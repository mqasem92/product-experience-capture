# Product Experience Capture

A browser extension that records product journeys. You work in a web application as usual; the extension keeps each screen
as it was when you acted, what you did, and what you marked as important, and saves it all as one compact `.pxcap` file.

Screens are kept as page content (HTML, styles, images, fonts), not as video or pictures, so a recording can be turned into
something else later. Recordings stay on your computer; the only requests the extension makes are for the files the recorded pages show.

Version 1.2.0, in maintenance. **[All documentation](docs/README.md)**

| I want to… | |
|---|---|
| use it | [User guide](docs/USER-GUIDE.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Security and privacy](docs/SECURITY.md) |
| understand it | [Architecture](docs/ARCHITECTURE.md) · [The .pxcap format](docs/PXCAP-FORMAT.md) · [Decisions](docs/DECISIONS.md) · [History](docs/HISTORY.md) |
| work on it | [Development](docs/DEVELOPMENT.md) · [Testing](docs/TESTING.md) · [Performance](docs/PERFORMANCE.md) · [Windows and macOS](docs/COMPATIBILITY.md) · [Releasing](docs/RELEASING.md) |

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
| **Complete files** | Before saving, it fetches what is missing, and asks if something cannot be had |

## Browsers

| Browser | |
|---|---|
| Chromium | Tested automatically for every release |
| Microsoft Edge, Brave | Tested automatically for full releases, last 1.1.0 |
| Google Chrome | Supported. Chrome does not let tests load extensions, so it is checked by hand |
| Vivaldi, Opera, other Chromium browsers | Expected to work, not tested |
| Firefox | Its own ZIP, as a temporary add-on, for local use. Tested by hand by the owner and by script; the automated tests run in Chromium only ([details](docs/COMPATIBILITY.md#firefox)) |
| Safari (macOS) | Its own ZIP, as a temporary extension, for local use. Tested by hand by the owner; not by script ([details](docs/COMPATIBILITY.md#safari)) |

Chromium 121 or later, Firefox 153 or later, on Windows and macOS; Safari 26 or later on macOS.

**macOS:** the same ZIP. Tested by hand on a real Mac by the project's owner, successfully; the automated tests have not been run on a Mac ([details](docs/COMPATIBILITY.md)).

## Install

**From your organization's internal extension store**, where it is published there: install it like any other extension, and it updates by itself. If you used the ZIP before, save the recordings you need as `.pxcap` files first, then remove that copy: the two are separate extensions, with separate recordings and the same shortcuts.

**From the ZIP** (Chrome, Edge, Brave):

1. Download `product-experience-capture-<version>-chromium.zip` from the repository's Releases, and extract it to a folder that will stay where it is. (Up to 1.0.2 it was `product-experience-capture-<version>.zip`: the same extension.)
2. Open `chrome://extensions` (`edge://extensions`, `brave://extensions`) and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder `product-experience-capture`, the one that contains `manifest.json`.

**Update:** stop any recording, replace the contents of the folder, and press **Reload** on the extensions page.
Do not choose **Remove**: that deletes the recordings stored in the browser.

**In Firefox:** download `product-experience-capture-<version>-firefox.zip` and extract it. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and select `manifest.json` in that folder. Firefox removes a temporary add-on when it closes: load it again after each start ([details](docs/USER-GUIDE.md#install-in-firefox)).

**In Safari** (Mac): download `product-experience-capture-<version>-safari.zip` and extract it. In **Settings > Developer** choose **Add Temporary Extension…** and select that folder. Safari removes it when it quits and after 24 hours: add it again then, and **save your recordings as files before you quit** ([details](docs/USER-GUIDE.md#install-in-safari)).

## Use

1. Open the product, click the extension, choose **Start recording**. The browser asks for access to the site the first time.
2. Work as usual. **Mark focus** points at what matters.
3. **Stop**, then **Save file**: one `.pxcap` file in your downloads. [More](docs/USER-GUIDE.md)

> **Record only products and data you are authorized to capture.** Passwords, card fields and the like are masked when recognized (best effort), and other text on the
> screen **is**, including names and account data. By default **a tab you visit joins the recording if you have allowed its site, whichever site
> that is**: pause before you look at something private. [Security and privacy](docs/SECURITY.md)

## Known limitations

- **Frames:** content inside frames from other sites is not recorded, and clicks inside any frame are not shown in the preview.
- **Menus that open on hover** close when you reach for the toolbar: use the shortcut.
- **Long lists** that load as you scroll: only the rows shown are recorded. A video is shown as its poster.
- **Focus markers** do not reappear for editing after the page is reloaded; they stay in the recording.
- **A site allowed during a recording** is recorded from then on; what you did there before is not.
- **Related sites** (a setting, off by default): for an address such as `example.co.uk` the browser is asked for all of `co.uk`, and for a customer's address on a shared domain, for every customer's. Decline, and leave *Include related sites* off.
- **A click made at once in a newly opened tab** was, once in ten test runs, not recorded; the tab itself joined. Not yet explained ([finding](docs/TESTING.md#validation-record)). If a click matters, wait a moment after a new tab loads, or use **Capture**.
- **Editing a note** after saving does not remind you to save again.
- **Secrets** are recognized by their field; one shown as ordinary text is recorded.
- **Speed:** the limit is 50 ms added to a click on a very heavy page. Edge is at the limit, and a busy computer exceeds it in every browser ([measurements](docs/PERFORMANCE.md#deviations)).
- **Memory:** saving 71 screens takes up to 170 MB for a moment, 213 screens up to 225 MB.
- **macOS:** tested by hand only; the automated tests have not been run on a Mac.
- **Firefox and Safari:** temporary installation only, to be repeated after each start of the browser (Safari: also after 24 hours). Not signed, no automatic updates. **In Safari, whether recordings are kept when the extension is added again has not been established:** save them as files before quitting. Safari shows the badge without its colours ([details](docs/COMPATIBILITY.md#safari)).
- **Company-managed browsers** may not allow extensions outside their store. Installed from the ZIP, there are no automatic updates; from an organization's store, updates come by themselves ([Install](#install)).
- **The store copy is another extension** to the browser than the one from the ZIP: recordings do not move between them. Save the ones you need as files first.

## Development

Plain JavaScript, Manifest V3, no build step and no runtime dependencies. You need [Node.js](https://nodejs.org) 24 or later, on Windows 11, or macOS 14 or later.

```sh
npm ci
npx playwright install chromium
npm run test:unit        # seconds
npm test                 # everything, over 5 minutes
```

Load the folder `extension` as unpacked. Then: [Development](docs/DEVELOPMENT.md). **Documentation is part of every change:** [the rule](docs/DEVELOPMENT.md#definition-of-done).

## Rights

All rights reserved; no license is granted. Third-party notices: [release-files/NOTICE.txt](release-files/NOTICE.txt).
Independent of the makers of the products it records.
