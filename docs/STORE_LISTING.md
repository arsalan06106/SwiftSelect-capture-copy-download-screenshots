# Chrome Web Store listing

Everything the Chrome Web Store dashboard asks for, in the order it asks. Keep it in step with the product: when a feature is added, renamed or removed, change it here and paste it with the next release.

| | |
| :--- | :--- |
| Dashboard | https://chrome.google.com/webstore/devconsole |
| Item | `aboceojignbeaclebdpjjgkocmdldoec` |
| Live version (30 December 2026) | 4.5.0 |
| This release | **5.0.0** |
| Package | `dist/swiftselect-v5.0.0-chrome-web-store.zip`, from `npm run package:store` (never the ZIP that ends in `-open`: that one saves from YouTube and is for GitHub) |
| Images | `Chrome Web Store assets/v4/`, from `tools/store-assets` |

## Before you upload

1. Load `dist/store` in Chrome and try each capture once. On a YouTube video the save key must say that YouTube does not allow it.
2. Open the privacy policy address below once.
3. Paste only what changed since the live version. Since 4.5.0: the description, the boxes **scripting**, **storage**, **clipboardWrite** and **clipboardRead**, and the test instructions.
4. All else stays as it is: title, summary, single purpose, the other boxes, data usage and pictures.

## How to write here

- One purpose, said first and the same everywhere: capture content from a page, and keep it.
- Every other feature stands under what it does for a capture, before or after it.
- What is on by default is said to be on, and what runs on pages is named. A reviewer checks both.

## Package tab

Upload the zip. The permissions are those of 4.5.0, so nobody is asked to approve anything new. Chrome 116 is the oldest version supported; recording needs Chrome 126.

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
Capture anything on a web page, and keep it. Drag across an area and let go: the picture is on your clipboard and in your own gallery, on your device.

No account. No uploads. No watermark.

──────────── CAPTURE ────────────

▸ As a picture
• An area, the visible page, or the full page from top to bottom
• A chat, table or code box that scrolls inside the page
• Several areas in one picture
• Snap to an image or card, use a magnifier, or set an exact size
• A 3 or 5 second delay for menus

▸ As text
Drag over any words to copy them, laid out as on the page. Tables paste into a spreadsheet as tables.

▸ As a recording
Record the tab, an area, a window or your screen as MP4 or GIF, with sound. Add your voice or camera if you want: both are off until you turn them on. Cut the recording afterwards.

▸ As a clip
Something good just happened in a video? Press one key: its last ten seconds are marked. Pull the ends, then save that moment as a video, a GIF or only its sound.

▸ As a file
Capture the images, GIFs and videos on a page as the files they are, in the size you choose. On Messenger, Facebook, Instagram and Telegram, voice messages too. Protected videos (DRM) and videos on YouTube cannot be saved. Please save only what you have the right to use.

──────────── BEFORE A CAPTURE ────────────

• Blur emails, phone numbers, card numbers and names on the page, so they are not in the picture or recording
• Draw on the page
• Set the speed of a video, or stop on the frame you want and save it as a picture

Blurring and video speed are off until you turn them on.

──────────── AFTER A CAPTURE ────────────

• Mark it up: arrows, steps, text, shapes, blur, crop, and a backdrop
• Cover private details with one click
• Save as PNG, JPG, WebP, ICO or PDF, or convert many pictures at once, your own files too
• Take the sound out of a video as MP3, M4A or WAV
• Find it in your gallery by title, website or any word in the picture
• Compare two captures and see what changed
• Paste it from a small clipboard at the edge of the page

The clipboard is on after installing and holds your captures. If you say yes, it also remembers what you copy on web pages, so you can paste it next to them, and what you copy in other programs. Keys and passwords are shown half covered, card numbers are left out, and nothing is kept from incognito windows. Close it, or switch off remembering, at any time.

──────────── PRIVACY ────────────

What you capture stays on your device. Nothing is uploaded or collected, and there are no ads or tracking. SwiftSelect loads only what you ask for: the images and videos you view or save, from the site they are on, and the film on the tour page from YouTube when you press Play. "Look alike" opens Google Lens with the address of one image, only when you press it.

Why it asks to read and change data on all websites: you can capture any page, so it must be able to work on any page. The clipboard at the edge of the page, and copying, use this too. Reading your system clipboard is a separate choice that Chrome asks you about.

──────────── SHORTCUTS ────────────

Alt + X    Area
Alt + S    Visible page
Alt + H    Full width
Alt + Shift + F    Full page

