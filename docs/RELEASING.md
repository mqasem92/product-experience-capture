# Releasing

A release is a ZIP attached to a GitHub Release of the public repository: anyone can download it. Only the owner decides to release.

**Everything pushed is public.** Only the three standard ZIPs, `-chromium`, `-firefox` and `-safari`, are attached to a release. A store's ZIP, its `author` address and an organization's submission documents never go into the repository or a release.

## Version numbers

`major.minor.patch`, the same in `extension/manifest.json`, `package.json` and `package-lock.json`.

| Raise | For |
|---|---|
| patch | Fixes |
| minor | New abilities that keep recordings and packages readable |
| major | Anything that breaks recordings, packages or the extension's identity. Avoid |

A published version is never changed or reused: fix forward with the next one. Changing documents alone is no release.

## Steps

### 1. Prepare

- [ ] The version in all three files (`npm version <x.y.z> --no-git-tag-version` changes two; the manifest by hand).
- [ ] An entry in `release-files/CHANGELOG.txt`, in words for users. Packaging refuses without one.
- [ ] `release-files/INSTALL.txt`, if installing or using it changed.
- [ ] [All affected documents](DEVELOPMENT.md#which-document-for-which-change).
- [ ] Commit, in one piece.

### 2. Build and test, from a fresh clone

A clone proves that nothing uncommitted is needed.

```sh
git clone . ../pxc-release && cd ../pxc-release
npm ci && npx playwright install chromium
```

**Full** (minor, major, or changes to capture, storage, tabs), about 20 minutes:

```sh
# Windows (Git Bash); the Mac's path of Brave is in COMPATIBILITY.md
npm run package -- --browser msedge --browser "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe" --private <file>
npm run test:unit          # packaging runs the browser tests only
```

**Focused** (a patch of isolated changes): package without tests, then run [the tests that matter](TESTING.md#which-tests-for-which-change) on the extracted ZIP:

```sh
node scripts/release.js --no-tests --private <file>
PXC_EXTENSION=<extracted>/product-experience-capture node --test --test-concurrency=1 tests/unit/*.test.js tests/browser/<…>.test.js
```

What `scripts/release.js` does:

1. Versions equal? Changelog entry there?
2. Only allowed kinds of files in `extension/`? (macOS's `.DS_Store` and `._*` are left out.)
3. Private data: e-mail addresses, Windows and macOS user folders, the author's name, and each line of the `--private` file (a list of words, kept **outside** the repository).
4. Builds three ZIPs from the same files, named `….unverified.zip`; extracts each; compares. They differ only in `manifest.json`, which keeps what its browser reads:
   - `-chromium.zip`: `key` (the identity), the service worker, `minimum_chrome_version`; without `browser_specific_settings` and `background.scripts`. A top folder `product-experience-capture/` for **Load unpacked**.
   - `-firefox.zip`: `browser_specific_settings.gecko.id` (the identity), `background.scripts`; without `key`, `minimum_chrome_version` and `background.service_worker`. No top folder: Firefox loads `manifest.json` at the top, or the ZIP itself.
   - `-safari.zip`: `browser_specific_settings.safari` (the minimum version), `background.scripts`; without `key`, `minimum_chrome_version`, `background.service_worker` and `gecko`. No top folder: Safari's **Add Temporary Extension…** takes the folder or the ZIP. Safari gives a temporary extension its identity itself.
5. Unless `--no-tests`: the browser tests on what was extracted from the Chromium ZIP, in Chromium and each `--browser`; then the click delay alone, up to three times. The Firefox and Safari ZIPs are not tested automatically (Playwright loads extensions only in Chromium): test them by hand, as in [Firefox](COMPATIBILITY.md#firefox) and [Safari](COMPATIBILITY.md#safari).
6. Only then, the ZIPs get their names, in `release/`.

`NOT RELEASED: …` says what failed. Close other programs and repeat if it was the click delay.

### 3. Check by hand

Update an installed copy: are recordings and settings still there? Record, save, look at the preview, in Google Chrome, and in Firefox from the Firefox ZIP. See [what only a person can test](TESTING.md#what-only-a-person-can-test).

### 4. Review

- [ ] Look through `git diff v<previous>..HEAD` for names, addresses, recordings, internal details.
- [ ] Record the results in the [validation record](TESTING.md#validation-record) and add the version to [History](HISTORY.md). Commit. If only documents changed since the ZIP was built, it stays valid.

### 5. Publish

```sh
git push origin main
git tag -a v<x.y.z> -m "Product Experience Capture <x.y.z>"
git push origin v<x.y.z>
gh release create v<x.y.z> release/product-experience-capture-<x.y.z>-chromium.zip release/product-experience-capture-<x.y.z>-firefox.zip release/product-experience-capture-<x.y.z>-safari.zip --title "Product Experience Capture <x.y.z>" --notes-file <notes> --verify-tag --latest
```

The notes say, in plain words: what changed, how to install and update, **what was and was not tested**, known deviations. Link with full addresses: relative links do not work in release notes. Existing notes link to the README's *Known limitations*: keep that heading.

### 6. Verify

```sh
gh release download v<x.y.z> -p "*.zip" -D <empty folder>     # compare its SHA-256 with your ZIP's
gh repo view --json visibility                                # PUBLIC, the owner's decision (1.0.2)
```

## For an organization's extension store

The store takes its own ZIP: `manifest.json` at the top, no text files, no `key` (the store gives the identity), and an `author`. These change only in the packaged manifest; `extension/manifest.json` keeps its `key`.

```sh
node scripts/release.js --no-tests --store <file> --private <file>     # <file>: one e-mail address, kept outside the repository
```

It makes `release/product-experience-capture-<x.y.z>-store.zip`. The scan for private data allows that one address, in the manifest's `author` and nowhere else. An `@example.com` address is a placeholder: the build warns, and it is not for submission. Test the store ZIP as the ordinary one, with `PXC_EXTENSION` set to the folder it was extracted to. One test does not apply to it: *an upgrade and another folder keep every recording* proves the identity that `key` fixes, and fails without `key`, as it should. Packaging skips it for a store ZIP; skip it by hand too (`--test-skip-pattern`). The ordinary ZIP keeps it.

**Screenshots** for the listing, 1280×800, from an invented product: `node scripts/store-screenshots.js` → `store-listing/screenshots/`. Look at each before use. Descriptions: [store-listing/LISTING.md](../store-listing/LISTING.md).

**A store copy updates by itself**, so a mistake reaches everyone at once. Every update of a copy published in a store is tested as a full release, and a bad one is fixed by the next version: a store does not go back. Submitting, and the organization's review, are the owner's.

## If a release is bad

Say so in its notes, fix, and publish the next patch. People update by hand, so tell them. Do not delete the tag.

## Never

Publish recordings, change the repository's visibility, add a license, move a tag, or submit to a store without the owner's decision. Never put an organization's names, groups or addresses in the repository: they belong in the submission, outside it.
