# Capture Engine

Every capture ends in the same place: a picture handed to `deliver()`. What differs is how the pixels are gathered.

| Mode | Source of pixels | Module |
| :--- | :--- | :--- |
| Area, element, last area | One snapshot, cropped | `src/capture/region.js` |
| Several areas | A crop per area, stacked | `src/capture/region.js` |
| Whole panel | A snapshot per part | `src/capture/fullpage.js` |
| Visible area, delayed | One snapshot | `src/capture/region.js` |
| Full page, full width | A snapshot per part | `src/capture/fullpage.js` |
| The same, Fast pace, over 12 parts | Frames of the tab's video stream | `offscreen.js` |

<br>

## 1. Snapshots and pixel density

`takeSnapshot()` in `src/capture/snapshot.js` is the one way page code asks for a snapshot. The two-a-second limit is waited out in the service worker, so callers ask once.

A snapshot has the display's own resolution: a 1280 × 800 window on a 2× screen gives 2560 × 1600. Selections are in CSS pixels, and `snapshotScale()` measures the factor from the snapshot itself (`image.width / innerWidth`), which stays right under browser zoom and on emulated displays where `devicePixelRatio` can differ.

- **Output is in device pixels.** Nothing is reduced to CSS size, so text stays sharp.
- **Scrollbars are trimmed by arithmetic** (`visibleRect()`), without touching the page.
- **A lone image or video is cropped to itself** (`standaloneMediaRect()`), without Chrome's grey margins.

<br>

## 2. Area

The page is photographed when the toolbar opens, and the area is cut from that **frozen frame**. A menu or tooltip that closes while you aim is still in it, and releasing the button needs no second trip. Scrolling or resizing makes the frame stale, so it is dropped and a live snapshot is taken instead.

The frame is decoded once (`getFrozenImage()`) and shared by the magnifier, the colour under the pointer and the crop, so letting go only has to cut and encode.

**Several areas** are each cut out the moment they are drawn (`takePiece()`), because the page may be scrolled before the next one. As long as it has not moved, the frozen frame serves; after a scroll, the first new area hides our own layers, takes a new frame and freezes that. `captureAreas()` stacks them on the page's own colour.

After each area, its position is stored as four numbers. **Repeat Last Area** cuts the same rectangle again from a fresh snapshot, on this page or another. If the window is smaller now, the rectangle keeps its size where it can and slides into view. With no area stored, a selection starts instead.

**The same thing again.** The last two steps are kept as `{ do, rect, at }` (`src/habit.js`): a mode, or what became of an area and its four numbers. When both are the same made of the same area, within 14 pixels, it is offered as a key at the front of the toolbar, and runs through `takeAgain()`.

<br>

## 3. Full page

### 3.1 Why it does not scroll

Scrolling a page while capturing it goes wrong on real sites: headers repeat, scroll listeners move things halfway through, and the last part overlaps. SwiftSelect **unrolls** the page instead. `<html>` is made as tall as its content and slid under the window with a transform. No scroll event fires.

### 3.2 Finding what scrolls

`findScroller(mode)` looks for the panel that app-style pages scroll inside a still document. A panel must be large and visible, **and hide more than the document itself does in the direction being captured**. Without that rule, a big code block on a long article was mistaken for the page.

`measurePage()` returns the real width and height. If it all fits in the window, one snapshot is taken.

### 3.3 Unrolling, and putting it back

`src/capture/unroll.js` owns every change made to a page. Each goes through `override()` or `onRestore()`, which remember what was there, and `restorePage()` plays them back in reverse. Nothing else needs undoing.

| Page feature | What happens |
| :--- | :--- |
| Inner scroller | Opened to full size; everything around it grows by the same amount |
| Sticky bars | Back to their natural place in the flow, so they appear once |
| Fixed bars, full page | Nothing needed: the transform makes them part of the page |
| Fixed bars, full width | Held at the height where they were seen |
| Transitions, animations | Paused |
| Scroll positions | Page and inner scroller both return to where they were |

### 3.4 Planning and stitching

`planCapture()` in `src/capture/stitch.js` turns the measurements into part positions, the final size and a scale. Parts overlap by 2 CSS pixels and each is drawn only up to where the next begins, so rounding leaves no seam.

Each part is drawn as it arrives and its bitmap released. A long page never holds more than one full-size frame next to the result.

Chrome refuses canvases above 32,767 px on a side or 268,435,456 px in area. `fitScale()` gives the largest scale that fits, so a huge page is reduced evenly.

### 3.5 Two routes

```mermaid
flowchart TD
    A[Measure and unroll] --> B{Fast pace and<br>over 12 parts?}
    B -- no --> C[Snapshots, stitched in the page]
    B -- yes --> D{Chrome gives the tab stream?}
    D -- yes --> E[Stream, stitched offscreen]
    D -- no --> C
    C --> F[deliver]
    E --> F
```

**Snapshots** are the normal route, whatever the length. They are lossless, with exact colours, and paced under Chrome's two-a-second limit.

