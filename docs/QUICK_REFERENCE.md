# Quick Reference

A one-page sheet for working on SwiftSelect. Deeper explanations live in [ARCHITECTURE.md](ARCHITECTURE.md), [CAPTURE_ENGINE.md](CAPTURE_ENGINE.md) and [LOADING_SEQUENCE.md](LOADING_SEQUENCE.md).

<br>

## Build and run

```bash
npm install         # once: esbuild
npm run build       # styles and bundles, in one go
npm test            # unit tests
npm run lint        # syntax check of every source file
npm run package     # build, then the open version in dist/unpacked and its zip, verified
npm run package:store  # the same for Chrome's store, in dist/store; nothing of saving from YouTube is in it
npm run release     # both
```

These drive the packaged extension in a headless Chrome of its own, so run `npm run package` first. They need `npm install` once in `tools/store-assets`.

```bash
npm run test:browser              # every capture mode, text, Studio, Gallery, converter
npm run test:looks -- save        # keep pictures of every glass surface as they look now
npm run test:looks                # compare with them, list what moved
npm run test:speed                # toolbar, release to Copied, Studio open, against speed.json
node tools/tests/pin-window.mjs   # a pin above all windows, in a visible Chrome
node tools/tests/many.mjs         # the Gallery with 2,000 captures: how long everything takes
npm run test:upgrade              # captures made by the last commit, opened by this version
```

On battery every speed doubles. To compare fairly, measure another build in the same minute: `PACKED=/path/to/its/dist/unpacked npm run test:speed`.

Changing CSS that should not change the look? `node tools/tests/surfaces.mjs styles /path/to/the/old/dist/unpacked` compares every style of every element with another build, also hovered, pressed and focused. Keep that build's `src/styles.core.min.css` two folders above it.

The reference pictures stay on your computer: another graphics card draws glass slightly differently. Save them before you change a style, and add a surface to `tools/tests/surfaces.mjs` when you add one to the product.

Load `dist/unpacked` from `chrome://extensions/` and press its reload button after each `npm run package`. The repository folder itself also loads as it is; after `npm run build`, reload it there.

| You changed | Build |
| :--- | :---: |
| `src/**`, `styles.css`, `design/tokens.css`, `design/toast.css` | yes |
| `background.js`, `offscreen.js`, `gallery.js`, `options.js`, `popup.js`, `pages.css`, any `.html` | no, reload only |

Worker logs are under "Inspect views: service worker". The offscreen document is in the same list while it is open.

<br>

## Chrome commands (`manifest.json`)

| Command id | Default | macOS | Mode |
| :--- | :--- | :--- | :--- |
| `activate-selection` | <kbd>Alt</kbd>+<kbd>X</kbd> | <kbd>Ctrl</kbd>+<kbd>X</kbd> | `region` |
| `capture-visible-download` | <kbd>Alt</kbd>+<kbd>S</kbd> | <kbd>Ctrl</kbd>+<kbd>S</kbd> | `visible` |
| `capture-horizontal` | <kbd>Alt</kbd>+<kbd>H</kbd> | <kbd>Ctrl</kbd>+<kbd>H</kbd> | `horizontal` |
| `capture-full-page` | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | <kbd>Ctrl</kbd>+<kbd>F</kbd> | `full` |
| `capture-last-region` | unassigned | unassigned | `last` |
| `capture-timer` | unassigned | unassigned | `timer` |
| `copy-text` | unassigned | unassigned | `text` |
| `capture-several` | unassigned | unassigned | `several` |
| `capture-panel` | unassigned | unassigned | `panel` |
| `clip-moment` | unassigned | unassigned | none: opens the pane that clips a moment of a video |
| `record-tab` | unassigned | unassigned | `record` |
| `pause-recording` | unassigned | unassigned | none: pauses a recording, or goes on |
| `open-clipboard` | unassigned | unassigned | `clipboard` |

<kbd>Alt</kbd>+<kbd>F</kbd> opens Chrome's own menu on Windows and Linux, and Chrome refuses it as a default: Full Page had no shortcut there before 3.0.

