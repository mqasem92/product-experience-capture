# The .pxcap package, version 1.1

A ZIP file (methods 0 and 8, no encryption). Readers refuse an unknown major version and ignore unknown additions with a warning.

| Entry | Content |
|---|---|
| `manifest.json` | `schema_name: "pxcap"`, `schema_version`, `recording` (`id`, `title`, `host`, `fingerprint`), `recorder`, `states`, `resources`, `missing`, `limits` |
| `timeline.json` | `schema_name: "pxcap-timeline"`, ordered `visits[]` |
| `states/<sha256>.json` | One screen, named by the SHA-256 of the entry |
| `res/<sha256>.<ext>` | One file (CSS, font, image), named by its SHA-256 |
| `intent.json` | Optional: what the author marked: `marks[]` with `id`, `visit`, `scope` (`element`, `region`, `screen`), `target` (as an action's; none for a screen), `note` |

**Resource keys.** Screens and stylesheets refer to a file as `asset:~<key>~`, optionally followed by `#fragment`; a style node refers to
its stylesheet with `css: "<key>"`. `manifest.resources[key]` gives the file. A key not there is in `manifest.missing` (`key`, `url` without query, `reason`, `used_by_page`: false = the page itself never loaded it, so nothing visible is lost). `missing` can also name a stylesheet another one imports.

**Screen.** Nodes: `type` 0 document, 1 doctype, 2 element (`tag`, `attrs`, `children`, `is_shadow_host`, `is_shadow`, `is_style` + `css`,
`frame` = the document inside an iframe), 3 text. Every element has `data-capture-id`, the same in all screens of one page load.
`data-pxc-scroll="x,y"` is a scroll position.

**Visit.** `id`, `state`, `kind` (`action`, `final`, `manual`, `moment` = marked by the author, `outcome` = a message that disappeared,
`switch` = the screen left for another tab, `pause` = the screen when the recording was paused, or stopped and continued later), `at`, `tab` (`t1`, `t2`… in order of appearance), `resumed` (there is a gap before it: the recording was paused or continued, or the author removed a screen), `page`, `viewport`, and
- `action`: `type` (`click`, `enter`, `select`, `key`, `drag`) and `target` (`id`, `control` = the interactive element around it, `shown` = what the user sees when that is transparent, `role`, `name`,
  `selector`, `rect` in CSS pixels). The screen is as it was **before** the action.
  Since 0.3.2 also `at`: `[x, y]`, where the pointer was pressed, in CSS pixels of the viewport. Absent for keys, inside frames and in older recordings.
- `observed.navigation`: how this screen was reached from the one before: `load`, `spa` or `tab`. A change of tab is never an action.
- `observed.changes`: fields that changed since the previous visit, as visible in this screen (`field`, `label`, `before`, `after`; `redacted` for secrets).

**Recorder.** `name`, `version` and `browser` (for example `Microsoft Edge 158`): informative only.

**Fingerprint.** SHA-256 over `timeline.json` and the resource hashes. `intent.json` is not part of it, so editing a note does not change the recording.

**Version 1.1** added `tab`, `resumed`, `observed.navigation`, `target.shown`, the kinds `switch` and `pause`, and `intent.json`.

The format has not changed since. From extension version 0.3.1 `recording.title` is the name the user gave, or else the title of the page the recording started on; it is not part of the fingerprint.

**Never included:** passwords, card fields, hidden-input values, scripts, event handlers, token-like URL parameters.
