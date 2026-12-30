# SwiftSelect 4.0: upgrade plan

Written 2026-12-23. Delete this file when 4.0 ships; what is still true belongs in the other docs.

## The idea

Other screenshot tools see pixels. SwiftSelect sits inside the page, so it can also know **what the picture says**. One new part, the page-text reader, gives copyable text, search by words, one-click hiding of private details and PDFs you can search and click. No OCR, no download, no upload.

## Rules that do not bend

1. **Liquid glass stays.** Same material, shapes, motion and tokens. New surfaces use the existing ones (`design/tokens.css`, `docs/THEME_SYSTEM.md`). Nothing flat, nothing that looks like another app.
2. **Drag, let go, copied.** The default capture gains no step, no question and no delay.
3. **No flash.** The owner disliked the flash after a selection and it has been removed. Do not add any flash, blink or pulse over the page.
4. **Private.** No network requests, no account. No new permission; if one seems needed, ask the owner.
5. **Simple.** The toolbar does not get longer. New modes go in the panel, the menus and the keys, from the one table in `src/actions.js`.
6. **Honest.** Say what failed. Never hide text by blurring when it can be covered.

## Where 3.0 stands

| Measured | Value |
| :--- | :--- |
| `styles.css` | 321 KB, 1,610 rules, 1,552 `!important`, 137 `backdrop-filter` |
| `pages.css` | 238 KB, 1,584 rules, 304 `!important`, 116 `backdrop-filter` |
| `src/editor/unified.js` | 5,203 lines, one file |
| `contentScript.js` | 262 KB, put into each page where a capture starts |
| Tests | 44, all of pure logic; no test drives the extension in Chrome |

The capture engine is sound: keep it. The weak points are the size of the styles, the single huge Studio file and the lack of browser tests.

## What was tried first

Prototypes are in `tools/prototypes/v4/`. Chrome 159, Linux.

| Idea | Result |
| :--- | :--- |
| Read the text in the window | **Works.** 70 ms on a page of 12,000 text nodes; the whole page, 24,000 words, 131 ms. Accents, Urdu, open shadow DOM and form fields included, hidden text left out |
| Find private details | **Works.** Email, phone, card and IP address found by pattern |
| Searchable PDF | **Works.** Invisible text over the picture and a live link; read back with `pdftotext` |
| Record a tab | **Works.** H.264 and Opus in MP4, 1280 × 800, 179 frames in 3 s, in a test Chrome that skips the "invoked" check |
| Pin above all windows | **Unknown.** Headless Chrome 159 crashes on it, and no visible Chrome was tried |
| Chrome's own AI, text or barcode detection | **No.** Unavailable on this computer. Build nothing on them |

Known faults in the prototypes, to fix in the real code:

- Text cut off by its box (`overflow: hidden`) is returned whole. Clip each word to its scrolling and clipping ancestors, or hidden text leaks into copies.
- The Urdu line came back from the PDF in the wrong order. Decide the order per line and test it.
- Closed shadow roots need `chrome.dom.openOrClosedShadowRoot`. Frames from other sites cannot be read: say so in the docs.
- Password fields are never read, and no text is kept for them.

---

## Phase 0. A safety net

Before changing anything:

- `npm run test:browser`: starts the packaged extension in headless Chrome (reuse `tools/store-assets/lib.mjs`) and checks area, snap, repeat, visible, full page, full width, Studio open and export, gallery and converter. Under a minute.
- Reference pictures of every glass surface in light and dark: toolbar, panel (both tabs), message, progress, Studio with each panel, gallery, settings, popup, converter. A script compares them and lists what moved.
- Record speeds: toolbar visible after the click, time from release to "Copied", Studio open.

**Done when** both run on 3.0 and pass. Every later phase ends by running them.

**Done, 23 December 2026.** `npm run test:browser` (15 checks on 3.0, 14 s), `test:looks` (22 surfaces, light and dark, 36 s) and `test:speed`. On 3.0: toolbar 36 ms on a new page and 11 ms after that, release to Copied 71 ms, Studio 375 ms. How to run them is in QUICK_REFERENCE.md.

## Phase 1. Page text

