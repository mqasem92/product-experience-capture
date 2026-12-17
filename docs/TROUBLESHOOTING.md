# Troubleshooting

For developers: [debugging](DEVELOPMENT.md#debugging). What cannot work at all: [known limitations](../README.md#known-limitations).

## Installing

| Problem | Cause | What to do |
|---|---|---|
| Developer mode cannot be turned on | Your company manages the browser | Ask IT, or use another Chromium browser |
| "Manifest file is missing or unreadable" | The wrong folder was selected | Select the folder that contains `manifest.json`, after extracting the ZIP |
| The extension vanished or is broken after a while | Its folder was moved or deleted | Put it back and press **Reload**, or load it from the new place. The recordings belong to the extension's fixed identity, not to the folder |
| Recordings are gone | The extension was removed, or the browser's data for it was cleared | They cannot be brought back. Saved files are not affected |
| Recordings are gone after installing from the store | The store copy is a separate extension from the ZIP copy | Open the ZIP copy, if still installed, and save them as files. [Moving to the store](USER-GUIDE.md#install-from-your-organizations-store) |
| A shortcut works in neither copy | The ZIP copy and the store copy are both installed | Remove one, after saving its recordings |
| Still the old version after updating | The extension was not reloaded | Press **Reload**. The version is under **Settings > About** |

## Recording

| Problem | Cause | What to do |
|---|---|---|
| "This page can't be recorded" | A browser page, the extension store or a local file | Open the product in an ordinary tab |
| "Access is needed to record" | The browser's question was declined or closed | **Ask again**, then **Allow** |
| Orange `!` | The site is not part of the recording | Click the extension, **Include this site** |
| "This tab isn't being recorded" | *Ask before including tabs* is on, or an incognito tab | **Record this tab too**. Incognito and ordinary tabs do not mix |
| Nothing is captured | Paused, or the tab joined only after its page was loaded and the browser forbids entering it | Look at the icon. Resume, or reload the page |
| No toolbar | Hidden, or switched off | Extension's window, **Show toolbar** |
| A click was not recorded | It changed nothing visible within a second, and was not on a control | Use **Capture** |
| A menu closes before it can be captured | It opens on hover | Use the capture shortcut |
| A shortcut does nothing | Another extension or the system uses it, or the browser did not assign it | **Settings > Keyboard shortcuts > Change**. [Mac shortcuts](USER-GUIDE.md#keyboard-shortcuts) |
| Mac: a screenshot is taken instead of pausing | Version 1.0.0, or Command instead of Control | Update to 1.0.1; press Control+Shift+3 |
| "Recording stopped: no space left" | The disk, or the browser's share of it, is full | Delete recordings, or free space, then **Continue**. What was recorded is safe |
| The browser was closed while recording | | The recording is listed as *Interrupted*. **Continue**, or save it |
| A mail or chat tab was recorded | Its site is allowed, and allowed sites join by themselves | Remove the screens under Review; remove the site under **Settings > Sites you allowed** |

## Reviewing and saving

| Problem | Cause | What to do |
|---|---|---|
| "*n* files are missing from this recording" | Icons, images or styles from a site you have not allowed, or that failed | **Allow and save**, or **Try again**. Otherwise **Save without them** |
| A screen shows a message or layout the product never showed | A style file is missing: styles can hide text | **Allow and get them** on the Recordings page, then save again. A product that keeps its styles on another address of its own may need *Include related sites* ([read what it asks](USER-GUIDE.md#tabs-and-sites)) |
| A frame is empty | Frames from other sites cannot be captured | [Known limitation](../README.md#known-limitations) |
| A long list is cut off | Only the rows on screen existed | Scroll and **Capture** |
| No blue mark for a click | A key, a drag, a click in a frame, or no reliable position | Nothing is drawn without evidence |
| Colleagues miss something in the file | It was saved before the files were added or a note was edited | Save again, share the new file |
| "this recording has no screens" | Nothing was captured, or all screens were removed | **Bring back removed screens**, or record again |
| Saving waits long | Files are still being collected; at most a minute per attempt | Wait, or close the question and try later |

## The extension's error page shows errors

`chrome://extensions` lists failed downloads as errors.

- **CORS or 401/403 for a site you have not allowed:** expected. The file is offered again when you save. Allow the site to prevent it.
- **CORS for public fonts:** fixed in 0.3.4. Update.
- **Anything else:** keep the text, note what you did, and include the **Technical report** (**Settings > About**): measurements and the addresses of missing files without their queries, no page content. Read the addresses before you share it.
