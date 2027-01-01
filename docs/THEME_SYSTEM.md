# Theme and Motion System

Everything about how SwiftSelect looks and moves is defined in a few small files under `design/`. Components only *use* these names. If you are about to type a colour, shadow, duration or easing into a component, add or reuse a token instead.

| File | What it owns | Used by |
| :--- | :--- | :--- |
| `design/tokens.css` | Raw values: neutrals, brand and status colours, the dark elevation kit, radii, fonts, the six durations, the easing curves, the shape scale, a small keyframe library | Extension pages **and** the in-page UI (built into the content script and `studio.css`) |
| `design/theme.css` | What things *mean* on the extension pages: one light block, one dark block, the palette table, the colour-strength table, the annotate overlay veil | `pages.css` (imported first) |
| `design/glass.css` | The main keys, glass on glass (`.ss-tinted`) and the green "it worked" fill | Pages, web pages, the Studio |
| `design/parts.css` | Every small control, once: switch, gliding pill, slider, colour gem, tick, meter, grooves and grips | Pages, web pages, the Studio, the clipboard |
| `design/sidebar.css` | The Gallery's sidebar | `pages.css` |
| `design/icons.css` | How icons and the logo look and move, and the icon colours | Pages, web pages, the Studio |

`tokens.css` only contains custom properties and `@keyframes`, so it is safe inside a website's page. Its selector list is `:root, :host, #swiftselect-annotate-root`: the page root, every shadow root the content script creates, and the annotate editor that lives in the page's light DOM.

<br>

## 1. Theme switching

The preference is one value, `userTheme` in `chrome.storage.local`: `system` (default), `light` or `dark`. A second value, `uiColour` (`dynamic`, `calm`, `plain`), picks the palette.

`src/pageTheme.js` runs as a blocking script in `<head>`, reads a `localStorage` mirror so the first frame is right, then sets:

| Attribute | Values |
| :--- | :--- |
| `html[data-theme]` | `light`, `dark` |
| `html[data-palette]` | `balanced`, `ocean`, `aurora`, `sunset`, `forest`, `mono` |
| `html[data-tint]` | `full`, `hybrid`, `none` (how much colour light panels wear) |

On web pages, **System follows the page**, as it did in 2.2: the toolbar and the editor follow the page's own theme or brightness (`isPageDark()`), and the status message follows the area under it (`isAreaDark()`). What a page is, is read from its colours at many points of the window (`src/tone.js`): a dark sidebar, head or picture leaves a light page light, and a class name counts only where it speaks of the whole page. A dark site gets the dark glass, a light site the light glass, and the surfaces re-check on scroll, on page theme changes, on OS changes and when the tab comes back. Extension pages (gallery, popup, settings) follow the OS. `src/theme.js` marks dark surfaces with `.qs-theme-glass-dark`, and the editor root with `data-tone="dark"`.

<br>

## 2. Liquid glass

> **Hard rule: liquid glass and jelly motion, first and everywhere.** Every key, label, list, field, option, corner and window is glass, and whatever is pressed, chosen, opened or dragged moves like jelly. A flat fill, a plain outlined pill, bare text where its neighbours are glass, or a state that simply jumps is a mistake, not a choice. When one thing is improved, its siblings everywhere get the same.
>
> **Hard rule: our standard liquid glass comes first.** Whatever is made of glass takes its body, its frost and its rim from `--ss-lg-*` (or the panes and parts made of it), whatever shape it has. No surface mixes a glass of its own. A shape that a box shadow cannot follow, like the clipboard's blob, still reads its rim from the token (`rimOf()` in `src/clips/goo.js`). `npm run lint` refuses a new blur written by hand.
>
> **It comes from one place.** Look in the table below first. What is missing is added to `design/parts.css` or `src/jelly.js`, never beside them. `npm run lint` refuses a slider, a check box or a spring of its own.
>
> **It never gets in the way.** Motion answers what the person does and then rests; nothing wobbles by itself. Text stays readable, and `prefers-reduced-motion` is kept.

### Shared parts

