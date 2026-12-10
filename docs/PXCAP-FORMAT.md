# The .pxcap package, version 1.1

One recording in one file. Written by [package.js](../extension/package/package.js); read independently, for the tests, by [tests/pxcap.js](../tests/pxcap.js).

- [The container](#the-container)
- [manifest.json](#manifestjson)
- [timeline.json](#timelinejson)
- [intent.json](#intentjson)
- [Screens](#screens)
- [Files](#files)
- [Reading a package](#reading-a-package)
- [Versions and compatibility](#versions-and-compatibility)

All JSON is UTF-8. Times are milliseconds since 1970. **?** marks what may be absent.

## The container

A ZIP file, methods 0 (stored) and 8 (deflate). No encryption, folders entries or ZIP64. All entries are dated 1980-01-01.

| Entry | Content |
|---|---|
| `manifest.json` | What the package is and holds. First entry |
| `timeline.json` | The journey |
| `states/<sha256>.json` | One screen, named by the SHA-256 of the entry's uncompressed bytes |
| `res/<sha256>.<ext>` | One file (CSS, font, image), named by its SHA-256. `.bin` when the type is unknown |
| `intent.json` **?** | What the author marked; only if there are marks |

## manifest.json

| Field | |
|---|---|
| `schema_name` | `"pxcap"` |
| `schema_version` | `"1.1"` |
| `notice` | Reminder that the package may hold business data |
| `recording.id` | The same in every file saved from one recording, also after continuing it |
| `recording.title` | The user's name for it, else the title of the page it started on |
| `recording.host` | Where it started |
| `recording.started`, `stopped` **?** | |
| `recording.fingerprint` | Identifies *what was recorded*, see below |
| `recorder` | `name`, `version` (that started the recording), `browser` (for example `Microsoft Edge 158`): informative only |
| `states` | `{ <sha256>: { bytes } }`, uncompressed size |
| `resources` | `{ <key>: { sha256, file, media_type, bytes, kind, url? } }`; `kind` is `file` or `sheet`; `url` is informative, without query |
| `missing` | `[{ key, url?, reason, used_by_page? }]`, see below |
| `limits` | What could not be captured exactly, in words |

**Fingerprint:** SHA-256, in hexadecimal, of these lines joined by a line feed: the SHA-256 of `timeline.json`, then the SHA-256 of every resource, sorted. Screens are covered through the timeline. Title and `intent.json` are not part of it: renaming or editing a note does not change it.

**Missing.** A key that a screen uses and `resources` lacks. `used_by_page: false`: the page itself never loaded the file, so nothing visible is lost. Absent: not known. Can also name a stylesheet that another one imports.

```json
{
  "schema_name": "pxcap", "schema_version": "1.1",
  "notice": "Recorded screens: may contain original business data. Share only with people who may see it.",
  "recording": { "id": "20261210153012-4f1c", "title": "Create a business term", "host": "app.example.com",
                 "started": 1796916612000, "stopped": 1796917212000, "fingerprint": "9b1c…" },
  "recorder": { "name": "Product Experience Capture", "version": "1.0.1", "browser": "Google Chrome 158" },
  "states": { "5e2a…": { "bytes": 184220 } },
  "resources": { "0a1b…": { "sha256": "77fe…", "file": "res/77fe….woff2", "media_type": "font/woff2",
                            "bytes": 21340, "kind": "file", "url": "https://app.example.com/fonts/a.woff2" } },
  "missing": [{ "key": "0c9d…", "url": "https://cdn.example.net/icon.svg", "reason": "HTTP 403", "used_by_page": true }],
  "limits": ["a frame from another site"]
}
```

## timeline.json

`schema_name: "pxcap-timeline"`, `schema_version: "1"`, and `visits`: one screen each, in order, with at most one action.

| Field | |
|---|---|
| `id` | `v1`, `v2`… in this file |
| `state` | The screen's SHA-256. Several visits may share one |
| `kind` | See below |
| `at` | When it was captured |
| `tab` | `t1`, `t2`… in order of appearance |
| `resumed` **?** | `true`: there is a gap before it. The recording was paused or continued, or the author removed a screen |
| `page` | `url` (secrets replaced by `redacted`), `title` |
| `viewport` | `width`, `height` in CSS pixels, `dpr` |
| `action` **?** | What the user did **on this screen**. The screen is as it was **before** the action |
| `observed` | `navigation?`, `changes?`, `settled?` |
| `limits` **?** | As in the manifest, for this screen |

| `kind` | |
|---|---|
| `action` | Has an action |
| `final` | The last screen |
| `manual` | Captured by the user, or the first screen of a recording without actions |
| `moment` | Kept because the author marked it |
| `outcome` | A message that disappeared |
| `switch` | The screen left for another tab |
| `pause` | The screen when the recording was paused, or stopped and continued later |

**Action**

| Field | |
|---|---|
| `type` | `click`, `enter` (typing in a field), `select` (native list), `key`, `drag` |
| `target` | `id` (the element), `control` (the interactive element around it, or `null`), `shown?` (what the user sees where that is transparent), `tag`, `role`, `name`, `selector`, `rect` `[x, y, width, height]`, `in_frame?` |
| `at` **?** | `[x, y]`: where the pointer was pressed, in CSS pixels of the viewport. Not for keys, inside frames, or before 0.3.2 |
| `key` **?** | `Enter`, `Escape`, a space, `ArrowDown`…, `Ctrl+K`, `Meta+K` |
| `to` **?** | `[x, y]`: where a drag ended |

`id`, `control` and `shown` are `data-capture-id`s in the screen. `selector` helps a person; it need not be unique.

**Observed**

| Field | |
|---|---|
| `navigation` | How this screen was reached from the one before: `load` (another page load), `spa` (another address in the same load), `tab`. A change of tab is never an action |
| `changes` | Fields that changed since the previous visit, as visible in this screen: `field`, `kind`, `label`, and `before`, `after` (text, or true/false); `redacted: true` in place of the values for secrets |
| `settled` | Whether the screen had come to rest |

```json
{ "id": "v2", "state": "5e2a…", "kind": "action", "at": 1796916640120, "tab": "t1",
  "page": { "url": "https://app.example.com/terms/new", "title": "New term" },
  "viewport": { "width": 1440, "height": 900, "dpr": 1.25 },
  "action": { "type": "click", "at": [1302, 64],
    "target": { "id": "418", "control": "417", "tag": "span", "role": "button", "name": "Save", "selector": "div > button", "rect": [1268, 48, 72, 32] } },
  "observed": { "navigation": "spa", "changes": [{ "field": "392", "kind": "text", "label": "Name", "before": "", "after": "Customer" }] } }
```

## intent.json

`schema_name: "pxcap-intent"`, `schema_version: "1"`, and `marks`:

| Field | |
|---|---|
| `id` | |
| `visit` | The visit's id |
| `scope` | `element`, `region` (a wider part), `screen` |
| `target` **?** | As an action's, without `control`. None for a screen |
| `note` **?** | The author's words |

## Screens

A tree of nodes:

| `type` | Node | Fields |
|---|---|---|
| 0 | Document | `children` |
| 1 | Doctype | |
| 2 | Element | `tag`, `attrs`, `children`, and below |
| 3 | Text | `text` |

| On an element | |
|---|---|
| `attrs["data-capture-id"]` | On every element; the same in all screens of one page load. Not always a number |
| `attrs["data-pxc-scroll"]` | `"x,y"`: its scroll position |
| `attrs["data-pxc-canvas"]` | This `img` was a canvas |
| `is_style`, `css` | A stylesheet (`tag: "style"`); `css` is the key of its file; `attrs.media` may apply |
| `is_shadow_host` | Has a shadow root |
| `is_shadow` | On the direct children of a shadow root, which come before the ordinary ones |
| `frame`, `frame_size` | On a same-site `iframe`: the document inside, and `[width, height]` |

Form state is in attributes and children: `value`, `checked`, `selected`, the text of a `textarea`. Dialogs and popovers on top carry their place as a `style`.

```json
{ "type": 0, "children": [ { "type": 1 },
  { "type": 2, "tag": "html", "attrs": { "data-capture-id": "1" }, "children": [
    { "type": 2, "tag": "head", "attrs": { "data-capture-id": "2" }, "children": [
      { "type": 2, "tag": "style", "is_style": true, "css": "0f3e…", "attrs": { "data-capture-id": "3" }, "children": [] } ] },
    { "type": 2, "tag": "body", "attrs": { "data-capture-id": "4" }, "children": [
      { "type": 2, "tag": "img", "attrs": { "data-capture-id": "5", "src": "asset:~0a1b…~" }, "children": [] } ] } ] } ] }
```

## Files

Screens and stylesheets refer to a file as `asset:~<key>~`, optionally followed by `#fragment`; a style node by `css: "<key>"`. The key is 28 hexadecimal digits: a hash of the address, **not** the SHA-256 of the content.

Look it up in `manifest.resources[key]`. If it is not there, it is in `manifest.missing`.

Stylesheets are already prepared: imports inlined, addresses replaced by keys, one format per font, `:defined` made to match always.

## Reading a package

1. Treat it as **untrusted**. Accept only the entry names above, refuse duplicates, limit sizes.
2. Refuse an unknown `schema_name` or major version. Ignore unknown fields, kinds and entries, with a warning.
3. Check that every `states` and `res` entry hashes to its name, and that every visit's `state`, mark's `visit` and resource's `file` exists.
4. Draw without running or requesting anything: drop scripts and `on…` attributes even though none are written.
5. Replace keys by the files' own addresses. Leave a missing one empty.
6. Do not treat the recording as complete if `missing` has entries whose `used_by_page` is not `false`.

## Versions and compatibility

| Version | Extension | |
|---|---|---|
| 1.0 | 0.1.0 | First |
| 1.1 | 0.2.0 | Added `tab`, `resumed`, `observed.navigation`, `target.shown`, the kinds `switch` and `pause`, and `intent.json` |
| 1.1 | 0.3.0 | `recorder.browser` |
| 1.1 | 0.3.1 | `recording.title` may be a name the user gave |
| 1.1 | 0.3.2 | `action.at` |

Rules for changes:

- **Additions** that a reader may ignore keep the version, or raise the minor one when a reader should know.
- **Anything that changes the meaning** of what exists, or removes it, raises the major version.
- A change is documented here, and checked by `tests/pxcap.js`, in the same commit.

**Never included:** see [Security](SECURITY.md#what-is-saved-and-what-never-is).