New `src/capture/pageText.js`: words with position, line and link, for a rectangle or the whole page. Pure parts (grouping into lines, order, patterns) in a file of their own with tests.

- **When it is read.** An area is cut from the picture taken when the toolbar opened, so the words are read at that moment too. For full pages, read them while the page is unrolled. Never delay the picture: if reading takes over 150 ms, stop and keep what there is.
- **Copy text.** A new mode, `text`: drag, let go, the words are on the clipboard as they were laid out. The message shows the first line, with an undo-style button to take the picture instead. After a normal capture, the message also offers "Text" when there are words in it.
- **Search by words.** Captures keep their text. The gallery finds a capture by anything written in it and marks the words in the preview.
- **PDF.** Export writes the invisible text layer and working links.
- **Setting:** "Keep the text of captures", on, with a button to delete all kept text. Explain it in `PRIVACY.md` before it ships.

Storage: `DB_VERSION` 2 with a separate `texts` store, so lists stay light. Old captures must open unchanged; test the upgrade from a real 3.0 database.

**Done, 23 December 2026.** Speeds unchanged (72 ms from release to Copied). What differs from the plan, and why:

- The words of an area are read just after the toolbar has been painted, a few milliseconds at a time, not in one go with the picture: 70 ms on the heaviest page would have been a delay the hand can feel.
- Three or more kinds of capture now have no key on the toolbar, so its panel has a third tab, Capture. The toolbar itself is no longer.
- PDFs carry a tiny empty font of their own. The prototype named a font without including it, which strict readers may refuse. The order of right-to-left lines is checked by copying from Chrome's own PDF viewer; `pdftotext` decides the direction once per page and still turns a lone mixed line round.
- One-time-code fields are left out as well as passwords.

## Phase 2. Hide private details

In the Studio, one button beside Blur: **Hide private details**. It finds emails, phone numbers, card numbers (checked with Luhn), IP addresses, long keys and tokens, and shows each as a mark to keep or drop before it is applied.

- Default is a solid cover in the colour around it. Blur and pixels can sometimes be undone, so the blur tool should say so.
- Hidden words are also removed from the kept text and the PDF layer. This is the test that matters most.
- Without kept text (an imported image), the button explains why it is not available.

**Done, 23 December 2026.** What differs from the plan, and why:

- A cover is part of its picture, not a mark on top. A separate mark stays behind when the picture is stitched, turned or given another frame, and would show what it hid.
- Also found: account numbers (IBAN, US social security) and passwords with a label. Also cleaned: the title, the page's address and every link that holds a covered kind of detail. A page title such as "Inbox, robin@…" would have ended up in the file name.
- Words under a mosaic, a filled shape, an image or a thick pen line leave the text too, whoever put it there.
- For Phase 7: a capture whose layers can be reopened must not keep the picture from before it was covered. Save covered pictures with the covers drawn in.

## Phase 3. A better selection

- **Magnifier** near the pointer: pixels enlarged, exact position, colour. In glass, off by default on small windows.
- **Adjust first**, a setting, off: letting go leaves handles and arrow keys, <kbd>Enter</kbd> captures. Holding <kbd>Alt</kbd> while letting go does it once.
- **Fixed shapes:** 1:1, 4:3, 16:9 and exact sizes such as 1280 × 720, from the panel.
- **Scrolling panels:** hold <kbd>Ctrl</kbd> over a chat, table or code box, then "Whole panel" captures all of it. `openScroller()` in `unroll.js` and the crop in `planCapture()` are most of the work.
- **Several areas in one go:** they arrive as one stacked picture.

**Done, 23 December 2026.** What differs from the plan, and why:

- "Whole panel" is also a way to capture of its own (Capture tab, menu, <kbd>P</kbd>): holding a key over a chat is hard to discover.
- Opening a panel is not enough. Most long chats and tables draw only the rows in view and came out empty, so those are scrolled for real and put together.
- The offer sits at the foot of the panel, not its corner: the toolbar opens over the corner.
- The magnifier has no frame to read after the page scrolls. It then stays away instead of blinking everything out for a new one.
- The popup shows the less used captures two to a row, so it still fits in the 600 pixels Chrome allows.
- Sharing one decoded frame made letting go to "Copied" faster: 41 ms, was 71.

