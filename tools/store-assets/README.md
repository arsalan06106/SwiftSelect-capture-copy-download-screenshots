# Chrome Web Store assets

Rebuilds the store screenshots and promo tiles from the **real extension UI**,
so they can be refreshed whenever the toolbar, editor or gallery changes.

```bash
cd tools/store-assets
npm install        # once: puppeteer-core only, uses your installed Chrome
npm run build      # capture the UI, then compose the store images
```

Output goes to `Chrome Web Store assets/v4/`. Run `npm run package` in the repo
root first: the scripts photograph `dist/unpacked`.

- **`raw.mjs`** drives the packaged extension in its own headless Chrome on
  made-up demo sites (`site/`) and saves 2x photographs in `out/`.
  `node raw.mjs studio,panel` takes only some.
- **`render.mjs`** adds the headlines and colours (`templates/`) and writes the
  final sizes. `node render.mjs studio` writes only one.

## The video

The latest video is the one made for 3.0, in `Chrome Web Store assets/v3/`.

`npm run video` films the extension and renders the promo (needs `ffmpeg`).

- **`record.mjs`** films each feature in the real extension: `out/film/`.
- **`timeline.mjs`** is the cut: order, lengths, headlines, camera moves.
- **`audio.mjs`** writes the music and sounds from scratch, in step with the cut.
- **`film.mjs`** renders the 1920x1080 video. `node film.mjs 5.2 12` gives stills
  at those seconds instead, which is the quick way to try a change.
- **`thumb.mjs`** makes the YouTube thumbnail.

`CHROME_PATH` and `ASSETS_DIR` override the browser and the output folder. Your
own gallery and settings are never touched.