| You need | Take | From |
| :--- | :--- | :--- |
| On or off | `.ss-switch` (size `--sw`), state in `aria-checked` | `design/parts.css` |
| One of a few (the drop is clear standard glass, no colour, at least 1.4 times as long as it is high) | a row of buttons and `glide(row, chosen)`; name the row in section 3 and it stands on a rail (`--part-rail`), a raised bar of clear glass with no shadow and no tint in it. The chosen drop stands taller than its bar (`--pill-over`); `node tools/tests/surfaces.mjs drops` lists those that do not | `src/jelly.js`, `.ss-pill` |
| A tab | the same, and its row in the list of tabs in section 3: a drop of the shared liquid glass (`--ss-lg-*`) that swells over a slim bar, `tabSign()` for its sign, and no glow | `design/parts.css`, `--part-here` |
| A small on or off with a sign | `.ss-flip` with `data-hue`, `role="switch"` | `design/parts.css` |
| A number by dragging | `.ss-range`, `data-from` when it goes both ways | `design/parts.css`, `rangeFill()` |
| A colour | `.ss-gem` with `--gem` | `design/parts.css` |
| A row of tools | `.ss-tool` with `data-hue`, in `.ss-tools`: the one in use becomes a drop of its own colour. Never a tile or a ring behind an icon | `design/parts.css` |
| Clear glass that is on or in use | `--lit-fill`, `--lit-edge` with `data-hue`: our standard glass and its rim, with half a glow of its colour in its foot; no colour on the ground | `design/glass.css` |
| Some of many | `.ss-tick`; the chosen card wears `--part-chosen` | `design/parts.css` |
| How far, how much | `.ss-meter` with `--pct` | `design/parts.css` |
| A field, a groove, a grip, a count | its class in the lists of section 8 | `design/parts.css` |
| An icon | `bead(name)`; `ink(name)` only on a busy strip of tools | `src/icons/index.js` |
| A key with colour | `.ss-tinted` and `data-hue` | `design/glass.css` |
| Keys on a picture | `.ss-tray`, `.ss-tray-key` | `design/glass.css` |
| The camera bubble's rim | `paintRim()`, the same on the page and in the film | `src/record/blob.js` |

The material the product is built on, as it was in 2.1. CSS only, all tokens in `design/tokens.css` (`--ss-lg-*`):

| Part | What it does |
| :--- | :--- |
| Body | Genuinely see-through, tinted by the toolbar look's colour wash (`--tb1`/`--tb2`/`--tb3`). **Bar** grade (toolbars, toasts, pills) is clear; **panel** grade (sidebar, drawers, dialogs, the toolbar open as a panel) carries more body so text stays readable |
| Frost | A plain blur with a strong saturation lift (`blur(20px) saturate(180%)` for bars), so the colours behind come through rich |
| Rim | Light: the ten-layer reflex stack (a lit lip top-left, a softer catch bottom-right, an inner shade under the lip) and a soft lift. Dark: a lit top edge, a hairline and a deep shadow |
| Keys | Light keys are small panes of the same glass, with their own frost and reflex edge; dark keys are a faint fill with a lit top edge |

There is no SVG lens any more. It bent the backdrop at the rim, but it softened the crisp reflex edges and made growing surfaces (the toolbar opening into its panel) show unfrosted page for a moment. Plain CSS frost has neither problem.

## 3. Light and dark

**Light** is liquid glass: white glass on a soft four-corner colour field, ten-layer reflex edges, colour mixed into panels according to `data-tint`.

**Dark** is liquid glass, tuned for reading:

| Layer | Token | Value |
| :--- | :--- | :--- |
| Field | `--canvas` | `#0a0b10` with deep jewel-tone light from the palette (accent, accent-2, h3b) |
| Panels and frame | `--tint-panel` | translucent graphite `rgb(20 21 28 / 0.66)` with the accent mixed into the glass at `--glass-k` |
| Floating layers | `--tint-dense` | denser glass, `0.88`, less accent |
| Light | `--dark-sheen` | a top-left falling sheen plus a soft accent pool in that corner |
| Edge | `--ss-dark-rim` | directional rim: bright top lip, faint left edge, almost nothing right and bottom |
| Elevation | `--ss-dark-lift` | soft, deep, neutral shadow. Never coloured |

`--glass-k` is how much colour the glass carries: 9 % for Dynamic and Calm, 6 % for hybrid strength, 0 % for Plain, where the field also turns neutral grey. Readability comes from the body never dropping below 66 % opacity over a field that is never brighter than a deep jewel tone. Light only lives on the rim, so there is no glow. `--glow-k` is `0` in dark, so coloured outer shadows from light mode switch off.

The in-page UI and the editor (`--lg-*` in `styles.css`) use the same recipe and the same `--ss-dark-rim` and `--ss-dark-lift` primitives.

### Tooltips

