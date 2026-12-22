# User guide

Everything SwiftSelect does, and every key it listens to. For a quick look, start with the [README](../README.md).

- [Capturing](#capturing)
- [Annotate Studio](#annotate-studio)
- [Gallery](#gallery)
- [Batch Converter](#batch-converter)
- [Settings](#settings)
- [Shortcuts](#shortcuts)

## Capturing

Click the toolbar icon to open the capture toolbar, then drag, or press one of its buttons.

| Mode | How | What you get |
| :--- | :--- | :--- |
| Area | <kbd>Alt</kbd>+<kbd>X</kbd>, then drag | The rectangle you drew |
| Snap | Hold <kbd>Ctrl</kbd>/<kbd>⌘</kbd>, point, click | The image, card or control under the pointer |
| Repeat last area | Menus, or <kbd>R</kbd> | The same rectangle again, on this page or another |
| Visible area | <kbd>Alt</kbd>+<kbd>S</kbd> | The page as you see it, without scrollbars |
| Full page | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | The whole page, top to bottom, in one image |
| Full width | <kbd>Alt</kbd>+<kbd>H</kbd> | Wide boards and tables that scroll sideways |
| Delayed | Quick menu, right-click menu | The visible area after a countdown, for menus and hover states |

- **Where captures go.** To the clipboard, your Downloads folder, the gallery, or any mix of them: choose in Settings. Full page and full width captures are always saved as files.
- **After a capture** a message shows the size and format, with buttons to download or annotate.
- **Full page pace.** *Optimal* suits most pages. *Lazy* waits for images that load late. *Fast* is quicker on very long pages, where it can dull strong colours a little.
- **The toolbar moves.** Drag it anywhere; it stays there on other pages. Double-click its empty glass to send it back.
- **The toolbar opens.** The arrow at its end unfolds recent captures (click to copy, or drag one into the page) and quick settings.
- **Images opened in their own tab** are captured without Chrome's grey margins.
- **Protected pages.** Chrome does not let extensions capture its own pages or the Web Store. SwiftSelect says so and offers your last normal tab instead.

## Annotate Studio

Open it from the message after a capture, the capture toolbar, or any picture in the gallery.

- **Tools:** pen, highlighter, arrow, rectangle, ellipse, spotlight, numbered steps, blur, text, callout and crop.
- **Layers:** add images from your device, the gallery or the clipboard, and arrange them.
- **Design:** a backdrop, padding and a window frame.
- **Adjust:** one-click looks, brightness, tone and flips.
- **Export:** copy, save to the gallery, or download as PNG, JPG, WebP, ICO (up to 256 px) or a paged PDF.

Long pages open at full width and scroll. Closing with unsaved marks asks for a second press. Your last colour, size and typeface come back next time.

## Gallery

Captures are kept on this device only, and are removed if you uninstall SwiftSelect.

- **Find:** search by title, address, type, format or size. Views for favourites, recent, each capture type, and date groups.
- **Select:** click with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> or <kbd>Shift</kbd>, or drag a box, then copy, download, convert or delete together.
- **Join:** open several selected captures in the Studio to stitch them into one.
- **Drag:** drop captures on Trash or Favourites, or drag one out to the desktop or another app.
- **Import:** drop or paste your own images.
- **Rename:** double-click a title.
- **Trash:** deleted captures can be restored for 30 days (or 7). Captures older than three months move there by default; favourites never do.
- **Notices:** if a capture fails, a bell in the top bar explains what happened and where.

## Batch Converter

In the gallery, under Tools. Drop, paste or pick images, or select captures and press Convert.

Convert to JPG, PNG, WebP or ICO, resize, and set a quality or a target file size. Sizes shown are the real results. Download them one by one or as a ZIP, or save them to the gallery. Hidden metadata is removed, and nothing is uploaded.

## Settings

In the gallery's sidebar, or right-click the toolbar icon. Changes save as you make them.

| Group | Options |
| :--- | :--- |
| General | Theme (System, Light, Dark), colour (Dynamic, Calm, Plain), and whether the icon starts a capture or opens the quick menu |
| Capture and export | Format, quality, copy, download, flash, delay, full page pace, file names (`{title}` `{url}` `{type}` `{date}` `{time}`) |
| Gallery and storage | Keep captures or not, when old ones move to Trash, how long Trash keeps them, storage used |
| Shortcuts | The shortcuts Chrome registered, and switches for single-key shortcuts |

## Shortcuts

### Anywhere in Chrome

| Action | Windows, Linux | macOS |
| :--- | :--- | :--- |
| Area | <kbd>Alt</kbd>+<kbd>X</kbd> | <kbd>Ctrl</kbd>+<kbd>X</kbd> |
| Visible area | <kbd>Alt</kbd>+<kbd>S</kbd> | <kbd>Ctrl</kbd>+<kbd>S</kbd> |
| Full page | <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> | <kbd>Ctrl</kbd>+<kbd>F</kbd> |
| Full width | <kbd>Alt</kbd>+<kbd>H</kbd> | <kbd>Ctrl</kbd>+<kbd>H</kbd> |
| Repeat last area, Delayed | Choose your own | Choose your own |

Change any of them at `chrome://extensions/shortcuts`. If one does nothing, another extension may already use it.

### While selecting

| Key | Action |
| :--- | :--- |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> | Snap to what is under the pointer |
| <kbd>Shift</kbd> while dragging | Keep it square |
| <kbd>Space</kbd> while dragging | Move the selection |
| Arrow keys while dragging | Adjust by 1 px, or 10 px with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> |
| Right button while dragging, or <kbd>Esc</kbd> | Cancel |
| <kbd>Tab</kbd>, then <kbd>←</kbd> <kbd>→</kbd> | Reach the toolbar, then move along it |

Single keys are off until you turn them on in Settings › Shortcuts, so typing on a page never starts a capture:

<kbd>V</kbd> visible area · <kbd>F</kbd> full page · <kbd>H</kbd> full width · <kbd>R</kbd> repeat last area · <kbd>T</kbd> delayed · <kbd>A</kbd> annotate · <kbd>C</kbd> copy the colour under the pointer · <kbd>G</kbd> gallery · <kbd>,</kbd> settings

### In the Studio

Always on:

| Key | Action |
| :--- | :--- |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Undo / redo |
| <kbd>Delete</kbd> | Remove the selected mark |
| Arrow keys | Move it by 1 px, or 10 px with <kbd>Shift</kbd> |
| <kbd>Shift</kbd> while drawing | Square, circle, straight line or 45° arrow |
| <kbd>Ctrl</kbd>+wheel, <kbd>Ctrl</kbd>+<kbd>+</kbd> / <kbd>−</kbd> | Zoom |
| <kbd>Ctrl</kbd>+<kbd>0</kbd> / <kbd>Ctrl</kbd>+<kbd>1</kbd> | Fit / actual size |
| <kbd>Enter</kbd> / <kbd>Esc</kbd> | Apply a crop / let go, then close |

Always on in the gallery's Studio; on web pages, turn them on in Settings › Shortcuts:

| Key | Action |
| :--- | :--- |
| <kbd>V</kbd> <kbd>P</kbd> <kbd>H</kbd> <kbd>A</kbd> | Select, pen, highlighter, arrow |
| <kbd>R</kbd> <kbd>O</kbd> <kbd>L</kbd> <kbd>S</kbd> | Rectangle, ellipse, spotlight, steps |
| <kbd>B</kbd> <kbd>T</kbd> <kbd>Q</kbd> <kbd>C</kbd> | Blur, text, callout, crop |
| <kbd>F</kbd>, <kbd>[</kbd> / <kbd>]</kbd> | Fill on or off, thinner / thicker |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>S</kbd> / <kbd>G</kbd> / <kbd>D</kbd> | Copy / download / save to gallery / duplicate |

### In the gallery

| Key | Action |
| :--- | :--- |
| <kbd>/</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd> | Search |
| <kbd>←</kbd> <kbd>→</kbd> | Previous / next in the preview |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>A</kbd> / <kbd>I</kbd> | Select all / invert |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>C</kbd> / <kbd>V</kbd> | Copy the capture / add an image |
| <kbd>−</kbd> / <kbd>+</kbd> | Smaller / larger thumbnails |
| <kbd>Delete</kbd> | Move to Trash |
| <kbd>Esc</kbd> | Close or clear |
