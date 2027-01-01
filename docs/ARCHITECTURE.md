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
| Offscreen document | `offscreen.html`, `offscreen.js` | extension | On demand, closed after 20 s without work | Recording, fast captures of very long pages, clipboard fallback |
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
| `text` | `copy-text` | Copy Text in an Area | <kbd>W</kbd> |
| `article` | `copy-article` | Copy the Main Text | <kbd>E</kbd> |
| `page` | | Copy the Whole Page | |
| `draw` | `draw-on-page` | Draw on the Page | <kbd>D</kbd> |
| `several` | `capture-several` | Several Areas | <kbd>M</kbd> |
| `panel` | `capture-panel` | Whole Panel | <kbd>P</kbd> |
| `visible` | `capture-visible-download` | Visible Area | <kbd>V</kbd> <kbd>S</kbd> |
| `full` | `capture-full-page` | Full Page | <kbd>F</kbd> |
| `horizontal` | `capture-horizontal` | Full Width | <kbd>H</kbd> |
| `timer` | `capture-timer` | Delayed Capture | <kbd>T</kbd> <kbd>3</kbd> |
| `record` | `record-tab` | Record | <kbd>O</kbd> |
| `annotate` | none | Annotate This Page (pages only) | <kbd>A</kbd> |

On the page, every route ends in `run(mode, { delay })` in `src/run.js`.

**To add a mode:** a row in `ACTIONS`, a function in `RUN` (`src/run.js`), a row in `popup.html`, a tile in `src/panelCapture.js` if it has no key on the toolbar, and a command in `manifest.json` if it should have a shortcut.

<br>

## 3. Module map