Chrome binds at most four suggested shortcuts and skips any that collide. Read the real bindings with `chrome.commands.getAll()`.

<br>

## Context menu ids

Built from `ACTIONS` and `MENU_CHOICES` in `src/actions.js`.

| Id | Action |
| :--- | :--- |
| `run:<mode>` | Start that capture |
| `set:<key>:<value>` | Store a setting: `outputFormat`, `outputDestination`, `userTheme` |
| `open:<hash>` | Open the Gallery at that view |

<br>

## Runtime messages

Responses are `{ success, error? }` plus the fields listed.

### To the service worker

| `type` | Request | Response |
| :--- | :--- | :--- |
| `capture-visible-tab` | | `dataUrl` (PNG) |
| `run-capture` | `mode`, `tabId?` | `tabId`, or `error: "no-target"` |
| `start-fullpage-capture` | `mode`, `frameInterval`, `format` (MIME), `quality` | `width`, `height`, or `reason`: `no-stream`, `cancelled`, `tab-gone`, `error` |
| `record-may` | | whether this tab can be recorded now, or a `reason` |
| `record-look`, `record-looked` | | the camera or the microphone is wanted before a recording: keeps the offscreen document open for the line; and no longer |
| `record-open` | `width`, `height`, `title`, `area?` (pixels), `sound`, `voice`, `camera`, `smooth`, `page` (what the page gets back) | `face` (as in `recording-now`), or `reason`: `no-access`, `no-stream`, `busy`, `no-type`, `no-area` |
| `record-screen` | `sound`, `voice`, `camera`, `smooth`, `clicks`, `seconds` (to count down); without a page the settings count | `of`: `monitor` \| `window` \| `browser`, `sound`, `face`; or `reason`: `called-off`, `no-screen`, `no-screen-system`, `no-picture`, `no-voice`, `busy`, `no-type` |
| `record-begin`, `record-cancel` | | |
| `record-state` | from the recorder, each second | |
| `recording-now` | | `state`, `tabId`, `seconds`, `bytes`, `width`, `height`, `sound`, `page`, `of`, `wide` (it goes on in every tab), `voice`, `face`: `coming` \| `on` \| `off` \| `lost`, or empty |
| `save-recording` | `id` | saves its file to Downloads |
| `recover-recording` | | finishes what a crash left |
| `write-image-to-clipboard` | `dataUrl` | |
| `write-text-to-clipboard` | `text` | |
| `register-download-name` | `url`, `filename` | `filename` (made safe) |
| `download-file` | `url`, `filename` | `downloadId`, `filename` |
| `update-badge` | `text`, `color?` | |
| `gallery-save` | `key`, `index`, `total`, `chunk`, `meta` | `id` with the last slice |
| `gallery-marks-picture` | the same, `meta: { of, name }` | keeps a picture under marks until its capture comes (sent first) |
| `gallery-peek` | `limit?` | `enabled`, `more`, `items[]` |
| `gallery-peek-chunk` | `id`, `index`, `picture?` (one under the marks) | `mime`, `size`, `total`, `index`, `data` (base64) |
| `text-save` | `text`, `id?` (change that one), `title?`, `url?`, `byItself?` (nobody pressed Save: secrets and incognito are refused) | `id` |
| `gallery-text` | `id` | `text` (packed, `src/words.js`), `scale`, `marks: { doc, names }` |
| `record-issue` | `issue: { kind, title, detail, source? }` | |
| `open-gallery` | `id?` (opens its preview) | |
| `open-settings` | `hash?` | |
| `open-shortcuts` | | |
| `open-convert` | `ids?` | |
| `open-annotate` | `ids` or `id` | |
| `capture-work` | `working`, `share?` (0 to 1) | the ring on the icon during a long capture |
| `clips-show` | `open?` | puts the clipboard on the page |
| `clips-list` | | `clips[]`, `filming`, `reads` (may it read the clipboard) |
| `clips-add-text` | `text`, `shown?` | `id`; refused for secrets and incognito |
| `clips-add-picture` | slices, like `gallery-save` | `id` |
| `clips-text`, `clips-chunk` | `id`, `index?` | `text`, or a slice of the picture |
| `clips-copied` | `picture?`, `name?`, `before?` | something was copied in a way the page cannot see |
| `clips-allow` | | `granted`; must come straight from a click |
| `clips-into` | `id`, `into`: `pin` \| `annotate` | |
| `clips-used`, `clips-keep`, `clips-remove`, `clips-clear` | `id`, `kept?` | |
| `offscreen-to-page` | `tabId`, `action`, `data` | the page's answer |

