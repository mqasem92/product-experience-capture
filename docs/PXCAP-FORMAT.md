# The .pxcap package, version 1.0

A ZIP file (methods 0 and 8, no encryption). Readers refuse an unknown major version and ignore unknown additions with a warning.

| Entry | Content |
|---|---|
| `manifest.json` | `schema_name: "pxcap"`, `schema_version`, `recording` (`id`, `title`, `host`, `fingerprint`), `recorder`, `states`, `resources`, `missing`, `limits` |
| `timeline.json` | `schema_name: "pxcap-timeline"`, ordered `visits[]` |
| `states/<sha256>.json` | One screen, named by the SHA-256 of the entry |
| `res/<sha256>.<ext>` | One file (CSS, font, image), named by its SHA-256 |
| `intent.json` | Optional: author marks and notes (Phase 2) |
| `visual/` | Optional: screenshots (Phase 3) |

**Resource keys.** Screens and stylesheets refer to a file as `asset:~<key>~`, optionally followed by `#fragment`; a style node refers to
its stylesheet with `css: "<key>"`. `manifest.resources[key]` gives the file. A key not there is in `manifest.missing`.

**Screen.** Nodes: `type` 0 document, 1 doctype, 2 element (`tag`, `attrs`, `children`, `is_shadow_host`, `is_shadow`, `is_style` + `css`,
`frame` = the document inside an iframe), 3 text. Every element has `data-capture-id`, the same in all screens of one page load.
`data-pxc-scroll="x,y"` is a scroll position.

**Visit.** `id`, `state`, `kind` (`action`, `final`, `manual`, `moment`, `outcome`, `resume`), `at`, `page`, `viewport`, and
- `action`: `type` (`click`, `enter`, `select`, `key`, `drag`) and `target` (`id`, `control` = the interactive element around it, `role`, `name`,
  `selector`, `rect` in CSS pixels). The screen is as it was **before** the action.
- `observed.changes`: fields that changed since the previous visit, as visible in this screen (`field`, `label`, `before`, `after`; `redacted` for secrets).

**Fingerprint.** SHA-256 over `timeline.json` and the resource hashes. `intent.json` is not part of it, so editing a note does not change the recording.

**Never included:** passwords, card fields, hidden-input values, scripts, event handlers, token-like URL parameters.