## Phase 4. Pin

**Done, 23 December 2026.** `pin-window.mjs` worked in a visible Chrome, so "Keep above all windows" is in (`tools/tests/pin-window.mjs` checks it; headless Chrome crashes on it). What differs from the plan, and why:

- That window needs an https page. Elsewhere its key is not shown.
- A pin is in a capture taken over it: hiding it for the snapshot would blink. Long captures hide it.
- A tall picture keeps its width and scrolls in its frame; shrunk to fit, it could not be read.
- Also fixed, from 3.0: on pages that forbid the clipboard, a picture was never copied, only saved. It is copied now.
- strict.example in the test kit now really sends strict headers.

A capture floats on the page in a thin glass frame: drag, resize, fade, close. It is drawn on a canvas, so strict sites cannot block it. Run `pin-window.mjs` first: if it works in a visible Chrome, add "Keep above all windows"; if not, leave that out and say so here.

## Phase 5. Record a tab

**Done, 23 December 2026.** What differs from the plan, and why:

- No WebM. Chrome writes MP4 since version 126 (June 2024); a second format would mean a second reader, player and cutter for almost nobody. Older ones say so.
- The controls are in the icon's popup, the time on the icon. Whatever is drawn on the page is filmed.
- Chrome's MP4 has no length and stops when the page stands still, so many players show it wrong. Every recording is rewritten as an ordinary file, which also gives exact cutting without encoding again.
- 30 pictures a second: 60 doubles the work, and a computer without a graphics card already drops some at 4K.
- A window whose width or height is an odd number of pixels is a touch softer: video has even sides, and Chrome scales the page into them whatever one asks.
- Without a graphics card Chrome mislabels the colours, and strong ones shift a little. With one they are exact, so it is not corrected.
- The countdown and Delayed Capture now wear the glass of the other bars, and its number no longer pulses.
- Also fixed, from 3.0: "Recent, click to copy" in the quick menu never copied anything.

- Tab to MP4, with the tab's sound as a choice; WebM where MP4 is missing. Runs in the offscreen document with the `tabCapture` permission already held.
- A small glass control: time, pause, stop. It must not be in the recording: put the controls on the toolbar icon and the shortcut if the page control cannot be kept out.
- Tab sound must stay audible while recording: route the stream back to the speakers.
- Write to disk as it goes, so a long recording never sits in memory and a crash loses seconds, not everything.
- Recordings live in the gallery with a still, their length, playback and trimming of both ends.
- Test it from a real click and shortcut: the prototype skipped Chrome's check that the person started it.

## Phase 6. Gallery

**Done, 23 December 2026.** With 2,000 captures (`node tools/tests/many.mjs`): opening 0.4 s, was 10.7; back to All 0.05 s, was 9.3; a search through all their text 0.4 s, was 13.8; selecting everything 0.02 s, was 2.5. What differs from the plan, and why:

- Every card was built at once, each with its glass. Now only those near the screen are. Reading all texts for a search was never the slow part.
- Compare matches pages that grew: what only moved down is not marked as changed.
- What comes back from a backup starts its days again. Otherwise auto-delete would take away old captures the moment they are restored.
- Settings are not in the backup: restoring pictures must not change how SwiftSelect behaves.
- With two more lists the sidebar scrolls, so Trash and Settings are now pinned below it.
- Also fixed: a box drawn past the foot of the Gallery made the page longer without end.

- **Collections:** drag captures onto them, with smart ones by site.
- **Backup:** everything in one ZIP and back again, nothing lost: pictures, titles, dates, favourites, text. Uninstalling deletes the gallery today, so this protects people. Offer it in Settings › Storage.
- **Compare:** two captures with a slider, and changed areas marked.
- **Speed:** smooth with 2,000 captures. Measure it.

## Phase 7. Studio

**Done, 23 December 2026.** The split changed no pixel in the pictures. What differs from the plan, and why:

- Covers alone were not enough to keep marks safely. A scribble over a face or a picture laid over another hides too, and so does blur; all of those, and text beneath them, are drawn in before saving. What cannot be told apart is drawn in.
- Snapping also takes the edges and middle of the picture, and measuring catches the edges in it: two marks are rarely there when you need a line.
- A measurement says real pixels only when they differ from CSS pixels.
- Also fixed: in the Style popover nothing marked the chosen half of Mosaic / Solid and Outline / Filled.