```js
// meta
{ title: string, url: string, type: CaptureType, width: number, height: number,
  text?: string } // packText(), only with the last slice

// mode (src/actions.js)
"region" | "last" | "text" | "visible" | "full" | "horizontal" |
"several" | "panel" | "timer" | "record" | "clipboard" | "annotate"

// CaptureType (stored in the gallery)
"region" | "visible" | "fullpage" | "horizontal" | "annotated" | "imported" | "converted" | "recording" | "text" | "screenshot"
```

### To the content script

| `type` | Fields | Response |
| :--- | :--- | :--- |
| `ss-ping` | | `{ pong: true }` when it is on the page |
| `ss-run` | `mode` | `success` |
| `ss-clip` | `id`, `into`, `name`, `scale` | `success` |
| `ss-clips` (to `clipPage.js`) | `open` | `success` |
| `ss-stream` | `action`: `unroll` \| `show-part` \| `restore`, `data` | measurements, or `cancelled` |

### To the offscreen document

| `type` | Fields | Response |
| :--- | :--- | :--- |
| `offscreen-capture` | `streamId`, `tabId`, `mode`, `frameInterval`, `format`, `quality` | `width`, `height` |
| `offscreen-read` | `index` | `dataUrl` (a 6 MiB slice), `total` |
| `offscreen-clipboard` | `dataUrl` or `text` | |
| `offscreen-paste` | | `dataUrl`, `size`, `text`; only with `clipboardRead` |
| `offscreen-record` | `does`: `open` \| `screen` \| `begin` \| `pause` \| `resume` \| `stop` (`at?`: where it ends) \| `cancel` \| `discard` \| `again` \| `mute` \| `camera` \| `state` \| `recover` \| `link` \| `unlink` | `state`, `seconds` |

### The line from a page to the recorder

A port named `stage` (`src/capture/line.js`), open while a page is recorded or gets ready for it.

| From the page | What it means |
| :--- | :--- |
| `look: { camera, voice }`, `over` | show the person and how loud they are, before anything is recorded; and no longer |
| `stage: { view, room, face, loose, cover, seal, gone }` | how large the page is, where the person is, where the dock is (`src/record/painter.js`) |
| `probe`, `sizes` | the strip is shown there: where is this page in the film? |
| `seen` | the last picture of the camera is on the page |
| `id` | an answer is wanted: `{ done, painted, knows, found, voice, camera }` |

| To the page | |
| :--- | :--- |
| `picture`, `camera`, `level`, `voice` | the camera's newest picture (small), its state, how loud it is, `on` \| `muted` \| `lost` |
| `show` | now is the time to show the dock |
| `stale`, `lost`, `left` | the page changed around the dock; the page is no longer where it was; another page has the line |

### Other channels

| Channel | Payload | Purpose |
| :--- | :--- | :--- |
| `BroadcastChannel("swiftselect-gallery")` | `{ kind: "add" \| "update" \| "delete" \| "texts" \| "retention", id?, ids? }` | Gallery change notices between extension contexts |

<br>

## Storage schemas

### `chrome.storage.local` (preferences)

Defined in `src/settings.js`. Always read through `getSettings()`, which normalises.

