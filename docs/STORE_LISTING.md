# Chrome Web Store listing

Everything the Chrome Web Store dashboard asks for, in the order it asks. Keep it in step with the product: when a feature is added, renamed or removed, change it here and paste it with the next release.

| | |
| :--- | :--- |
| Dashboard | https://chrome.google.com/webstore/devconsole |
| Item | `aboceojignbeaclebdpjjgkocmdldoec` |
| Live version (December 2026) | 3.0.0 |
| This release | **4.0.0** |
| Package | `dist/swiftselect-v4.0.0-chrome-web-store.zip`, from `npm run package` |
| Images | `Chrome Web Store assets/v4/`, from `tools/store-assets` |

## Before you upload

1. Reload `dist/unpacked` in Chrome and try each capture once.
2. Commit and push, so the privacy policy address below works. Open it once to check.
3. Paste the new texts for `tabCapture` and `offscreen` under [Permission justifications](#permission-justifications): recording is new, and reviewers look for it.

## Package tab

Upload the zip. Permissions are the same as in 3.0.0, so nobody is asked to approve anything new. Chrome 116 is the oldest version supported; recording needs Chrome 126.

# Store listing tab

## Title (from the manifest)

```text
SwiftSelect - Capture, Copy & Download Screenshots
```

## Summary (from the manifest `description`, at most 132 characters)

```text
Capture any area, a full page or a video of the tab. Copy it instantly, mark it up, hide private details, find it again by any word.
```

## Description

```text
SwiftSelect is a fast, private screenshot tool for Chrome. Drag across any area and let go: it is on your clipboard. Take a whole page from top to bottom, copy the words instead of the picture, or record the tab. Mark it up, hide what is private, and find it again by any word in it. Everything stays on your device.

No account. No uploads. No watermark.

New in 4.0
• Copy text: drag over any words, even where the page does not let you select them.
• Hide private details: emails, phone numbers, cards and keys are found and covered in one click.
• Record the tab with its sound, and cut the ends off.
• Search your captures by any word in them.
• Several areas in one picture, and whole chats, tables and code boxes that scroll inside a page.
• Compare two captures and see what changed.
• Pin a capture on the page, or keep it above all windows.
• A small clipboard at the edge of the page, for what you pinned and copied.
• Marks stay changeable when you open a capture again.
• Collections, backup and restore, and PDFs with text you can select.

──────────────── CAPTURE ────────────────

▸ Drag, let go, copied

Click the toolbar icon and drag. Let go and the image is already on your clipboard.

• Turn on the magnifier to see the exact pixel, its position and its color.
• Hold Ctrl (⌘ Cmd on macOS) to snap to images, video players, cards and other page elements.
• Hold Shift for a square, Space to move the selection, or use the arrow keys for single pixels.
• Hold Alt while letting go to adjust the area first.
• Keep to 1:1, 4:3 or 16:9, or an exact size such as 1280 × 720.
• Repeat Last Area takes the same area again, on this page or another.

▸ More than one screen

• Full page: the whole page stitched top to bottom. Sticky headers and floating bars appear once.
• Whole panel: everything in a chat, table or code box that scrolls inside the page.
• Several areas: one picture from different parts of a page.
• Full width: wide boards, tables and timelines that scroll sideways.
• Delayed: a 3 or 5 second countdown for menus and hover states.

▸ Copy text

Drag over any words and they are on your clipboard, laid out as on the page, in any language. Tables paste into a spreadsheet as tables.

▸ Record the tab

An MP4 of the whole tab or one area of it, with its sound and your voice if you like, and a ring at every click. Pause and stop from the toolbar icon, so nothing of it is in your video. Afterwards, pull in the ends to keep only the good part, or save it as a GIF. The microphone is off until you turn on Voice.

──────────────── ANNOTATE STUDIO ────────────────

Mark up a capture before you share it, on the page you are on or inside the gallery.

• Hide private details: emails, phone numbers, card and account numbers, IP addresses, keys and passwords are listed for you. One click covers them with plain color.
• Pen, highlighter, shapes, callouts, numbered steps, and arrows you can bend.
• Magnifier for small things, and a measure in pixels that catches on edges.
• Spotlight, blur and black-out.
• Text in four typefaces, with bold, italic and a colored background.
• Marks line up with each other as you move them, and stay changeable when you open the capture again.
• Crop freely or to 16:9, 4:3, 1:1, 3:2 or 9:16.
• Layers: add images from your device, your gallery or the clipboard.
• Design: a backdrop, padding and a window frame. Save your own look and use it again with one click.
• Copy, save to the gallery, or download as PNG, JPG, WebP, ICO or a paged PDF.

──────────────── KEEP AND FIND ────────────────

▸ Private gallery

• Search by any word in the capture, or by title, address, type, format or size.
• Collections, favourites, date groups, and a view for each website.
• Compare two captures: drag the line between before and after, with every change marked.
• Save as PDF with text you can select and links that work.
• Select many to copy, download, convert or delete together.
• Drag a capture straight out into another app, or drop your own images in.
• Trash keeps deleted captures recoverable.
• Backup and restore everything as one ZIP.

▸ At hand on every page

Open the capture toolbar's panel for your latest captures. Click one to copy it, drag it into the page, or pin it so it floats there while you work.

▸ Batch converter

Drop, paste or pick many images and convert them to JPG, PNG, WebP or ICO. Resize, set the quality or a target size, and download them one by one or as a ZIP. Hidden metadata is removed.

──────────────── YOUR WAY ────────────────

• Copy, download or both, with a small notice that shows size and format.
• PNG, JPG or WebP, and file names from the date, title or address.
• A liquid glass toolbar that stays readable on any page and moves where you drag it. System, Light or Dark.
• The toolbar icon starts a capture at once, or opens a menu if you prefer.
• Full keyboard control.

Chrome does not let extensions capture its own pages or the Web Store. There SwiftSelect says so, and offers to capture your last regular tab instead.

──────────────── SHORTCUTS ────────────────

Alt + X    Area
Alt + S    Visible area
Alt + H    Full width
Alt + Shift + F    Full page

On macOS, use Control + X, S, H and F. Change any shortcut, or add one for Copy Text, Record, Several Areas, Whole Panel, Repeat Last Area or a delayed capture, at chrome://extensions/shortcuts.

──────────────── PRIVACY ────────────────

Your captures stay on your device. The gallery lives in the extension's own local storage, SwiftSelect makes no network requests, and nothing you capture is uploaded or collected. The words of a capture are kept beside it so you can search them; switch that off, or delete them, in Settings.

──────────────── PERMISSIONS ────────────────

• "Read and change all your data on all websites" lets SwiftSelect take a picture of whichever page you choose, and show its toolbar there. It runs on a page only when you start a capture.
• Downloads and clipboard: to save and copy your captures.
• Reading the clipboard is optional. Chrome asks only if you want pictures and Copy buttons remembered on SwiftSelect's own clipboard.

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

All in `Chrome Web Store assets/v4/`. Upload the screenshots in this order: the first one is the one people see.

| Field | File | What it says |
| :--- | :--- | :--- |
| Store icon, 128 × 128 | `store-icon-128x128.png` | |
| Screenshot 1 | `screenshot-1-copied-1280x800.png` | Let go. It's copied. (the toolbar with eight tools, and the message after a capture) |
| Screenshot 2 | `screenshot-2-full-page-1280x800.png` | The whole page. Or only parts. (full page and several areas) |
| Screenshot 3 | `screenshot-3-studio-1280x800.png` | Point it out. Hide the rest. (the Studio, its tools, hiding private details) |
| Screenshot 4 | `screenshot-4-record-1280x800.png` | Record it. Talk along. (sound, voice, clicks, cutting, GIF) |
| Screenshot 5 | `screenshot-5-clipboard-1280x800.png` | Keep it all. Right at hand. (the clipboard and the Gallery) |
| Small promo tile, 440 × 280 | `promo-tile-small-440x280.png` | Capture, copy, record web pages. (six of its icons, named) |
| Marquee promo tile, 1400 × 560 | `promo-tile-marquee-1400x560.png` | Let go. It's copied. |
| Promo video | The film for 4.0: `Chrome Web Store assets/v4/video/`. Upload it to YouTube and put its address here | |

The background runs through the colours of the logo from the first picture to the fifth, so keep this order and do not skip one. Spares in the same style, in case one should be swapped (the store takes five):

| File | What it says |
| :--- | :--- |
| `spare-several-areas-1280x800.png` | Several areas. One picture. |
| `spare-gallery-1280x800.png` | Find it by any word. |
| `spare-panel-1280x800.png` | One panel. Every tool. |
| `spare-copy-text-1280x800.png` | Copy the words, not the picture. |
| `spare-compare-1280x800.png` | See exactly what changed. |
| `spare-converter-1280x800.png` | Convert a whole batch at once. |
| `spare-pin-1280x800.png` | Pin it. Keep it in sight. |
| `spare-private-1280x800.png` | Nothing leaves your device. |

Remove the 3.0 screenshots first.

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
Adds the capture toolbar and the selection overlay to the page when the user starts a capture. The script is part of the extension package. Nothing is added to pages the user does not capture, unless the user turns on "Clipboard on every page": then one small script shows the extension's own clipboard at the edge of each page.
```

**tabs**
```text
Reads the title and address of the tab being captured, to name the file and label the capture in the gallery. Also used to recognise pages Chrome does not allow to be captured, so the user is told why, to return to the last normal tab when a capture is started from the extension's own pages, and to focus the gallery if it is already open.
```

**tabCapture**
```text
1. Records the current tab as a video when the user chooses Record, with the tab's sound unless they turn that off. A countdown is shown first, the toolbar icon shows the time while it runs, and the user stops it from there. The video is saved on the device only. The microphone is used only if the user turns on "Voice" and allows it in Chrome's own question; it goes into the recording and nowhere else. The camera is never used.
2. Full-page captures of very long pages when the user has chosen the Fast setting: still frames are read from the tab and stitched into one picture, without sound, and no video is kept.
```

**offscreen**
```text
A service worker has no canvas, media recorder or clipboard. The offscreen document records the tab the user chose to record, plays its sound on to the speakers, stitches very long captures, and copies an image to the clipboard when the page itself is not allowed to. It closes after 20 seconds without work.
```

**clipboardWrite**
```text
Copies the finished screenshot to the clipboard, so the user can paste it. This permission does not read the clipboard. If the user turns on "Remember what you copy", the text of a page's own copy event is kept on this device; password fields and text that looks secret are left out.
```

**clipboardRead** (optional)
```text
Optional, and asked for at the moment the user turns on "Remember what you copy". Pictures copied with Chrome's "Copy image", and what a website's own Copy button copies, cannot be seen from the page, so the clipboard is read once, right after the user copied something on a web page. The copy is kept on this device for a week and is never sent anywhere. Text that looks like a password, key, card or account number is left out, and so is everything in incognito windows. Without this permission the extension works as before and never reads the clipboard.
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
A screenshot tool must work on whichever page the user wants to capture, and that cannot be known in advance. Access is used only after the user starts a capture, to show the selection toolbar and take the picture. For full-page captures it also covers starting from the gallery or the popup, and repeated snapshots while the page is being captured, which activeTab alone does not allow. If the user turns on "Clipboard on every page", access is also used to show that clipboard on the pages they visit, and, if they turn on "Remember what you copy", to keep the text they copy there. Page content is not read for any other purpose and is never sent anywhere.
```

**Remote code**: No, I am not using remote code.

## Data usage

Nothing leaves the device, but Google counts information handled **only on the device** as something to declare ([User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), questions 3 and 14). The listing now says no data is collected or used. The matching answers for what SwiftSelect keeps in its gallery are:

| Box | Tick | Why |
| :--- | :---: | :--- |
| Website content | yes | The screenshots, recordings (with the user's voice if they turn that on), the words in a screenshot, and text the user copies if they turn that on |
| Web history | yes | The title and address stored with each screenshot, and the site a copied text came from |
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
5. Click the arrow at the end of the toolbar for more ways to capture, recent captures and settings. "See all" opens the gallery.
6. To record: right-click the toolbar icon and choose Record This Tab. After the countdown, click the icon and choose Stop. The video is in the gallery.
```

# Promo video

Made for 4.0, in `Chrome Web Store assets/v4/video/`, 6 minutes 3. Upload `SwiftSelect-4.0-film-1080p60.mp4` to YouTube as Public or Unlisted, not made for kids, with ads off, with `thumbnail.jpg` and the captions `SwiftSelect-4.0-film.srt`. Title, description with chapter times, and tags are in `YOUTUBE.md` next to it. Pictures, music and sounds are made by `tools/film/`, so there is nothing to license.

# Release notes

For the GitHub release and anywhere else.

```text
SwiftSelect 4.0.0

New
• Copy text: drag over any words and paste them, with tables as tables
• Hide private details: emails, phone numbers, cards, keys and passwords, covered in one click
• Record the tab as MP4, with its sound and your voice, and cut the ends off
• Search captures by any word in them; the words are marked in the preview
• Several areas in one picture; whole chats, tables and code boxes that scroll
• Magnifier with position and color; fixed shapes and exact sizes; hold Alt to adjust first
• Pin a capture on the page, or above all windows
• A clipboard at the edge of the page, for what you pinned and, if you like, what you copy
• Compare two captures, with what changed marked
• Collections, a view for each website, backup and restore
• PDFs with text you can select and links that work
• Studio: magnifier, measure, arrows that bend, marks that line up, your own looks, and marks that stay changeable

Better
• A quarter less styling to load, with the same glass

Fixed
• In narrower windows a button stuck out of the gallery's top bar
```

# Version history

| Version | Date | Summary |
| :--- | :--- | :--- |
| 4.0.0 | not yet published | Copy text, hide private details, recording, search by word, compare, pins |
| 3.0.0 | December 2026 | Repeat Last Area, exact colors, rebuilt capture engine |
| 2.6.0 | 10 December 2026 | Liquid glass controls |