- Split `unified.js` by job (tools, panels, layers, export, zoom) with no change in behaviour, first and on its own.
- **Magnifier callout**, **measure** (distance in CSS and real pixels), curved arrows, and snapping lines between marks.
- **Saved looks:** backdrop, padding, frame and colours under a name, one click on the next capture.
- Marks stay editable: reopening a capture from the gallery brings its layers back.

## Phase 8. Lighter glass

**Done, 23 December 2026.** Against 3.0, with all that is new: the Studio's stylesheet 268 to 159 KB, the toolbar's 156 to 119 KB, the pages' 171 to 159 KB; together a quarter less, not the third aimed for. What differs from the plan, and why:

- Not merged by hand. A script removed only what can be proven to lose: 1,264 declarations that another rule always beats, wherever they match. Then every style of every element was compared with the build before, on 60 surfaces in both themes, also hovered, pressed and focused. Not one differed. That comparison stays (`surfaces.mjs styles`).
- The rest is what makes the glass, so it stopped there.
- The Studio's sheet had carried the toolbar's too. Each now gets only its own part, without design tokens nothing in it reads.
- One live blur a surface, with one exception: the toolbar's keys keep theirs, because over strong colours one could see it go. Elsewhere keys lie on glass that is already smooth, and only their richer colour showed.
- Also fixed, from 3.0: in windows about 1,200 pixels wide the last key stuck out of the Gallery's top bar.

Same look, less code. Merge the layered passes in `styles.css` and `pages.css` one control family at a time, comparing the reference pictures after each. Aim for a third less CSS and at most one live blur per surface. Stop at any family where the look would change.

## Phase 9. Release

**Done, 23 December 2026,** except the upload, which is the owner's. Version 4.0.0, every document, the store text and twelve new pictures (`Chrome Web Store assets/v4/`). What came up on the way:

- Taking the pictures showed Compare marking 76 changes where one number had changed: the noise of JPG, the default format. It now averages over a few pixels, where noise cancels out and a change does not (measured from 60 to 95 % quality), and finds the place where a longer page was added to as the cut that leaves the least difference.
- The pass covered a strict site, a long page, an app-style page and an image tab, in light and dark, at 1× and at a real 2×.
- The promo video is still the one from 3.0. A new one was not planned.
- Delete this file once 4.0 is on the store. What stays true is in the other documents.

Version 4.0.0 (3.0.0 is on the store). Update README, user guide, architecture, capture engine, quick reference, privacy policy and store text. New store pictures and "What's new". Full pass in light, dark, 1× and 2×, on a strict-CSP site, a long page, an app-style page and an image tab.

---

## Phase 10. After the owner tried it

**Done, 24 December 2026.** The toolbar leaves as soon as an area is started, so <kbd>Space</kbd> moves the area again. Copy Text has a key on the bar. The panel is rebuilt with tabs and switches, and shows which way of selecting is on. The magnifier is off until asked for. Messages turn into one another. The icon moves during long captures. Pins became a clipboard. The Studio's magnifier looks like a lens.

## Phase 11. One jelly, real glass

**Done, 24 December 2026.** The clipboard's jelly is now the motion of the whole extension, from one module, `src/jelly.js`. Panels, tiles, entries and tooltips are liquid glass again where they had gone flat. The clipboard is rebuilt: entries as high as what is in them, a cross that closes it everywhere, an arrow that tucks it to the side and shows where, and the rest in a menu. Pictures and what Copy buttons copy get there too, with an optional permission Chrome asks for. The capture tiles in the panel take half the room.

## Phase 12. The last round

**Done, 24 December 2026.** Closing the clipboard moved into its menu, and its mark and its key to the side were drawn anew. Copied text opens in a window, to be trimmed and changed, and is kept in the Gallery. An area can be adjusted after it was captured, and several areas until they are taken. The message shows the picture itself, which can be dragged out. The Gallery opens a page at the words that were captured. New people get a page to practise on; the Gallery has a feedback key and asks for a review once. Then a hunt for errors: a full disk, a page that did not load, an update in the middle of work, a Gallery that cannot be read, and thousands of random presses on every page (`tools/tests/cases/trouble.mjs` keeps the first four).