| Key | Type | Default | Values |
| :--- | :--- | :--- | :--- |
| `userTheme` | string | `"system"` | `system`, `light`, `dark` |
| `outputFormat` | string | `"jpg"` | `png`, `jpg`, `webp` |
| `outputQuality` | number | `0.92` | 0.5 to 1.0 |
| `outputDestination` | string | `"both"` | `both`, `clipboard`, `download`, `none` |
| `saveToGallery` | boolean | `true` | |
| `keepText` | boolean | `true` | The words in a capture are kept with it |
| `recordSound` | boolean | `true` | A recording holds what the tab plays |
| `recordVoice` | boolean | `false` | The microphone goes into a recording. Turns itself off again unless Chrome allows it |
| `recordCamera` | boolean | `false` | The person is in a recording. Turns itself off again unless Chrome allows the camera |
| `recordFace` | object | `{ shape: "round", size: 0.24, x: 1, y: 1, mirror: true }` | How: `round`, `drop`, `soft`, `wide`; a share of the shorter side; where, from 0 to 1 |
| `recordDock` | object | `{ x: 0.5, y: 0 }` | Where the keys lie on the page, from 0 to 1 |
| `recordInk` | object | `{ tool: "pen", color: "#FF3333", width: 5, fade: true }` | Drawing while recording |
| `recordCount` | number | `3` | Countdown: `0`, `3`, `5` |
| `recordSmooth` | boolean | `false` | 60 pictures a second in place of 30 |
| `recordClicks` | boolean | `true` | Rings mark the clicks in a recording |
| `recordWay` | string | `"tab"` | `tab`, `area`, `screen`: what was recorded last |
| `captureSpeed` | string | `"optimal"` | `fast`, `optimal`, `lazy` (full-page pace) |
| `autoSaveConvertedToGallery` | boolean | `false` | Keep Batch Converter results in the Gallery |
| `captureDelay` | number | `0` | `0`, `3`, `5` |
| `filenameTemplate` | string | `"{title} - {type} - {date}-{time}"` | Tags below |
| `actionClick` | string | `"region"` | `region`, `menu`, `side` |
| `toolbarShortcuts` | boolean | `false` | Single-key shortcuts while the capture toolbar is open |
| `editorShortcuts` | boolean | `false` | Tool keys and Ctrl shortcuts in the editor |
| `retentionDays` | number | `90` | `0` (keep forever), `7`, `30`, `90` |
| `trashDays` | number | `30` | `7`, `30` |
| `magnifier` | string | `off` | The lens beside the pointer: `off`, `on`, `auto` (from 900 × 560 up) |
| `clipShelf` | boolean | `true` | The clipboard waits at the edge of every page |
| `clipAll` | boolean | `true` | It also remembers what is copied on pages; only with `clipShelf`. Since 4.2 both are on for older installs too, unless switched off |
| `clipMost` | number | `60` | How many it keeps: `30`, `60`, `120`, `200` |
| `clipDays` | number | `7` | For how many days: `1`, `7`, `30`, `90`; `0` until cleared |
| `clipFly` | boolean | `true` | What is copied flies over the page into the clipboard; off, it is just there |
| `adjustFirst` | boolean | `false` | Letting go leaves handles; <kbd>Enter</kbd> captures |
| `areaShape` | string | `free` | `free`, `1:1`, `4:3`, `16:9`, `exact` |
| `areaSize` | string | `1280x720` | For `exact`, in the file's pixels |
| `barKeys` | array | six keys | The capture toolbar's keys in their order; `capture-visible` is always the first (`src/barKeys.js`) |
| `uiColour` | string | `dynamic` | `dynamic` (a new palette per page and per toolbar opening), `calm` (one soft palette), `plain` (no colour) |
| `settingsSchema` | number | `10` | Migration marker, written by the worker |
| `clipPlace` | `{ side, x, y }` | none | Where the clipboard was left, as shares of the window |
| `clipSides` | `{ left, right, side }` | none | How often the pointer was in the left and the right third of a page, two counts that never leave the computer: nobody put the clipboard anywhere (no `clipPlace`, or `auto` in it), so it lies at the quieter side, left to begin with |
| `clipUsed` | time | none | When the clipboard was last used, on whatever page: after half an hour it sinks to its handle |
| `clipClosed` | boolean | none | It was closed: off every page until asked for by name |
| `clipAsked`, `clipReadAsked` | boolean | none | Its two questions were answered, and are not asked again |
| `imageFolder`, `imageBySite` | string, boolean | `Images`, `true` | Where images of a page are saved in Downloads (empty: Downloads itself), and, for several saved at once, a folder in it for each site |
| `imageNames`, `imageWord` | string | `site`, empty | `site` (as the site calls them), `number`, or `own`: `imageWord` and a number |
| `imageType` | string | `same` | `same`, `png`, `jpg`, `webp` |
| `gifLiked`, `gifSaved` | `[{ url, kind, page, at }]` | none | GIFs liked and saved, 500 of each at most |
| `siteIcons` | `{ host: data URL }` | none | Icons of sites that were captured |
| `lastArea` | `{ x, y, width, height }` | none | The last area captured, in CSS pixels, for Repeat Last Area |
| `steps` | `[{ do, rect, at }]` | none | The last two steps, newest first; the same area twice in a row is offered on the toolbar for half an hour, or until anything else is done (`src/habit.js`) |
| `since` | number | none | When it was installed (new installs only) |
| `tourSeen` | boolean | none | The practice page was open, or opened by itself |
| `said` | `{ tour, review }` | none | When the Gallery's two cards were shown; each is shown once |

