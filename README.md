<div align="center">

<img src="icons/icon128.png" alt="" width="84">

# SwiftSelect

**Screenshots for Chrome, copied the moment you let go.**

Screenshot any area or a full page, copy the text, or record the tab. Mark it up in the Studio, and keep it all in a private gallery and a clipboard on every page. Everything stays on your own device.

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

SwiftSelect makes no network requests, except for the film on the tour page, which comes from YouTube once you press Play. Captures stay on your device until you send them somewhere yourself. The [privacy policy](PRIVACY.md) also explains [each permission](PRIVACY.md#permissions).

## Install without the store

Needs Chrome 116 or newer. Recording needs Chrome 126.

1. Download the zip from [Releases](https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/releases/latest) and extract it, or clone this repository.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click **Load unpacked** and choose the folder.

## Development

Plain JavaScript with no runtime dependencies, bundled by esbuild.

```bash
npm install
npm run build     # bundles and styles, then reload the extension
npm test
npm run package   # dist/unpacked and the store zip
```

| Read | For |
| :--- | :--- |
| [User guide](docs/USER_GUIDE.md) | Every feature, setting and key |
| [Architecture](docs/ARCHITECTURE.md) | How the parts fit together, and where each file belongs |
| [Capture engine](docs/CAPTURE_ENGINE.md) | How long pages are captured and stitched |
| [Quick reference](docs/QUICK_REFERENCE.md) | Commands, messages and stored data |
| [More docs](docs) | Design system, snapping, loading order, store listing |

Bug reports, ideas and pull requests are welcome in [Issues](https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots/issues).

## License

[MIT](LICENSE.txt) © 2026 [arsalan06106](https://github.com/arsalan06106)
