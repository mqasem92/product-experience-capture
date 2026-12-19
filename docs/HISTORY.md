# History

From first idea to maintenance. What each version changed for users: [CHANGELOG.txt](../release-files/CHANGELOG.txt). Why things are as they are: [Decisions](DECISIONS.md).

## Milestones

Work up to 1.0.1 took place on 10 and 11 December 2026.

| Milestone | Version | Outcome |
|---|---|---|
| Initial assessment | | Earlier ways of recording gave no reliable record of what the user did, only screens from which it had to be guessed. Decision: an independent extension with its own format |
| **Phase 0:** is it feasible? | | Synchronous capture, action detection, file collection. The question that decided it: can a screen be kept before the page reacts, without the user noticing? 100 of 100, 27 ms. Accepted |
| **Phase 1:** end to end | 0.1.0 | The `.pxcap` format 1.0; a real recording exported and used. Accepted |
| **Phase 2:** reliable capture | 0.2.0 | Tabs and sites, pause, manual capture, focus markers, messages that disappear, recovery; format 1.1. Accepted with real recordings |
| **Phase 3:** quality and distribution | 0.3.0 | New interface, floating toolbar, Recordings page, fixed identity, release build, Edge and Brave |
| … refinements after acceptance tests | 0.3.1 | Complete files before saving, names, light theme |
| | 0.3.2 | Clicks in the preview, marks managed, continuing a recording |
| | 0.3.3 | Visited tabs join |
| | 0.3.4 | Release quality: three bugs found and fixed. Accepted |
| … official release | **1.0.0** | Same as 0.3.4. Project made independent, documented, history cleaned, published to a private repository (public since 1.0.2) |
| **Phase 4:** across products | 1.0.0 | Closed on the owner's real use, without dedicated validation |
| **macOS compatibility** | **1.0.1** | Shortcuts, Control+click, tests, packaging, instructions. Not run on a Mac. Accepted |
| **Closure** | | This documentation. Maintenance begins |
| **Internal store readiness** | **1.0.2** | Repository made public, so the ZIP can be downloaded without access. Related sites off by default; a store ZIP (no `key`, an `author`); store listing and screenshots; permissions justified one by one. Prepared on 17 December 2026 |
| **Firefox support** | **1.1.0** | The same folder in Firefox 153+, as a temporary add-on: closed shadow roots, same-origin frames, browser name. One shared manifest; a ZIP per browser family. Tested by hand by the owner on a real product. 19 December 2026 |
| **Safari support** | **1.2.0** | The same folder in Safari 26+ on macOS, as a temporary extension: the one call Safari lacks made optional, frames handled whichever way Safari isolates them, browser name. A third ZIP. Tested by hand by the owner on a MacBook. 19 December 2026 |

## Bugs worth remembering

| Found in | What happened | Cause | Fix |
|---|---|---|---|
| Phase 0 | Clicks delayed by 70 ms | Attributes and shadow roots examined again for each element | Decided once; 27 ms |
| Phase 0 | Recording never started | Asked for access as `*://…`, which Chromium refuses | The page's own scheme; the popup shows failures |
| Phase 0 | A third of the files missing | Sent cookies to public servers, which refuse them; counted files no page ever loaded | Ask again without; note what the page loaded |
| Phase 0 | Two first screens | Each full page load before the first action added one | One is kept |
| Phase 2 | A tab opened with Ctrl+T could join | Chrome names an opener for it too | Only tabs that a page really opened |
| Phase 2 | A click on a checkbox could not be confirmed | The control is transparent; another element is seen | `target.shown` |
| Phase 2 | Icons of a sign-in page missing | From a site without access | Offered before saving |
| 0.2.0 | Export used 494 MB | All screens in memory, uncompressed | Copied compressed, one at a time |
| 0.2.0 | An update could lose recordings | No fixed identity | `key` in the manifest (0.3.0) |
| 0.3.0 | **An incomplete file saved without a word** | The check ran after the download had begun. A step back from 0.2.0 | Check first (0.3.1) |
| 0.3.3 | **Parts of a recording silently lost** (3 of 24 runs) | Two events for one tab: an answer from a session read too early told it to stop | Read after waiting (0.3.4) |
| 0.3.3 | "Unsupported browser" on a screen of a supported one | One stylesheet missing, which hides that message: the preview did not wait; *Include this site* did not ask for related sites | Both (0.3.4) |
| 0.3.3 | Errors logged for public fonts | Asked with cookies first | Without first (0.3.4) |
| 1.0.0 | **Mac: Pause took a screenshot, recording went on** | Ctrl becomes Command; macOS keeps Command+Shift+3 | Control (1.0.1) |
| 1.0.0 | Mac: a right click could be recorded as a click | Control+click arrives as a left press | Ignored there (1.0.1) |

## Lessons

1. **Capture before the page reacts.** Press, not click, preserves menus and dialogs.
2. **Read shared state after waiting, not before.** Every `await` is a moment in which it can change.
3. **Repeat timing tests under load.** The bug of 0.3.3 passed every test once.
4. **A missing style changes meaning, not only looks.** Treat missing files as errors of content.
5. **The element clicked is often not the element seen.** Record both.
6. **Real recordings contain mistakes:** corrections, retries, detours. They are not errors.
7. **Facts and guesses must stay apart.**
8. **Names leak in unexpected places:** invisible attributes, catalog content, lists of colleagues.
9. **Say what is missing before it is too late to act on it.**
10. **Measure alone,** and compare with an older version on the same computer before blaming a change.
11. **A check must be able to fail.** Several found nothing at first because they could not have.
12. **The same key is not the same key elsewhere.**
13. **Tests do not show that it looks right.** Real use found what they missed, at every stage.

## State at closure

| | |
|---|---|
| Implemented | Everything in the [user guide](USER-GUIDE.md) |
| Known limitations | [README](../README.md#known-limitations) |
| Deferred | [Decisions](DECISIONS.md#deferred) |
| Deliberately excluded | [Decisions](DECISIONS.md#deliberately-left-out) |
| Open | Automated tests on a real Mac; the details of the owner's manual Mac test |