**The stream** has no such limit: a page of 23 parts took 5.6 s, against 15.8 s at Optimal. It is video, though, and Chrome labels its colours slightly wrong, so strong colours come out duller (pure green `#00FF00` measured `#00D701`). That is why only Fast uses it. The offscreen document opens it, asks the page to show each part, waits for the pace, and grabs a frame. Each frame is shrunk to 16 × 16 and compared with the last to tell whether the page has repainted. Chrome only hands over the stream after a click or shortcut on that page; otherwise snapshots do the whole job.

### 3.6 Pace

| Setting | Wait per part | Images in view | First |
| :--- | :--- | :--- | :--- |
| Fast | 90 ms | not waited for | |
| Optimal | 260 ms | up to 0.9 s | |
| Lazy | 520 ms | up to 2.4 s | Walks down the page once, so lazy images load |

### 3.7 Progress, cancelling, switching tabs

Progress shows in the status message. On a full page it sits in a strip at the foot of the window (`PROGRESS_BAND`) that is never stitched, so it never appears in the picture.

<kbd>Esc</kbd> cancels between parts. If you switch to another tab, the capture waits and carries on when you return.

<br>

## 4. Full width

Captures the band on screen across the whole content width: wide tables, boards, timelines. Only the sideways axis is unrolled, your vertical position is kept, and the result is `contentWidth × innerHeight`.

<br>

## Whole panel

`panelAt()` finds the innermost scrolling box under the pointer. There are two ways through it:

1. **Open it.** `unrollPanel()` gives the box its full height and width, and everything around it grows along (`openScroller()`). What does not hold the panel is hidden but keeps its place, so a header or reply box floating over it is not in the picture. Only the panel's own rectangle is photographed: `origin` in the plan says where it starts.
2. **Scroll it.** Long chats and tables often draw only the rows in view. Opened, they stay empty: `isHollow()` looks for three half-screens in a row without text or pictures. Then `scrollPanel()` scrolls the panel for real and puts each view where the panel says it is. Bars that stick to its top appear in the first part, those at its foot in the last.

A list that loads more as you scroll is captured as long as it was at the start; otherwise a chat would never end.

<br>

## 5. The words in a picture

The page knows what a picture of it says, so nothing is recognised: `src/capture/pageText.js` takes the text from the document, with the place of every word.

- **Only what could be seen.** Text that is hidden, cut off by its box or covered by something solid is left out. A word cut in half gives only the letters that show.
- **Never read:** password fields, one-time codes, and text the page shows as dots.
- **Also read:** form fields, open and closed shadow roots, and frames from the same site. **Not readable:** frames from other sites, and words that are part of an image.

| Capture | When it is read |
| :--- | :--- |
| Area | Right after the toolbar has been painted, 6 ms at a time, so it belongs to the frozen frame |
| Visible page, last area | While the picture is encoded |
| Full page, full width | While the last part shows, inside the wait between snapshots |

Reading stops after 150 ms (400 ms for a long page) and keeps what it has. The picture never waits for it.

**Copy Text** (`copyAreaText()`) puts the words of an area on the clipboard as they were laid out: columns become tabs, paragraphs blank lines. Nothing is saved, and the message has a key that takes the picture instead.

With a capture, the words travel to the Gallery (`keepText`), and into PDFs, where `src/pdfText.js` lays them over the picture as invisible text with working links. Words of languages that run right to left go in as they stand on the page; PDF readers turn them round when they copy.

<br>

## 6. Delivery

`deliver({ canvas | blob, type, words })` in `src/capture/deliver.js` is the single way out.

1. The file and the clipboard's PNG are encoded side by side. The words are gathered meanwhile.
2. The PNG is copied. If the page may not write to the clipboard, the offscreen document does.
3. The file is saved, if asked for, **or if the copy was refused**.
4. The status message says what really happened, with size, format and weight.
5. The capture goes to the Gallery once the browser is idle.

| Setting | Effect |
| :--- | :--- |
| `outputFormat`, `outputQuality` | The file and the Gallery copy. PNG ignores quality |
| `outputDestination` | `both`, `clipboard`, `download`, `none` |
| `saveToGallery` | Keep it in the Gallery |
| `keepText` | Keep the words with it |
| `filenameTemplate` | File name, see [QUICK_REFERENCE.md](QUICK_REFERENCE.md#filename-template-tags) |

**The clipboard always gets PNG,** the only image type browsers accept there. **Full page and full width are always saved as files,** whatever the setting: they are the captures people most regret losing.

Files are saved with a plain download link on ordinary pages, and through the worker on `file://` pages.

<br>

A recording does not come this way: see [ARCHITECTURE.md](ARCHITECTURE.md#recording).

<br>

## 7. Tests

`npm test` covers the arithmetic: part positions, fractional densities, canvas limits and cropping (`stitch.test.js`), lines, cutting, keeping and searching of words (`words.test.js`), and what the status message says for each outcome (`deliver.test.js`).

`npm run test:browser` takes real captures of test pages (`tools/tests/site/`) and looks at their pixels and words. `words.html` holds every way text can be hidden.