On macOS: Control + X, S, H and F. Change them at chrome://extensions/shortcuts.

Chrome does not let extensions capture its own pages or the Web Store.

Questions or ideas? Use the Support tab.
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
SwiftSelect captures content from the web page the user is viewing and keeps it on their device.

The user chooses what to capture: an area or the whole page as a screenshot, the tab or screen as a recording, the words as text, or an image, GIF, video or voice message on the page as a file. Captures can be marked up, and are kept in a gallery and a clipboard to find and use again.
```

## Permission justifications

One box each. At most 1,000 characters.

**activeTab**
```text
When the user clicks the toolbar icon, a menu item or a shortcut, this gives access to the tab they are on, so that tab can be captured.
```

**scripting**
```text
Shows the capture toolbar and the selection on the page when the user starts a capture, and lists the images, GIFs and videos of the page when the user opens the Media tab. All scripts are part of the package.

If the user pins the toolbar, it is shown again when that tab is reloaded or opens another page of the same site, until they unpin it, go to another site or close the tab.

Scripts that stay on pages, each with a switch in Settings:
- The clipboard with the user's captures at the edge of the page (on by default).
- A save key beside voice messages (on by default), only on Messenger, Facebook, Instagram and Telegram.
- Remembering copied text, blurring private details before a capture, setting the speed of a video and saving it, the save button on images, and counting or saving GIFs (all off by default).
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
Copies the finished screenshot to the clipboard, so the user can paste it. This permission does not read the clipboard. While "Remember what you copy" is on (it is off until the user says yes on the clipboard or switches it on in Settings), the text of a page's own copy event is kept on this device; password fields and card or account numbers are left out, and keys and passwords are shown half covered.
```

**sidePanel**
```text
Shows the capture tools beside the page, so the user can see the page while choosing what to capture: capture buttons, the page's images, videos and GIFs, the gallery, the clipboard and the settings. It opens only when the user asks for it.
```

**clipboardRead** (optional)
```text
Optional, and only asked for when the user presses "Allow" on the clipboard, or turns on "Remember what you copy". Pictures copied with Chrome's "Copy image", and what a website's own Copy button copies, cannot be seen from the page, so the clipboard is read once, right after the user copied something on a web page. While "Copies from other programs too" is on, it is also read once when the user comes back to Chrome. The copy is kept on this device for a week, or for as long as the user chooses, and is never sent anywhere. Text with a card or account number is left out, and so is everything in incognito windows. Keys and passwords the user copies are kept on this device and shown half covered. Without this permission the extension never reads the clipboard; a picture copied with "Copy image" is then loaded from its own address on the page.
```

**downloads**
```text
Saves what the user chose to save to the Downloads folder: screenshots, recordings, text, backups, and images, videos, GIFs or voice messages of the page, under the folder and file name the user chose in Settings.
```

**storage**
```text
Keeps the user's settings, such as image format, theme, file name pattern and toolbar order, in this browser. Also the kind and place in the window of the last six captures, as numbers, to offer a repeated one as a button, and where the clipboard lies. While the toolbar is pinned in a tab, the name of that site is kept in memory only, to show it again after a reload. To put the clipboard on the side that is less in the way, it also keeps two counts of how often the pointer was in the left and in the right third of a page, without the page or the time. None of it leaves this device.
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
Finds the videos of a page, so the user can capture one as a file. A player asks for the address of a video only once, when it starts, so it cannot be found in the page later. Only the address, type and size are noted, per tab, in chrome.storage.session, and they are removed when the tab is closed. Requests are only observed: none is changed, delayed or blocked, and nothing is sent anywhere. Videos protected by DRM and videos on YouTube cannot be saved.
```

**Host permission: `<all_urls>`**
```text
The user can capture any page, so the extension must work on any page. activeTab alone is not enough: a full page is made of repeated snapshots, a capture can start from the gallery or side panel, and the page's images and videos are often on another host than the page.

These also run on pages, and each can be switched off:
- The clipboard with the user's captures at the edge of the page (on by default), kept on this device.
- The save key for voice messages (on by default), on four chat sites only.
- Remembering copied text, blurring private details, video speed, the save button on images, and the GIF options (off by default).

