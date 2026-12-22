# Architecture

SwiftSelect is a Manifest V3 Chrome extension in vanilla JavaScript with no runtime dependencies. One build script (esbuild) bundles the code and styles that run inside web pages, so they never depend on a page's Content Security Policy.

This document covers the execution contexts, how they talk to each other, and who owns which piece of state.

<br>

## 1. Execution contexts

| Context | Entry files | Origin | Lifetime | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| Service worker | `background.js` (ES module) | extension | Event driven, stopped by Chrome when idle | Snapshots, downloads, gallery writes, icon and menus |
| Content script | `contentScript.js` (bundle of `src/contentScript.js`) | isolated world of the page | From the first capture until the tab navigates | Toolbar, selection, capture engine |
| Studio | `unified-editor.js`, `studio.css` | the page, or the Gallery | Fetched when it is opened | Annotate, design, export |
| Offscreen document | `offscreen.html`, `offscreen.js` | extension | On demand, closed after 20 s without work | Fast captures of very long pages, clipboard fallback |
| Extension pages | `popup`, `gallery` (Settings and the converter are views of it) | extension | While open | Quick menu, dashboard, preferences |

```mermaid
flowchart TB
    subgraph EXT[Extension origin]
        SW[Service worker]
        OFF[Offscreen document]
        PG[Pages: popup, gallery]
        DB[(IndexedDB)]
        ST[(chrome.storage.local)]
    end
    subgraph TAB[Web page]
        CS[Content script]
    end
    SW <-- runtime messages --> CS
    SW <-- runtime messages --> OFF
    CS -- reads the finished picture --> OFF
    PG -- runtime messages --> SW
    SW --> DB
    PG --> DB
    SW <--> ST
    PG <--> ST
    CS <--> ST
```

Two facts shape the design:

1. **Contexts share no memory.** Everything crosses a JSON message boundary, so images travel as data URLs, in slices when they are large.
2. **IndexedDB is partitioned by origin.** A content script cannot see the extension's database, so captures are handed to the service worker, the only writer on the capture path.

<br>

## 2. One list of actions

`src/actions.js` holds everything SwiftSelect can capture, in one table. The keyboard commands, the right-click menu, the popup, the Gallery's buttons, the single keys and the message that starts a capture all read it.

| `mode` | Command id | Menu title | Single keys |
| :--- | :--- | :--- | :--- |
| `region` | `activate-selection` | Select Area | |
| `last` | `capture-last-region` | Repeat Last Area | <kbd>R</kbd> |
| `visible` | `capture-visible-download` | Visible Area | <kbd>V</kbd> <kbd>S</kbd> |
| `full` | `capture-full-page` | Full Page | <kbd>F</kbd> |
| `horizontal` | `capture-horizontal` | Full Width | <kbd>H</kbd> |
| `timer` | `capture-timer` | Delayed Capture | <kbd>T</kbd> <kbd>3</kbd> |
| `annotate` | none | Annotate This Page (pages only) | <kbd>A</kbd> |

On the page, every route ends in `run(mode, { delay })` in `src/run.js`.

**To add a mode:** a row in `ACTIONS`, a function in `RUN` (`src/run.js`), and a command in `manifest.json` if it should have a shortcut.

<br>

## 3. Module map

```text
src/contentScript.js          message handlers, window.SwiftSelect
├── run.js                    starts a capture by mode
├── actions.js                the table above
├── events.js                 pointer, keys, snapping
├── ui.js                     opens and clears the interface; re-exports:
│   ├── overlay.js            shadow roots, frozen frame, selection, flash
│   ├── toolbar.js            the capture toolbar, its keys and dragging
│   ├── tooltip.js            its tooltips
│   └── status.js             status message and long-capture progress
├── peek.js, panelSettings.js the toolbar's Gallery and Settings panel
├── theme.js                  light or dark glass for what lies beneath
└── capture/
    ├── snapshot.js           ask for and decode a snapshot
    ├── region.js             area, last area, visible page
    ├── fullpage.js           full page and full width, start to finish
    ├── unroll.js             prepares the page, puts it back exactly
    ├── stitch.js             part positions, canvas limits, drawing
    ├── progress.js           progress in the status message
    ├── deliver.js            clipboard, file, gallery, and what is said
    ├── download.js           saving a file from a page
    ├── annotate.js           fetches and opens the Studio
    └── utils.js              cached settings, clipboard, media bounds

src/editor/unified.js ── model.js, renderer.js      the Studio
background.js         ── actions.js, settings.js, storage.js, peekData.js, issues.js
offscreen.js          ── capture/stitch.js, shared.js
gallery.js, options.js, popup.js, convert.js ── pageKit.js, settings.js, storage.js
```

`stitch.js` is used by both the page and the offscreen document, so a capture is put together the same way whichever route it took. `settings.js`, `actions.js`, `shared.js` and `storage.js` have no CSS imports: the worker and the pages load them as they are, and the bundles include them.

Modules that would import each other in a circle meet at run time through `window.SwiftSelect` (`theme`, `ui`, `events`). It lives in the isolated world, so the page cannot see it.

