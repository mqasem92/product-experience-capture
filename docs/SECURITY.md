# Security and privacy

## Principles

1. **Local.** No account, server, analytics, telemetry or AI. The only requests are downloads of files the recorded pages show. A tool that reads the saved `.pxcap` files is separate, and answers for itself.
2. **Only what the user starts.** Nothing is captured without a running recording, and its state is always visible.
3. **Site by site.** The user grants every site. Installing grants none.
4. **No secrets, as far as they are recognized.** A field recognized as a password or the like never leaves the page it is typed in. Recognition is best effort ([below](#what-is-saved-and-what-never-is)).
5. **No scripts.** Nothing recorded can run.

## Permissions

| In the manifest | Used for | Why it is needed | What it does not allow | Narrower? Without it |
|---|---|---|---|---|
| `storage` | Settings, toolbar position, last recording (`chrome.storage.local`); the running session (`chrome.storage.session`, memory only) | Chrome stops the service worker at any time; the session must survive that | | Nothing narrower. Without: no settings, no recovery |
| `unlimitedStorage` | Recordings in IndexedDB, each file once by hash | With images, fonts and styles a recording reaches hundreds of MB | Anything outside this browser profile | A quota would end long recordings early; a full disk already ends one safely |
| `scripting` | Putting the recorder into recorded tabs; content scripts registered for the recording's sites only, removed when it stops | A screen must be kept inside the page, before the page reacts | Other sites | Already limited to allowed sites and the running recording. Without: nothing can be recorded |
| `activeTab` | The address of the tab whose extension icon was clicked | The window shows the site and asks for exactly it | Other tabs | Already the least. Without: the window cannot tell the site |
| `webNavigation` | Which tab a page opened (`onCreatedNavigationTarget`); the address of the tab in front (`getFrame`) | Journeys cross tabs; without `tabs`, this is how a tab is told apart | Reading pages | `tabs` would ask for more. Without: opened tabs and visited tabs do not join. At installation Chrome warns of it as "Read your browsing history" (from Chrome's documentation; not yet observed at a store installation) |
| `optional_host_permissions` for `http` and `https` | Asking for one site at a time: on **Start recording**, **Include this site**, and on saving for files still missing; removable under **Settings > Sites you allowed** and on the browser's extensions page | Any web product can be recorded; which ones is not known in advance | Access to any site before the user allows it. Installing grants none | A fixed list would limit it to those products. Without: nothing can be recorded |

Not requested: `tabs`, `cookies`, `history`, `debugger`, `downloads`, `notifications`, `host_permissions`, or access to all sites. Not used: capture of the visible tab, of the screen or of video: screens are kept as page content. A test keeps the list so (`recordings.test.js`).

**What a granted site allows:** the recorder runs in its pages while a recording runs, and its files are downloaded as the signed-in user. If the user grants **all sites** on the browser's extensions page, every site counts as allowed.

**Related sites** (a setting, **off** by default since 1.0.2) also asks, on starting or including a site, for the parent of the address: `*.example.com` for `app.example.com`. For an address shared by many customers (`acme.my.example.com`) or a country domain (`example.co.uk`) that names every customer's site, or all of `co.uk`. The browser shows the pattern before granting it; decline it.

**An organization** can limit the sites further with the browser's extension policies (blocked or allowed hosts); the extension needs no change for that.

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

Recordings are kept until the user deletes them: nothing is deleted by itself. Removing the extension deletes them all.

**Identity.** The manifest's `key` fixes the identity of the copy installed from the ZIP. A store gives its copy another identity (the store's ZIP has no `key`), so the two copies do not share recordings ([moving](USER-GUIDE.md#install-from-your-organizations-store)). Store copies update by themselves. In Firefox the identity is `browser_specific_settings.gecko.id`; recordings stay when the temporary add-on is loaded again, and are deleted when it is removed.

Incognito: the extension works there only if the user allows it in the browser. The manifest does not ask for separate storage, so such a recording is kept with the ordinary ones. Established from the code; incognito was tested by simulation only.

## Downloading files

Read-only GET of files the recorded page refers to, at most 6 at once, 20 seconds, 32 MB each. On allowed sites as the signed-in user. Elsewhere without cookies first, and with them only after a refusal (401, 403), which the browser and the server may still deny ([how](ARCHITECTURE.md#files)). A web page in place of a file (a sign-in form) is refused. Nothing is uploaded.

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
