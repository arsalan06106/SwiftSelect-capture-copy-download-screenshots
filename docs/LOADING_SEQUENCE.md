# Loading Sequence

What happens between a key press and a ready toolbar, how extension code gets past a page's security policy, and what the build produces.

<br>

## 1. Entry points

| Trigger | In `background.js` |
| :--- | :--- |
| Keyboard shortcut | `commands.onCommand` → `start(tab, mode)` |
| Right-click menu | `contextMenus.onClicked` → `start(tab, mode)` |
| Toolbar icon | `action.onClicked` → `start(tab, "region")` |
| Popup or Gallery | `run-capture` → `findCaptureTarget()` → `start(tab, mode)` |

<br>

## 2. The sequence

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant W as Service worker
    participant P as Web page (isolated world)
    U->>W: shortcut, menu, icon or popup
    W->>W: protected page? file access?
    W->>P: ss-ping
    alt no answer: first capture on this page
        W->>P: inject contentScript.js
        P->>P: theme.init(), build the stylesheet, listen
    end
    W->>P: ss-run { mode }
    P->>P: run(mode)
```

**Protected pages.** `isRestrictedUrl()` stops at Chrome's own pages, other extensions and the Chrome Web Store. The popup opens there and explains why. The same happens on `file://` pages without file access.

**Injection.** Nothing is declared under `content_scripts`: pages you never capture never run SwiftSelect code. The script is injected at the first capture and stays, so the next one only costs a message. A guard (`window.__swiftSelect`) makes a second injection harmless.

**Listening** is set up synchronously, because the worker sends `ss-run` the moment injection finishes.

**The toolbar.** `ensureUi()` sets the crosshair, opens the overlay (which photographs the page for the frozen frame) and shows the toolbar. The theme is applied before the toolbar is first drawn, so it never flashes in the wrong colours.

**The Studio** is not part of the content script. `unified-editor.js` and `studio.css` are fetched when Annotate is pressed, or a moment earlier, when the pointer reaches its key.

**Clearing up.** A capture, <kbd>Esc</kbd> or cancelling runs `events.cleanup()` and `ui.cleanup()`.

<br>

## 3. Page security policies

A content script is isolated, but what it adds to the page is subject to the page's Content Security Policy.

| Obvious approach | Blocked by | What SwiftSelect does |
| :--- | :--- | :--- |
| `<link>` to an extension stylesheet | `style-src` | CSS is compiled into the script and adopted by shadow roots as a constructed stylesheet |
| Extension fonts in the toolbar | Some sites log errors | The toolbar uses the system font |
| `navigator.clipboard.write` | Permissions policy, lost focus | The offscreen document writes it |
| `<a download>` on `file://` | Page context | The worker saves it |
| Styles leaking in or out | Not applicable | Each surface has its own shadow root |

The Studio is the one surface in the page's own DOM. Everything in it is scoped to `#swiftselect-annotate-root`.

Extension pages run under the default extension policy: no inline scripts, local files only.

<br>

## 4. Frames

The script runs in the top frame only. The browser photographs every frame anyway, including cross-origin ones, so no code is needed inside them.

| Scenario | Result |
| :--- | :--- |
| Area across an iframe | Captured as shown |
| Snapping over an iframe | The iframe snaps as one box |
| Full page with a scrolling iframe | The iframe appears as currently scrolled |
| A page that is one full-size iframe | One window. Open the frame in its own tab to capture all of it |

<br>

## 5. Extension pages

`src/pageTheme.js` runs first, as a blocking script, and sets the theme before the first paint. Then the page's module loads, reads the settings and renders. `annotate.html`, `convert.html`, `settings.html` and `options.html` are kept for old links and forward to the matching view of the Gallery.

<br>

## 6. Build outputs

`npm run build` runs `scripts/build.js`, which makes everything in one go:

| Output | From | Used by |
| :--- | :--- | :--- |
| `studio.css` | The rules in `styles.css` and its imports that the Studio uses, minified | The Studio, on web pages and in the Gallery |
| `src/styles.core.min.css` | The rules in it that the page interface uses | Inlined in `contentScript.js` (git-ignored) |
| `contentScript.js` | `src/contentScript.js` | Injected into pages |
| `unified-editor.js` | `src/editor/unified.js` | The Studio |
| `annotatePage.js` | `src/annotatePage.js` | Old annotate links |

`scripts/css-subset.js` picks the rules of both by looking for each class name in the sources of that bundle, and leaves out design tokens nothing reads. The Gallery wears `studio.css` beside `pages.css` and takes some sizes from it, so tokens named there stay too. A class name built from pieces at run time would be missed: write names out in full.
