# User guide

Product Experience Capture records what you do in a web product, screen by screen, into one `.pxcap` file. Recordings stay on your computer until you save or delete them; while recording, the extension downloads the files the recorded pages show ([Security](SECURITY.md)).

> Record only products and data you are authorized to capture. A recording can hold the business data shown on the screens.

- [Install, update, remove](#install-update-remove)
- [Record](#record)
- [Tabs and sites](#tabs-and-sites)
- [Mark what matters](#mark-what-matters)
- [Review](#review)
- [Save a file](#save-a-file)
- [Manage recordings](#manage-recordings)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Settings](#settings)
- [Privacy while recording](#privacy-while-recording)

## Install, update, remove

Works in Google Chrome, Microsoft Edge, Brave and other Chromium browsers, version 121 or later, and in Firefox 153 or later, on Windows and macOS. and in Safari 26 or later on macOS.
What was tested where: [Windows and macOS](COMPATIBILITY.md), [Firefox](COMPATIBILITY.md#firefox), [Safari](COMPATIBILITY.md#safari).

### Install from your organization's store

Where your organization has published it in its internal extension store, install it from there like any other extension. It updates by itself.

The store copy is a **separate extension** from one installed from the ZIP: each has its own recordings, and both would claim the same shortcuts. Moving from the ZIP: save the recordings you need as `.pxcap` files, remove the ZIP copy, then install from the store. Recordings saved as files stay usable; they cannot be loaded back into the extension.

### Install from the ZIP

For Chrome, Edge and Brave. Firefox has [its own ZIP](#install-in-firefox).

1. Download `product-experience-capture-<version>-chromium.zip` from the repository's Releases. Up to 1.0.2 it was named `product-experience-capture-<version>.zip`; it is the same extension.
2. Extract it to a folder that will stay where it is. The browser runs the extension from there.
   - **Windows:** right-click the ZIP, **Extract All**.
   - **Mac:** double-click the ZIP. Safari may have extracted it already.
3. Open the extensions page: `chrome://extensions`, `edge://extensions` or `brave://extensions`.
4. Turn on **Developer mode**.
5. Choose **Load unpacked** and select the folder `product-experience-capture`, the one that contains `manifest.json`.
6. Pin the extension: the puzzle icon in the browser's toolbar, then the pin.

### Install in Firefox

For local use. Firefox keeps only add-ons that Mozilla has signed; this one is loaded as a temporary add-on.

1. Download `product-experience-capture-<version>-firefox.zip` from the repository's Releases, and extract it to a folder that will stay where it is. Developers can use the folder `extension` of the repository instead.
2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on…**.
3. Select `manifest.json` in that folder, or the ZIP file itself.
4. Pin the extension: the puzzle icon in the toolbar, then the gear, **Pin to Toolbar**.

Firefox removes a temporary add-on when it closes. **Load it again after each start of Firefox**: its recordings and settings are kept, because the add-on keeps the same identity. A recording that was running is shown as interrupted, and can be continued. Choosing **Remove** in `about:debugging` or `about:addons` deletes the recordings: save the ones you need as files first.

Site access: Firefox asks on **Start recording**, as Chromium does. Sites you allowed are also listed in `about:addons` → the extension → **Permissions**.

### Install in Safari

On a Mac, for local use, as a temporary extension; no Xcode, no Apple developer account.

1. In Safari, choose **Safari > Settings > Advanced** and turn on **Show features for web developers**.
2. In **Settings > Developer**, choose **Add Temporary Extension…**. Allow unsigned extensions when asked.
3. Select the folder extracted from `product-experience-capture-<version>-safari.zip` (the one that contains `manifest.json`), or that ZIP itself. Developers can use the folder `extension` of the repository.
4. In **Settings > Extensions**, turn the extension on, and allow it on the sites you record.

**Safari removes a temporary extension when it quits, and after 24 hours**, and "Allow unsigned extensions" resets when Safari quits: add it again each time. **Whether its recordings come back when it is added again has not been established** ([Safari](COMPATIBILITY.md#safari)): save each recording as a file before you quit Safari.

### Update

From a store: by itself. From the ZIP: by hand.

1. Stop any recording.
2. Replace the contents of the folder with those of the folder `product-experience-capture` in the new `-chromium` ZIP.
3. Press **Reload** on the extension, on the extensions page.

In Firefox: stop any recording, extract the new `-firefox` ZIP, and load its `manifest.json` with **Load Temporary Add-on…**. In Safari: stop any recording, save the recordings you need as files, then add the new `-safari` ZIP with **Add Temporary Extension…**.

Your recordings, settings, allowed sites and shortcuts stay. A shortcut default you never changed may move if a new version changes it.

### Remove

**Remove** on the extensions page deletes the extension **and every recording stored in the browser**. Save the recordings you need first. Files you saved stay.

Versions before 0.3.0 count as another extension: their recordings do not carry over.

## Record

### Start

1. Open the product and click the extension.
2. Optionally type a name.
3. Choose **Start recording**. The first time on a site, the browser asks for access: choose **Allow**. If the window closes, recording starts by itself.

The page reloads first, so unsaved text in it is lost. To prevent that, switch off **Reload the page before recording** in Settings.

### While recording

Work as usual. Each click, entry, choice or key that leads somewhere becomes a screen, captured **as it was before the page reacted**. Open menus and dialogs are therefore kept.

The **floating toolbar** never appears in a recording:

| Part | What it does |
|---|---|
| Time and number | How long, and how many screens. The number turns green when a screen was saved |
| Capture | Keeps the screen as it is now, without an action |
| Mark focus | [Points at what matters](#mark-what-matters) |
| Pause / Resume | Nothing is captured while paused |
| Stop | Ends the recording |
| Minimize / Hide | Shrinks it, or removes it until the next recording. **Show toolbar** in the extension's window brings it back |

Drag it anywhere; it remembers the place. After **Stop** it offers **Save file** and **Review** for 30 seconds.

The extension's icon shows the state:

| Icon | Meaning |
|---|---|
| Red, `REC` or a number | Recording; the number of screens |
| Green, for a moment | A screen was saved |
| Blue number | Files are being collected |
| Grey `II` | Paused |
| Grey number | This tab is not being recorded |
| Orange `!` | This site is not part of the recording |
| Blue `…` | Stopped, saving the last files |

The extension's window shows the latest action, the last screens (violet = marked), counts and size.

**Capture it yourself** when there is nothing to click: a menu that opens on hover (use the shortcut), a list scrolled into place, a result that appears late.

### Stop

Choose **Stop**. The extension waits for the last screen to settle and for files still being collected, at most a minute. You can keep working.

### Continue an earlier recording

In the extension's window choose **Continue existing** and pick one; those of the current site come first. Earlier screens, marks and the recording's identity stay. The break between the sessions is noted in the file.

A recording interrupted by closing the browser also has **Continue** on the Recordings page.

## Tabs and sites

**The browser asks for access site by site**, for the site you record and nothing else. Files a page keeps on another server that could not be had are listed when you save, and the browser then asks for exactly those sites.
**Include related sites** (off unless you switch it on) also asks, when you start, for the product's other addresses: for `app.example.com`, everything under `example.com`.
Read what the browser asks. The rule can be far too broad: for `example.co.uk` it names all of `co.uk`, and for an address shared by many customers, such as `acme.my.example.com`, it names every customer's site under `my.example.com`. Decline, and switch the setting off.

Which tabs join is set under **Settings > Tab recording behavior**:

| | Automatically include tabs (default) | Ask before including tabs |
|---|---|---|
| A tab you switch to or open, on **any** site you allowed | Joins | Stays out |
| A tab a recorded page opened (link, pop-up), within the recording's sites | Joins when you visit it | Joins |
| A tab you do not visit | Stays out | Stays out |
| Site not allowed | Not captured. The icon shows `!`, and the extension's window opens and offers **Include this site**, once per site | Not captured. The icon shows `!`. Choose **Include this site** or **Record this tab too** |

Good to know:

- **Every allowed site counts**, not only the product. If you once allowed your mail, visiting it while recording records it.
- What you did on a site before you allowed it is not recorded.
- Before Chromium 127 the window cannot open by itself; the `!` still shows.
- Incognito and ordinary tabs are never mixed in one recording.
- Browser pages (settings, the store, new tabs) and local files cannot be recorded.

## Mark what matters

Choose **Mark focus**, then click an element. A note is optional. Several marks per screen are fine.

| Key | While marking |
|---|---|
| Click | Mark the outlined element |
| ↑ ↓ | Wider or narrower |
| S, or **Whole screen** | Mark the whole screen |
| Enter | Keep the note (Shift+Enter: new line) |
| Esc | Leave the note without keeping it; again: finish |
| Z or Backspace | Remove the last new mark |

Scrolling works; the page notices nothing else.

**Edit or delete:** open Mark focus again on the same screen. Your marks come back. Click a number, or a marked element, then change the note, or choose **Delete**. After a page reload they no longer come back here, but stay in the recording: edit them under [Review](#review).

## Review

Open **Review**, or **Recordings** (the first icon in the extension's window).

- The large picture is the captured screen, redrawn from what was saved. Nothing in it runs or loads from the internet.
- **Blue outline and dot:** where you clicked. Recordings made before 0.3.2 have the outline only. Keys, drags and clicks inside frames show nothing.
- **Violet, numbered:** your marks.
- Choose a screen below, or use ← and →.

You can **edit notes**, **remove marks**, **remove a screen** (with **Undo**, or later **Bring back removed screens**) and **rename** the recording (the pencil). Clearing the name returns to the page's title.

## Save a file

**Save file** puts one `.pxcap` file in your downloads, named after the recording: `create-a-business-term-20261210-1530.pxcap` (the time is UTC).

It checks first that nothing is missing:

1. Files still being collected are waited for; missing ones are asked for once more.
2. If all are there, it saves.
3. If not, you choose:
   - **Allow and save**, when they come from a site you have not allowed: the browser asks, the files are fetched, then it saves.
   - **Try again**, when they could not be downloaded.
   - **Save without them.** The list then says so.
   - Close (✕): nothing is saved.

The saved file never changes. After changing the recording, or when files were added later (**Save again** appears), save again and use the new file.

> Editing a note after saving does not show a reminder. Save again yourself.

## Manage recordings

| Shown in the list | Meaning |
|---|---|
| Recording now | Stop it first to review it |
| Not saved as a file yet | Only in this browser, or changed since it was saved |
| File saved | You have a file of it |
| File saved without *n* files | You chose to save it incomplete |
| Save again: files were added | The file you saved lacks them |
| Interrupted, can be continued | The browser was closed while recording. Everything up to then is kept |
| Stopped: no space left | The computer was full. Everything up to then is kept |

- **Delete** (the bin) removes a recording from the browser, after asking. Saved files stay.
- Nothing is deleted by itself. **Settings > Storage** shows the total.

## Keyboard shortcuts

| Action | Windows | Mac |
|---|---|---|
| Mark focus | Ctrl+Shift+1 | Control+Shift+1 (⌃⇧1) |
| Capture this screen | Ctrl+Shift+2 | Control+Shift+2 (⌃⇧2) |
| Pause or resume | Ctrl+Shift+3 | Control+Shift+3 (⌃⇧3) |

On a Mac it is the **Control** key, not Command. To change them: **Settings > Keyboard shortcuts > Change**. The toolbar's tooltips show yours.

## Settings

| Setting | Default | |
|---|---|---|
| Reload the page before recording | On | Starts from a clean page |
| Include related sites | Off (since 1.0.2) | Also asks for the product's other addresses. [Read what the browser asks](#tabs-and-sites) |
| Show the floating toolbar | On | |
| Tab recording behavior | Automatically include tabs | [Tabs and sites](#tabs-and-sites) |
| Theme | Light | System, Light or Dark. Also for the toolbar and marking |
| Sites you allowed | | **Remove** takes access away (not while recording) |

## Privacy while recording

- Text on the screen is saved, including names and account data. Passwords, card fields and similar are not: [details](SECURITY.md).
- **Pause** before you look at something private, remove sites you no longer need, or choose **Ask before including tabs**.
- A `.pxcap` file is not encrypted. Share it only with people who may see the data.