Media is fetched from its own site only when the user views it in the panel or saves it. Nothing from a page is sent to the developer. The only thing sent elsewhere is the address of one image to Google Lens, when the user presses "Look alike".
```

**Remote code**: No, I am not using remote code. (The film on the tour page is an ordinary YouTube frame. It is a page of its own and cannot reach the extension. `aacEncoder.js` is WebAssembly that lies in the package, hence `'wasm-unsafe-eval'` in the manifest: nothing of it is loaded.)

## Data usage

Nothing leaves the device, but Google counts information handled **only on the device** as something to declare ([User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), questions 3 and 14). The listing now says no data is collected or used. The matching answers for what SwiftSelect keeps in its gallery are:

| Box | Tick | Why |
| :--- | :---: | :--- |
| Personally identifiable information | yes | New in 4.3. "Hide private details" looks for names, emails and numbers on the page, and keeps the names and codes it learned, and the words the user adds, in the settings |
| Personal communications | yes | New in 4.3. Voice messages and whole chats, when the user saves or copies them |
| Website content | yes | The screenshots, recordings (with the user's voice and camera picture if they turn those on), the words in a screenshot, and what the user copies on web pages (only after a yes) |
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
No account is needed. Use any normal web page, not the Chrome Web Store or a chrome:// page.

CAPTURE
1. Click the SwiftSelect icon and drag across the page. The picture is copied and is in the gallery.
2. Click the icon, then the Page key in the toolbar: the full page.
3. Click the icon, then Text, and drag over some words: they are copied.
4. Right-click the icon, choose Record, press Enter. Press Stop on the bar at the top. The video is in the gallery.
5. Click the icon, then the arrow at the end of the toolbar, then Media: the page's images, videos and GIFs, each with a save key.

BEFORE AND AFTER
6. In the same panel, Capture: "Hide private details" blurs them on the page before a capture. Under Settings, "Video speed and save" puts a small badge on a video, to set its pace for a recording, take a frame, save it, or save only a moment of it. Both are off at first.
7. Click the icon, then Annotate, to mark up a capture.
8. The clipboard at the edge of the page holds the captures. It asks once whether it may also remember copied text; until then it does not.

LIMITS
9. On a YouTube video the save key says "YouTube does not allow it". The package has no code to download from YouTube.
10. Videos with DRM are shown as protected and cannot be saved.
```

# Promo video

Made for 4.0, in `Chrome Web Store assets/v4/video/`, 6 minutes 3. Upload `SwiftSelect-4.0-film-1080p60.mp4` to YouTube as Public or Unlisted, not made for kids, with ads off, with `thumbnail.jpg` and the captions `SwiftSelect-4.0-film.srt`. Title, description with chapter times, and tags are in `YOUTUBE.md` next to it. Pictures, music and sounds are made by `tools/film/`, so there is nothing to license.

# Two versions

| | Chrome's store | Open version |
| :--- | :--- | :--- |
| Made by | `npm run package:store` | `npm run package` |
| File | `dist/swiftselect-v5.0.0-chrome-web-store.zip` | `dist/swiftselect-v5.0.0-open.zip` |
| YouTube | shows the video small, says that YouTube does not allow downloading, and links to the open version on GitHub; the code for saving is not in the package | saves it |
| The clipboard remembers what is copied on pages | after a yes | from the start |
| Where | the dashboard | GitHub Releases |

`npm run release` makes both. These are the only differences (`STORE_SWAPS`), and the README says so.

# Release notes

For the GitHub release and anywhere else.

## 5.0.0

```text
SwiftSelect 5.0.0

New
• Clip a moment: press one key while a video plays, and its last ten seconds are marked on a line of its own pictures. Pull the ends while it plays around in them, then save just that part as a video, a GIF or only its sound
• It starts on the very frame you chose, in the quality the site has, and only that part is loaded, not the whole film
• A clip is H.264 with AAC sound, which WhatsApp, phones and every video program take, whatever the site has it in
• It is on the video itself (or the E key), on the cards under Videos, in the right-click menu, and can have a shortcut of its own

Better
• The capture toolbar is compact: two names on it at most, and never more than half of the window
• Took the same spot twice? Its key is lit, the others step back, and a small cross puts it away
• On a video the download key stands right beside its size, with the key for its sound after it
• Every image has a download key of its own: go on to the next while one is still saving. What it says about the largest version comes sooner
• One small glass tooltip everywhere, which waits until you rest on a key. Chrome's own are gone
• The clipboard asleep at the edge wakes only when the pointer comes right up to it
• The info box is made again, with a card for who made it
• Videos have their real names: the title or caption their page gives them, also on TikTok's new pages
• Save all videos of a page with one key, change a name before you save, and take the subtitles along as an SRT file
• Images are named after their page when their own name is only a code, and a green tick shows which ones you have
• A video with DRM has one grey key that says so, and an open copy is offered where the site has one

Fixed
• Videos and reels on Facebook are found again, in all their qualities, after Facebook changed its pages
• The control on a video no longer grows and shrinks while it looks for what can be saved: not found, one grey key stays that looks again
• The size you set for that control changes its keys as well
• The video speed and save control shows on TikTok, whose films are drawn on a canvas
• A pale box that could appear beside the clipboard at the edge of the window
• A capture restored from the Trash stays, also when old ones are cleaned up by themselves
• Videos are found again on pages where one has a percent sign in its file name
• The list of a stream is no longer forgotten on pages that load very many pieces
• A page that a site sends in place of a video or an image is no longer saved as one
• A download that Chrome's end cut off can be begun again
• The key beside an opened one on the toolbar is no longer cut off
• A download that is stopped gives its disk space back at once
• The sound of a video saved alone is AAC in every case, and the Converter makes M4A on Linux too
• Recordings made on Linux have AAC sound too, so WhatsApp and phones play them. After a long one, a message says how far it is
• Full Page says how far it is also for a tall picture opened by itself, as from your own disk
• The quality slider in Settings does not jump back while it is dragged
```