One bubble everywhere: `.ss-tip` on extension pages (`enableTooltips()` in `src/pageKit.js`) and `.qs-custom-tooltip` on web pages and in the editor. It is the main menu's own clear glass, bubble and tail in one piece: `src/tipGlass.js` draws the outline with the tail in it, so nothing is cut off where they meet. `placeTip()` in `src/shared.js` places both.

What stands on a page by itself (the keys on a video, the clip pane, the clipboard, a text window) has `.qs-custom-tooltip` through `ownTips(root)` in `src/ownTips.js`: one call for a shadow root, and every `data-tip` in it speaks, also those that come later. It waits 1.1 s, for these keys lie over what somebody is watching. Never use `title`: Chrome's own tooltip looks like nothing of ours, and `npm run lint` refuses it.

Write `data-tip="Label · Ctrl Z"`. A trailing part that looks like keys becomes keycaps, anything else a second line, and `data-tip-desc` adds an explanation. The tail points at the control even when the bubble is pushed back inside the window. Once one tip shows, the next shows at once and the bubble glides there (`tipClock`, `revealTip()`). Each time it shows, it moves to the end of its parent: z-index values above 2147483647 are clamped, so drawers at the maximum would otherwise lie over it.

### Toolbars

The annotate bar's tools rest flat so a dozen of them read as one strip; hovering raises a key under the pointer and the chosen tool is filled with coloured glass. Tools are grouped by job with a small gap. It is the same editor on web pages and in the Gallery.

### Shape

Every corner in the product comes from one block of **role** tokens in `design/tokens.css`. Components never name a size; each stylesheet's **SHAPE** section (`pages.css` before DARK, section 14 of `styles.css`) only says which component plays which role.

Controls are **round**: a text button is a pill and an icon button is a circle (`999px` on a square box draws a circle). Things that hold controls follow them; things that hold content stay softly rounded.

| Role | Value | Who |
| :--- | :--- | :--- |
| `--ss-r-key` | pill / circle | buttons, segments, chips, fields, short list rows |
| `--ss-r-key-sm` | pill / circle | small keys, check boxes, colour dots |
| `--ss-r-tile`, `--ss-r-tile-lg` | circle | coloured icon tiles in keys, rows, toasts and the status message |
| `--ss-r-well` | pill | segmented wells and groups of keys |
| `--ss-r-bar` | pill | toolbars, docks, the editor bar and wings, toasts, the status message |
| `--ss-r-cap` | 6 px | keycaps (printed keys, not controls) |
| `--ss-r-tip` | 14 px | tooltips |
| `--ss-r-thumb` | 12 px | clickable thumbnails |
| `--ss-r-float` | 18 px | menus and popovers |
| `--ss-r-card` | 18 px | cards and tall rows that hold content |
| `--ss-r-surface` | 26 px | panels, dialogs, drawers |

To switch the whole product to square keys, change six values in `tokens.css` (key 6px, key-sm 4px, tile 6px, tile-lg 8px, well 10px, bar 14px). Nothing else needs to change.

### Keys, sliders, floating glass

* **Keys** are raised glass from `design/tokens.css`: `--ss-key-light-*` and `--ss-key-dark-*`.
* **Chosen states** are of two kinds, and they must never look alike. *Where you are* (the tabs of the capture panel and of the clipboard) is a clear, see-through raised lens without any tint, `--part-here`. *What is on* (a value, a switch, a tool, a key that is pressed in) is lit from within in its own colour, `--lit-*` with `data-hue`, or `--ss-chosen-*` for what has no colour. Only what is on glows: a key that merely does something does not.
* **Gallery card controls** (the select ring, the star, the hover tray and its keys) share one glass with white glyphs; the tick and a gold star mark the chosen states. Pages map them to `--key-*` in `design/theme.css`; web pages and the editor map them per tone in `styles.css` section 17. Hover lifts a key a pixel and lights the glass where the pointer is (`enableSheen()` on pages, `wirePointerLight()` from `src/shared.js` in shadow roots and the editor); press sinks it.
* **Panes** are what lies on a panel: the capture tiles, the sheets of settings, the entries of the clipboard. `--ss-pane-light-*` and `--ss-pane-dark-*` (`fill`, `fill-hot`, `sheet`, `edge`, `edge-hot`) let the frosted panel through and carry the menu's rim. Never a flat grey fill.
* **Segmented controls** get one raised key that glides to the chosen option (`glide()` in `src/jelly.js`; `mountPill()` keeps it in step on pages).
* **Sliders** are a 6 px groove filled to the value in the accent, with a glass knob (`.ss-range`). The fill is `--fill`, kept current by `rangeFill()` / `wireRangeFill()`.
* **Floating glass** (toolbars, editor bar, wings, drawers, popovers, the gallery picker, caption and zoom pills) is one material per tone: `--ss-glass-light-*` keeps the palette's faint wash, `--ss-glass-dark-*` is neutral graphite for all of them.

