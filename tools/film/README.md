# The launch film

"Let go", the film for SwiftSelect 4.0.0. About 6 minutes, 60 pictures a second. Every feature begins with the click that starts it. The idea is in [TREATMENT.md](TREATMENT.md).

```bash
node tools/film/build.mjs
```

That is all of it. Needs Node, ffmpeg, Google Chrome and `dist/unpacked` (`npm run package`); nothing is downloaded.
Steps whose result is newer than what it is made from are skipped. A first build takes about three hours, a changed chapter minutes.
The finished files go to `Chrome Web Store assets/v4/video/`, everything else stays in `out/` (not in git).

| Step | Made by | What it does |
| :--- | :--- | :--- |
| Pages | `site/`, `shoot/paint.mjs` | Made-up pages, with pictures painted by shaders |
| Shoot | `shoot/takes.mjs` | Plays the real extension in a real Chrome at 3840 x 2160, one picture at a time |
| Cut | `shoot/cut.mjs` | Strips and cards out of what was captured |
| Sound | `sound/build.mjs` | Composes, plays and mixes the music and the effects: `out/sound/music.wav`, `effects.wav`, `master.wav`. `sound/pack.mjs` packs it and measures that it stays under -1 dB |
| Pictures | `stage/` | The room, the glass, the camera, the type; `act1.js` to `act5.js` are the scenes |
| Masters | `masters.mjs` | 1080p for YouTube, thumbnail, captions, the text |

- **One clock.** [timeline.mjs](timeline.mjs) holds the beat grid, where each take lies, and every sound. A beat is 32 pictures.
- **Held time.** While filming, `shoot/clock.js` stops the page's clocks and moves them on by one picture, so nothing is dropped.
- **A look at one moment:** `node stage/render.mjs stills 1700,5000` or `node stage/render.mjs sheet 0 2304 48`.
- **Checks:** `node captions.mjs` (holes, words that stand too short), `node check.mjs film.mp4` (doubled pictures, jumps, black, flashes), `node sound/sync.mjs` (each sound against its picture).
- **The graphics chip draws your desktop too.** The renderer waits for each layer, takes a lock, does not start with less than 800 MB free on the chip (`CHIP_ROOM=560` lowers that), and stops by itself when the computer's memory runs low. Do not film and draw at the same time. On a computer with 20 GB or less, run it fenced, so that only the film stops if memory runs out: `systemd-run --user --scope -p MemoryMax=8500M -p MemorySwapMax=1500M node tools/film/build.mjs`.
- **A voice** can be laid over `music.wav` and `effects.wav`; both are at the level they have in the film.