```text
src/contentScript.js          message handlers, window.SwiftSelect
├── run.js                    starts a capture by mode
├── actions.js                the table above
├── events.js                 pointer, keys, snapping, handles
├── area.js                   the arithmetic of a selection: shapes, handles
├── ui.js                     opens and clears the interface; re-exports:
│   ├── overlay.js            shadow roots, frozen frame, selection
│   ├── magnifier.js          the lens beside the pointer
│   ├── toolbar.js            the capture toolbar, its keys and dragging
│   ├── tooltip.js            its tooltips
│   └── status.js             status message and long-capture progress
├── peek.js                   the toolbar's panel: Gallery, and
│   ├── panelKit.js           rows, switches and choices of the panel
│   ├── panelFold.js          one line that says how things are set, and opens into the switches
│   ├── panelPages.js         what works on every page, in the Capture tab
│   ├── panelCapture.js       ways to capture without a key on the bar
│   ├── panelMedia.js         the page's media: frames media.html, the side panel's own view
│   └── panelSettings.js      the settings changed most
├── pin.js, pinBox.js         a capture floating on the page
├── ownTips.js                our tooltip for what stands on a page by itself
├── watchSize.js              the one watcher of sizes; acts a frame later
├── jelly.js                  the one spring everything moves on
├── top.js, tie.js            over dialogs and full screen; with what scrolls
├── pictureTile.js            the capture in its message
├── dragOut.js, dragGhost.js  out of SwiftSelect: a page is told of the file from the start, and what hangs on the pointer
├── fileEntry.js              put into the page during such a drag: answers a page that asks for the file's entry
├── textWindow.js             a text to read, change and use (pages, Gallery)
├── clips/use.js, send.js,    the clipboard, from the capture's side
│   stage.js, read.js, ours.js
├── words.js                  lines, cutting, keeping and finding of words
├── pdf.js, pdfText.js        paged PDF, with its text and links
├── theme.js                  light or dark glass for what lies beneath
├── tone.js                   whether a page is dark or light, from its colours at many points
└── capture/
    ├── snapshot.js           ask for and decode a snapshot
    ├── pageText.js           reads the words on the page
    ├── region.js             area, its text, several, last, visible page
    ├── fullpage.js           full page, full width, whole panel
    ├── unroll.js             prepares the page, puts it back exactly
    ├── stitch.js             part positions, canvas limits, drawing
    ├── progress.js           progress in the status message
    ├── deliver.js            clipboard, file, gallery, and what is said
    ├── download.js           saving a file from a page
    ├── annotate.js           fetches and opens the Studio
    ├── textView.js           opens the text window on a page
    ├── record.js             the count of three, and what is said after
    ├── recordBar.js          the card before a recording: tab, area or screen, you, voice, sound, and more
    ├── film.js               what is on a page while it is recorded: decides where the dock may be, frame, rings
    ├── dock.js               the time and the keys, seen by the person and not by the film
    ├── bubble.js             the person, live, carried like a drop
    ├── ink.js                drawing on the page, with the Studio's own layers
    ├── line.js               the line from the page to the recorder
    └── utils.js              cached settings, clipboard, media bounds

src/editor/unified.js         opens, builds and closes the Studio
├── state.js                  `studio`, everything that is open now
├── model.js                  document, layers, layout, history (no DOM)
├── renderer.js               draws a document
├── marks.js, snap.js         arrows, measuring, lens; lining up (no DOM)
├── content.js                pictures in, changes and undo
├── stage.js, pointer.js      the canvas, zoom, and drawing on it
├── typing.js, highlight.js   text on the canvas; finding a line or an edge
├── crop.js                   cropping
├── toolbar.js, drawers.js    the bar, the wings and their drawers
├── panels.js, picker.js      what is in the drawers; the gallery picker
├── style.js, stylePopover.js colour, line and type, remembered
├── looks.js                  your own looks
├── hide.js ── ../private.js  finds and covers private details
├── keep.js                   marks that can still be changed after saving
├── export.js                 copy, files, gallery
└── keys.js, catalog.js, base.js

background.js         ── actions.js, settings.js, storage.js, peekData.js, issues.js
offscreen.js          ── capture/stitch.js, shared.js, record/recorder.js
gallery.js            ── gallery/cardWindow.js, collections.js, compare.js (changes.js), player.js,
                         feedback.js, noteCard.js ── links.js; textWindow.js
welcome.html, .js     ── the practice page: both page bundles, run on a page of our own
microphone.html, .js  ── asks for the microphone, or the camera, once: the offscreen document cannot
src/record/           recorder.js (offscreen), screen.js (Chrome's picker, one size), painter.js (every picture anew: without the dock, with the person),
                      camera.js, blob.js (shape and place of the person), seal.js (the strip the dock is known by), parts.js (its own database),
                      mp4.js (reads, finishes and cuts files), video.js (sizes, clock, stills),
                      gif.js (part of a film as a GIF)
src/icons/            index.js (every icon goes through here), set.js (the drawings), logo.js
src/labels.js         the small coloured labels: size, format, bytes
options.js            ── gallery/backupKeys.js ── backup.js ── zip.js
gallery.js, options.js, popup.js, convert.js ── pageKit.js, settings.js, storage.js
```

`stitch.js` is used by both the page and the offscreen document, so a capture is put together the same way whichever route it took. `settings.js`, `actions.js`, `shared.js`, `words.js` and `storage.js` have no CSS imports: the worker and the pages load them as they are, and the bundles include them.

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
| `side` | Chrome opens the side panel itself (`openPanelOnActionClick`), on protected pages too |

With the first two, some tabs override this: protected pages get `popup.html?view=restricted`, and `file://` pages without file access get `popup.html?view=file-access` with an amber `FILE` badge. While a tab is recorded, every tab gets `popup.html?view=recording`, and the badge is the time.

### Snapshots

`captureTab()` is the only caller of `captureVisibleTab`. Chrome allows two calls a second, so past that it waits and asks again. Chrome photographs whichever tab is in front, so it also checks that the tab is still the one that asked: switching tabs can never put another page in your picture.

<br>

## 5. Offscreen document

Workers have no DOM, no `getUserMedia` and no clipboard. `withOffscreen(work)` opens one document (reasons `USER_MEDIA`, `DISPLAY_MEDIA`, `CLIPBOARD`), runs the work, and closes it after 20 idle seconds. That is under the 30 seconds after which Chrome stops the worker, so the timer always gets to fire.

- **Very long pages at the Fast pace.** See [CAPTURE_ENGINE.md](CAPTURE_ENGINE.md). The finished picture stays there until the page has read it in 6 MiB slices (`offscreen-read`).
- **Clipboard fallback.** Writes the PNG, or copied text, when a page may not. This document never has the focus `navigator.clipboard` asks for, so it uses the old copy command: on a selected field for text, and for a picture on a frame that holds nothing but that picture.

