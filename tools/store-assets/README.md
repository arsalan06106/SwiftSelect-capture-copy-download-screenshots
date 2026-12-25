# Chrome Web Store assets

Rebuilds the store icon, screenshots and promo tiles from the **real extension**,
so they can be refreshed whenever it changes.

```bash
npm run package        # in the repo root: the pictures show dist/unpacked
cd tools/store-assets
npm install            # once: puppeteer-core only, uses your installed Chrome
npm run build          # everything, about ten minutes
```

The pictures go to `Chrome Web Store assets/v4/`, a sheet of all of them to
`out/contact-sheet.png`.

## The idea

One page lies on a coloured floor, and SwiftSelect itself, large, floats in
front of it, with several of its tools in each picture. Nothing else floats: no
second pane above the page. The floor walks
through the colours of the logo, coral to teal, from the first screenshot to the
fifth.

## The steps

1. **`photos.mjs`** drives the packaged extension on made-up sites (`site/`) and
   photographs it at 3x: `out/photos/`. Kept until `npm run build -- --photos`.
2. **`world/`** traces the scenes: real light through thick glass that bends and
   colours it. `scenes.mjs` says where each pane lies, `tracer.html` is the
   tracer, `trace.mjs` writes `out/plates/`.
3. **`pictures.mjs`** opens the scene in Chrome, sets the words and starts the
   extension on top, live. Its glass blurs what really lies behind it. The
   window is photographed and made smaller by two. `live` can be a list: each
   tool is then photographed over the picture of the one before.
4. **`icon.mjs`** cuts the store icon from the logo: 96 px of art, 16 px of air.
5. **`build.mjs`** runs all of it and lays out the sheet.

```bash
npm run build -- copied,panel         # only these pictures
npm run sheet                         # only the sheet
node world/trace.mjs pin 40 960       # a quick sketch: 40 passes, 960 px wide
TO=out/draft node pictures.mjs pin    # try the words and the interface
```

Nothing in the interface is drawn by hand. If a control looks wrong here, it
looks wrong in the extension.

## The graphics chip

Tracing is heavy work for a small chip. It is done in small tiles with pauses,
and waits until half a gigabyte of graphics memory is free. Do not remove that:
without it the desktop can freeze.

- `GPU_LOCK=/some/folder` lets two jobs take turns: the folder exists while one
  of them works.
- `GPU_ARGS="--use-angle=swiftshader --enable-unsafe-swiftshader"` traces on the
  processor instead. Slow, good for sketches while the chip is busy.

`raw.mjs` seeds the gallery for the tests and takes plain photographs.

## The video

The film for 4.0 is made by `tools/film/`. What follows makes the one for 3.0,
in `Chrome Web Store assets/v3/`.

`npm run video` films the extension and renders the promo (needs `ffmpeg`).

- **`record.mjs`** films each feature in the real extension: `out/film/`.
- **`timeline.mjs`** is the cut: order, lengths, headlines, camera moves.
- **`audio.mjs`** writes the music and sounds from scratch, in step with the cut.
- **`film.mjs`** renders the 1920x1080 video. `node film.mjs 5.2 12` gives stills
  at those seconds instead, which is the quick way to try a change.
- **`thumb.mjs`** makes the YouTube thumbnail.

`CHROME_PATH` and `ASSETS_DIR` override the browser and the output folder. Your
own gallery and settings are never touched.