The Auto-copy and Auto-download switches are two views of `outputDestination`:

| Auto-copy | Auto-download | `outputDestination` |
| :---: | :---: | :--- |
| on | on | `both` |
| on | off | `clipboard` |
| off | on | `download` |
| off | off | `none` |

### Filename template tags

| Tag | Expands to | Example |
| :--- | :--- | :--- |
| `{date}` | Local date | `2026-11-11` |
| `{time}` | Local time | `17-41-05` |
| `{title}` | Page title, sanitised, 100 chars max | `Quarterly Report` |
| `{url}` | Hostname without `www.` | `example.com` |
| `{type}` | Capture type | `fullpage` |

The extension is appended automatically.

### `chrome.storage.session`

| Key | Value |
| :--- | :--- |
| `lastTab:<windowId>` | Id of the last capturable tab in that window |
| `lastTab` | Id of the last capturable tab overall |
| `recording` | The recording being shown on the icon |

### `localStorage` (extension origin)

| Key | Value |
| :--- | :--- |
| `ss-theme` | Mirror of `userTheme` for flash-free first paint |
| `ss-gallery-view` | `grid` or `list` |
| `ss-gallery-size` | `s`, `m` or `l` (thumbnail size) |
| `ss-colour`, `ss-last-palette` | Mirror of `uiColour`, and the palette Dynamic used last (so the next one differs) |

`chrome.storage.local.converterPrefs` holds the Batch Converter's choices (`v`, `format`, `quality`, `resize`, `maxW`, `maxH`, `scale`, `suffix`, `bgWhite`, and for the sound of videos `soundFormat`, `soundRate`). Version 2 moved the default quality to 92.

### IndexedDB

```text
Database  swiftselect_db   version 3
Store     screenshots      keyPath "id", autoIncrement; indexes createdAt, type
Store     texts            keyPath "id" (the capture's); since version 2
Store     collections      keyPath "id", autoIncrement; { name, createdAt }; since version 3
```

`texts` holds `{ id, plain, data }`: `plain` is the words in lower case without accents, to search through; `data` is `packText()` as a Blob, read only when it is needed. A capture without words has no row, and deleting a capture deletes its row in the same transaction.