### Where dark rules live

* Extension pages: every component rule that starts with `html[data-theme="dark"]` is in the single **DARK** section at the end of `pages.css`. It only assigns surfaces to families (panels, frame, floating, controls, states); the values come from tokens.
* In-page UI: dark values are the dark block of the `--lg-*` token set in `styles.css`.

<br>

## 4. Motion

### One spring

Everything that travels, grows or gives moves like jelly: it goes a little too far, across and up at different times, and comes to rest. All of it comes from `src/jelly.js`, and nothing else defines a spring.

| Curve | Damping | Use |
| :--- | :--- | :--- |
| `JELLY`, `--ss-jelly` | 0.6 | keys, tiles, knobs, tooltips, pills |
| `JELLY_BIG`, `--ss-jelly-big` | 0.7 | cards, panels, dialogs: the same swing would be too much at that size |
| `SPRING`, `--ss-spring` | 0.8 | what must land in place: sizes, words, positions |

`src/jelly.test.js` checks that the `linear()` curves in `design/tokens.css` are the ones the script computes, so the two cannot drift apart.

| In scripts | |
| :--- | :--- |
| `jellyIn(el)`, `jellyOut(el)` | something comes or goes |
| `swell(glass, { x, y }, { origin, size })` | a body of glass that gets more room or less bulges ahead by a few pixels and gives when it stops. Only the glass, never what is read on it. While it still grows, `size` is what it will have, or its share is taken from the small one and it runs far over |
| `surface(parts)` | what lies on that glass comes up out of it, one part after another, or sinks in again |
| `runOver(el, dx, dy)` | it lies elsewhere now, and runs there |
| `dropIn(el)`, `dropOut(el)` | a small piece (a key, a label, a tooltip) swells out of nothing and is drawn back. Never faded: half-faded glass lets what lies under it through sharp |
| `resize(el, from, to)`, `slideIn(parts, x, y)` | a box takes another size; parts come from the side to where they lie |
| `stretchTo(el, was)` | something that is there says something else and is larger or smaller for it |
| `tipIn`, `tipOut`, `tipTurns` (`src/tipGlass.js`) | the same for every tooltip, out of its tail |
| `wobble(el)` | it was touched |
| `FLOW`, `--ss-flow` | a surface opens, folds or changes its size: it goes there and stops. A panel that swings at the end looks cheap; springs are for keys, drops and what is dragged |
| `glide(row, chosen)` | another option is chosen: the drop runs there. It follows when the row changes its size |
| `pullPill(pill, dx)` | the raised key of a segmented control stretches on its way |
| `softBody(el)` | it is dragged: it leans, stretches with the speed and swings out |
| `softKeys(root)` | every key under `root` gives where it is pressed. `data-soft` adds other elements, `data-gives` lets the parent give instead. It also gives every part under `root` that is shown or hidden with `hidden` its arrival and its leaving, and the parts beside it glide. What moves by its own hand says so with `data-still` or `handles(el)` |

**This is the default, not an extra.** Whatever opens, closes, comes, goes or changes its state uses one of these. `npm run lint` refuses a `cubic-bezier()` outside `design/tokens.css` and `src/jelly.js`, and a `ResizeObserver` outside `src/watchSize.js`.

**Waiting** is `dots()` from `src/labels.js` (`.ss-dots`): three drops that hop. Never a sentence that is gone again before it is read. **What is known of a file** is `fileLabels()` from the same place, with its coloured format, never plain text.

In CSS: `transition: transform var(--ss-dur-jelly) var(--ss-jelly)`, or `animation: ss-jelly-in var(--ss-dur-jelly) backwards` with `--jelly-from`, `--jelly-shift` and `--jelly-give`. Opacity and colour never take a spring. No `:active { scale }` rules: `softKeys` does presses. A menu that takes the focus must be visible from the first frame (`visibility 0s`).

### Tokens

