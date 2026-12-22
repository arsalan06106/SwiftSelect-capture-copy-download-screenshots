# Element Detection

There are two ways to choose an area: drag one, or hold <kbd>Ctrl</kbd> (<kbd>⌘</kbd> on macOS) and let SwiftSelect snap to the element under the pointer. Both live in `src/events.js`; `src/overlay.js` draws the result.

<br>

## 1. Pipeline

```mermaid
flowchart LR
    A[Pointer moves<br>with Ctrl or ⌘] --> B[snapSoon<br>once per frame]
    B --> C[elementsFromPoint]
    C --> D{isSnapTarget?}
    D -- no --> C
    D -- yes --> E[findSnap<br>stay on the card?]
    E --> F[updateSelection]
    F --> G[Click: captureArea]
```

Pressing the modifier snaps at once, without waiting for the pointer to move. Detection runs at most once per frame and always uses the newest position. Letting go of the modifier clears it.

<br>

## 2. What counts as a target

`elementsFromPoint` lists everything under the pointer, topmost first. The first element that passes `isSnapTarget()` wins. The topmost one is often a transparent wrapper or a bit of text, so walking the list is what finds the card you mean.

| Step | Rule | Why |
| :--- | :--- | :--- |
| 1 | Reject `BODY`, `HTML` and SwiftSelect's own layers | Visible Area is for the whole page |
| 2 | Reject narrower or shorter than 36 px | Icons and single letters |
| 3 | Reject if any edge is outside the window (1 px tolerance) | It could not be captured whole |
| 4 | Reject over 96% of the window in either direction, unless media | Page-sized wrappers |
| 5 | Reject invisible elements | |
| 6 | **Accept** media: images, video, SVG, canvas, iframes, embeds | Always meaningful |
| 7 | **Accept** controls: inputs, buttons, links | Always meaningful |
| 8 | Over 300 × 300 with no border, background image or shadow: accept only with 10 or more characters of text | Empty layout boxes |
| 9 | Accept with a border, background, shadow or any text | |

<br>

## 3. Staying put

Moving across a card passes over its title, image and text, and each would qualify on its own. `findSnap()` stays on the current element while the pointer is inside it and it is more than **1.7 times** the area of the new one.

To reach something inside a card, move out and come back in over it, or drag.

<br>

## 4. Dragging

| Input | Effect |
| :--- | :--- |
| <kbd>Shift</kbd> | Square |
| <kbd>Space</kbd> | Moves the selection with the pointer |
| Arrow keys | Fine-tune the corner by 1 px, or 10 px with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> |
| Right button | Cancels the drag |
| <kbd>Esc</kbd> | Cancels |

Under 5 × 5 px counts as a click: it captures the snapped element, or cancels if there is none. If the button is released outside the window, the drag ends when the pointer returns.

<br>

## 5. From box to picture

`getBoundingClientRect()` is in CSS pixels relative to the window, the same space as the frozen frame, so no scroll offset is needed. `captureArea()` multiplies by the snapshot's measured density and rounds.

A rotated element gives its upright box on screen. Shadows outside the box are not included.

<br>

## 6. Keeping the page out of it

Listeners sit on `window` in the capture phase, ahead of everything on the page. What belongs to the selection stops there, so links are not followed, text is not selected and page shortcuts do not fire.

- `isEventOnUi()` walks the event's `composedPath()`, so clicks on the toolbar, the status message or the countdown reach them normally.
- Releasing the button is followed by a click, after the selection has ended. `swallowClick()` catches it: without that, snapping to a button captured it **and pressed it**. Only real clicks are caught, because saving a file clicks a link of our own.
- Single keys are ignored while you are typing in a field.

<br>

## 7. Limits

| Case | Behaviour |
| :--- | :--- |
| Iframes | Snap as one box |
| Shadow DOM | The host element is the target |
| Larger than the window | Use Full Page |
| `pointer-events: none` | The element beneath is used |
