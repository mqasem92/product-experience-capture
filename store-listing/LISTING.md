# Store listing

Text and pictures for publishing in an organization's internal extension store. Generic: the organization's own details (owner, support group, review form) belong in its submission, outside this repository ([Releasing](../docs/RELEASING.md#for-an-organizations-extension-store)).

| | |
|---|---|
| Name | Product Experience Capture |
| Category (suggested) | Productivity |
| Icon | [extension/icons/128.png](../extension/icons/128.png), 128×128 |
| Screenshots | [screenshots/](screenshots), five of 1280×800, made by `node scripts/store-screenshots.js` from an invented product |
| ZIP | `release/product-experience-capture-<version>-store.zip`, made by `scripts/release.js --store` |

## Short description

At most 132 characters (this one: 121).

> Record web product journeys locally: each screen, your actions and marked focus points, saved as one compact .pxcap file.

## Detailed description

> **Product Experience Capture** records journeys through web products you are authorized to capture. You work in the product as usual; the extension keeps each screen as it was when you acted, what you did, and what you marked as important, and saves it all as one compact `.pxcap` file.
>
> **What it does**
> - Keeps each screen *before* the page reacts to your click, so open menus and dialogs are kept
> - Records clicks, typed values, choices and keys, and messages that disappear
> - Follows you across tabs, on sites you allowed
> - Focus markers: point at what matters, with an optional note
> - A floating toolbar that never appears in a recording
> - Review every screen before saving; remove screens, edit notes
>
> **Private by design**
> - Recordings are stored on your computer and leave it only as files you save. No account, server, analytics, telemetry or AI
> - While recording, it downloads the images, fonts and styles the recorded pages show, from those pages' own servers
> - Screens are kept as page content (HTML, styles, images), not as screenshots or video
> - No access to any site at installation: the browser asks for each site, and you can remove access in Settings
> - Fields recognized as passwords, card numbers or one-time codes are masked, and tokens in addresses removed. This is best-effort detection: review a recording before you share it
>
> **Please note:** other text on a recorded screen is saved, including names and business data. Record only what you are authorized to capture, review a recording before sharing it, and pause before you look at something private.
>
> Works in Google Chrome and other Chromium browsers, version 121 or later, on Windows and macOS. On macOS it has been tested by hand.

## Screenshots

| File | Shows |
|---|---|
| `1-ready-to-record.png` | The extension's window, ready to record a product |
| `2-recording.png` | Recording: the window and the floating toolbar |
| `3-mark-focus.png` | Marking what matters, with a note |
| `4-review.png` | The Recordings page: screens, clicks and marks |
| `5-settings-and-sites.png` | Settings: the sites you allowed, storage, version |
