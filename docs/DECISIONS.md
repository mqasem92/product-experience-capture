# Decisions

What was chosen, why, and against what. Change one only knowingly, and write the new one here.

## Product

| Decision | Why |
|---|---|
| **An independent extension with one open file format** | It must be useful and maintainable without the application that reads its files. That application can change, or be another |
| **It records; the reader interprets** | Facts and guesses stay apart. With recorded actions a reader no longer has to guess what was clicked: in one real recording, unexplained clicks fell from 22 to none |
| **Not an editor or demo studio** | That is the reader's work. Removing a screen or a note is all |
| **Marks have a place and an optional note, nothing else** | No categories, importance or questionnaires: in the first accepted real use every mark was useful without them |
| **Nothing is invented** | A gap stays a gap. No fabricated screens, transitions or actions |
| **No rules for a single product** | It must work for any web product |
| **Local only** | Recordings hold business data. No server means nothing to trust or breach |
| **All rights reserved, public repository** (public since 1.0.2) | The owner's choice: anyone can download the extension without asking for access. Public is not open source: no license is granted |

## Capture

| Decision | Instead of | Why |
|---|---|---|
| **Page content (DOM, styles, files)** | Video, screenshots | Sharp at any size, small, searchable, can be changed later |
| **A snapshot on press, before the page reacts** | On click, or afterwards | The only moment a menu, dialog or page about to leave is surely as the user saw it |
| **A snapshot per action** | Continuous snapshots, replaying changes | Simple, small, each screen stands alone |
| **Own serializer, after the approach of Playwright's** | Using its code, or rrweb | Needs secrets masked inside the page, files kept apart, stable element ids; no dependency |
| **Provisional, then confirmed or set aside** | Deciding at once | Whether a click meant something is known only afterwards |
| **Files fetched by the extension, stored once by hash** | Inlining them into each screen | A file changed later does not alter an earlier screen; size |
| **Without cookies first where no access was given** | With them | Public servers refuse cookies |
| **Files the page never loaded do not count as missing** | Counting every reference | Unused fonts would raise false alarms |

## Tabs and permissions

| Decision | Instead of | Why |
|---|---|---|
| **Site by site, asked when needed** | All sites at installation | The least that works |
| **Visited tabs join by themselves** (since 0.3.3) | Asking for each | The owner's choice after real use: journeys cross tabs. The earlier way remains as a setting |
| **Any allowed site counts** | Only the product's | Simple to explain. Its price, stated openly: an allowed mail site is recorded too |
| **No `tabs`, `notifications`, `debugger`** | | `webNavigation` and the extension's window suffice; `debugger` shows a warning bar and is far too powerful |
| **The window opens once per site, after 1.2 s** | At once, or always | Sign-in pages pass through |
| **Related sites off by default** (since 1.0.2) | On, as before | Without the public suffix list the parent of an address can be far too broad: all of `co.uk`, or every customer on a shared domain. Files of other servers are asked for site by site when saving. Visited tabs still join (owner's choice, unchanged) |

## Interface

| Decision | Instead of | Why |
|---|---|---|
| **The toolbar inside the page, in a closed shadow root, top layer** | Picture-in-Picture; side panel; a window | Closes with its opener; narrows the page and so changes what is captured; falls behind |
| **It never takes the focus, and ends its events** | | Menus must stay open while it is used |
| **One state at a time in the popup** | A control panel | |
| **Each color has one meaning** | | Blue: action. Violet: marks. Red: recording. Green: saved. Amber: attention |
| **Light by default** (since 0.3.1) | Following the system | The owner's choice; existing users kept theirs |
| **Save asks before saving something incomplete** | Saving and mentioning it | In 0.3.0 one could export an incomplete file unknowingly |
| **In the preview, only evidence** | Guessing where a click was | A wrong mark is worse than none |
| **Control, not Command, for all Mac shortcuts** | Moving only Pause | [Why](COMPATIBILITY.md#shortcuts) |

## Engineering

| Decision | Why |
|---|---|
| **No build step, framework or library** | Nothing to update, audit or break. What is in Git is what runs |
| **The `.pxcap` is read in tests by separate code** | A mistake made twice by the same code would not show |
| **The identity is fixed by the manifest's `key`** | Else an update or moved folder loses recordings |
| **Safari from the same folder and manifest, as a temporary extension** (owner's decision, 2026-12-19; since 1.2.0) | macOS only, local use; no Xcode project, no signing. Its own ZIP, whose manifest keeps only what Safari reads. `browser_specific_settings.safari` asks for Safari 26, the first with closed shadow roots for extensions. Safari-specific code only where Safari lacks something ([Safari](COMPATIBILITY.md#safari)) |
| **Firefox from the same folder and manifest, as a temporary add-on** (owner's decision, 2026-12-19) | Local use only (since 1.1.0). One manifest names both backgrounds, so that the same folder loads in both during development; Chromium's minimum rose to 121 for it. The release makes a ZIP for each, whose manifest keeps only what its browser reads, so that neither warns ([Releasing](RELEASING.md#steps)). No second implementation: the few differences are decided in the code where they arise ([Firefox](COMPATIBILITY.md#firefox)). In Firefox the identity is `gecko.id` |
| **A store gets its own ZIP, made from the same files** (since 1.0.2) | The store wants `manifest.json` at the top, no `key`, and an `author`. These change in the packaged copy only; the `author` comes from a file outside the repository. The store copy therefore has another identity than the ZIP copy |
| **The speed limit is not loosened; the measurement is made fair** | Alone, fresh browser, best of three |
| **History was rewritten once, before the first publication** | To leave out another project's code and private details. Never again |

## Deliberately left out

Screenshots and video · editing or playback of journeys · adding marks after recording · reordering screens · categories of marks · automatic deletion · accounts, sync, analytics, AI · screens captured all the time · Safari through an Xcode app or the App Store · Firefox through Mozilla's signing or store · the public browser stores (an organization's internal store: since 1.0.2) · loading `.pxcap` files back into the extension.

## Deferred

Not implemented. Ideas, with no promise.

| | Note |
|---|---|
| **Automated tests on a real Mac**, and recording the manual test's details | [Steps](COMPATIBILITY.md#completing-the-validation-on-a-mac) |
| Related sites of hosts like `example.co.uk`, when switched on | Asks for all of `co.uk`; needs the public suffix list. Off by default since 1.0.2 |
| Frames of other sites | Would need access to each, and joining their screens |
| More margin for the click delay in Edge | |
| A reminder after editing a note of a saved recording | |
| Marks that come back after a page reload | Only if elements can be matched for certain |
| Google Chrome and Chromium 120 in automated tests | Chrome refuses automated loading |
| Packaging that runs the unit tests too | Today: `npm run test:unit` apart |
| An immediate click in a newly opened tab, lost once in ten test runs (1.0.2) | Accepted as a known limitation; [finding](TESTING.md#validation-record) |