## 4.9.0

```text
SwiftSelect 4.9.0

New
• Videos can be saved from TikTok, Bilibili, Dailymotion and OK.ru
• The side panel made again: two large keys to select and to record, tools that melt into each other in named parts, the page's own pictures, and the settings changed most in view at once
• More settings in the toolbar's own Settings tab: recordings, clipboard, files and keys

Better
• What works on every page is in the Capture tab alone, hiding private details with it
• The clipboard at the edge answers the pointer and goes straight back to sleep

Fixed
• On TikTok the speed control stays with every video, and is easier to see at rest
• The joins between the tools have smooth edges
• A page that was open during an update no longer reports an error
• In the Gallery no letters show through the select mark of a text
• GIFs on X are in GIFs, no longer among the videos
• Videos inside a site's own player element have their badge, and parts of a stream are no longer listed as videos
• When one of a site's servers refuses, a video is fetched from the next
```

## 4.8.3

```text
SwiftSelect 4.8.3

Better
• What works on every page can be switched in the Capture tab too
```

## 4.8.2

```text
SwiftSelect 4.8.2

Better
• The Capture tab is shorter again: one line says how things are set, and opens into the switches
• The Settings tab has no boxes, and more in view: delay, pace on a whole page, finding captures by their words, and color

Fixed
• Corners showed where the tools of the Capture tab melt into each other
```

## 4.8.1

```text
SwiftSelect 4.8.1

Better
• The Capture tab is much shorter: its tools stand in two rows, and those that belong together melt into each other
• Whole Panel has a sign of its own
• Kind of file, quality and mouse pointer are in the Settings tab
```

## 4.8.0

> **Decided on 1 January 2027: the link stays.** On YouTube the store version links to the open version, which saves from there. The code is not in the package, but a reviewer may read the link as helping with downloads that YouTube forbids. If Chrome objects, take it out: it is `LINKS.open` and `barred()` in `src/smart/videoView.js`, and nothing else changes.

```text
SwiftSelect 4.8.0

New
• The main buttons are glass on glass: clear all through, with a lens of colored glass around the sign and half a glow in the foot that rises under the pointer
• Annotate a picture of your own: Own Picture in the panel, or Shift and Annotate
• The key for the side panel can be moved onto the toolbar; Settings takes its place
• On YouTube, the version from Chrome's store says why it saves nothing there, and which version does

Better
• The toolbar opens into its panel and folds back in one flowing motion
• Light or dark is read from the whole page: a dark sidebar no longer makes a light page dark
• The speed control makes room for menus at once, and in full screen it goes while the pointer rests
• Three dots show that a video is being looked up; saving comes before sound
• The clipboard at the edge keeps off a site's own buttons, goes to rest sooner, and the line on its handle opens into its papers as the pointer comes near
• The clipboard keeps the keys and passwords you copy instead of skipping them, and shows them half covered; a click copies the whole
• Picking a tool, the toolbar settles in one even motion
• A pinned toolbar comes back with its panel only if that was on Media
• The panel opens on Media only if that was open last, and else on Capture
• Hints that only repeated the word on a button are gone

Fixed
• Text copied in WhatsApp Web was sometimes missing from the clipboard
• Zoomed in, switches and the head of the panel moved out of place
• The save key on a video's picture lay over the video's own badge
```

