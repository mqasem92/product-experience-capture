# Architecture

The extension records; whoever reads the file interprets it. Three kinds of information stay apart everywhere: **what the application showed**
(screens), **what the user did** (actions), and **what the author considers important** (marks).

## Parts

| Part | Where | Responsibility |
|---|---|---|
| Serializer | `content/serializer.js` | One synchronous, read-only snapshot of the page; secrets never leave it |
| Recorder | `content/recorder.js` | Detects actions, takes the snapshot before the page reacts, decides what belongs to the journey |
| Marker | `content/marker.js` | Focus markers |
| Toolbar | `content/toolbar.js` | The floating toolbar |
| Worker | `background/worker.js` | The session, tabs, ordering, recovery |
| Resources | `background/resources.js` | Collects the files the screens show, each stored once by SHA-256 |
| Store | `store/db.js` | IndexedDB |
| Package | `package/*.js` | From a recording to a `.pxcap` file ([PXCAP-FORMAT.md](PXCAP-FORMAT.md)) |
| Interface | `ui/*` | Popup, Recordings and Settings pages, preview |

No libraries, web fonts, backend or external services. The manifest's `key` fixes the extension's identity, so that recordings survive upgrades
and a moved folder: **never change it.**

## Capturing

```
start → settled first screen
press → serialize before the page reacts → saved provisionally → click → confirmed as a visit
stop  → settled final screen
```

- **On press, not on click.** A menu that closes or a page that navigates at once is kept as the user saw it.
- **A visit** is one screen and at most one action. Equal screens are stored once. What turns out to mean nothing (a click on an empty area without effect) is set aside, not deleted.
- **An action** on a control always counts; elsewhere only if the screen changed within a second. Typing is one entry per field, with the values before and after. A native list is captured before its choice.
- **Messages that disappear** are captured when shown and kept only if they are gone before the next screen.
- **Settling** (first, final and manual screens): no changes for 400 ms, fonts and visible images ready, no busy indicator, finite animations over; clocks and polling are ignored. After 8 s it captures anyway and says so.
- **A worker can be stopped at any time:** every event is stored before it is acknowledged, and files not yet collected are taken up again. After the browser closes, the recording can be continued.
- **Full storage** ends the recording, keeps what was saved, and lets it be continued.

## Tabs

`settings.tabs` is `auto` (default) or `ask`. `admit()` in the worker adds a tab when it is in front in the focused window, on the same side of the
incognito boundary as the first tab, and on **any** site the user allowed. It is asked on a tab or window change, a page load in front, and a page's
first message (`hello`). Scripts are registered for every allowed site, so a page opened in front is recorded from its start; a page loaded behind is told
to stop, and nothing of it is kept. The answer to `hello` uses the session as it is *after* `admit()`: answered from an older one, a tab that joined meanwhile would stop recording.

On a site that is not allowed: badge "!", and after 1.2 s (sign-ins pass through) `action.openPopup()`, once per site. That needs Chrome 127;
before it, only the badge. The address comes from `webNavigation.getFrame`; only the host name is kept, in the running session.
Rejected: the `notifications` permission, and asking for all sites.

## Drawing on the page without touching it

The toolbar and the marker live in closed shadow roots in the browser's top layer, outside the page's flow. They are excluded from snapshots. The toolbar
loads before the recorder, so its listeners come first and end every event on it: neither the page nor the recorder receives them, and it never takes
the focus. When a modal dialog or popover opens it moves inside, because what is outside would be unreachable or would close it.

Rejected: a Picture-in-Picture window (closes with its opener), a side panel (narrows the page), a separate window (falls behind).

## Focus markers

The screen is captured before anything is drawn, and the page receives no events while marking. The marker remembers in the page what it marked; opened
again, it shows the marks of the same screen. **The same screen** means: the capture is the same apart from scrolling and element ids (elements the page
drew anew are found by their position), or nothing was done since and the marked element is still there. A new mark joins the earlier screen when the
capture is exactly the same. Deleting the last mark of a screen kept only for marks sets it aside. A page load forgets: guessing which new element is which old one would put marks in the wrong place.

## Files