`screenshots`:

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | number | Auto-increment key |
| `blob` | Blob | Full image in its capture format |
| `thumb` | Blob \| null | WebP preview, at most 640 px wide, top-left of the image |
| `title` | string | Page title, 300 chars max |
| `url` | string | Page URL, 2000 chars max |
| `excerpt`, `wordCount` | string, number | Texts only: the first words, and how many there are. `blob` is the text itself |
| `type` | string | `CaptureType`, `imported` for images dropped or pasted into the gallery, or `converted` for Batch Converter results |
| `duration` | number | Seconds; recordings only |
| `format` | string | `png`, `jpg`, `webp`, `mp4`, derived from `blob.type` |
| `width`, `height` | number | Device pixels |
| `size` | number | `blob.size + thumb.size`, in bytes |
| `createdAt` | number | Epoch milliseconds |
| `favorite` | boolean | Exempt from auto-delete |
| `collections` | number[] | Ids of the collections it is in; missing on captures that were never in one |
| `restoredAt` | number | When it came back from a backup; auto-delete counts from here |
| `deletedAt` | number | `0` when live; epoch milliseconds once moved to Trash |

`swiftselect_recording` holds the pieces of the film being recorded, and is empty otherwise (`src/record/parts.js`). `swiftselect_db` stays as it was.

Retention (`applyRetention`) runs in the worker at start-up, a few seconds after each capture and when the retention settings change, and in the gallery before its first paint. Captures older than `retentionDays` (not favorites) move to Trash; Trash older than `trashDays` is deleted. It is one cursor pass and never decodes an image.

<br>

## Module APIs

### `src/storage.js`

| Function | Returns |
| :--- | :--- |
| `addCapture({ blob, title, url, type, width, height, createdAt, text, thumb, duration })` | Stored record with `id` |
| `listCaptures()` | Records, newest first |
| `addText({ text, title, url })`, `updateText(id, text)` | A copied text among the captures: its record; whether it was there |
| `getCapture(id)` | Record or `null` |
| `updateCapture(id, patch)` | Merges fields (rename) |
| `setFavorite(ids, value)` | |
| `trashCaptures(ids)`, `restoreCaptures(ids)` | Soft delete and restore |
| `deleteCaptures(ids)`, `deleteCapture(id)`, `emptyTrash()` | Permanent |
| `getText(id)`, `getTextData(id)`, `setTextData(id, packed)` | The words of a capture |
| `searchTexts(terms)` | `Map` of id to the terms found in its words |
| `countTexts()`, `clearTexts()` | How many captures have words; forget them all |
| `listCollections()`, `addCollection(name)` | By name; the id, of the one there already when the name is taken |
| `renameCollection(id, name)`, `deleteCollection(id)` | The captures in it stay |
| `setCollected(ids, collection, on)` | Put captures in, or take them out |
| `restoreRecords([{ record, text }])` | Store captures as they were |
| `applyRetention({ retentionDays, trashDays })` | `{ trashed, purged }` |
| `getStats()` | `{ count, bytes, trashCount, trashBytes }` |
| `makeThumbnail(blob, width?, height?)` | `{ thumb, width, height }` |
| `onGalleryChange(listener)` | Unsubscribe function |
| `isRecent(record)` | `true` within 24 hours |
| `formatBytes(n)` | `"59 KB"`, `"1.2 MB"` |

### `src/gallery/`

| Module | What it does |
| :--- | :--- |
| `cardWindow.js` | Builds only the cards near the screen. `createCardWindow({ grid, scroller, isHead, build, hold })` |
| `collections.js` | Collections and sites in the sidebar, and the menu of the selection bar. Views are `collection:<id>` and `site:<host>` |
| `compare.js`, `changes.js` | Two captures over each other; `changedAreas(a, b, width)` finds what differs |
| `player.js` | Plays a recording, cuts it (ends, gaps, silences, sound), makes a GIF or a still of it. `openPlayer`, `closePlayer`, `isPlayerOpen`, `playerKey` |
| `cuts.js` | The arithmetic of that: `partsOf(cuts)`, `tidy`, `cutAt`, `toKept`, `toWhole`, `jumpFrom`, `quietIn(levels, rate)` |
| `backup.js`, `backupKeys.js` | `makeBackup(onStep)`, `restoreBackup(file, onStep)`, and what the person sees of them |
| `feedback.js` | `openFeedback({ dark, look, kind })`: a dialog that ends in a tab on GitHub or the Web Store |
| `noteCard.js` | `whichNote()` decides, `showNote()` shows: the tour for older installs, one request for a review |
| `zip.js` | `writeZip(entries)` and `readZip(file)`, with Blobs, so nothing is held in memory |

