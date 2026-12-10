# Security and privacy

## Principles

1. **Local.** No account, server, analytics or AI. The only requests are downloads of files the recorded pages show.
2. **Only what the user starts.** Nothing is captured without a running recording, and its state is always visible.
3. **Site by site.** The user grants every site. Installing grants none.
4. **No secrets.** Passwords and the like never leave the page they are typed in.
5. **No scripts.** Nothing recorded can run.

## Permissions

| In the manifest | Why | What it does not allow |
|---|---|---|
| `storage`, `unlimitedStorage` | Recordings and settings on this computer | |
| `scripting` | To put the recorder into pages of allowed sites | Other sites |
| `activeTab` | To see the tab whose extension icon was clicked | Other tabs |
| `webNavigation` | To tell which tab a page opened, and whether the site in front is allowed | Reading pages |
| `optional_host_permissions` for `http` and `https` | So that any site *can* be asked for | Access to any site before the user allows it |

Not requested: `tabs`, `cookies`, `history`, `debugger`, `downloads`, `notifications`, or access to all sites. A test keeps it so (`recordings.test.js`).

**`webNavigation`** tells the address of any tab in front. The extension looks at it to decide whether the tab may join, and keeps only the host name of a site it has asked about, in the running session.

## What is saved, and what never is

| Saved | Never saved |
|---|---|
| Visible and hidden text of the page, including names and business data | Passwords, card fields, one-time codes: shown as a fixed row of dots, whatever their length |
| Values typed or chosen in ordinary fields, before and after | Values of hidden and file inputs |
| Images, fonts, styles, canvas pictures | Scripts, event handlers, `meta`, `noscript`, `template`, objects |
| Addresses and titles of recorded pages | Parameters such as `token`, `code`, `session`, `key`, `password` (replaced by `redacted`), user names in addresses |
| Clicks, choices, Enter, Escape, arrows, Ctrl or Command combinations | Other keys as such (a field's resulting value is saved instead) |
| | Cookies, storage, request headers and contents, JSON Web Tokens found in attributes or addresses |

How a secret is recognized ([serializer.js](../extension/content/serializer.js)): `type=password`; `autocomplete` of `cc-*`, `current-password`, `new-password`, `one-time-code`; or a name, id, label or placeholder that says password, secret, token, API key, CVV, card number, SSN, PIN, OTP and the like.

**This is recognition, not proof.** Not caught: a secret displayed as ordinary text, a field with an unrelated name, a rich-text editor, a secret in the path of an address, or in an image. Review a recording before sharing it.

## Where data is

| Where | What | Protection |
|---|---|---|
| IndexedDB `pxc` of the extension | Recordings | The browser profile. Not encrypted by the extension |
| `chrome.storage.local` | Settings, toolbar position, last recording's id | As above |
| `chrome.storage.session` | The running session | Memory only |
| A `.pxcap` file | One recording | None: **not encrypted** |

The full address of a file that failed to download stays in IndexedDB, because its query may select the file. It never enters a package.

Incognito: the extension works there only if the user allows it in the browser. The manifest does not ask for separate storage, so such a recording is kept with the ordinary ones. Established from the code; incognito was tested by simulation only.

## Downloading files

Read-only GET, at most 6 at once, 20 seconds, 32 MB each. On allowed sites as the signed-in user; elsewhere without cookies first ([how](ARCHITECTURE.md#files)). A web page in place of a file (a sign-in form) is refused.

## Containment

- **Messages** are accepted only from the extension itself. Those from pages count only from a recorded tab on a site of the recording, and can only save a capture, pause, resume, stop, or open the Recordings page.
- **The toolbar and marker** live in closed shadow roots. The page cannot read them.
- **The preview** builds screens element by element in a frame with `sandbox="allow-same-origin"` (no scripts), `inert`, under the extension's content policy: scripts only from the extension, images, fonts and styles only from the extension or stored files. `on…` attributes and `srcdoc` are dropped.
- **Text is always inserted as text**, never as HTML, in the extension's own pages.

## For whoever reads a package

Treat it as untrusted: check names, sizes and hashes, refuse unknown major versions, run nothing, fetch nothing. [Reader rules](PXCAP-FORMAT.md#reading-a-package).

## Keeping the repository clean

Recordings (`*.pxcap`, `*.har`), `.env*` and keys are ignored by Git. Packaging refuses a ZIP with e-mail addresses, Windows or macOS user folders, the author's name, or the words in a `--private` file ([Releasing](RELEASING.md)). **It scans the ZIP's files only**: look at documentation and tests yourself.

Never commit recordings, pictures of real products, customer or company names, or code of other projects.

**Found a weakness?** Tell the repository's owner privately; do not put it in an issue others can read.