Where the extension has access to a site it asks for a file as the page does, with the user's sign-in. Elsewhere it asks **without cookies first**: public
servers allow any site (`*`), and the browser refuses, and logs, such a request with cookies. Only if that does not give the file, or the server answers
401 or 403, is it asked for with the sign-in. Real failures stay visible in the browser's error log.

A product often keeps its styles on another server that allows no reading from outside. So starting on a site, and including one, both ask for its related sites
(*Include related sites*). Without them a screen can show content that only a stylesheet hides.

## Saving

There is one `save()`, in `ui/recordings.js`, for every way to save:

1. Wait for files still being collected, at most 60 s.
2. `build()` makes the package and lists what the kept screens showed but it lacks. Nothing: saved at once.
3. Ask for each missing file once more.
4. Still missing: the user decides. *Allow and save* asks the browser for exactly those sites; only *Save without them* saves an incomplete file, and the list says so.

Files that arrive after a save mark the recording as outdated. A file the page itself never loaded is not counted. The full address of a failed file is kept in
the browser (its query can select the file) and never enters a package. Stored screens are copied into the ZIP as they are, already compressed.

## Preview

Built element by element from the stored screen in a sandboxed frame: no scripts, no requests. Each file is read once, and every screen that uses it waits
for it. Clicks are drawn only from what was recorded: the element, and the point (`action.at`). Keys, drags, frames and elements not in the capture show nothing.

## Security and privacy

- Permissions: `storage`, `unlimitedStorage`, `scripting`, `webNavigation`, `activeTab`; site access is asked for site by site. No `debugger`, `cookies`, `tabs` or history.
- Never saved: passwords, card fields, hidden-input values, scripts, event handlers, token-like parts of addresses.
- Requests are read-only, for files the recorded pages use. Nothing is sent anywhere.
- The `.pxcap` format refers to every screen and file by its SHA-256; readers should treat a package as untrusted.

## Platforms

The extension and its tools are the same on Windows and macOS; nothing is compiled, and Playwright, the only development dependency, supports Apple Silicon and Intel.
What differs:

- **Shortcuts.** Chromium turns `Ctrl` into Command on a Mac, and macOS keeps Command+Shift+3 to 6 for screenshots. The manifest therefore names `MacCtrl` for macOS, for
  all three shortcuts: the same keys everywhere, and nobody used to Command for two of them reaches for the third. On an upgrade the browser moves a default nobody changed, and keeps a shortcut the user set.
- **Control+click** is the right click on a Mac, but arrives as a press of the left button that no click follows. The recorder would have taken it for a press the page
  swallowed, and the toolbar for a press on its button. Both ignore it there.
- **Packaging** leaves out `.DS_Store` and `._*` files, unpacks with `unzip` instead of PowerShell, and looks for macOS user folders too.
- **Tests** use `ControlOrMeta`, and no key that means something else on a Mac (End; the down arrow on a closed list).

**Checked:** by reading the code, and on Windows with the browser reporting itself as a Mac (`tests/browser/platform.test.js`). **Not checked:** anything on a real Mac.

## Measured

Windows 11 laptop, versions 0.3.1 to 0.3.4.

| | Result | Target |
|---|---|---|
| Delay added to a click, page of 15,800 elements, p95, idle computer | Chromium 24 to 36 ms, Brave 24 to 45 ms, Edge 40 to 49 ms | 50 ms |
| Export, 71 screens | 0.7 to 0.9 s, 118 to 170 MB above idle | 10 s, 200 MB |
| Export, 213 screens | 1.4 to 1.9 s, 177 to 225 MB above idle | 15 s |
| 30 minutes, 133 actions, 137 screens | nothing lost; extension process 31 to 49 MB | nothing lost |

**Deviations.** Edge has the least room: single runs reached 51 to 65 ms, also within the test suite, so packaging measures speed alone and up to three times; the limit is unchanged. On a busy
computer (60 to 90 % load) the delay reached 195 to 300 ms in every browser.

## Testing

`tests/browser` runs the real extension against local test pages. Permission prompts cannot be answered by a test: access is granted in a test copy of the manifest,
except in `permissions.test.js`. Shortcuts, real prompts and Google Chrome are checked by hand. `tests/pxcap.js` reads exported files independently of the extension's own code.

## Left out on purpose

Screenshots and video, editing or playback of journeys, adding marks after recording, reordering screens, automatic deletion.
