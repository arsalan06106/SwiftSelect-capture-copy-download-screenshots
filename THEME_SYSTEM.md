# Theme and Motion System

Everything about how SwiftSelect looks and moves is defined in three small files under `design/`. Components only *use* these names. If you are about to type a colour, shadow, duration or easing into a component, add or reuse a token instead.

| File | What it owns | Used by |
| :--- | :--- | :--- |
| `design/tokens.css` | Raw values: neutrals, brand and status colours, the dark elevation kit, radii, fonts, the six durations, the easing curves, a small keyframe library | Extension pages **and** the in-page UI (esbuild inlines it into the content script) |
| `design/theme.css` | What things *mean* on the extension pages: one light block, one dark block, the palette table, the colour-strength table, the Annotate Studio surfaces | `pages.css` (imported first) |
| `design/motion.css` | How things move on the pages: control press physics, the icon motion engine, reduced motion | `pages.css` (imported second) |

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

The in-page UI decides its tone per element from the page underneath (`src/theme.js`) and marks it with `.qs-theme-glass-dark`, or `data-tone="dark"` on the editor root.

<br>

## 2. Light and dark

**Light** is liquid glass: white glass on a soft four-corner colour field, ten-layer reflex edges, colour mixed into panels according to `data-tint`.

**Dark** is graphite, and it is the same in every palette and every colour strength:

| Layer | Token | Value |
| :--- | :--- | :--- |
| Canvas | `--c-bg` | `#0b0c0f` with a faint ambient light from the palette accent |
| Panels and frame | `--tint-panel` | `rgb(23 24 29 / 0.9)` |
| Floating layers | `--tint-dense` | `rgb(28 29 35 / 0.97)` |
| Controls | `--tint-control`, `--tint-hover` | white film at 5.5 % and 9 % |
| Wells (inputs, tracks) | `--tint-well` | black at 28 % |
| Edge | `--ss-dark-edge` | one inner hairline + one 1 px top highlight |
| Elevation | `--ss-dark-shadow-1/2/3` | soft, deep, neutral shadows |

Height is shown by lightness and shadow, never by a coloured outline or glow. The palette only reaches dark through the accent (on-states, sliders, focus), the section tiles and the ambient light behind everything. `--glow-k` is `1` in light and `0` in dark; every coloured outer shadow is multiplied by it, so tiles and on-states glow in light and sit flat in dark.

The in-page UI uses the same dark kit through its own token set (`--lg-body`, `--lg-dense`, `--lg-edge`, `--lg-ctl`… in the last section of `styles.css`), so the capture toolbar, the editor and the status pill match the extension pages.

### Where dark rules live

* Extension pages: every component rule that starts with `html[data-theme="dark"]` is in the single **DARK** section at the end of `pages.css`. It only assigns surfaces to families (panels, frame, floating, controls, states); the values come from tokens.
* Annotate Studio: no dark rules at all. Its surfaces are `--studio-*` tokens in `design/theme.css`, defined once for light and once for dark.
* In-page UI: dark values are the dark block of the `--lg-*` token set in `styles.css`.

<br>

## 3. Motion

### Tokens

| Token | Value | Use |
| :--- | :--- | :--- |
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
| `--ss-ease-out` | entrances |
| `--ss-ease-in` | exits |
| `--ss-ease-in-out` | things that travel and stop |
| `--ss-ease-pop` | small things appearing, slight overshoot |
| `--ss-spring` | surfaces that travel (damped spring, ~2 % over) |
| `--ss-spring-bounce` | icon parts and knobs (~10 % over) |

Every `transition` and `animation` in `pages.css` and `styles.css` uses these. The only literal times left are delays and loops longer than a second (spinners, pulses), which keep their own period. Older names (`--ease`, `--spring`, `--release`, `--bounce`, `--glide`, `--liquid`…) are aliases in `design/theme.css`.

Scripts use the same values through `motion(step, ease)` in `src/pageKit.js`, which reads the tokens at call time:

```js
el.animate(frames, motion(4, "out")); // { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
```

### Controls

Every pressable control changes colour and light in `dur-2`, presses to `--ss-press-scale` in `dur-1` and springs back on `--ss-spring`. The studio's orbs, tabs, chips and cards follow the same rule (`design/motion.css`, section 1).

### Icons

Icons come from `src/pageKit.js` and are drawn with named parts (`p-lid`, `p-hand`, `p-arrow`, `p-c1`…). One engine animates them:

1. Any interactive element (`button`, link, tab, menu item, `.btn`, `.nav-item`, `.chip`…) sets `--icon-hot: 1` while hovered or keyboard-focused.
2. Icon parts react inside `@container style(--icon-hot: 1)`. The custom property inherits down to the SVG, so no rule has to name the parent.

Each icon's motion says what it does: lids lift, arrows travel the way they point, corners breathe outward, pens write, slider knobs slide, layers spread, rotate icons make one full turn. Brand logos without parts lift slightly as a whole.

To add an icon: give its moving pieces `p-*` classes in `ICONS`, then add one line for it inside the `@container` block in `design/motion.css`.

### Reduced motion

Under `prefers-reduced-motion: reduce` every duration token becomes 1 ms, animations are cut to 1 ms and transitions to `0s`. Transitions use `0s` rather than 1 ms on purpose: every element's default transition property is `all`, so a 1 ms duration would turn every style change into a tiny animation and scripts that measure right after a change would read stale sizes. Scripts listen for `animationend` only, which still fires.

<br>

## 4. Adding or changing a component

1. Pick surfaces from the theme: `--tint-panel`, `--tint-dense`, `--tint-control`, `--tint-well`, `--reflex-panel`, `--reflex-control`. In the studio, use the `--studio-*` names.
2. Text is `--text`, `--text-2` or `--text-3`.
3. If it needs a dark variant that tokens do not already give, add it to the DARK section at the end of `pages.css`, nowhere else.
4. Motion uses `--ss-dur-*` and the easing tokens. No literal `ms` or `cubic-bezier`.
5. Check light and dark, then emulate `prefers-reduced-motion` and `prefers-reduced-transparency` in DevTools.

## 5. Known leftovers

* `styles.css` still carries the legacy flat theme (`qs-theme-dark`, `--qs-standard-*`), honoured only for installs that saved `userTheme: "standard"` before 2.0.
* Light-mode component rules in `pages.css` and `styles.css` are still layered in places (a component restyled in several sections). Light renders exactly as before; collapsing those layers is the next cleanup.