| Token | Value | Use |
| :--- | :--- | :--- |
| `--ss-dur-jelly` | 620 ms | everything on the jelly curves |
| `--ss-dur-1` | 100 ms | press-in, colour flick |
| `--ss-dur-2` | 160 ms | hover colour and light |
| `--ss-dur-3` | 240 ms | surfaces, toggles, small layout |
| `--ss-dur-4` | 360 ms | panels, popovers, dialogs, views |
| `--ss-dur-5` | 560 ms | icon motion, spring release |
| `--ss-dur-6` | 840 ms | one-shot sweeps (clock hands, rotate) |
| `--ss-stagger` | 40 ms | step between items in a sequence |

| Easing | Use |
| :--- | :--- |
| `--ss-ease-standard` | colour, opacity, anything that does not travel |
| `--ss-ease-out` | the same as `--ss-spring` |
| `--ss-ease-in` | exits |
| `--ss-ease-in-out` | things that travel and stop |
| `--ss-ease-pop` | the same as `--ss-jelly` |
| `--ss-jelly`, `--ss-jelly-big`, `--ss-spring` | see One spring |

Every `transition` and `animation` in `pages.css` and `styles.css` uses these. The only literal times left are delays and loops longer than a second (spinners, pulses), which keep their own period. Older names (`--ease`, `--spring`, `--release`, `--bounce`, `--glide`, `--liquid`…) are aliases in `design/theme.css`.

Scripts use the same values through `motion(step, ease)` in `src/pageKit.js`, which reads the tokens at call time:

```js
el.animate(frames, motion(4, "out")); // { duration: 360, easing: "linear(0, 0.024, …)" }
```

### Controls

Every pressable control changes colour and light in `dur-2`, and gives like jelly where it is pressed (`softKeys` in `src/jelly.js`). On web pages and in the editor the same physics is section 16 of `styles.css`.

### Toasts and the status message

Gallery toasts (`toast()` in `src/pageKit.js`) and the status message on web pages (`setStatus()` in `src/status.js`) share one choreography in `src/motion.js`, the module every script animates through (springs, `morph`, `flip`, `reducedMotion()`, `motionToken()`):

* **Arrive:** the glass rises a little, lands slightly squashed and springs round; the icon, words and buttons follow in reading order.
* **Leave:** the whole piece fades, shrinks slightly and drifts toward where it came from in one decelerating motion (a lift before the fall read as a blink). Other toasts glide into the gap.
* One live blur a surface. Keys on a bar or in a panel lie on glass that is already smooth, so they only lift its colour (`--ss-chosen-frost`). The capture toolbar's keys are the exception: over strong colours their own frost shows.
* Only transform and opacity animate. Animating `filter: blur()` or the width of a glass element makes its frosted backdrop drop out and flicker, and staggering the exit made icons blink out ahead of their panel.
* **Glass:** toasts and the status message wear the main menu's own glass (`--ss-lg-light-*` / `--ss-lg-dark-*` in `design/toast.css`) with a light tint of their outcome (success, saved, error, cancel and so on, `TOAST_TONES` in `src/toastKit.js`). Their keys are tinted liquid glass in the same tone.
* Full-page captures: the glass carries one cool colour family, a sky-blue and an indigo pool breathing from opposite ends with a soft band of light gliding through (`.qs-pglow-tint`), never a rainbow or a ring. The **liquid line** under the text is the progress (a glossy fill flowing to the real percentage on the spring, a bright droplet riding its leading edge, light drifting through it; it ripples while the parts are stitched). The tile shows the act itself: a little page scrolling by, then a turning arc while stitching.
* Hovering holds a toast open. A toast with an action (Undo) shows a hairline counting down its time, which pauses on hover.

`.toast` has a single definition in `pages.css` (TOASTS); its motion lives only in `src/motion.js`.

### Floating layers

Menus, popovers, tooltips and dialogs swell out of the corner nearest their key on the jelly (`ss-jelly-in`). Only the open state animates, so each component's own close transition stays as it was.

### Icons

Every icon is drawn once, in `src/icons/set.js`, and reached through `src/icons/index.js`. Nothing else holds a drawing.

| Call | Gives | Where |
| :--- | :--- | :--- |
| `bead(name)` | White on a round of its own colour | Keys, tabs, rows, toasts: nearly everywhere |
| `white(name)` | White alone | On a key that is itself filled with colour |
| `ink(name)` | In its own two colours, without a round | Small marks inside a well |
| `icon(name)` | The page's own colour | Plain signs: the star, a plus |

