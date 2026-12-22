# Chrome Web Store listing

Everything the Chrome Web Store dashboard asks for, in the order it asks. Keep it in step with the product: when a feature is added, renamed or removed, change it here and paste it with the next release.

| | |
| :--- | :--- |
| Dashboard | https://chrome.google.com/webstore/devconsole |
| Item | `aboceojignbeaclebdpjjgkocmdldoec` |
| Live version (22 December 2026) | 2.6.0 |
| This release | **3.0.0** |
| Package | `dist/swiftselect-v3.0.0-chrome-web-store.zip`, from `npm run package` |
| Images and video | `Chrome Web Store assets/v3/`, from `tools/store-assets` |

## Before you upload

1. Reload `dist/unpacked` in Chrome and try each capture once.
2. Commit and push, so the privacy policy address below works. Open it once to check.
3. Upload the video to YouTube (text under [Promo video](#promo-video)) and copy its address.

## Package tab

Upload the zip. Permissions are the same as in 2.6.0, so nobody is asked to approve anything new. Chrome 116 is now the oldest version supported; people on older ones simply keep 2.6.0.

# Store listing tab

## Title (from the manifest)

```text
SwiftSelect - Capture, Copy & Download Screenshots
```

## Summary (from the manifest `description`, at most 132 characters)

```text
Capture any area, a full scrolling page or a wide layout. Copy it instantly, mark it up in the Studio, keep it in a private gallery.
```

## Description

```text
SwiftSelect is a fast, private screenshot tool for Chrome. Drag across any area, grab the visible screen, stitch a whole page from top to bottom, or capture wide boards and tables that scroll sideways. Every capture is on your clipboard the moment you let go. Mark it up in Annotate Studio, convert it, and find it again in a private gallery that never leaves your device.

No account. No uploads. No watermark.

New in 3.0
• Repeat Last Area: take the same area again with one key or shortcut, on this page or another.
• Fine-tune a selection with the arrow keys while you drag.
• Exact colours on very long pages.
• Full Page finds the right part of the page on many more sites.
• A lighter, quicker toolbar with full keyboard control.

──────────────── CAPTURE ────────────────

▸ Region capture in one click

Click the toolbar icon and drag. Let go and the image is already on your clipboard.

• Hold Shift for a perfect square.
• Hold Ctrl (⌘ Cmd on macOS) to snap to images, video players, cards and other page elements.
• Hold Space while dragging to move the selection without starting over.
• Nudge the edge pixel by pixel with the arrow keys.
• Repeat Last Area takes the same area again, on this page or another.
• Press Esc to cancel at any time.

▸ Visible, full page and full width

• Visible area: the screen as you see it, scrollbars trimmed.
• Full page: the whole page stitched top to bottom while you watch the progress. Sticky headers and floating bars appear once.
• Full width: wide boards, tables and timelines that scroll sideways, in one image.
• Delayed: a 3 or 5 second countdown for menus and hover states.
• Choose the full-page pace: Fast, Optimal, or Lazy for pages whose images load late.
• Images opened on their own are captured without Chrome's grey margins.

──────────────── ANNOTATE STUDIO ────────────────

Mark up a capture before you share it, on the page you are on or inside the gallery.

• Pen, highlighter, arrows, rectangles, ellipses, callouts and numbered steps.
• Spotlight to dim everything except what matters.
• Blur or black out anything private.
• Text in four typefaces, with bold, italic and a coloured pill background.
• Solid, dashed or dotted lines, and arrows with one head, two heads or none.
• Crop freely or to 16:9, 4:3, 1:1, 3:2 or 9:16.
• Layers: add more images from your device, your gallery or the clipboard, and arrange them.
• Design: put the capture on a backdrop (presets, solid colours or gradients, or colours picked from the image itself), add padding and a window frame.
• Adjust: one-click looks, brightness, tone and flips.
• Select several captures in the gallery to stitch them into one image.
• Undo and redo everything; zoom in to work on the fine details.
• Copy, save to the gallery, or download as PNG, JPG, WebP, ICO or a paged PDF.

──────────────── KEEP AND FIND ────────────────

▸ Private gallery

Every capture is kept in a gallery stored only on this device.

• Search by title, address, type, format or size.
• Favourites, date groups (today, yesterday, last week, by month) and a view for each capture type.
• Grid or list, with small, medium or large thumbnails.
• Select with a click, Shift-click or by drawing a box, then copy, download, convert or delete in bulk.
• Drag a capture onto Trash or Favourites, or straight out into another app.
• Drop or paste your own images to keep them alongside your captures.
• Trash keeps deleted captures recoverable. Old captures move to Trash after three months, or keep them forever.

▸ Quick panel on every page

Open the capture toolbar's panel to see your latest captures in one row. Click one to copy it, drag it into a web page as an image file, or open it in the Studio. Theme, format, quality and what happens after a capture are one click away.

▸ Batch converter

Drop, paste or pick many images and convert them to JPG, PNG or WebP. Resize, set the quality, and download them one by one or as a single ZIP. Everything runs on your device and hidden metadata is stripped.

──────────────── YOUR WAY ────────────────

▸ Copy, download or both

Every capture can go to your clipboard, your Downloads folder, or both. A small notice shows what you captured (size, format and file size) with one-click Download and Annotate buttons. Full page and full width captures are always saved as files.

▸ Formats and file names

Save as lossless PNG, or as JPG or WebP with adjustable quality. Name files with a template using the date, time, page title, address or capture type.

▸ Liquid glass, light or dark

A floating liquid glass toolbar that stays readable on any page, and that you can drag anywhere. Choose System, Light or Dark, and a Dynamic, Calm or Plain colour.

▸ Right-click quick access

Right-click the toolbar icon or any page to start a capture, switch theme or open the gallery. Prefer a menu over one-click capture? Switch the toolbar icon to open the quick menu in Settings.

▸ Works around protected pages

Chrome does not let extensions capture its own pages or the Web Store. There SwiftSelect explains why and offers to capture your last regular tab instead.

──────────────── SHORTCUTS ────────────────

Alt + X    Start region capture
Alt + S    Capture visible area
Alt + H    Capture full width
Alt + Shift + F    Capture full page

On macOS, use Control + X, S, H and F. Change any shortcut, or add one for Repeat Last Area or delayed capture, at chrome://extensions/shortcuts.

Single-key shortcuts inside the capture toolbar and the Studio are off by default, so typing on a page never triggers a capture. Turn them on in Settings › Shortcuts.

──────────────── PRIVACY ────────────────

Your captures stay on your device. The gallery lives in the extension's own local storage, SwiftSelect makes no network requests, and nothing you capture is uploaded or collected.

──────────────── PERMISSIONS ────────────────

• "Read and change all your data on all websites" lets SwiftSelect take a picture of whichever page you choose, and show its toolbar there. It runs on a page only when you start a capture.
• Downloads and clipboard: to save and copy your captures.

──────────────── HELP ────────────────

Found a problem or have an idea? Use the Support tab on this page, or open an issue from the support link.
```

## Category and language

| Field | Value |
| :--- | :--- |
| Category | Workflow & Planning (as now) |
| Language | English |
| Mature content | No |

## Graphic assets

All in `Chrome Web Store assets/v3/`. Upload the screenshots in this order: the first one is the one people see.

| Field | File |
| :--- | :--- |
| Store icon, 128 × 128 | `store-icon-128x128.png` |
| Screenshot 1 | `screenshot-1-area-1280x800.png` |
| Screenshot 2 | `screenshot-2-full-page-1280x800.png` |
| Screenshot 3 | `screenshot-3-studio-1280x800.png` |
| Screenshot 4 | `screenshot-4-gallery-1280x800.png` |
| Screenshot 5 | `screenshot-5-panel-1280x800.png` |
| Spare screenshots (the store takes five) | `spare-snap-1280x800.png`, `spare-converter-1280x800.png` |
| Small promo tile, 440 × 280 | `promo-tile-small-440x280.png` |
| Marquee promo tile, 1400 × 560 | `promo-tile-marquee-1400x560.png` |
| Promo video | The YouTube address of `swiftselect-3-promo-1920x1080.mp4` |

Remove the old screenshots first: they show the 2.x interface.

## Additional fields

| Field | Value |
| :--- | :--- |
| Homepage URL | `https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots` |
| Support URL | `https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/issues` |

# Privacy tab

## Single purpose

```text
Takes screenshots of web pages, and lets the user mark them up, save them and find them again on their own device.
```

## Permission justifications

One box each. At most 1,000 characters.

**activeTab**
```text
When the user clicks the toolbar icon, a menu item or a shortcut, this gives access to the tab they are on, so that tab can be captured.
```

**scripting**
```text
Adds the capture toolbar and the selection overlay to the page when the user starts a capture. The script is part of the extension package. Nothing is added to pages the user does not capture.
```

**tabs**
```text
Reads the title and address of the tab being captured, to name the file and label the capture in the gallery. Also used to recognise pages Chrome does not allow to be captured, so the user is told why, to return to the last normal tab when a capture is started from the extension's own pages, and to focus the gallery if it is already open.
```

**tabCapture**
```text
Used only for full-page captures of very long pages when the user has chosen the Fast setting. Still frames are read from the tab and stitched into one picture. No sound is recorded and no video is kept.
```

**offscreen**
```text
A service worker has no canvas or clipboard. The offscreen document stitches those very long captures, and copies an image to the clipboard when the page itself is not allowed to. It closes after 20 seconds without work.
```

**clipboardWrite**
```text
Copies the finished screenshot to the clipboard, so the user can paste it. The clipboard is never read in the background.
```

**downloads**
```text
Saves screenshots to the Downloads folder under the file name the user chose in Settings.
```

**storage**
```text
Keeps the user's settings, such as image format, theme and file name pattern, in this browser.
```

**unlimitedStorage**
```text
The gallery keeps the user's screenshots on their own device. Full-page screenshots are large, and the normal storage limit would be reached after a small number of them.
```

**contextMenus**
```text
Adds a right-click menu to start a capture, change the format or theme, and open the gallery.
```

**Host permission: `<all_urls>`**
```text
A screenshot tool must work on whichever page the user wants to capture, and that cannot be known in advance. Access is used only after the user starts a capture, to show the selection toolbar and take the picture. For full-page captures it also covers starting from the gallery or the popup, and repeated snapshots while the page is being captured, which activeTab alone does not allow. Page content is not read for any other purpose and is never sent anywhere.
```

**Remote code**: No, I am not using remote code.

## Data usage

Nothing leaves the device, but Google counts information handled **only on the device** as something to declare ([User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), questions 3 and 14). The listing now says no data is collected or used. The matching answers for what SwiftSelect keeps in its gallery are:

| Box | Tick | Why |
| :--- | :---: | :--- |
| Website content | yes | The screenshots |
| Web history | yes | The title and address stored with each screenshot |
| Everything else | no | |

Tick all three certifications: not sold, not used for unrelated purposes, not used for creditworthiness.

## Privacy policy URL

```text
https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/blob/main/PRIVACY.md
```

# Test instructions tab

Optional, but it helps the reviewer.

```text
No account is needed. Everything works offline.

1. Open any normal web page (not the Chrome Web Store or a chrome:// page).
2. Click the SwiftSelect icon and drag across the page. The picture is copied and saved, and a message shows its size.
3. Click the icon again, then the second button in the toolbar, for a full-page capture.
4. Click the icon again, then Annotate, to open the Studio.
5. Click the arrow at the end of the toolbar for recent captures and settings. "Open Gallery" shows every capture.
```

# Promo video

Upload `swiftselect-3-promo-1920x1080.mp4` to YouTube as Public or Unlisted, not made for kids, with ads off, and use `youtube-thumbnail-1280x720.png`. The music and sounds are generated by `tools/store-assets/audio.mjs`, so there is nothing to license.

**Title**
```text
SwiftSelect 3: screenshots for Chrome, copied the moment you let go
```

**Description**
```text
Capture any area, a full scrolling page or a wide layout. Copy it instantly, mark it up in the Studio, and keep it in a private gallery on your own device.

Add to Chrome: https://chromewebstore.google.com/detail/swiftselect-capture-copy/aboceojignbeaclebdpjjgkocmdldoec

Filmed in the real extension, on made-up web pages.

0:00 SwiftSelect
0:04 Capture an area
0:09 Snap with Ctrl
0:14 Full page
0:22 Mark it up in the Studio
0:33 Recent captures
0:42 No account, no uploads, no watermark

No account. No uploads. No watermark.
```

**Tags**
```text
screenshot, chrome extension, full page screenshot, scrolling screenshot, annotate screenshot, screen capture
```

# Release notes

For the GitHub release and anywhere else.

```text
SwiftSelect 3.0.0

New
• Repeat Last Area: R in the toolbar, the menus, or a shortcut you choose
• Arrow keys fine-tune a selection while you drag; right-click cancels it
• The whole toolbar works from the keyboard

Fixed
• Snapping to a button no longer presses it
• Full Page no longer mistakes a large code block for the page
• Full Page has a shortcut that works on Windows and Linux: Alt + Shift + F
• Strong colours no longer come out dull on very long pages
• Switching tabs during a long capture can no longer put another page in the picture
• The Studio's zoom control no longer covers the picture

Better
• 43% less code added to a page when you capture it
• "Horizontal" is now "Full width"
• Needs Chrome 116 or newer
```

# Version history

| Version | Date | Summary |
| :--- | :--- | :--- |
| 3.0.0 | not yet published | Repeat Last Area, exact colours, rebuilt capture engine |
| 2.6.0 | 10 December 2026 | Liquid glass controls |