- **Recording a tab,** below. The document then stays open until the film is saved.

It can only use `chrome.runtime`, so the worker relays what it asks of the page.

### Recording

`src/record/recorder.js` holds the stream and its state; the worker only shows it, and asks (`state`) after it was stopped. The steps are `record-open` (Chrome gives the stream, or refuses when nobody clicked), a countdown on the page (or none), `record-begin`. With Voice on, `open` also takes the microphone and mixes it with the tab's sound into the one track that is recorded; `mute` leaves it out for a while. The offscreen document cannot ask for the microphone, so when `recordVoice` turns on without Chrome's yes, the worker (`allow`) turns it off again and opens `microphone.html`, which asks and turns it on. `recordCamera` goes the same way, with `microphone.html?for=camera`.

**The screen or a window** (`record-screen`) comes from `getDisplayMedia`, called in the offscreen document: Chrome opens its picker over the window, and no permission is needed. Such a film is `wide`: it belongs to no tab.

- The page counts down and says `record-begin`. The recorder counts too, on the icon, and begins by itself a moment later when no page did: it was started from the popup, or the page was left for the window that is filmed.
- `steady()` (`screen.js`) hands every picture on in the size of the first one, and shows the last one again every second when nothing moves. Chrome keeps the time a picture was taken inside of it, also in a copy with a new timestamp, and the encoder goes by it: the repeated one is made anew from its pixels. A tab that stands still sends no first picture until a second reader asks for one.
- The worker tells the tab in front of each window how it goes (`filmOnTab`), and a tab that comes to the front. `contentScript.js` is put into a page so that it can show the dock, the person and the rings.
- Stop in the popup carries the second at which the popup opened; the film of a whole screen ends there.

**What is on the page, and what of it is in the film.** The page holds a line to the recorder (`line.js`, a `chrome.runtime` port named `stage`). `painter.js` is a step between the picture and the film, after an area is cut out, or in `steady()`. It paints every picture anew.

- **The dock is left out.** The page says where it lies (`cover`) before it shows it. The painter keeps the page as it was there, on a canvas of its own, and renews only what is around it. So the page must take the dock away whenever that would show: `film.js` ducks when it scrolls, when another element is under it, when something is drawn there, and when the painter finds the pixels around it changed (`stale`). Over a playing video, or where that never ends, it stays away until the pointer comes near.
- **The seal.** Pictures arrive later than the page changes. The dock carries a strip of light and dark runs (`seal.js`), and by it the painter knows for every single picture whether the dock is in it. It lies on the dock's lower rim and takes no room: strong only while a whole screen is searched for it, and a trace in the glass after that. When the dock changes its size the painter leaves out the room of both sizes until it has the new one.
- **Where is the page?** For a tab that is arithmetic (`mapOf`). In a film of the screen nobody says so, on Wayland not even roughly. There the page shows the dock and the painter looks for the strip (`probe`), in every picture before it goes into the film. Its length and the known widths give the scale. Not found, the page is not in the film and the dock may stay where it is. Found and lost again (the window was moved or covered), the dock goes away, is looked for twice more, and then waits until somebody is back on the page.
- **The person** is painted from the camera itself, at the place and in the shape the page says (`blob.js`, the same arithmetic on both sides). What is on the page under it is the same person from small pictures, in a closed shadow root: the page's scripts cannot look inside. While it is dragged (`loose`), that one is filmed. The picture is cut to its shape on a canvas of its own; with a clip some graphics chips left a line at its edge.
- When what is filmed stands still, the camera's own pictures bring the last one again, at the time that has passed since. When it moves, the face comes along with it.
- Nobody waits for the camera. When it cannot be had or goes away, `face` is `lost` and the film goes on. `off` lets go of it, light and all.
- **Drawing** (`ink.js`) uses the Studio's `drawSingleLayer` on a canvas over the page. A mark holds on to the element beneath it. It is filmed like the page, so it needs nothing from the painter.
- Of several windows, the page in the focused one has the line; the one before it is told `left`.

**All of them:**

