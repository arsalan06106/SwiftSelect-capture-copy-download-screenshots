# Chrome Web Store listing

Everything the Chrome Web Store dashboard asks for, in the order it asks. Keep it in step with the product: when a feature is added, renamed or removed, change it here and paste it with the next release.

| | |
| :--- | :--- |
| Dashboard | https://chrome.google.com/webstore/devconsole |
| Item | `aboceojignbeaclebdpjjgkocmdldoec` |
| Live version (December 2026) | 3.0.0 |
| This release | **4.5.0** |
| Package | `dist/swiftselect-v4.5.0-chrome-web-store.zip`, from `npm run package:store` (never the ZIP that ends in `-open`: that one saves from YouTube and is for GitHub) |
| Images | `Chrome Web Store assets/v4/`, from `tools/store-assets` |

## Before you upload

1. Load `dist/store` in Chrome and try each capture once. On a YouTube video the save key must say that YouTube does not allow it.
2. Commit and push, so the privacy policy address below works. Open it once to check.
3. Paste the new single purpose, and the new texts for `scripting`, `sidePanel`, `downloads`, `declarativeNetRequestWithHostAccess` and the host permission: saving the images and videos of a page is new, and so is the permission `webRequest`. Also those for `tabCapture` and `offscreen` under [Permission justifications](#permission-justifications): recording is new, and reviewers look for it.

## Package tab

Upload the zip. New since 3.0.0 are `sidePanel`, `webRequest` and the wider use of `declarativeNetRequestWithHostAccess`, and Chrome warns about none of them, so nobody is asked to approve anything new. Chrome 116 is the oldest version supported; recording needs Chrome 126.

# Store listing tab

## Title (from the manifest)

```text
SwiftSelect - Capture, Copy & Download Media
```

## Summary (from the manifest `description`, at most 132 characters)

```text
Screenshot any area or page, copy text, record the tab, save a page's images and videos. Mark it up, keep it in a private gallery.
```

## Description

```text
SwiftSelect is a fast, private way to capture the web and save its media. Drag across any area and let go: it is on your clipboard. Take a whole page, copy just the text, record the tab as a video, or save the images and videos on it. Mark it up in the Studio, keep everything in your own gallery, and have what you copied at hand on a clipboard at the edge of the page.

No account. No uploads. No watermark.

What you can do
• Capture an area, the window, a full page, or several areas as one picture
• Copy the text of any part of a page
• Record the tab, a window or the screen with sound, voice and camera, as MP4 or GIF
• Save the images and GIFs of a page, one by one or as a ZIP, and its videos in the quality you choose
• Mark it up in the Studio: arrows, steps, text, blur, backdrops
• Keep every capture in a private gallery, with collections and search
• Use a clipboard that keeps your pictures and text at hand while you browse
• Convert batches of images to JPG, PNG, WebP or ICO

New in 4.0
• Record the tab, and cut the ends off.
• A clipboard on the page, for what you pinned and copied.
• Copy text, even where the page does not let you select it.
• Several areas in one picture, and whole chats, tables and code boxes that scroll inside a page.
• A toolbar of your own: drag its keys into the order you like, and pin it to take one capture after another.
• Collections, compare, search by word, backup and restore in the gallery.
• Hide private details in one click, and marks that stay changeable.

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

▸ Record the tab or the screen

An MP4 of the whole tab, one area of it, a window or your whole screen, so you can move between tabs and programs while it films, with its sound and your voice if you like, and a ring at every click. Turn on the camera and you are on the page, live: drag yourself anywhere, in the shape and size you like. Draw on the page while you talk, with arrows, numbers, a spotlight, or a cover for what is private, and it fades by itself. You see the time and the keys, your video does not. Afterwards, pull in the ends to keep only the good part, or save it as a GIF. Microphone and camera are off until you turn them on.

▸ Get the page ready first

• Hide private details on the page itself: emails, phone numbers, card numbers, names and logins are blurred before you capture, record or share it. Off until you turn it on.
• Set the speed of a video, so that a recording of it is as fast or slow as you need, or stop on the frame you want and save it as a picture. A small badge on the video shows the speed. Off until you turn it on.
• Draw on the live page, and capture or record it with your marks.

▸ Save the images of a page

Open the Images tab of the side panel and the pictures of the page are there, each once and in the largest size the page offers. Icons and decoration are kept apart.

• Filter by size, shape and kind of file, or search.
• Find more: it scrolls to the end for you, and goes on to the next page.
• Save some or all, one by one or as a ZIP, with the names and folders you like, as they are or as PNG, JPG or WebP.
• Look closer: size, colors, and into your gallery or the Studio with one press.
• GIFs have a tab of their own.

▸ Save the videos of a page

Start a video, open the Videos tab, choose a quality and save it as one MP4, or only its sound. The list keeps what you scroll past, and a history shows what you saved, and from where. It is put together on your computer. Save as many as you like, and go on browsing meanwhile. Protected videos (DRM) and videos on YouTube cannot be saved: SwiftSelect says so where the key would be.

▸ Save GIFs and voice messages

The GIFs of a page have a tab of their own. Point at a voice message in Messenger, Facebook, Instagram or Telegram, and a key beside it saves it, before it is lost in the chat.

Please save only what you have the right to use.

──────────────── ANNOTATE STUDIO ────────────────

Mark up a capture before you share it, on the page you are on or inside the gallery.

• Pen, highlighter, shapes, callouts, numbered steps, and arrows you can bend.
• Magnifier for small things, and a measure in pixels that catches on edges.
• Spotlight, blur and black-out.
• Hide private details: emails, phone numbers, card and account numbers, IP addresses, keys and passwords are listed for you. One click covers them with plain color.
• Text in four typefaces, with bold, italic and a colored background.
• Marks line up with each other as you move them, and stay changeable when you open the capture again.
• Crop freely or to 16:9, 4:3, 1:1, 3:2 or 9:16.
• Layers: add images from your device, your gallery or the clipboard.
• Design: a backdrop, padding and a window frame. Save your own look and use it again with one click.
• Copy, save to the gallery, or download as PNG, JPG, WebP, ICO or a paged PDF.

──────────────── GALLERY ────────────────

Every capture, recording and copied text in one private place, on your device.

• Collections, favourites, date groups, and a view for each website.
• Search by title, address, type or size, or by any word in the capture.
• Cut a recording: pull the ends, take a bit out of the middle, skip every silence, and save it as a video or a GIF.
• Compare two captures: drag the line between before and after, with every change marked.
• Select many to copy, download, convert or delete together.
• Drag a capture straight out into another app, or drop your own images in.
• Save as PDF with text you can select and links that work.
• Trash keeps deleted captures recoverable. Backup and restore everything as one ZIP.

──────────────── CLIPBOARD ────────────────

A small clipboard at the edge of the page, with the last things you pinned and copied, pictures and text.

• Click an entry to copy it. If you are typing in a field, it goes straight in.
• Drag a picture from it into a page, pin it so it floats there, or mark it up.
• Keep what you need often, and find the rest by typing.
• Tuck it to a side, drag it anywhere, or pin it open on every page.
• One press opens the gallery.
• If you like, it remembers what you copy on web pages. Passwords, keys and card numbers are left out. You can switch this off at any time.

──────────────── CONVERTER ────────────────

Drop, paste or pick many images and convert them to JPG, PNG, WebP or ICO. Resize, set the quality or a target size, and download them one by one or as a ZIP. Hidden metadata is removed.

──────────────── YOUR WAY ────────────────

• Copy, download or both, with a small notice that shows size and format.
• PNG, JPG or WebP, and file names from the date, title or address.
• A liquid glass toolbar that stays readable on any page and moves where you drag it. System, Light or Dark.
• Arrange the toolbar: choose its keys and drag them into your order. Reset brings the first one back.
• Pin the toolbar and it stays with its panel while you use the page.
• Take the same spot twice, and one key takes it again.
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

Your captures stay on your device. The gallery and the clipboard live in the extension's own local storage, and nothing you capture is uploaded or collected. SwiftSelect fetches only what you ask for: the images and videos of a page while their tabs are open and media you save, from the site they are on, and its film from YouTube when you press Play on the tour page. "Look alike" opens Google Lens with the address of one image, only when you press it. The words of a capture are kept beside it so you can search them; switch that off, or delete them, in Settings.

──────────────── PERMISSIONS ────────────────

• "Read and change all your data on all websites" lets SwiftSelect take a picture of whichever page you choose, and show its toolbar there. It runs on a page when you start a capture. Its clipboard waits at the edge of every page and remembers what you copy, on your computer only; you can switch that off at any time.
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
| Promo video | https://youtu.be/rQh0-9mAVfc | The film for 4.0, made from `Chrome Web Store assets/v4/video/`. The tour plays it too, in the page (`FILM` in `src/links.js`) |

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
Capture what is on a web page and keep it. The user takes the page, or a part of it, as a screenshot, a recording, its text, or its own media (images, GIFs, videos, voice messages).

Every feature is a step of that one task:
Before: get the page ready. Hide private details so they are not in the capture, set the speed of a video for the recording or stop on a frame, draw on the page.
Capture: area, window, full page, text, recording, or a media file of the page.
After: mark up, convert, and keep it in a gallery and clipboard on the user's own device.

Videos on YouTube and videos protected by DRM cannot be saved.
```

## Permission justifications

One box each. At most 1,000 characters.

**activeTab**
```text
When the user clicks the toolbar icon, a menu item or a shortcut, this gives access to the tab they are on, so that tab can be captured.
```

**scripting**
```text
Adds the capture toolbar and the selection overlay to the page when the user starts a capture. All scripts are part of the extension package. While "Clipboard on every page" is on (the default; it can be switched off), a small script shows the extension's own clipboard at the edge of each page. While the user has "Hide private details", "Video speed" or a GIF option on (all off by default), a script blurs those details on the page before it is captured, sets the speed of a video for a recording of it, or finds the page's GIFs. "Voice messages" (on by default, can be switched off) adds a save key beside voice messages, only on Facebook, Messenger, Instagram and Telegram. While the Images or Videos tab of the side panel is open, or when the save key on a video is pressed, a script lists the images or videos of the current page (also from the data the page holds, for the full size), so the user can choose which to save.
```

**tabs**
```text
Reads the title and address of the tab being captured, to name the file and label the capture in the gallery. Also used to recognise pages Chrome does not allow to be captured, so the user is told why, to return to the last normal tab when a capture is started from the extension's own pages, and to focus the gallery if it is already open.
```

**tabCapture**
```text
1. Records the current tab as a video when the user chooses Record, with the tab's sound unless they turn that off. A countdown is shown first, the toolbar icon shows the time while it runs, and the user stops it from there. The video is saved on the device only. The microphone is used only if the user turns on "Your voice" and allows it in Chrome's own question; it goes into the recording and nowhere else. The same is true of the camera: it is used only if the user turns on "You" and allows it in Chrome's own question. Its picture is shown to the user on the page and drawn into the recording, and goes nowhere else.
2. Full-page captures of very long pages when the user has chosen the Fast setting: still frames are read from the tab and stitched into one picture, without sound, and no video is kept.
```

**offscreen**
```text
A service worker has no canvas, media recorder or clipboard. The offscreen document records the tab the user chose to record, or the screen, window or tab the user picks in Chrome's own sharing dialog, plays a tab's sound on to the speakers, stitches very long captures, copies an image to the clipboard when the page itself is not allowed to, and joins the pieces of a video the user saves into one file. It closes after 20 seconds without work.
```

**clipboardWrite**
```text
Copies the finished screenshot to the clipboard, so the user can paste it. This permission does not read the clipboard. While "Remember what you copy" is on (it is on by default, the first-run tour and the release notes say so, and it can be switched off in the clipboard's menu and in Settings), the text of a page's own copy event is kept on this device; password fields and text that looks secret are left out.
```

**sidePanel**
```text
Shows the extension's own page beside the current tab when the user opens it from the toolbar, the menu of the icon, the right-click menu or a shortcut: capture buttons, the Gallery, the clipboard, the settings, images, videos and GIFs of the page, video speed and hiding of private details.
```

**clipboardRead** (optional)
```text
Optional, and only asked for when the user presses "Allow" on the clipboard, or turns on "Remember what you copy". Pictures copied with Chrome's "Copy image", and what a website's own Copy button copies, cannot be seen from the page, so the clipboard is read once, right after the user copied something on a web page. While "Copies from other programs too" is on, it is also read once when the user comes back to Chrome. The copy is kept on this device for a week, or for as long as the user chooses, and is never sent anywhere. Text that looks like a password, key, card or account number is left out, and so is everything in incognito windows. Without this permission the extension never reads the clipboard; a picture copied with "Copy image" is then loaded from its own address on the page.
```

**downloads**
```text
Saves what the user chose to save to the Downloads folder: screenshots, recordings, text, backups, and images, videos, GIFs or voice messages of the page, under the folder and file name the user chose in Settings.
```

**storage**
```text
Keeps the user's settings, such as image format, theme, file name pattern and toolbar order, in this browser. Also the kind and place in the window of the last six captures, as numbers, to offer a repeated one as a button, and where the clipboard lies. To put the clipboard on the side that is less in the way, it also keeps two counts of how often the pointer was in the left and in the right third of a page, without the page or the time. None of it leaves this device.
```

**unlimitedStorage**
```text
The gallery keeps the user's screenshots on their own device. Full-page screenshots are large, and the normal storage limit would be reached after a small number of them.
```

**contextMenus**
```text
Adds a right-click menu to start a capture, change the format or theme, and open the gallery.
```

**declarativeNetRequestWithHostAccess**
```text
1. The tour page shows the extension's own film in a YouTube player, once the user presses Play. YouTube refuses to play where no referrer is sent, and Chrome sends none from an extension page. One rule, for this session only, sets the Referer header of that one frame (youtube-nocookie.com, opened by this extension) to the extension's own ID.
2. Some sites give their images and videos only to requests that name the page they are on. When the user looks at or saves one of these in the side panel, a session rule sets the Referer (for videos also the Origin) of the extension's own request for it to the site the user has open, as the browser does when that page loads it.
Both rules apply only to requests made by this extension. No request of a web page is read, changed or blocked.
```

**webRequest**
```text
Notices when a page loads a video or the list of a video stream, so that the Videos tab of the side panel, or the save key on the video, can offer it to the user. A player asks for that list only once, when the video begins, so it cannot be found later from the page. Only the address, type and size are noted, for each tab, in chrome.storage.session, and removed when the tab is closed. It is used for looking only: no request is read, changed, delayed or blocked, and nothing is sent anywhere. Videos protected by DRM and videos on YouTube are not offered for saving.
```

**Host permission: `<all_urls>`**
```text
A capture tool must work on whichever page the user wants to capture. After the user starts a capture, access is used to show the toolbar and take the picture, also from the gallery or popup, and for the repeated snapshots of a full page, which activeTab alone does not allow. These also use it, and each can be switched off: "Clipboard on every page" and "Remember what you copy" (default on) show the clipboard and keep copied text on this device; "Hide private details" (default off) blurs emails, numbers and names before a capture; "Video speed" (default off) sets the pace of a video for a recording and offers to save it; the GIF options and "Save button on images" (default off) find and save the page's own media; "Voice messages" (default on) works on four chat sites. The page's images and videos are listed while their tabs are open, and fetched from their site when the user views or saves them. Nothing on a page is sent anywhere.
```

**Remote code**: No, I am not using remote code. (The film on the tour page is an ordinary YouTube frame. It is a page of its own and cannot reach the extension.)

## Data usage

Nothing leaves the device, but Google counts information handled **only on the device** as something to declare ([User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), questions 3 and 14). The listing now says no data is collected or used. The matching answers for what SwiftSelect keeps in its gallery are:

| Box | Tick | Why |
| :--- | :---: | :--- |
| Personally identifiable information | yes | New in 4.3. "Hide private details" looks for names, emails and numbers on the page, and keeps the names and codes it learned, and the words the user adds, in the settings |
| Personal communications | yes | New in 4.3. Voice messages and whole chats, when the user saves or copies them |
| Website content | yes | The screenshots, recordings (with the user's voice and camera picture if they turn those on), the words in a screenshot, and what the user copies on web pages (on by default, can be switched off) |
| Web history | yes | The title and address stored with each screenshot, and the site a copied text came from |
| User activity | yes | Google counts the pointer's position here. Only two counts are kept, left and right, to place the clipboard |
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
3. Click the icon again, then the third button in the toolbar, for a full-page capture.
4. Click the icon again, then Annotate, to open the Studio.
5. Click the arrow at the end of the toolbar for more ways to capture, recent captures and settings. "Open gallery" opens the gallery.
6. To save media: open the toolbar's panel with the arrow and choose Media. The images, videos and GIFs of the page are listed; each has a save key.
7. On YouTube a video is listed, and its key says "YouTube does not allow it". Nothing is saved there.
8. To record: right-click the toolbar icon, choose Record and press Enter. After the countdown, press Stop on the bar at the top of the page. The video is in the gallery.
9. To record the screen: the same, but choose "Whole screen" first, then pick a screen or window in Chrome's own dialog. Switch tabs while it records.
```

# Promo video

Made for 4.0, in `Chrome Web Store assets/v4/video/`, 6 minutes 3. Upload `SwiftSelect-4.0-film-1080p60.mp4` to YouTube as Public or Unlisted, not made for kids, with ads off, with `thumbnail.jpg` and the captions `SwiftSelect-4.0-film.srt`. Title, description with chapter times, and tags are in `YOUTUBE.md` next to it. Pictures, music and sounds are made by `tools/film/`, so there is nothing to license.

# Two versions

| | Chrome's store | Open version |
| :--- | :--- | :--- |
| Made by | `npm run package:store` | `npm run package` |
| File | `dist/swiftselect-v4.5.0-chrome-web-store.zip` | `dist/swiftselect-v4.5.0-open.zip` |
| YouTube | shows the video and says that YouTube does not allow saving it; the code for it is not in the package | saves it |
| Where | the dashboard | GitHub Releases |

`npm run release` makes both. The only difference is one letter in `scripts/youtube.js`: 1 in the open version, 0 in the store's, and with 0 the build leaves that code out. The README says so openly.

# Release notes

For the GitHub release and anywhere else.

## 4.5.0

```text
SwiftSelect 4.5.0

New
• The images and videos of a page have their own keys on the toolbar, and open right in its panel
• A save button on images you point at, if you turn it on: one press saves the full size
• Pin the toolbar and it stays with its panel while you use the page; Select, beside Visible, takes an area
• Choose the quality on the video itself, each with its size
• Click the speed on a video for 1.5, 1.75 and 2; a double click is normal speed
• ← and → go back and on ten seconds, where the player does not do that itself
• A history of the videos you saved, with picture, quality, length, size and page

Better
• Four clear tabs in the toolbar's panel: Capture, Gallery, Media and Settings
• Settings in one order everywhere: captures, on web pages, SwiftSelect itself
• A download shows how far it is in a clear green line, and the size stands beside the quality
• The videos of Facebook and Instagram are found in three ways instead of one
• Each video in the list has its own title, picture and qualities
• The Videos tab says everything on the video's own picture, and keeps the videos you scroll past
• The key that saves a video is only there when the video can be saved
• The speed badge begins quiet, and is clear when you point at it
• A film a page has twice is listed once, with all its sizes
• Downloads, cards and menus move like everything else

Fixed
• A WhatsApp status no longer plays at 0.07 times its speed
• The menu of qualities closes when its key is pressed again
```

## 4.4.0

```text
SwiftSelect 4.4.0

New
• Save the images of a page: the pictures without the icons, emojis and decoration, each in its full size, also where the page shows a small or cut one, some or all, or as a ZIP
• Save the videos of a page as one MP4 in the quality you choose, or only their sound; live ones, too
• The side panel's GIFs tab is now Media, with Images, Videos and GIFs
• Save the video, only its sound, or the frame on it as a JPG, from the speed badge
• Set how strong the blur of hidden details is

Better
• The speed badge has a sign whose hand turns with the speed, and a number you can read on any film; it opens into its keys; hold − or + to keep going
• The side panel is new: one calm bar on every tab, a speed dial, settings as tiles
• The Gallery and the side panel show captures the same way: the picture to its edges, its name on its foot, and wide ones whole
• The speed control is only its number until you point at it, and glows more the faster it goes
• The speed control, once hidden, comes back with V or from the side panel, also with several videos on a page
• SwiftSelect stays above what a page opens over itself
• "Copy image" brings the picture to your clipboard on every site
• Skipping ahead no longer sets the speed back
• The last speed you chose goes on to the next video
• Dragging something shows motion, no labels
• An entry pressed on the clipboard goes into the field you write in and leaves the cursor there; pictures, too, where the page takes them

Fixed
• The key for voice messages no longer comes to the volume of a video
• Going back along a video no longer changes its speed
• A paste from the system clipboard is not copied in again
• An image that is already on SwiftSelect's clipboard is no longer offered again
```

## 4.3.0

```text
SwiftSelect 4.3.0

New
• Hide private details while you use a page: emails, numbers, names and logins are blurred for calls, streams and recordings
• Draw on any page, live
• Copy the main text of a page with its form, and save it as text, Markdown or PDF
• A side panel beside every page, and more in the right-click menu
• Smart features: the speed of videos (off at first), saving voice messages, finding and saving GIFs
• Drop things onto the clipboard, and paste what you copied elsewhere
• The mouse pointer in a screenshot, if you want it
• Settings in sections, with a search

Better
• What you copy in other programs reaches the clipboard more reliably
• The clipboard stays above other extensions and follows the theme
• On a page Chrome keeps closed, SwiftSelect offers your other tabs
• Errors can be reported with everything filled in
• A tidier toolbar, gallery sidebar and Studio start
```

## 4.2.0

```text
SwiftSelect 4.2.0

New
• The clipboard waits at the edge of every page for everybody, and remembers what you copy, on your computer only. Switched it off before? It stays off
• The clipboard waits on the left, or on the side your pointer visits less. Drag it to a side and it stays there
• Left alone, the clipboard is a small handle of glass, and put away it flows into its side
• After installing, the tour says hello and shows where to start
• The film plays right in the tour, with its parts to jump to

Fixed
• In the Studio's layers, the chosen one turned pale and unreadable under the pointer
• The clipboard in SwiftSelect's menu showed up twice, and its tabs were too narrow
• Slider and switch handles were see-through and looked blurred
• Words in a chosen option at the end of its bar stood off its middle
• Even spacing in the Gallery's top bar and the converter's settings
```

## 4.1.0

```text
SwiftSelect 4.1.0

New
• Record a window or your whole screen, and move between tabs and programs while it films
• You in the film, if you like: live on the page, dragged anywhere, in four shapes and sizes
• Draw while you record: arrows, numbers, text, a spotlight, or hide what is private
• The time and the keys on the page, and not in the film
• A countdown of 3 or 5 seconds, or none, and 60 pictures a second if you want them
• Start over with one key, without choosing again
• A shortcut to pause a recording and go on
• Cut a recording: take a bit out of the middle, skip every silence, undo any step
• The Gallery's captures in the clipboard, and links with a sign of their own
• What you copy flies into the clipboard, or not: your choice
• A film of all of it, from the tour

Better
• Liquid glass on every key, and what is on glows from within
• The Gallery's sidebar and the toolbar's settings, tidier and shorter

Fixed
• The bar that asks how to record opened beside its place
• "Throw away?" did not fit on its key
```

## 4.0.0

```text
SwiftSelect 4.0.0

New
• Record the tab as MP4, with its sound and your voice, and cut the ends off
• A clipboard at the edge of the page, for what you pinned and, if you like, what you copy
• Copy text: drag over any words and paste them, with tables as tables
• Arrange the toolbar, pin it, and get what you repeat as one key
• Collections, a view for each website, backup and restore
• Several areas in one picture; whole chats, tables and code boxes that scroll
• Magnifier with position and color; fixed shapes and exact sizes; hold Alt to adjust first
• Pin a capture on the page, or above all windows
• Compare two captures, with what changed marked
• Search captures by any word in them; the words are marked in the preview
• Hide private details: emails, phone numbers, cards, keys and passwords, covered in one click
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
| 4.5.0 | December 2026 | Images and videos on the toolbar, a download button on images, qualities on videos, speed by clicks, arrow keys, Facebook's videos found reliably |
| 4.4.0 | not yet published | The images and videos of a page, the Media tab, video frame as JPG, blur strength, a new speed badge, speed carried to the next video, clipboard and speed fixes |
| 4.3.0 | not yet published | Hiding private details live, drawing on pages, main text, side panel, smart features, new Settings |
| 4.2.0 | not yet published | The clipboard on every page for everybody, the film plays in the tour, tidier spacing |
| 4.1.0 | not yet published | Recording a window or the screen, you in the film, drawing while it records, cutting, glass that glows |
| 4.0.0 | not yet published | Recording, the clipboard, copy text, a toolbar to arrange and pin, collections, compare |
| 3.0.0 | December 2026 | Repeat Last Area, exact colors, rebuilt capture engine |
| 2.6.0 | 10 December 2026 | Liquid glass controls |
