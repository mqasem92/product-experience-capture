# Architecture

The extension records; whoever reads the file interprets it. Three kinds of information stay apart everywhere: **what the application showed**
(screens), **what the user did** (actions), and **what the author considers important** (marks).

Why it is built this way: [Decisions](DECISIONS.md). The output: [the .pxcap format](PXCAP-FORMAT.md).

- [Parts](#parts)
- [How a screen gets into a recording](#how-a-screen-gets-into-a-recording)
- [The session](#the-session)
- [Capturing a screen](#capturing-a-screen)
- [Recognizing an action](#recognizing-an-action)
- [The journey](#the-journey)
- [Tabs](#tabs)
- [Drawing on the page without touching it](#drawing-on-the-page-without-touching-it)
- [Focus markers](#focus-markers)
- [Files](#files)
- [Storage](#storage)
- [Saving](#saving)
- [Preview](#preview)
- [Errors and recovery](#errors-and-recovery)
- [Messages](#messages)

## Parts

```mermaid
flowchart LR
  subgraph page["The recorded page (isolated world)"]
    T[toolbar.js] ~~~ R[recorder.js]
    S[serializer.js]
    M[marker.js]
    R --> S
    M --> R
  end
  subgraph ext["The extension"]
    W[background/worker.js]
    F[background/resources.js]
    D[(IndexedDB)]
    U[popup, Recordings, Settings]
    P[package/*]
  end
  R -- screens, actions --> W
  M -- marks --> W
  T -- pause, stop --> W
  W -- state --> T
  W --> F
  W --> D
  F --> D
  U --> W
  U --> P
  D --> P
  P -- one file --> X[".pxcap"]
  F -. read-only GET .-> N[product's servers]
```

| Part | Where | Responsibility |
|---|---|---|
| Serializer | [content/serializer.js](../extension/content/serializer.js) | One synchronous, read-only snapshot of the page; secrets never leave it |
| Recorder | [content/recorder.js](../extension/content/recorder.js) | Detects actions, takes the snapshot before the page reacts, decides what belongs to the journey |
| Toolbar | [content/toolbar.js](../extension/content/toolbar.js) | The floating toolbar |
| Marker | [content/marker.js](../extension/content/marker.js) | Focus markers |
| Worker | [background/worker.js](../extension/background/worker.js) | The session, tabs, ordering, badge, recovery |
| Resources | [background/resources.js](../extension/background/resources.js) | Collects the files the screens show |
| Report | [background/report.js](../extension/background/report.js) | Measurements of one recording, for the Technical report |
| Store | [store/db.js](../extension/store/db.js) | IndexedDB |
| Journey | [package/journey.js](../extension/package/journey.js) | Which screens a recording keeps, in order. Pure |
| Package | [package/package.js](../extension/package/package.js), [zip.js](../extension/package/zip.js) | From a recording to a `.pxcap` file |
| Completeness | [package/complete.js](../extension/package/complete.js) | Waiting for and retrying files before saving |
| Popup | [ui/popup.js](../extension/ui/popup.js) | One state at a time, drawn from the worker's status every 0.7 s |
| Recordings, Settings | [ui/recordings.js](../extension/ui/recordings.js) | Review, save, continue, delete; settings |
| Preview | [ui/preview.js](../extension/ui/preview.js) | Redraws a stored screen |
| Shared | [ui/common.js](../extension/ui/common.js), [ui/sites.js](../extension/ui/sites.js) | Theme, settings, builders; site patterns |

Manifest V3, plain JavaScript modules, no build step, libraries, web fonts, backend or external services. The manifest's `key` fixes the extension's identity, so that
recordings survive updates and a moved folder: **never change it.** A store's ZIP leaves it out, and the store gives that copy its own identity ([Releasing](RELEASING.md#for-an-organizations-extension-store)).

**Content scripts** are not in the manifest: the worker registers them at run time, for the allowed sites only, in all frames, at `document_start`
(`register`), and puts them into tabs already open (`inject`). **Their order matters:** serializer, toolbar, recorder, marker. The toolbar loads before the recorder so that its listeners come first.

## How a screen gets into a recording

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page
  participant R as Recorder
  participant W as Worker
  participant D as IndexedDB
  U->>R: presses (pointerdown, capture phase)
  R->>R: snapshot, synchronous
  R-->>P: the event goes on, the page reacts
  R->>W: snap (screen, files, changed fields)
  W->>D: state and visit, "provisional"
  W->>W: start collecting files
  U->>R: click
  R->>W: confirm (what was clicked)
  W->>D: visit becomes "action"
  Note over R,W: or aside: kept apart, never exported
```

**On press, not on click.** A menu that closes, or a page that navigates at once, is kept as the user saw it.

## The session

```mermaid
stateDiagram-v2
  [*] --> Recording: start, or continue
  Recording --> Paused: pause
  Paused --> Recording: resume (a gap is noted)
  Recording --> Saving: stop, last tab closed
  Paused --> Saving: stop
  Saving --> Ready: files collected, or 60 s
  Recording --> Full: no space left
  Recording --> Interrupted: browser closed
  Full --> Recording: continue
  Interrupted --> Recording: continue
  Ready --> Recording: continue
```

The running session is one object in `chrome.storage.session`:

| Field | Meaning |
|---|---|
| `rec` | The recording: `YYYYMMDDhhmmss-xxxx`, UTC |
| `tabs`, `current` | Tabs being recorded; the one in front |
| `scope` | Site patterns of this recording |
| `incognito` | Which side of the incognito boundary |
| `started`, `pausedMs`, `paused`, `pausedAt` | For the clock. `pausedMs` starts below zero when a recording is continued |
| `gap` | The next kept screen follows a break |
| `born` | Tabs opened by recorded pages |
| `told` | Sites the user was asked about |
| `stopping` | Stop was chosen |

In Firefox, and in Safari (which prefers `scripts` when both are named), the same `worker.js` runs as a background script, not a service worker; both stop it when idle, too.

**The worker can be stopped by the browser at any time.** So every event is stored before it is acknowledged, the session is changed one edit at a time (`edit`), events are handled in the order received (`queue`), and files not yet collected are taken up again (`recover`). A message that gets no answer is sent once more; saving twice is harmless.

## Capturing a screen

`PXC.serializer.snapshot()` walks the document once and returns a tree, the stylesheets, and the files it refers to. It is synchronous and changes nothing.

| | How |
|---|---|
| Elements | Each gets an id that is the same in every snapshot of one page load |
| Form values | As they are now; secrets masked ([Security](SECURITY.md#what-is-saved-and-what-never-is)) |
| Scrolling | Positions of scrolled elements (`data-pxc-scroll`) |
| Shadow DOM | Open and closed roots (`chrome.dom.openOrClosedShadowRoot`, also in Safari 26; in Firefox `el.openOrClosedShadowRoot`), with adopted stylesheets |
| Styles | The authored text; the live rules where a script added some (CSS-in-JS) |
| Canvas, `blob:` images | Their pixels; noted as a limit where the browser refuses |
| Frames, same site | Their document, inside the tree; an action in one is captured with the whole page ([in Firefox](#frames-in-firefox)). Other sites: noted as a limit |
| Dialogs and popovers on top | Their place on screen is written into their style, as no script will reopen them |
| Comments, scripts, long data attributes (over 2,000 characters) | Left out |

**Settling.** The first, final and manual screens wait until: no changes for 400 ms, fonts and visible images ready, no busy indicator, finite animations over. Clocks and polling, recognized by their regular beat, are ignored. After 8 s it captures anyway and says so (`settled: false`).

## Recognizing an action

| Event | Becomes |
|---|---|
| Press and click on a control | `click`, always |
| Press and click elsewhere | `click`, if the screen changed within 0.9 s |
| Press that no click follows (the page replaced the target) | The same test |
| Press, move more than 10 px, release | `drag`, the same test |
| First edit of a field | `enter`: one action per field; the value is read when the next screen is taken |
| Choice in a native list | `select`, with the screen from before it was opened |
| Enter, Escape, Space, arrows on choices, Ctrl or Command with a key | `key`; Enter that commits a typed value always, the rest by the same test. Not copy, cut, paste, undo, select all |
| A page that leaves within 1.5 s of an unconfirmed press on a control | That action caused it |
| A message (alert, status, toast) shown within 15 s after an action, and gone before the next screen | `outcome`, at most three per action |

**A control** is a link, button, field, an element with such a role, a tab stop or `onclick`; else the outermost element with the hand cursor. Only events made by a person count (`isTrusted`). Actions inside frames are recorded, marked `in_frame`.

A press records the point, the control, and, where the control is transparent, what the user sees (`shown`).

## The journey

Stored **visits** are raw; `journey()` decides what the recording shows. It only leaves things out, it invents nothing:

| Stored kind | In the journey |
|---|---|
| `provisional`, `aside` | No; what was typed on the way is carried to the next screen |
| `initial` | Only if no action followed: the first action's own screen shows the same or later. Page loads before the first action (sign-in, redirects) leave one first screen |
| A screen without an action, followed by the same one with an action | Merged into it, marks included |
| `removed` by the user | No; the next screen follows a gap |
| `final` with a later session after it | Becomes `pause` |
| the rest | Yes, in order of time |

`navigation` tells how a screen was reached: `tab`, `load` (another page load) or `spa` (another address in the same load).

### Frames in Firefox

In Chromium a same-origin frame's recorder reaches the top page's `PXC` and takes its snapshot: the whole page, with one set of element ids. Firefox keeps the content scripts of each frame apart, so there (`globalThis !== window`) the top page's recorder listens in the frame itself. Wherever else a same-origin frame cannot reach the top page's `PXC` (Safari is not documented either way), the frame asks for the same, and the top page then adopts frames on every start. When a frame's recorder starts, it dispatches an event on the top window whose name holds the extension's address (random per profile, unknown to the page); the top page's recorder then listens in every same-origin frame not handled yet (`adopt`) and answers each frame with the same event, after which the frame's recorder stands down. The top page also does this when it starts, for frames whose scripts came first. Its listeners are in place before the frame's own scripts run. Frames of other sites keep their own recorder, as in Chromium.

## Tabs

`settings.tabs` is `auto` (default) or `ask`.

`admit()` adds a tab when it is in front in the focused window, on the same side of the incognito boundary as the first, and on **any** site the user allowed. It is asked on a tab or window change, a page load in front, and a page's
first message (`hello`). Scripts are registered for every allowed site, so a page opened in front is recorded from its start; a page loaded behind is told
to stop, and nothing of it is kept.

> The answer to `hello` uses the session as it is *after* `admit()`. Answered from an older one, a tab that joined meanwhile would stop recording: the bug of 0.3.3.

Under `ask`, a tab joins when a recorded page opened it. Chrome names an "opener" even for a tab the user opened for something else; only `webNavigation.onCreatedNavigationTarget` tells them apart.

**Leaving a tab** captures what it shows, if not recorded yet (`switch`).

**On a site that is not allowed:** badge `!`, and after 1.2 s (sign-ins pass through) `action.openPopup()`, once per site. That needs Chromium 127; before it, only the badge.

## Drawing on the page without touching it

The toolbar and the marker live in closed shadow roots in the browser's top layer (`popover="manual"`), outside the page's flow.

- **Never captured:** their elements are in `serializer.excluded`.
- **Never noticed:** the toolbar's listeners come first and end every event on it; neither the page nor the recorder receives them.
- **Nothing closes:** it never takes the focus. When a modal dialog or popover opens it moves inside, because what is outside would be unreachable, or would close it.
- On a Mac, Control+click is ignored ([why](COMPATIBILITY.md#controlclick)).

## Focus markers

The screen is captured before anything is drawn, the recorder is held, and the page receives no events while marking. A screen kept only for its marks is a `moment`.

**Showing marks again.** The page's memory holds each mark with two fingerprints of its screen. Opened again, the marker shows the marks of the *same screen*:

- the capture is the same apart from scrolling and element ids (elements the page drew anew are found by their position), or
- nothing was done since, and the marked element is still there.

The stored marks decide what still exists. A new mark joins the earlier screen only when the capture is exactly the same. Deleting the last mark of a `moment` sets the screen aside.

A page load forgets: guessing which new element is which old one would put marks in the wrong place.

## Files

A screen refers to files by key (`asset:~key~`), a hash of the address. [resources.js](../extension/background/resources.js) turns keys into bytes, stored once by SHA-256.

```mermaid
flowchart TD
  A[a file is needed] --> B{is its site allowed?}
  B -- yes --> C[ask with the user's sign-in]
  B -- no --> D[ask without cookies]
  C -- fails --> D2[ask without cookies]
  D -- "fails, or 401/403" --> E[ask with the sign-in]
  C -- ok --> S[(stored by SHA-256)]
  D -- ok --> S
  D2 -- ok --> S
  E -- ok --> S
  D2 -- fails --> X["noted as missing, asked for again when saving"]
  E -- fails --> X
```

- **Why without cookies first:** a public server allows any site (`*`); the browser refuses such an answer to a request *with* cookies, and logs an error.
- **401 or 403** is asked again past the browser's cache (`reload`), which may hold the refusal.
- **Stylesheets** are rewritten: `@import` inlined with its media and layer, addresses become keys, one font format kept, `:defined` neutralized (no custom element is ever defined offline).
- **Limits:** 6 at once, 20 s, 32 MB. A web page in place of a file is refused.
- **"The page loaded it":** the recorder notes which files the page itself loaded (`PerformanceObserver`). A missing file the page never loaded, such as a declared but unused font, is listed but not counted.

A product often keeps styles on another server that allows no reading from outside. With the setting `related` on (off by default since 1.0.2), starting on a site and including one both ask for its related sites too (`siteAccess`). With it off, such a file is listed as missing, and saving asks for exactly its site (`blocked()` in `complete.js`). Without a stylesheet a screen can show content that only styles hide.

## Storage

IndexedDB `pxc`, version 2. Every key starts with the recording's id, so a recording is listed or deleted as a whole.

| Store | Key | Holds |
|---|---|---|
| `recordings` | `[rec]` | `title`, `name?`, `host`, `started`, `stopped?`, `ms?`, `extension` (version), `loaded` (files the page loaded), `errors?`; `saved?`, `without?`, `outdated?`; `interrupted?`, `full?` |
| `visits` | `[rec, id]` | `at`, `tab`, `state` (SHA-256), `kind`, `url`, `title`, `viewport`, `changes`, `limits`, `probe` (timing, size), `action?`, `settle?`, `resumed?`, `reason?`, `removed?`. The id is `<page load>-<n>` |
| `states` | `[rec, sha]` | A screen: gzip of its JSON |
| `resources` | `[rec, key]` | `kind` (`file`, `sheet`), `url` (without query), `sha`, `mime`, `bytes`; or `pending` + `request`; or `error` + `retry`; `lacks` (imports that failed) |
| `blobs` | `[rec, sha]` | A file's bytes |
| `marks` | `[rec, id]` | `visit`, `scope`, `target?`, `note`, `at` |

`chrome.storage.local`: `settings` (`reload`, `related`, `toolbar`, `tabs`, `theme`), `toolbar` (`x`, `y`, `mini`, `hidden`), `last`, `fresh` (a recording just finished).
`chrome.storage.session`: `session`, `pending` (what is waiting for a permission answer).

**Changing a store's shape:** raise the version in `open()` and migrate in `onupgradeneeded`. Recordings must survive updates.

## Saving

There is one `save()`, in `ui/recordings.js`, for every way to save:

```mermaid
flowchart TD
  A[Save file] --> B[wait for files being collected, up to 60 s]
  B --> C[build the package, list what it lacks]
  C --> D{anything missing?}
  D -- no --> S[download]
  D -- not asked again yet --> E[ask for each once more] --> C
  D -- still --> Q{the user}
  Q -- "Allow and save, or Try again" --> E
  Q -- Save without them --> S2["download, and the list says so"]
  Q -- close --> N[nothing saved]
```

Files that arrive after a save mark the recording as outdated. Stored screens are copied into the ZIP as they are, already compressed. The ZIP has fixed dates and no ZIP64: below 4 GB.

## Preview

Built element by element from the stored screen, in a sandboxed frame: no scripts, no requests ([containment](SECURITY.md#containment)). Each file is read once, and every screen that uses it waits for it: without that, a screen opened while another loads would be drawn without styles.

Clicks are drawn only from what was recorded: the element, and the point (`action.at`), placed inside the element. Keys, drags, frames and elements not in the capture show nothing.

## Errors and recovery

| What happens | What the extension does |
|---|---|
| The worker is stopped mid-recording | Goes on with the stored session; unfinished files are taken up again |
| The browser closes, or the extension is reloaded, while recording | Marks the recording interrupted at the next start; it can be continued |
| No space left (`QuotaExceededError`) | Ends the recording, keeps what was saved, says so |
| An event handler fails | The error is noted in the recording (`errors`); recording goes on; the popup warns |
| A file fails | Noted; asked for again when saving |
| A page no extension may enter | The tab is dropped from the recording |
| The popup closes during a permission question | `pending` is kept for 60 s; `permissions.onAdded` goes on from there |
| The last tab closes | The recording stops |
| The extension is updated while a page is open | Old scripts notice (`chrome.runtime.id` is gone) and stop |

**Known edge cases**

- A choice in a native list opened by keyboard, made after about a second, is a changed value but not an action.
- `relatedSite()` drops the first label of a host with three or more: `example.co.uk` gives `*.co.uk`, and `acme.my.example.com` gives every customer under `my.example.com`. Far too broad; hence off by default (1.0.2). The browser shows the pattern before granting it.
- Editing a note does not mark a saved recording as changed.
- Times in recording ids and file names are UTC.
- The size shown for a recording is an estimate: stylesheets count as a fifth of their size.
- `recorder.version` in a package is the version that *started* the recording, not the one that saved it.

## Messages

To the worker. `{ to: 'page', … }` goes the other way.

| From | `t` | Meaning |
|---|---|---|
| Page | `hello` | "Am I being recorded?" → `{ recording, rec?, initial? }` |
| | `snap`, `confirm`, `aside` | A provisional screen; it belongs to the journey; it does not |
| | `mark`, `unmark`, `marks` | Save or delete a mark; which of these still exist |
| | `bar`, `do` | What should the toolbar show; pause, resume, stop, save, review |
| | `error` | Something failed in the page |
| Extension pages | `start`, `stop`, `pause`, `resume`, `capture`, `mark`, `include` | Control |
| | `status`, `recordings` | What to show |
| | `rename`, `discard`, `seen`, `settled`, `await-permission` | Housekeeping |
| Worker → page | `start`, `stop`, `state`, `mark`, `bar` | Begin; end; capture now; open the marker; the toolbar's content |

Pages answer `{ recording: false }` by stopping.