- **On disk as it goes.** `MediaRecorder` gives a piece every second, and `parts.js` writes it to a database of its own. What a crash leaves there is finished when Chrome starts again or the Gallery opens.
- **An ordinary MP4.** Chrome writes fragments without a length, and nothing while the page stands still. `finishMp4()` rewrites the tables as a normal file and holds the last picture as long as the clock ran. Pictures and sound are copied, never encoded again, and never all in memory.
- **Cutting the ends** is the same function with `from` and `to`. The file keeps the whole picture it starts from and tells players to begin later, so a cut is exact without encoding.
- **Sound** goes to the film, and through an `AudioContext` back to the speakers: Chrome silences a tab whose sound is taken.
- **No controls in the film.** The dock is left out as said above, and for an area it stands outside of it. Rings, marks and the person are meant to be in it.
- **An area** is cut out of the tab's stream picture by picture (`cutOut()` with `MediaStreamTrackProcessor`), so neither the frame nor the keys can be in it. Without that part of Chrome the bar says so.
- **After a new page** in the filmed tab, the worker puts the script back and tells it (`ss-filming`), so the frame, the keys and the rings are there again.

<br>

## 6. Messages

Plain objects with a `type`. Field-by-field tables are in [QUICK_REFERENCE.md](QUICK_REFERENCE.md#runtime-messages).

| To | Messages |
| :--- | :--- |
| Content script | `ss-ping`, `ss-run`, `ss-stream`, `ss-filming`, `ss-recorded`, `ss-clip`; to `clipPage.js`: `ss-clips` |
| Service worker | captures: `capture-visible-tab`, `run-capture`, `start-fullpage-capture`; recording: `record-may`, `record-open`, `record-begin`, `record-cancel`, `record-state`, `recording-now`, `save-recording`, `recover-recording`; files: `register-download-name`, `download-file`; gallery: `gallery-save`, `gallery-marks-picture`, `gallery-peek`, `gallery-peek-chunk`, `gallery-text`, `text-save`, `record-issue`; pages: `open-gallery`, `open-settings`, `open-shortcuts`, `open-convert`, `open-annotate`; other: `write-image-to-clipboard`, `write-text-to-clipboard`, `update-badge`, `capture-work`, `offscreen-to-page`; clipboard: `clips-show`, `clips-list`, `clips-add-text`, `clips-add-picture`, `clips-text`, `clips-chunk`, `clips-into`, `clips-used`, `clips-keep`, `clips-remove`, `clips-clear`, `clips-copied`, `clips-allow` |
| Offscreen document | `offscreen-capture`, `offscreen-read`, `offscreen-clipboard`, `offscreen-paste`, `offscreen-record` |

**Why gallery saves are sliced.** `runtime.sendMessage` is JSON with a hard size limit, and a full-page picture can exceed it. `deliver.js` sends any data URL longer than 8 MB of text as ordered slices and waits for each answer.

<br>

## 7. State

Each kind of state has one owner.

| State | Owner | Propagation |
| :--- | :--- | :--- |
| Preferences | `chrome.storage.local`, schema in `src/settings.js` | `storage.onChanged` |
| Last area | `chrome.storage.local.lastArea` (numbers only) | read on demand |
| Captures | IndexedDB `swiftselect_db`, `src/storage.js` | `BroadcastChannel("swiftselect-gallery")` |
| The words in captures | The same database, store `texts` | with the capture |
| The clipboard | IndexedDB `swiftselect_clips`, `src/clips/store.js` | `chrome.storage.local.clipsAt` |
| Collections | Their names in the store `collections`; which captures are in them on the capture | with the captures |
| Last capturable tab | `chrome.storage.session` | read on demand |
| Selection | `src/events.js`, drawn by `src/overlay.js` | cleared by `cleanup()` |
| Changes made to a page while unrolled | `src/capture/unroll.js` | played back by `restorePage()` |
| Studio document | `src/editor/state.js`, shaped by `model.js` | cleared on close |
| Your looks, last colour and line | `chrome.storage.local`: `studioLooks`, `annotateStyle` | read when the Studio opens |
| Marks of a saved capture | `marks` on the capture: the document and the pictures under it | with the capture |

Settings are normalised on every read, so an unknown or old value never reaches the code. The content script keeps a synchronous copy (`getOutputSettingsSync()`), because code inside a click cannot wait for storage. No context broadcasts a change itself: writing the setting is enough.

Deleting a capture is two-stage. It moves to Trash first, and only Trash removes records. `applyRetention()` runs both clocks (old captures to Trash, old Trash away) in one pass.

<br>

### A long Gallery

Only the cards near the screen exist. All cards of a view have one size, so `src/gallery/cardWindow.js` knows where each belongs without building it, and two empty blocks stand in for the rest. Two rules follow: never read "everything shown" from the page (use `visibleRecords()` and `state.days`), and never give one card another height than its neighbours. `tools/tests/many.mjs` measures it with 2,000 captures.

<br>

### Private details in the Studio

`src/private.js` finds them in the words of a capture; `src/editor/hide.js` lets the person choose. A cover belongs to its picture (`covers` on a base image or image layer, in that picture's own pixels) and is drawn with it, so it cannot slip off when the picture is cropped, turned or stitched. `wordsOnCanvas()` in `model.js` is the only way text leaves the Studio: it drops every word that is covered, blurred, painted over or cropped away, and links that hold a hidden kind of detail. Anything new that hides or saves must go through it.

### Pins

`src/pin.js` paints on a canvas and never sets an image address, so no page's rules can block it. Pins stay in place when an area or the visible page is captured: they are on screen, and taking them away for the snapshot would be a blink. Long captures hide them, since the page moves underneath.

### The clipboard

`clipPage.js` (from `src/clips/page.js`) is a bundle of its own, so a page that only has the clipboard at its edge carries under 70 KB and not the whole capture script. It comes to a page in two ways: by name, after a pin or from a menu, or on every page once `clipShelf` is on. Then `src/clips/worker.js` registers it with Chrome; with the setting off, nothing is registered. `clipAll` lets it hear the page's own `copy` and `cut` events, in frames too. `clipClosed` keeps it off every page until it is asked for by name.

What a page cannot tell (a picture copied from Chrome's menu, a site's Copy button) needs the optional `clipboardRead`, asked for in the click that turns `clipAll` on:

1. `src/clips/listen.js` hears `clipboardchange`, which says that something is there but not what. It counts only within 15 seconds of something done on that page, and not if SwiftSelect wrote it (`markOurs()` in `src/clips/ours.js`). Pages on http have no such event: there the clipboard is compared before and after Chrome's menu was open on a picture.
2. It sends `clips-copied`; `takeCopied()` in the worker checks the setting, the permission and the tab, and has the offscreen document paste (`offscreen-paste`).
3. Pictures carry a small `look` (size and 64 × 64 grey values) in the store, so the same picture encoded anew is known again and not kept twice.

The glass itself: `shelf.js` (states `ear`, `drop`, `open`, `bye`; an `ear` nobody touched for half an hour is asleep, only its rim; the clipboard that lies in the side is an inline drawing whose outlines `shelf.css` turns into the sign in the drop), `goo.js` (its body, always: one outline that follows it, from a hill to a drop on a neck, a free drop, and the card that grows out of the side; `.clip` itself has no glass on a page, only its edge once it lies still), `row.js` (one entry, as high as what is in it), `menu.js` (the three dots), `parts.js` (small pieces), `rules.js` (what is kept and where the glass sits; no page needed, so it is unit tested).


- What is left out is decided in `src/clips/rules.js` and checked twice, on the page and in the worker. The worker refuses anything from an incognito tab.
- `hideShelf()` in `src/clips/stage.js` must come before every snapshot, and `filmWithoutShelf()` around a recording. It costs no wait when the clipboard is not there.

### Smart features

What works on a page as it is used, not on a capture of it, is in `src/smart/`. One script, `smartPage.js` (entry `page.js`), is put on pages by `worker.js` (`syncSmart()`), and only where a feature needs it: on all pages for hiding, video speed and counting GIFs, on five chat sites for voice messages, nowhere when all of it is off.

- **Hiding** (`hide.js`, rules in `hideWords.js`) paints over words with the CSS Custom Highlight API. The page's DOM is not changed, so no site breaks and no layout moves. The observer reads what is new before it is painted, about 9 ms at a time. Fields, logos and boxes pointed at (`pick.js`) get an attribute with a blur.
- **Video speed** (`speed.js`) sets `playbackRate` and holds it when a player sets it back, at most six times in three seconds. A click on the badge goes through 1.5, 1.75, 2 and normal. ← and → are the player's first: only when the film stayed where it was, 90 ms later, and nobody took the key, does it jump. The badge asks `video-look` while the film plays, and offers its save keys once there is an answer (`saveVideo.js`). Netflix must be moved by its own player (`seekHook.js`, in the page's world).
- **Voice messages** (`voice.js`, `voiceHook.js` in the page's world) match a message with its sound by length. One not played yet is started without sound for a moment.
- **GIFs** (`gifFind.js`) are found by a function run on the page when the side panel asks.
- **Two versions.** `STORE_SWAPS` in `scripts/package-manifest.js` names the files that have another one in the store's package: `src/edition.js` (is copied text remembered from the start?) and YouTube.
- **YouTube** is only in the open version. `src/video/youtube.js` is its one entrance; `npm run package:store` puts the empty `youtube.off.js` in its place, leaves `youtubeHook.js` out and stops if anything of it is left. The hook opens the film's page a second time in a frame that is never drawn (hidden, without animations: a drawn one crashed Chrome's compositor) and keeps the pieces the player there appends while the film runs through once, in the quality that was chosen; the player in front is left alone. Only where YouTube does not play in such a frame does the one in front do it, under a veil. The engine joins picture and sound.
- **The key on an image** (`imageKey.js`; `corner.js` finds it room, as for the badge) sends the address of what is shown; `imageHere.js` in the worker finds the largest version of it with the same rules as the Images tab, and saves that. Each picture has a key of its own, from a few that are used again, so one at work never keeps the others away. What it will say is asked for while the pointer is still on its way; the worker asks for all guesses at once and looks through a page once in 20 seconds, not once for each picture.
- **Images** of a page: `imageFind.js` is run on every frame when the Images tab asks, and must stand on its own (no imports). It collects; `imageDeep.js` runs in the page's own world and reads the data it was drawn from (React and Vue parts, Relay, Apollo and Redux stores) for other versions of what is shown; they are matched by the name of the file (`sameKey`), by the piece of data they stand in (`of`), or, in memory, by their looks (`print`). `largerOf` knows how hosts ask for the full size; `imageView.js` takes such an address only after its size was measured. `imageRules.js` decides what is a picture and what is dress, joins the sizes of one picture and names files, without a browser, so it is tested by itself. `imageGet.js` fetches: directly, then with the page named as referer (a session rule, ids 1000 to 1499, only for our own requests), then through the page. `imageView.js` is the view, `mediaView.js` holds Images, Videos and GIFs. Asked for by `sideView` in session storage: `media:image`, `media:video`, `media:gif`.
- **How wide the toolbar may be**: `fitBar()` in `src/toolbar.js` lays a hidden copy of the bar out in one way after another (fewer words, then smaller keys, then the last keys away) and takes the first that fits into half of the window. `NAMED` in `src/barKeys.js` is how many keys may have a word; while the repeat key (`habit.js`) is offered only that one has. Arranging may use the whole window.
- **A film its site draws on a canvas** (TikTok) has a `<video>` with opacity 0 under it. `isSeen()` in `src/smart/speed.js` counts it as seen when such a canvas lies over it.
- **The pinned toolbar** (`src/stay.js`): `events.rest()` ends the choosing and leaves the toolbar, whose host then has `data-rest`, so nothing takes it for a capture. The Select key (`toolbar.js`) is there only while it is pinned. `peek.js` keeps whether the person left the panel open.
- **A moment of a video** (`src/moment/`): `worker.js` puts `momentPage.js` into the one frame that has the video, when a key asks; nothing of it is on a page before. `page.js` is the pane (the same script put in again shuts it), `span.js` its numbers, with tests. It is saved as any other video, with `moment: { from, to, as }` in the job (`momentJob()` in `src/video/rules.js`): the engine reads only the pieces it needs and begins on the chosen frame, for which it encodes what does not start at a whole picture (`CUT` in `engine.js`). `tools/tests/cases/moment.mjs` lays what was saved beside its film, frame by frame. Of YouTube the hidden player begins at the mark and stops behind its end (`span` in `youtubeHook.js`), so the file it gives lacks what lies before; its length must not be asked of the library, which then names the end of the first piece.
- **Sound in an MP4 is AAC** (`src/video/aac.js`, `soundOf()` in `src/video/engine.js`): WhatsApp and phones take no Opus there, and Chrome on Linux cannot make AAC. Where it cannot, FFmpeg's encoder does (`aacEncoder.js`, WebAssembly in a worker; that is what `'wasm-unsafe-eval'` in the manifest is for). Parts and sounds of their own are always AAC, a whole video where its picture is H.264: any other picture WhatsApp would refuse anyway, so it stays without a loss. Recordings get it when they end (`src/record/aac.js`): `soundWorker.js` makes the sound, about a second for every minute, and `mp4.js` lays it between slices of the picture as it was recorded. If that fails the recording keeps its Opus; one that was cut short keeps it too when somebody is about to record again. `src/video/gaps.js` finds where sound is missing, which Chrome's decoder does not notice.
- **Facebook** takes React's way from an element to its part off the page: `partFromRoot()` in `find.js` and `imageDeep.js` goes down from the root of the page instead.
- **Video cards**: `joinTwins()` in `src/video/rules.js` makes one card of a film that was found twice; `src/smart/videoMotion.js` has how cards come and how a finished download lets go of its light.
- **Videos** (`src/video/`): `watch.js` notes the addresses of streams and video files as a tab loads them (`webRequest`, only looking; in session storage, by tab and document). `find.js` has two functions run on every frame: `findVideos` lists players and named addresses, `deepVideos` reads each player's own data in the page's world for its versions. Where a player says nothing of what it plays, on Facebook, Instagram and Threads, `readFilmPage` reads the page that film has for itself and takes the list that is as long as the film, and failing that `playedIn` puts the film together from the whole files whose pieces `watch.js` saw (`pieceOf`). On sites whose players take their data in pieces through `MediaSource` (TikTok, Douyin, Bilibili, OK.ru, VK, Dailymotion), `sites.js` reads the versions from where that site keeps them; what it says stands in for anything else found there. A server that refuses is passed over for the mirrors the site names (`others`), and H.264 goes before HEVC of the same size, since not every player can show that. As a last way, on a page with a single player, `fedTo` takes the whole file its pieces came out of. What is outside the post a player stands in (`POST`) is never its caption or its data, and versions are kept with the number of the film they stand under. `rules.js` joins these to videos with their qualities, without a browser. `streams.js` reads HLS and DASH lists, and writes a DASH list as HLS, so everything after it knows one kind. `engine.js` runs in the offscreen document (built with [Mediabunny](https://mediabunny.dev), MPL-2.0, into `videoEngine.js`, loaded with the first video): it fetches the pieces, six ahead, copies picture and sound into an MP4 without encoding, writes it to the origin's private file system, and hands it to `chrome.downloads`. Three at a time, any number waiting. A plain file is downloaded by Chrome itself. One that is only in its page (`inPage`: a `blob:`, or an address its service worker answers, as in WhatsApp Web) is copied out in parts by `openInPage` and `readInPage`. `keepVideos` in `rules.js` keeps, for each document of a tab, what a feed takes away again. `saved.js` is the history (`videoHistory` in local storage, none from Incognito). Where a page has no picture of a video, `engine.js` takes a frame out of it (`does: "picture"`). The view is `src/smart/videoView.js`; `study.js` finds out for it, and for the save key on the speed badge (`src/smart/saveVideo.js`), what the sources are. That key marks its element (`ssWanted`), and `pressedOf` tells which video it is. **Names**: `find.js` collects every name a player could have, each with where it was said (`how`), and `names.js` weighs them (`WEIGHT`), throws away what says nothing ("Video player", a code, the site's own name) and takes the surest; an author's name is never a title. `keepVideos` keeps the surer of an old and a new name. `src/fileName.js` makes words into a file name every system takes, and images use it too. `subtitles.js` joins the parts of a WebVTT list and writes SRT. Every download that has begun is noted in `videosUndone` until it ends, so one that Chrome's end cut off can be begun again. Before a file is handed over, `checked()` in `engine.js` looks at its first bytes: a page sent in place of a film is refused, and the ending of its name is put right. DRM (`locked`) and YouTube (`isBarred`) are refused on purpose: the first is protected by law, the second by the Chrome Web Store's rules.
- **The media in the toolbar's panel** are `media.html`, framed, so there is one view and not two. It is web accessible, and any page could frame it: it stays empty unless the service worker gave this tab the word in its address, good for one time (`media-frame`, `media-frame-open`). It speaks to the panel through `ss-media`. Where a page lets no frame in, the panel offers the side panel.
- **The picture of a video** is, in this order: what the site names as its own (its `poster`, or the thumbnail in the player's data), the frame its player shows, a frame taken from the file by the engine. What only lies over the player can be the last film's, so it is used when none of these can be had.
- `forms.js` holds the controls once, for the side panel (`sidepanel.js`) and Settings (`src/settingsPlaces.js`). In the toolbar's panel the list with their switches is `src/panelSettings.js`, and one of them with all it has `src/panelPage.js`. `smart.css` is all they look like on a page.
- A chat's text (`src/capture/chat.js`, used by `article.js`): turns are found by the site's own names for them, read while the page is scrolled from the first to the last, and joined by their ids, so what a site loads late or takes out again is not missed.
- The tabs of the side panel share their bar and columns (`src/sideParts.js`). What works on web pages has no tab of its own: it is a view inside the Settings (`INSIDE` in `sidepanel.js`; `show("hide:videoSpeed")`), drawn by `src/smart/sideSmart.js` with the dial of `dial.js`. The Media view has one bar: each of its three parts mounts it with the same kinds, and `mediaView.js` turns between them.
- Captures look the same on the Gallery's page (`design/cards.css`) and in the side panel (`.sg-card` in `design/smart.css`): change both. `src/gallery/whole.js` shows wide and small ones whole on either. `src/roomForNames.js` gives a bar of signs their names where they fit.
- What stays on a page (`keepOnTop()` in `src/top.js`) is lifted again when the page opens something in the top layer.
- The settings changed most stand in view above the list of all of them: `src/sideSettings.js`, with what works on every page from `src/onPages.js`, the same list as in the toolbar's panel. The pictures in its Capture tab are those the page has loaded already (`src/sidePictures.js`). The liquid between two tools is `melt()` in `src/melt.js` on either.
- The side panel takes its Settings from `gallery.html` and its Gallery from `src/gallery/sideGallery.js`.
- `settings.js` is their part of the settings model.

### Marks that stay editable

`makeMarks()` in `src/editor/keep.js` gives the Gallery the document and the pictures under its marks, beside the finished picture. **What was hidden is never among them.** Whatever may hide something (blur, covers, a pen that scribbles or runs over words, a picture laid on another) is drawn into the picture first, together with text it lies on, and cropped parts are cut off. When in doubt a mark is drawn in: then it can no longer be changed, but nothing leaks. `readMarks()` checks everything on the way back, since a backup can be edited by anyone.

<br>

## 8. When something fails

- **Nothing is silently lost.** If the clipboard refuses a capture that was only to be copied, it is saved as a file, and the message says so.
- **The message tells what happened,** not what was meant to: `describeOutcome()` words it from the real results.
- **The gallery never delays a capture.** It is written after the message is shown, and its failures are contained.
- **The page is always put back.** Success, failure and <kbd>Esc</kbd> all go through `restorePage()`.
- **Protected pages fail closed.** `isRestrictedUrl()` is checked before anything is injected.
- **Pictures too large for Chrome are scaled down,** never dropped.
- **Failures are kept** as notices in the Gallery (`src/issues.js`), in plain words.
- **A full disk is not the end of a capture.** When the Gallery refuses one that is neither copied nor saved, it becomes a file (`deliver.js`).
- **An update leaves old scripts on open pages.** Chrome cuts them off, and every call to it throws. `src/shared.js` has what they need: `stillHere()`, `whenGone(fn)`, and `remember(things)` for a storage write that may fail. The person is told, with a key to reload; what the old script had on the page goes when a new one arrives (the event `swiftselect-fresh`).
- **A refused page explains itself.** When Chrome lets nothing in (an error page, a rule of the organisation), the popup opens with `view=refused`.
- **A Gallery that cannot be read says so,** and never looks empty. `storage.js` opens a closed connection once more by itself.
- **No press goes unanswered.** On our own pages, whatever fails right after one and was not handled ends in a message (`pageKit.js`).
