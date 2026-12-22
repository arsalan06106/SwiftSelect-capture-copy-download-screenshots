# Quick Reference

A one-page sheet for working on SwiftSelect. Deeper explanations live in [ARCHITECTURE.md](ARCHITECTURE.md), [CAPTURE_ENGINE.md](CAPTURE_ENGINE.md) and [LOADING_SEQUENCE.md](LOADING_SEQUENCE.md).

<br>

## Build and run

```bash
npm install         # once: esbuild
npm run build       # styles and bundles, in one go
npm test            # unit tests
npm run lint        # syntax check of every source file
npm run package     # build, then dist/unpacked and the store zip, verified
```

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
| `write-image-to-clipboard` | `dataUrl` | |
| `register-download-name` | `url`, `filename` | `filename` (made safe) |
| `download-file` | `url`, `filename` | `downloadId`, `filename` |
| `update-badge` | `text`, `color?` | |
| `gallery-save` | `dataUrl`, `meta` | `id` |
| `gallery-save-chunk` | `key`, `index`, `total`, `chunk`, `meta` | `id` with the last slice |
| `gallery-peek` | `limit?` | `enabled`, `more`, `items[]` |
| `gallery-peek-chunk` | `id`, `index` | `mime`, `size`, `total`, `index`, `data` (base64) |
| `record-issue` | `issue: { kind, title, detail, source? }` | |
| `open-gallery` | `id?` (opens its preview) | |
| `open-settings` | `hash?` | |
| `open-convert` | `ids?` | |
| `open-annotate` | `ids` or `id` | |
| `offscreen-to-page` | `tabId`, `action`, `data` | the page's answer |

```js
// meta
{ title: string, url: string, type: CaptureType, width: number, height: number }

// mode (src/actions.js)
"region" | "last" | "visible" | "full" | "horizontal" | "timer" | "annotate"

// CaptureType (stored in the gallery)
"region" | "visible" | "fullpage" | "horizontal" | "annotated" | "imported" | "converted" | "screenshot"
```

### To the content script

| `type` | Fields | Response |
| :--- | :--- | :--- |
| `ss-ping` | | `{ pong: true }` when it is on the page |
| `ss-run` | `mode` | `success` |
| `ss-stream` | `action`: `unroll` \| `show-part` \| `restore`, `data` | measurements, or `cancelled` |

### To the offscreen document

| `type` | Fields | Response |
| :--- | :--- | :--- |
| `offscreen-capture` | `streamId`, `tabId`, `mode`, `frameInterval`, `format`, `quality` | `width`, `height` |
| `offscreen-read` | `index` | `dataUrl` (a 6 MiB slice), `total` |
| `offscreen-clipboard` | `dataUrl` | |

### Other channels

| Channel | Payload | Purpose |
| :--- | :--- | :--- |
| `BroadcastChannel("swiftselect-gallery")` | `{ kind: "add" \| "update" \| "delete" \| "clear" \| "retention", id?, ids? }` | Gallery change notices between extension contexts |

<br>

## Storage schemas

### `chrome.storage.local` (preferences)

Defined in `src/settings.js`. Always read through `getSettings()`, which normalises.

| Key | Type | Default | Values |
| :--- | :--- | :--- | :--- |
| `userTheme` | string | `"system"` | `system`, `light`, `dark` |
| `uiLanguage` | string | `"auto"` | `auto`, `en` |
| `outputFormat` | string | `"jpg"` | `png`, `jpg`, `webp` |
| `outputQuality` | number | `0.92` | 0.5 to 1.0 |
| `outputDestination` | string | `"both"` | `both`, `clipboard`, `download`, `none` |
| `saveToGallery` | boolean | `true` | |
| `captureSpeed` | string | `"optimal"` | `fast`, `optimal`, `lazy` (full-page pace) |
| `autoSaveConvertedToGallery` | boolean | `false` | Keep Batch Converter results in the Gallery |
| `captureDelay` | number | `0` | `0`, `3`, `5` |
| `filenameTemplate` | string | `"{title} - {type} - {date}-{time}"` | Tags below |
| `actionClick` | string | `"region"` | `region`, `menu` |
| `captureFlash` | boolean | `true` | Shutter flash after a capture |
| `toolbarShortcuts` | boolean | `false` | Single-key shortcuts while the capture toolbar is open |
| `editorShortcuts` | boolean | `false` | Tool keys and Ctrl shortcuts in the editor |
| `toolbarPosition` | `{ x, y }` | none | Where the capture toolbar was dragged, as fractions of the window |
| `retentionDays` | number | `90` | `0` (keep forever), `7`, `30`, `90` |
| `trashDays` | number | `30` | `7`, `30` |
| `uiColour` | string | `dynamic` | `dynamic` (a new palette per page and per toolbar opening), `calm` (one soft palette), `plain` (no colour) |
| `settingsSchema` | number | `7` | Migration marker, written by the worker |
| `lastArea` | `{ x, y, width, height }` | none | The last area captured, in CSS pixels, for Repeat Last Area |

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

### `localStorage` (extension origin)