A backup holds `Captures/` and `Trash/` (the pictures) and `swiftselect/` (`backup.json`, previews, texts). A capture is the same one when its time, its size in bytes and its width and height match.

`chrome.storage.local.lastBackup` is `{ at, count }`, for the note in Settings.

### `src/settings.js`

| Export | Purpose |
| :--- | :--- |
| `DEFAULTS`, `SETTING_KEYS` | Schema |
| `getSettings()`, `setSettings(patch)` | Normalised read, raw write |
| `normalizeSettings(raw)`, `normalizeTheme(value)` | Coercion |
| `formatInfo(format)` | `{ ext, mime }` |
| `wantsCopy(dest)`, `wantsDownload(dest)`, `destinationFromToggles(copy, download)` | Destination helpers |
| `buildFilename(template, { title, url, type, ext, date })` | Safe filename |

### `src/words.js`

A word is `{ text, x, y, width, height, block, href? }`; a text is `{ width, height, words }`, in pixels of a picture of that size.

| Function | Purpose |
| :--- | :--- |
| `toLines(words)`, `toPlainText(words)` | Lines in reading order, and the text laid out as it was |
| `cutWords(words, rect, scale)` | Only what is in an area; words cut at the side lose the letters outside |
| `packText(text)`, `unpackText(string)` | For keeping |
| `foldText(s)`, `searchTerms(query)`, `findWords(words, query)` | Searching |

### `src/private.js`

| Function | Purpose |
| :--- | :--- |
| `findPrivate(words)` | `[{ kind, text, words }]`, also over line breaks |
| `privateIn(text)`, `withoutPrivate(text, kinds)` | The same in plain text; taking it out of a title |
| `addressHolds(url, kinds)`, `plainAddress(url, kinds)` | Links and page addresses |
| `coverBoxes(words, indexes, width, height)`, `commonColour(pixels)` | Where a cover goes, and its colour |

### `src/record/`

| Function | Purpose |
| :--- | :--- |
| `finishMp4(blob, { length, from, to })` in `mp4.js` | `{ blob, duration }`: an ordinary MP4, held to `length` or cut to a part. `null` when it is no recording |
| `readMp4(blob)`, `writeMp4(recording, source, { from, to })` | What it is made of. Reads fragments and finished files |
| `openFilm(blob)`, `pictureAt(video, seconds)`, `stillOf(blob)` in `video.js` | Pictures out of a film |
| `gifOf(blob, { from, to, onStep, stopped })` | Part of a film as a GIF, 30 seconds at most |
| `createGif(width, height, palette)`, `makePalette(pictures)` in `gif.js` | The same for any pictures |
| `createPainter({ camera, mapOf, onLost, onStale })` in `painter.js` | Paints every picture anew: without the dock, with the person |
| `createCamera({ onChange })` in `camera.js` | The camera, once for the film and for the page |
| `placeIn(face, room)`, `sharesAt()`, `pathOf(shape, w, h)`, `fillOf()` in `blob.js` | Place, shape and cut of the person |
| `findSeal(pixels, w, h)`, `hasSeal(pixels)`, `mapFrom(found, seal, scales)` in `seal.js` | The dock's row of dots in a picture, and where the page lies then |
| `waveOf(blob, { onMore, stopped })` in `wave.js` | How loud a recording is, 50 levels a second, a minute at a time |
| `finishMp4(blob, { from, to, parts, without })` in `mp4.js` | An ordinary MP4 of it: an end cut off, several parts joined, or without its sound (`"soun"`). Nothing is encoded again |
| `askScreen({ sound, rate })` in `screen.js` | Chrome's picker: `{ stream }` or `{ reason }` |
| `steady(track)` | The same picture in one size: `{ track, size, again }` |
| `areaIn(area, scale, whole)` | An area of the page in the pixels of its stream |
| `clock(seconds)`, `shortClock(seconds)`, `isRecording(record)` | `1:05`; what fits on the icon |