<br>

## 4. Service worker lifecycle

Chrome starts the worker for an event and stops it when idle. Nothing in memory is relied on to outlive an event.

| Concern | Approach |
| :--- | :--- |
| Listeners | Registered at module top level, so the event that wakes the worker is never missed |
| Durable state | Preferences in `chrome.storage.local`, captures in IndexedDB |
| Session state | Last capturable tab per window in `chrome.storage.session` |
| In memory | Short-lived only: the offscreen timer, wanted download names (120 s), half-received gallery slices (120 s) |
| Install and browser start | `settleIn()`: `migrateSettings()` to schema 7, icons, menus, retention |
| Waking up | Nothing. Chrome keeps menus and popups between runs, so they are not rebuilt |

Messages go through one `HANDLERS` table. What a handler returns is the reply; what it throws becomes `{ success: false, error }`.

### Toolbar icon

| `actionClick` | Click |
| :--- | :--- |
| `region` (default) | Selection starts at once |
| `menu` | `popup.html` opens |

Some tabs override this: protected pages get `popup.html?view=restricted`, and `file://` pages without file access get `popup.html?view=file-access` with an amber `FILE` badge.

### Snapshots

`captureTab()` is the only caller of `captureVisibleTab`. Chrome allows two calls a second, so past that it waits and asks again. Chrome photographs whichever tab is in front, so it also checks that the tab is still the one that asked: switching tabs can never put another page in your picture.

<br>

## 5. Offscreen document

Workers have no DOM, no `getUserMedia` and no clipboard. `withOffscreen(work)` opens one document (reasons `USER_MEDIA`, `CLIPBOARD`), runs the work, and closes it after 20 idle seconds. That is under the 30 seconds after which Chrome stops the worker, so the timer always gets to fire.

- **Very long pages at the Fast pace.** See [CAPTURE_ENGINE.md](CAPTURE_ENGINE.md). The finished picture stays there until the page has read it in 6 MiB slices (`offscreen-read`).
- **Clipboard fallback.** Writes the PNG when a page may not.

It can only use `chrome.runtime`, so the worker relays what it asks of the page.

<br>

## 6. Messages

Plain objects with a `type`. Field-by-field tables are in [QUICK_REFERENCE.md](QUICK_REFERENCE.md#runtime-messages).

| To | Messages |
| :--- | :--- |
| Content script | `ss-ping`, `ss-run`, `ss-stream` |
| Service worker | captures: `capture-visible-tab`, `run-capture`, `start-fullpage-capture`; files: `register-download-name`, `download-file`; gallery: `gallery-save`, `gallery-save-chunk`, `gallery-peek`, `gallery-peek-chunk`, `record-issue`; pages: `open-gallery`, `open-settings`, `open-convert`, `open-annotate`; other: `write-image-to-clipboard`, `update-badge`, `offscreen-to-page` |
| Offscreen document | `offscreen-capture`, `offscreen-read`, `offscreen-clipboard` |

**Why gallery saves are sliced.** `runtime.sendMessage` is JSON with a hard size limit, and a full-page picture can exceed it. `deliver.js` sends any data URL longer than 8 MB of text as ordered slices and waits for each answer.

<br>

## 7. State

Each kind of state has one owner.

| State | Owner | Propagation |
| :--- | :--- | :--- |
| Preferences | `chrome.storage.local`, schema in `src/settings.js` | `storage.onChanged` |
| Last area | `chrome.storage.local.lastArea` (numbers only) | read on demand |
| Captures | IndexedDB `swiftselect_db`, `src/storage.js` | `BroadcastChannel("swiftselect-gallery")` |
| Last capturable tab | `chrome.storage.session` | read on demand |
| Selection | `src/events.js`, drawn by `src/overlay.js` | cleared by `cleanup()` |
| Changes made to a page while unrolled | `src/capture/unroll.js` | played back by `restorePage()` |
| Studio document | `src/editor/model.js` | cleared on close |

Settings are normalised on every read, so an unknown or old value never reaches the code. The content script keeps a synchronous copy (`getOutputSettingsSync()`), because code inside a click cannot wait for storage. No context broadcasts a change itself: writing the setting is enough.

Deleting a capture is two-stage. It moves to Trash first, and only Trash removes records. `applyRetention()` runs both clocks (old captures to Trash, old Trash away) in one pass.

<br>

## 8. When something fails

- **Nothing is silently lost.** If the clipboard refuses a capture that was only to be copied, it is saved as a file, and the message says so.
- **The message tells what happened,** not what was meant to: `describeOutcome()` words it from the real results.
- **The gallery never delays a capture.** It is written after the message is shown, and its failures are contained.
- **The page is always put back.** Success, failure and <kbd>Esc</kbd> all go through `restorePage()`.
- **Protected pages fail closed.** `isRestrictedUrl()` is checked before anything is injected.
- **Pictures too large for Chrome are scaled down,** never dropped.
- **Failures are kept** as notices in the Gallery (`src/issues.js`), in plain words.