1. **One colour an icon.** `hueOf(name)` gives it, so the same icon has the same colour in every place. The colours are pairs, `--ia` and `--ib`, in `design/icons.css`.
2. **Two tones, no shine.** A body is one colour from light to deep at 153°, the mark on it is solid white, the shadow small and plain grey. No light is painted on it and none falls from it: never a white highlight, a glow, a dark outline or near-black. `npm run lint` stops on a coloured shadow.
3. **It moves for what it is.** A control sets `--icon-hot: 1` while hovered or focused, and the parts of the drawing (`i-lid`, `i-hand`, `i-arrow`…) answer in `design/icons.css`: lids lift, arrows travel, pens write.

4. **A key keeps its bead, on or off.** Off, the sign on it is an outline (the star); on, it is filled. No sign stands bare beside others on beads.

To add one: draw it in `set.js` on 24 × 24 with the paint classes (`i1` to `i3`), give it a colour in the same table, and one line of motion in `icons.css`.

**The logo** is `src/icons/logo.js`: two panes of glass that can move. `playLogo()` in `src/pageKit.js` tosses the upper one (a page opens, a capture arrives), `logoWaits(true)` lets it float while something is worked on. The PNG files in `icons/` and `design/logo/` are made from it with `node tools/icons/render.mjs`, and `design/logo/swiftselect.gif`, the moving one in the README, with `node tools/icons/gif.mjs`.

### Coloured liquid glass

`.ss-tinted` with `data-hue="iris"` is the one main key of a place, made of glass on glass: a pane of the standard clear glass, and in it a lens of the same glass in the key's colour, round its sign, and half a glow of that colour in the foot of the pane. Nothing in it is solid. A key without a sign in front, or one that is only a sign (`.film-big`, `.film-play`, `.qs-dock-done`), is all lens. The sign must be the first child, with its words in a `span`: in a wide key the lens lies at its end and the words in the middle. `--lens` and `--sign` say how wide both are. `.btn-primary` and `.btn-danger-solid` wear the same (`--tint-*` in `design/glass.css`), and the browser test "main keys" compares each with Copy, at rest and under the pointer: its shade gets deeper and the glow rises; pressed, the glow fills the key. Every main key is iris, except where the colour says something: red records or deletes, green keeps or hides. The glow is that of what is on (`--lit-glow`); the lens round the sign is what only a main key has. A key that worked fills with green from where it was pressed and draws its check (`keyDone()` in `src/doneKey.js`).

### Labels

A short fact (a size, a format, a length, a version) is a `.ss-label`: a drop of glass in its own colour, made by `label()` and `fileLabels()` in `src/labels.js`. Its light gathers at the foot, one fine edge in its own colour runs round it (`--drop-body`, `--drop-rim`), and in dark nothing black lies under it: a hard white edge, a black shade or a grey middle makes a small label look dirty. The format speaks loudest (`.is-format`): it is solid, like a bead. Slate is clear glass without a colour, for what matters least. Messages, cards, lists, the converter and the Studio all use them, so a PNG looks the same everywhere.

### Reduced motion

Under `prefers-reduced-motion: reduce` every duration token becomes 1 ms, animations are cut to 1 ms and transitions to `0s`. Transitions use `0s` rather than 1 ms on purpose: every element's default transition property is `all`, so a 1 ms duration would turn every style change into a tiny animation and scripts that measure right after a change would read stale sizes. Scripts listen for `animationend` only, which still fires.

<br>

## 5. Adding or changing a component

1. Pick surfaces from the theme: `--tint-panel`, `--tint-dense`, `--tint-control`, `--tint-well`, `--reflex-panel`, `--reflex-control`.
2. Text is `--text`, `--text-2` or `--text-3`.
3. If it needs a dark variant that tokens do not already give, add it to the DARK section at the end of `pages.css`, nowhere else.
4. Motion uses `src/jelly.js`, `--ss-dur-*` and the easing tokens. No literal `ms` or `cubic-bezier`.
5. Check light and dark, then emulate `prefers-reduced-motion` and `prefers-reduced-transparency` in DevTools.

## 6. Known leftovers

* Component rules in `pages.css` and `styles.css` were layered by many passes. Rules that nothing uses, and declarations a later rule always overrides, have been removed (checked by comparing the computed style of every element before and after). What remains are overrides through *different* selectors for the same element, which need a person to merge.
* Chains such as `:not(#_)` raise a rule's priority on purpose. Do not tidy them away.
