<div align="center">

<img src="icons/icon128.png" alt="" width="84">

# SwiftSelect

**Screenshots for Chrome, copied the moment you let go.**

Screenshot any area or a full page, copy the text, record the tab, or save the images and videos on it. Mark it up in the Studio, and keep it all in a private gallery and a clipboard on every page. Everything stays on your own device.

[![Add to Chrome](https://img.shields.io/badge/Add_to_Chrome-Chrome_Web_Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/swiftselect-capture-copy/aboceojignbeaclebdpjjgkocmdldoec)

No account · No uploads · No watermark

<img src="Chrome%20Web%20Store%20assets/v4/screenshot-1-copied-1280x800.png" alt="Let go, it is copied: the SwiftSelect toolbar, and the message after a capture" width="100%">

</div>

## What it does

- **Capture** an area, several areas in one picture, the visible page, a whole scrolling page, a chat or table that scrolls inside it, or a layout that scrolls sideways.
- **Copy the words** in any area as text, even where the page does not let you select them. Read, trim and edit them before you paste.
- **Adjust** what you just captured, without starting over.
- **Snap** to an image, card or button by holding <kbd>Ctrl</kbd> (<kbd>⌘</kbd> on macOS), and turn on a magnifier with a color picker when pixels matter.
- **Hide private details** in one click: emails, phone numbers, cards, keys and passwords.
- **Annotate** with arrows, shapes, steps, text, measurements and a magnifier, then add a backdrop or a frame. Marks stay changeable later.
- **Record** the tab, a window or the whole screen with sound, your voice and yourself, live on the page. Draw on it while you talk, with keys that you see and the film does not. Cut the ends off after.
- **Find it again** by any word in it, sort it into collections, or compare two captures.
- **Pin and paste.** Pin a capture on the page, or tuck it into a small clipboard at the edge that can remember what you copy.
- **Save the images of a page**, sorted from its icons and decoration, each in the largest size the page offers: choose some or all, one by one or as a ZIP. GIFs have a tab of their own.
- **Save the videos of a page** as one MP4, in the quality you choose, or only their sound: files, HLS and DASH streams, and live ones as long as you like. Put together on your computer, without a server and without a limit. Protected videos (DRM) are left out; YouTube is only in the [open version](#two-versions).
- **Convert** batches of images to JPG, PNG, WebP or ICO.

| | |
| :---: | :---: |
| <img src="Chrome%20Web%20Store%20assets/v4/screenshot-2-full-page-1280x800.png" alt="A full page being captured, and three areas for one picture"> | <img src="Chrome%20Web%20Store%20assets/v4/screenshot-3-studio-1280x800.png" alt="An email, a phone number and a card number found in a capture, ready to be covered"> |
| <img src="Chrome%20Web%20Store%20assets/v4/screenshot-4-record-1280x800.png" alt="The recording bar, and a recording with its ends pulled in"> | <img src="Chrome%20Web%20Store%20assets/v4/screenshot-5-clipboard-1280x800.png" alt="The clipboard at the edge of the page, and the gallery"> |

## Shortcuts

| Capture | Windows, Linux | macOS |
| :--- | :--- | :--- |
| Area | <kbd>Alt</kbd>+<kbd>X</kbd> | <kbd>Ctrl</kbd>+<kbd>X</kbd> |
| Visible area | <kbd>Alt</kbd>+<kbd>S</kbd> | <kbd>Ctrl</kbd>+<kbd>S</kbd> |
| Full page | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | <kbd>Ctrl</kbd>+<kbd>F</kbd> |
| Full width | <kbd>Alt</kbd>+<kbd>H</kbd> | <kbd>Ctrl</kbd>+<kbd>H</kbd> |

Change them at `chrome://extensions/shortcuts`. Every other key is in the [user guide](docs/USER_GUIDE.md#shortcuts).

## Privacy

SwiftSelect makes no network requests of its own. It fetches only what you ask for: the film on the tour page, from YouTube once you press Play, the images and videos of a page while their tabs are open, and a picture, video, GIF or voice message when you save it. "Look alike" opens Google Lens with the address of one image, only when you press it. Captures stay on your device until you send them somewhere yourself. The [privacy policy](PRIVACY.md) also explains [each permission](PRIVACY.md#permissions).

## Two versions

| | [Chrome Web Store](https://chromewebstore.google.com/detail/swiftselect-capture-copy/aboceojignbeaclebdpjjgkocmdldoec) | Open version, from [Releases](https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/releases/latest) |
| :--- | :--- | :--- |
| Everything above | Yes | Yes |
| Saving videos from YouTube | No | [Yes](#saving-from-youtube) |
| Clipboard remembers what you copy on pages | Once you say yes | From the start |
| Updates | By itself | By hand |

## Install the open version

Needs Chrome 116 or newer. Recording needs Chrome 126.

1. Download the zip that ends in `-open` from [Releases](https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/releases/latest) and extract it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click **Load unpacked** and choose the folder.

### Saving from YouTube

Only the open version does it; the one in the Chrome Web Store does not contain it. YouTube's terms do not allow downloading without permission from YouTube or the owner of the video, and copyright law applies where you live. Use it for your own videos, or those you have permission for. That is your responsibility.

## Development

Plain JavaScript with no runtime dependencies, bundled by esbuild.

```bash
npm install
npm run build     # bundles and styles, then reload the extension
npm test
npm run package        # the open version, in dist/unpacked, and its zip
npm run package:store  # what Chrome's store gets, without saving from YouTube, in dist/store, and its zip
npm run release        # both
```

| Read | For |
| :--- | :--- |
| [User guide](docs/USER_GUIDE.md) | Every feature, setting and key |
| [Architecture](docs/ARCHITECTURE.md) | How the parts fit together, and where each file belongs |
| [Capture engine](docs/CAPTURE_ENGINE.md) | How long pages are captured and stitched |
| [Quick reference](docs/QUICK_REFERENCE.md) | Commands, messages and stored data |
| [More docs](docs) | Design system, snapping, loading order, store listing |

Bug reports and ideas are welcome in [Issues](https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/issues).

## License

© 2026 [Muhammad Arsalan](https://github.com/arsalan06106). All rights reserved.

SwiftSelect is proprietary, not open source. You may install and use it, unmodified, from the Chrome Web Store or from the Releases here. Copying, changing, publishing or rebranding it, or using any part of it elsewhere, needs written permission first: see the [license](LICENSE.txt). To ask, [open an issue](https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/issues). Parts by others (Inter, Mediabunny, lamejs, UPNG.js) keep their own licenses, named in it.