### Capture modules

| Function | Purpose |
| :--- | :--- |
| `run(mode, { delay })` in `src/run.js` | Start any capture on this page |
| `takeSnapshot()`, `decodeImage()`, `snapshotScale()` in `snapshot.js` | Get a picture of the window, and its density |
| `createReader({ rect, covered })`, `readWindow(rect)` in `pageText.js` | The words on the page |
| `captureArea(rect)`, `copyAreaText(rect)`, `captureLastArea()`, `captureVisible()` in `region.js` | Captures that fit in the window |
| `takePiece(rect)`, `captureAreas(pieces)` in `region.js` | Several areas, one picture |
| `capturePanel(el)` in `fullpage.js`, `panelAt(x, y)` in `unroll.js` | A whole scrolling panel |
| `drawArea()`, `placeArea()`, `pullArea()`, `gripAt()` in `area.js` | A selection's arithmetic, without a page |
| `getFrozenImage()` in `overlay.js` | The page as it was when the toolbar opened, decoded once |
| `captureFullPage()`, `captureFullWidth()` in `fullpage.js` | Captures that do not |
| `measurePage()`, `unrollPage()`, `restorePage()` in `unroll.js` | Prepare a page and put it back |
| `planCapture()`, `createStitcher()`, `cropToCanvas()` in `stitch.js` | Arithmetic and drawing |
| `deliver({ canvas \| blob, type, words })` in `deliver.js` | Clipboard, file, message, gallery |
| `pinPicture()` in `src/pin.js` | A capture floating on the page |
| `saveToGallery(blob, meta, { force })` in `deliver.js` | Hand a capture to the worker. Never throws |
| `openAnnotationEditor(blob?, { title, url, text, scale, marks })` in `annotate.js` | Open the Studio on a picture, or on the visible page |

The Studio is in `src/editor/`, one file per job ([map](ARCHITECTURE.md#3-module-map)); `openUnifiedEditor()` in `unified.js` opens it. A new tool needs a row in `TOOL_PALETTE` (`catalog.js`), a layer type in `model.js`, its drawing in `renderer.js`, a key in `keys.js`, and a line in `KINDS` (`keep.js`) or its marks are lost on saving. The Gallery uses the same bundle.

<br>

## DOM markers

| Marker | Meaning |
| :--- | :--- |
| `window.__swiftSelect` | The content script is on this page (isolated world) |
| `window.SwiftSelect` | `{ theme, ui, events }` |
| `.qs-shadow-host`, `[data-qs-role]` | A SwiftSelect shadow host |
| `#swiftselect-annotate-root` | The editor is open |
| `style[data-swiftselect-unroll]` | A stitched capture is in progress |
| `html[data-theme]`, `html[data-theme-pref]` | Resolved tone and stored preference on extension pages |

<br>

## Limits worth remembering

| Limit | Value | Handled in |
| :--- | :--- | :--- |
| Canvas side | 32,767 px | `stitch.js` |
| Canvas area | 268,435,456 px | `stitch.js` |
| Parts before the stream is used (Fast pace only) | 12 | `fullpage.js` |
| Snapshots | 2 a second, waited out | `background.js` |
| Picture in the message | captures up to 50 megapixels | `status.js` |
| Reading the words | 150 ms a window, 400 ms a full page | `pageText.js` |
| Gallery message slice | 8 MB of text | `deliver.js` |
| Offscreen idle time | 20 s | `background.js` |
| Unfinished transfer kept | 120 s | `background.js` |
| Oldest Chrome | 116 | `manifest.json` |