## Phase 13. One set of icons, colour in the glass

**Done, 24 December 2026.** Every icon is drawn anew, in one place and with one colour of its own. The logo is a drawing that can move. Colour-filled glass for the main key, the active tool and a success. What was captured falls into the clipboard as a drop; a bin takes the clipboard away; it can be pinned, and it lives in the extension too. Cursors show the tool. Design, Adjust and Layers are rebuilt. Feedback goes to GitHub and a review to the store, each its own way. The recorder films an area, shows clicks, and makes GIFs.

- GIF, AVIF and BMP pictures were all called "jpg", so they were also saved under that name. Found by the test for the new GIFs; older captures are named rightly when they are read.
- The Studio's way into the Gallery, its export list and the keys beside a selection were the last on older, flatter glass. They now share the panels' parts (`design/studio.css`, 7 and 8).
- Chrome films what changes, so a film of a still page could begin a second late, with what was there by then. Found by the GIF test on a busy computer. One unseen pixel moves for the first second (`wake` in `src/capture/film.js`).
- In the text window, typing right after saving put the key's new name on the green sign instead of the key. Fixed.

## Phase 14. Bird's-eye view

**Done, 24 December 2026.** Every screen looked at in light and dark, and each fix carried to its siblings.

- Hard rule: whatever is new is liquid glass first (THEME_SYSTEM, 2).
- Colour-filled keys are lit from within and never paler when hovered. Labels are drops of glass, now also in messages, the converter, the Studio, the panel and Settings.
- Recordings can hold your voice. Chrome asks once, in a small window of ours, as the recorder has none; no permission was added to the manifest.
- The tour has its own key in the Gallery and eight steps: whole page, several areas, the Studio and recording are new.
- Feedback works without writing: GitHub opens with a bare form. An email goes to the owner's address.
- The Gallery showed "Transition was skipped" as an error when two changes came close together. Fixed.

## Phase 15. Last check

**Done, 24 December 2026.**

- Icons on web pages move under the pointer again. The build had dropped their rules: it did not know the names of their parts, which are put together at run time. A test now points at every icon of the menu and the Studio.
- What is dragged out reaches pages that wait for a file (Gemini): `src/dragOut.js` passes the whole drag on with the file on it, not only the drop. Words go into the field they are let go on, all of them.
- An entry of the clipboard can be dropped on or near the trash blob on every page. What hangs on the pointer is the picture, or the words on a pane (`src/dragGhost.js`).
- The Studio bar's icons are larger and in full colour. A star that is not given keeps its bead.
- Gemini takes what is dropped, too: it asks a file for its entry, which only a file from the disk has. `src/fileEntry.js` answers for ours, in the page, only while something is dragged.
- The trash blob for an entry waits beside the clipboard, not over the message box at the foot of the page. Carrying the whole clipboard still finds it at the foot.
- Labels have a light of their own and one fine edge, in dark and in light; a format is a solid drop.
- The toolbar's panel has one measure: 12 between any two things, 16 to the edge, and three columns that its head and its keys share. Its keys fill their glass. On a capture's picture the kind makes room for the keys.
- An area nudged with the arrow keys keeps its place when the next drag follows at once.
- The Language setting is gone: dates and numbers follow the browser. A label in a page's top bar is no longer cut off at its edge.
- The check on every key that worked is white in both themes.
- The converter's viewer is the Gallery's compare view: its glass bar, its line and knob, and glass labels for format, bytes and what was saved.

---

## Order and size

Phases 0 to 2 are the heart: they are what no rival on the store was found to offer. Then 3, 6, 7, 4, 5, 8, 9. Each phase is finished, tested and documented before the next begins, so work can stop after any of them and still ship.

## For the owner to decide

- Settled after 4.6.0: `src/converter/` followed MAZANOKE (GPL-3.0) in places. Those were written anew, and the project is proprietary (`LICENSE.txt`). Take nothing in that is GPL or AGPL.
- The store upload.