## 4.7.0

```text
SwiftSelect 4.7.0

New
• The Capture tab is made again: large icons without boxes, a plain switch for everything that is on or off, and Draw beside Annotate
• The Converter takes the sound out of a video: MP3, M4A or WAV, made on your computer
• Four ready-made toolbars: All-round, Reading, Design and Teaching. The minus and plus on a key take it off or put it on
• A second key on images copies them; a small line says resolution, kind and size
• A single image is saved into the Images folder, as videos are into Videos. Several at once get a folder for their site

Better
• A pinned toolbar belongs to its tab and its website: it is there after a reload and on the next page, and forgotten once you go to another site
• Pinned, it is tidier: keys that belong together are one key in two parts, and the key you used last has its name beside it
• Pinned, its panel folds when you click on the page, unless you are on Media. Unpinning keeps the tool you are using
• Everything that is on or chosen is clear glass with a soft glow of its color
• The clipboard goes to rest after half a minute, and looks out when the pointer comes near
• Pictures in the clipboard are shown whole, with their kind and size
• Opening, closing and changing moves the same way everywhere

Fixed
• The bottom corners of cards in the Gallery had a white edge
• The Gallery key could vanish from the toolbar

License
• SwiftSelect is now proprietary: free to use as it is, not to be copied, changed or rebranded without permission. See LICENSE.txt
```

## 4.6.0

```text
SwiftSelect 4.6.0

New
• A pinned toolbar stays with the site: it is there again, with its panel, when you reload or open another page of it
• In the Studio, a look, a frame, colors, a shadow and a turn can be given to one layer alone
• Touch the save button on an image and it says what you will get: resolution, kind and size

Better
• The save button on images rests small and faint, and wakes only when you touch it
• Images on X are looked for as they were uploaded, in each kind, before a smaller one is taken
• The lists of images and GIFs keep still while more are found: nothing blinks or changes sides
• Hiding private details is in the Capture tab now, beside what else shapes a capture
• The Settings tab says in a line what each thing does, and has a clear way to all settings
• The message after copying text is about half as wide

Fixed
• A download whose connection has gone silent begins again by itself
• When a site names a larger image and does not give it, the one on the page is saved
• Images that could not be saved stay chosen, to be tried again
```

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
| 5.0.0 | January 2027 | Clip a moment of any video, real names for videos, a compact toolbar, Facebook's reels found again |
| 4.9.0 | January 2027 | Videos from TikTok, Bilibili, Dailymotion and OK.ru, a new side panel, every setting in one place |
| 4.8.3 | January 2027 | What works on every page can be switched in the Capture tab too |
| 4.8.2 | January 2027 | Capture settings in one line that opens, a Settings tab without boxes and with more in view, smooth joins between the tools |
| 4.8.1 | January 2027 | A shorter Capture tab with tools that melt into each other, a new sign for Whole Panel, three options moved to Settings |
| 4.8.0 | December 2026 | Main buttons as glass on glass, annotating a picture of your own, the side panel's key on the toolbar, a calmer clipboard at the edge, one even motion for the toolbar and its panel, light or dark read from the whole page |
| 4.7.0 | December 2026 | The Capture tab made again, sound out of videos, ready-made toolbars, a pinned toolbar that belongs to its tab, copying images from the page, one glass for all that is on, a proprietary license |
| 4.6.0 | December 2026 | The pinned toolbar stays with its site, edits for one layer in the Studio, a calmer save button on images that tells the size, still lists of images, Capture and Settings tabs sorted out |
| 4.5.0 | December 2026 | Images and videos on the toolbar, a download button on images, qualities on videos, speed by clicks, arrow keys, Facebook's videos found reliably |
| 4.4.0 | not yet published | The images and videos of a page, the Media tab, video frame as JPG, blur strength, a new speed badge, speed carried to the next video, clipboard and speed fixes |
| 4.3.0 | not yet published | Hiding private details live, drawing on pages, main text, side panel, smart features, new Settings |
| 4.2.0 | not yet published | The clipboard on every page for everybody, the film plays in the tour, tidier spacing |
| 4.1.0 | not yet published | Recording a window or the screen, you in the film, drawing while it records, cutting, glass that glows |
| 4.0.0 | not yet published | Recording, the clipboard, copy text, a toolbar to arrange and pin, collections, compare |
| 3.0.0 | December 2026 | Repeat Last Area, exact colors, rebuilt capture engine |
| 2.6.0 | 10 December 2026 | Liquid glass controls |
