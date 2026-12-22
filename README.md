<div align="center">

<img src="icons/icon128.png" alt="" width="84">

# SwiftSelect

**Screenshots for Chrome, copied the moment you let go.**

Capture any area, a full scrolling page or a wide layout. Mark it up, and keep it in a private gallery on your own device.

[![Add to Chrome](https://img.shields.io/badge/Add_to_Chrome-Chrome_Web_Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/swiftselect-capture-copy/aboceojignbeaclebdpjjgkocmdldoec)

No account · No uploads · No watermark

<img src="Chrome%20Web%20Store%20assets/v3/screenshot-1-area-1280x800.png" alt="Dragging a selection over a photo, with the SwiftSelect toolbar above it" width="100%">

</div>

## What it does

- **Capture** an area, the visible page, a whole scrolling page, or a layout that scrolls sideways.
- **Snap** to an image, card or button by holding <kbd>Ctrl</kbd> (<kbd>⌘</kbd> on macOS).
- **Repeat** the last area on this page or another, from the menu or a shortcut you choose.
- **Annotate** with arrows, shapes, steps, text and blur, then add a backdrop or a frame.
- **Find it again** in a searchable gallery, or drag a recent capture straight into a page.
- **Convert** batches of images to JPG, PNG, WebP or ICO.

| | |
| :---: | :---: |
| <img src="Chrome%20Web%20Store%20assets/v3/screenshot-2-full-page-1280x800.png" alt="A full page being captured, with its progress shown"> | <img src="Chrome%20Web%20Store%20assets/v3/screenshot-3-studio-1280x800.png" alt="Annotate Studio with a box, an arrow, text and numbered steps"> |
| <img src="Chrome%20Web%20Store%20assets/v3/screenshot-4-gallery-1280x800.png" alt="The gallery of captures in the dark theme"> | <img src="Chrome%20Web%20Store%20assets/v3/screenshot-5-panel-1280x800.png" alt="Recent captures unfolded from the toolbar on a web page"> |

## Shortcuts

| Capture | Windows, Linux | macOS |
| :--- | :--- | :--- |
| Area | <kbd>Alt</kbd>+<kbd>X</kbd> | <kbd>Ctrl</kbd>+<kbd>X</kbd> |
| Visible area | <kbd>Alt</kbd>+<kbd>S</kbd> | <kbd>Ctrl</kbd>+<kbd>S</kbd> |
| Full page | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | <kbd>Ctrl</kbd>+<kbd>F</kbd> |
| Full width | <kbd>Alt</kbd>+<kbd>H</kbd> | <kbd>Ctrl</kbd>+<kbd>H</kbd> |

Change them at `chrome://extensions/shortcuts`. Every other key is in the [user guide](docs/USER_GUIDE.md#shortcuts).

## Privacy

SwiftSelect makes no network requests. Captures stay on your device until you send them somewhere yourself. The [privacy policy](PRIVACY.md) also explains [each permission](PRIVACY.md#permissions).

## Install without the store

Needs Chrome 116 or newer.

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