| Key | Value |
| :--- | :--- |
| `ss-theme` | Mirror of `userTheme` for flash-free first paint |
| `ss-gallery-view` | `grid` or `list` |
| `ss-gallery-size` | `s`, `m` or `l` (thumbnail size) |
| `ss-colour`, `ss-last-palette` | Mirror of `uiColour`, and the palette Dynamic used last (so the next one differs) |

`chrome.storage.local.converterPrefs` holds the Batch Converter's choices (`v`, `format`, `quality`, `resize`, `maxW`, `maxH`, `scale`, `suffix`, `bgWhite`). Version 2 moved the default quality to 92.

### IndexedDB

```text
Database  swiftselect_db   version 1
Store     screenshots      keyPath "id", autoIncrement
Indexes   createdAt, type
```

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | number | Auto-increment key |
| `blob` | Blob | Full image in its capture format |
| `thumb` | Blob \| null | WebP preview, at most 640 px wide, top-left of the image |
| `title` | string | Page title, 300 chars max |
| `url` | string | Page URL, 2000 chars max |
| `type` | string | `CaptureType`, `imported` for images dropped or pasted into the gallery, or `converted` for Batch Converter results |
| `format` | string | `png`, `jpg`, `webp`, derived from `blob.type` |
| `width`, `height` | number | Device pixels |
| `size` | number | `blob.size + thumb.size`, in bytes |
| `createdAt` | number | Epoch milliseconds |
| `favorite` | boolean | Exempt from auto-delete |
| `deletedAt` | number | `0` when live; epoch milliseconds once moved to Trash |

Retention (`applyRetention`) runs in the worker at start-up, a few seconds after each capture and when the retention settings change, and in the gallery before its first paint. Captures older than `retentionDays` (not favorites) move to Trash; Trash older than `trashDays` is deleted. It is one cursor pass and never decodes an image.

<br>

## Module APIs

### `src/storage.js`

| Function | Returns |
| :--- | :--- |
| `addCapture({ blob, title, url, type, width, height, createdAt })` | Stored record with `id` |
| `listCaptures()` | Records, newest first |
| `getCapture(id)` | Record or `null` |
| `updateCapture(id, patch)` | Merges fields (rename) |
| `setFavorite(ids, value)` | |
| `trashCaptures(ids)`, `restoreCaptures(ids)` | Soft delete and restore |
| `deleteCaptures(ids)`, `deleteCapture(id)`, `emptyTrash()`, `clearCaptures()` | Permanent |
| `restoreCapture(record)` | Puts a full record back (undo of a permanent delete) |
| `applyRetention({ retentionDays, trashDays })` | `{ trashed, purged }` |
| `getStats()` | `{ count, bytes, trashCount, trashBytes }` |
| `makeThumbnail(blob, width?, height?)` | `{ thumb, width, height }` |
| `onGalleryChange(listener)` | Unsubscribe function |
| `isRecent(record)` | `true` within 24 hours |
| `formatBytes(n)` | `"59 KB"`, `"1.2 MB"` |

### `src/settings.js`

| Export | Purpose |
| :--- | :--- |
| `DEFAULTS`, `SETTING_KEYS` | Schema |
| `getSettings()`, `setSettings(patch)` | Normalised read, raw write |
| `normalizeSettings(raw)`, `normalizeTheme(value)` | Coercion |
| `formatInfo(format)` | `{ ext, mime }` |
| `wantsCopy(dest)`, `wantsDownload(dest)`, `destinationFromToggles(copy, download)` | Destination helpers |
| `buildFilename(template, { title, url, type, ext, date })` | Safe filename |

### Capture modules

| Function | Purpose |
| :--- | :--- |
| `run(mode, { delay })` in `src/run.js` | Start any capture on this page |
| `takeSnapshot()`, `decodeImage()`, `snapshotScale()` in `snapshot.js` | Get a picture of the window, and its density |
| `captureArea(rect)`, `captureLastArea()`, `captureVisible()` in `region.js` | Captures that fit in the window |
| `captureFullPage()`, `captureFullWidth()` in `fullpage.js` | Captures that do not |
| `measurePage()`, `unrollPage()`, `restorePage()` in `unroll.js` | Prepare a page and put it back |
| `planCapture()`, `createStitcher()`, `cropToCanvas()` in `stitch.js` | Arithmetic and drawing |
| `deliver({ canvas \| blob, type })` in `deliver.js` | Clipboard, file, message, gallery |
| `saveToGallery(blob, meta, { force })` in `deliver.js` | Hand a capture to the worker. Never throws |
| `openAnnotationEditor(blob?, { title, url })` in `annotate.js` | Open the Studio on a picture, or on the visible page |

The Studio is in `src/editor/`: `model.js` (document, layers, history), `renderer.js` (drawing) and `unified.js` (the interface, `openUnifiedEditor`). The Gallery uses the same bundle.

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
| Gallery message slice | 8 MB of text | `deliver.js` |
| Offscreen idle time | 20 s | `background.js` |
| Unfinished transfer kept | 120 s | `background.js` |
| Oldest Chrome | 116 | `manifest.json` |
