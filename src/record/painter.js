/**
 * Paints every picture of the film anew: what is on the tab or the screen,
 * without our own dock, and with the person in it. A TransformStream between
 * the picture and the film.
 *
 *   painter.step
 *   painter.stage(how)     what the page says of itself (capture/film.js):
 *       view    { width, height } of its window, in its own pixels
 *       face    how the person is shown (blob.js), and the room it is in
 *       loose   it is being moved: the one on the page is filmed instead
 *       cover   where our dock is, or "all" while the whole page holds still
 *       seal    where its strip is (seal.js); `gone` when the dock is, and
 *               `halfway` if it was still on its way to that size
 *       smaller the cover it needs from the first picture on that has the
 *               strip at its new place
 *   painter.see(camera)    from now on, or for the first time
 *   painter.hold()         the film begins
 *   await painter.clear()  before it is told of a dock that was away
 *   painter.probe(seal, ready, sizes)   where is that page in the film? Is it there?
 *
 * The dock lies on the page, so it is in every picture that comes. Its place
 * is left out when a picture is painted: what was there before it came stays
 * there. The page takes the dock away whenever that would show; and when what
 * is right around it becomes another picture, it is told so (`onStale`).
 */
import { fillOf, paintRim, pathOf, placeIn, rimOf } from "./blob.js";
import { SEAL, findSeal, hasSeal, mapFrom } from "./seal.js";

/** While the picture itself moves, the face comes along with it. */
const LIVELY = 45; // ms
const HALFWAY = 180; // ms after which a dock that left while it grew is out of the picture
const PATIENCE = 800; // ms to look for a page
const CHECK = 250; // ms between two looks whether the dock is where it was
const SETTLES = 900; // ms after it changed, before a missing strip means anything
const LOOK = 320; // ms between two looks at what is around it
const RING = { along: 32, deep: 6 }; // that is measured so finely, and so far out

/** `mapOf(view, film)`: where a page of that size lies in the film, when that is known. */
export function createPainter({ camera = null, mapOf = null, onLost = () => {}, onStale = () => {} } = {}) {
  let how = { view: null, face: null, room: null, loose: false, cover: null, seal: null, gone: false };
  let found = null; // the map, when it had to be looked for
  let last = null; // the same, also once the page is behind something else: the person stays there
  let under = null; // the newest picture, and when it came
  let cameAt = 0;
  let film = null; // the canvas everything is painted on
  let clean = null; // the page as it was before the dock covered some of it
  let round = null; // the person, cut out
  let glass = null; // the rim round them, and what it is for
  let strip = null; // to look at the seal
  let out = null;
  let stamp = -1;
  let goneAt = 0;
  let checkedAt = 0;
  let changedAt = 0;
  let smaller = null; // { cover, by }
  let missed = 0;
  let probing = null;
  let ring = null; // what was around the dock when it came
  let stale = false; // it is something else now, so what is under it may be as well
  let looks = 0;
  let small = null;
  let cleared = []; // who waits for a picture without the dock
  let holds = 0; // until then nobody is painted at a guess

  const map = () => (how.view && film && mapOf ? mapOf(how.view, film) : found);
  const inFilm = ({ x, y, width, height }, m) => ({ x: m.x + x * m.k, y: m.y + y * m.k, width: width * m.k, height: height * m.k });

  const canvas = (w, h, alpha = false) => {
    const c = new OffscreenCanvas(w, h);
    c.getContext("2d", { alpha });
    return c;
  };
  const pen = (c) => c.getContext("2d");

  // ── The dock ──
  /** Is its strip in this picture, where it should be? */
  function sealThere(m) {
    const { x, y, width, height } = inFilm({ ...how.seal, ...SEAL }, m);
    strip ||= new OffscreenCanvas(SEAL.width, SEAL.height);
    const ctx = strip.getContext("2d", { alpha: false, willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(under, x, y, width, height, 0, 0, SEAL.width, SEAL.height);
    return hasSeal(ctx.getImageData(0, 0, SEAL.width, SEAL.height).data);
  }

  /** From here on the page is kept as it is now. */
  function keepPage() {
    if (clean?.width !== film.width || clean?.height !== film.height) clean = canvas(film.width, film.height);
    pen(clean).drawImage(under, 0, 0, film.width, film.height);
    ring = null;
    stale = false;
  }

  /** Where the dock is, in whole pixels of the film. */
  function coverIn(m) {
    const c = inFilm(how.cover, m);
    const l = Math.min(film.width, Math.max(0, Math.floor(c.x)));
    const t = Math.min(film.height, Math.max(0, Math.floor(c.y)));
    const r = Math.max(l, Math.min(film.width, Math.ceil(c.x + c.width)));
    const b = Math.max(t, Math.min(film.height, Math.ceil(c.y + c.height)));
    return { l, t, r, b };
  }
  const covers = () => how.cover && how.cover !== "all" && !how.gone;
  /** The four strips around it, each a row of a few pixels. */
  function lookAround(m, from = under) {
    const { l, t, r, b } = coverIn(m);
    const d = RING.deep;
    const [sx, sy] = [(from.displayWidth || from.width) / film.width, (from.displayHeight || from.height) / film.height];
    small ||= new OffscreenCanvas(RING.along, 4);
    const ctx = small.getContext("2d", { alpha: false, willReadFrequently: true });
    ctx.fillRect(0, 0, RING.along, 4);
    const row = (i, x, y, w, h) => w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= film.width && y + h <= film.height && ctx.drawImage(from, x * sx, y * sy, w * sx, h * sy, 0, i, RING.along, 1);
    row(0, l, t - d, r - l, d);
    row(1, l, b, r - l, d);
    row(2, l - d, t, d, b - t);
    row(3, r, t, d, b - t);
    return ctx.getImageData(0, 0, RING.along, 4).data;
  }
  function differ(one, other) {
    let count = 0;
    for (let i = 0; i < one.length; i += 4) if (Math.max(Math.abs(one[i] - other[i]), Math.abs(one[i + 1] - other[i + 1]), Math.abs(one[i + 2] - other[i + 2])) > 26) count++;
    return count > 3; // the pointer alone is less
  }
  function lookLater() {
    looks ||= setTimeout(() => {
      looks = 0;
      const m = film && map();
      if (!out || !under || !m || !covers()) return;
      const now = lookAround(m);
      ring ||= now;
      stale ||= differ(ring, now);
      if (!stale) return;
      onStale();
      lookLater(); // until the page has made room
    }, LOOK);
  }
  /** Another cover takes over: what changed around the last one by then is not forgotten. */
  function missNothing(m) {
    if (ring && under && m) stale ||= differ(ring, lookAround(m));
    ring = null;
  }
  function uncover() {
    ring = smaller = null;
    stale = false;
    how.cover = how.seal = null;
    how.gone = false;
    for (const go of cleared.splice(0)) go();
  }
  /** The dock left, and a picture without it came: from then on it may come back. */
  const clear = () => new Promise((go) => (covers() || !how.cover || how.cover === "all" ? go() : (cleared.push(go), setTimeout(go, 700))));

  /** The dock left, or is not where it was: a picture tells. */
  function lookAtDock(m) {
    if (how.gone && !m) uncover();
    if (!how.cover || how.cover === "all" || !how.seal || !m) return;
    const now = performance.now();
    if (how.gone) {
      if (now - goneAt > 600 || ((!how.halfway || now - goneAt > HALFWAY) && !sealThere(m))) uncover();
    } else if (smaller) {
      if (now < smaller.by && !sealThere(m)) return;
      missNothing(m);
      how.cover = smaller.cover;
      ring = lookAround(m);
      smaller = null;
      lookLater();
    } else if (found && now - changedAt > SETTLES && now - checkedAt > CHECK) {
      // A window that is moved, or put behind another, says nothing.
      checkedAt = now;
      missed = sealThere(m) ? 0 : missed + 1;
      if (missed < 2) return;
      missed = 0;
      found = null;
      uncover();
      onLost();
    }
  }

  function paintPage(ctx, m) {
    const { width: w, height: h } = film;
    if (!how.cover || (how.cover !== "all" && !m)) return ctx.drawImage(under, 0, 0, w, h);
    if (!clean) keepPage();
    if (how.cover !== "all") {
      const { l, t, r, b } = coverIn(m);
      const [sx, sy] = [under.displayWidth / w, under.displayHeight / h];
      const part = (x, y, pw, ph) => pw > 0 && ph > 0 && pen(clean).drawImage(under, x * sx, y * sy, pw * sx, ph * sy, x, y, pw, ph);
      part(0, 0, w, t);
      part(0, b, w, h - b);
      part(0, t, l, b - t);
      part(r, t, w - r, b - t);
    }
    ctx.drawImage(clean, 0, 0);
  }

  // ── The person ──
  function paintFace(ctx, m) {
    const picture = camera?.picture();
    if (!picture || !how.face || (m && how.loose) || (!m && performance.now() < holds)) return;
    const at = m || last;
    const room = how.room || { x: 0, y: 0, ...how.view };
    let box = placeIn(how.face, at ? room : film);
    if (at) box = inFilm({ ...box, x: box.x + room.x, y: box.y + room.y }, at);
    const [x, y, w, h] = [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)];
    const rim = rimOf({ width: w, height: h });
    const kind = `${how.face.shape} ${w} ${h}`;
    if (glass?.kind !== kind) {
      glass = { kind, picture: canvas(w, h, true) };
      paintRim(pen(glass.picture), (...size) => pathOf(how.face.shape, ...size), w, h);
    }
    ctx.save();
    if (!m) {
      // On the page there is one already, shadow and all.
      ctx.shadowColor = "rgb(16 20 40 / 0.3)";
      ctx.shadowBlur = h * 0.05;
      ctx.shadowOffsetY = h * 0.015;
    }
    ctx.drawImage(glass.picture, x, y);
    ctx.restore();
    // Cut out on a canvas of its own: some graphics chips leave a line at the
    // edge of a picture that is clipped.
    const [iw, ih] = [w - 2 * rim, h - 2 * rim];
    if (round?.width !== iw || round?.height !== ih) round = canvas(iw, ih, true);
    const cut = pen(round);
    cut.globalCompositeOperation = "copy";
    cut.fillStyle = "#000";
    cut.fill(new Path2D(pathOf(how.face.shape, iw, ih)));
    cut.globalCompositeOperation = "source-in";
    cut.imageSmoothingQuality = "medium";
    cut.save();
    if (how.face.mirror) cut.setTransform(-1, 0, 0, 1, iw, 0);
    const from = fillOf(picture.displayWidth, picture.displayHeight, { width: iw, height: ih });
    cut.drawImage(picture, from.x, from.y, from.width, from.height, 0, 0, iw, ih);
    cut.restore();
    ctx.drawImage(round, x + rim, y + rim);
  }

  // ── Every picture ──
  function paint(timestamp) {
    film ||= canvas(under.displayWidth, under.displayHeight);
    const m = map();
    lookAtDock(m);
    const ctx = pen(film);
    paintPage(ctx, map());
    paintFace(ctx, map());
    stamp = Math.max(Math.round(timestamp), stamp + 1);
    out.enqueue(new VideoFrame(film, { timestamp: stamp, alpha: "discard" }));
  }

  /** Something of ours changed while what is filmed stands still. */
  function again() {
    if (!out || !under) return;
    try {
      paint(under.timestamp + (performance.now() - cameAt) * 1000);
    } catch (err) {
      console.debug("SwiftSelect: a picture could not be painted", err);
    }
  }
  function see(next) {
    camera = next;
    if (!camera) return;
    camera.onPicture = () => {
      if (!camera.picture() || performance.now() - cameAt > LIVELY) again();
    };
  }
  see(camera);

  const step = new TransformStream({
    start: (controller) => void (out = controller),
    transform(frame) {
      under?.close();
      under = frame;
      cameAt = performance.now();
      if (probing) {
        film ||= canvas(frame.displayWidth, frame.displayHeight);
        lookForPage();
      }
      if (covers()) lookLater();
      if (film || camera || how.cover) return paint(frame.timestamp);
      stamp = frame.timestamp;
      out.enqueue(frame.clone()); // nothing to add: as it is
    },
    flush: () => end(),
  });

  // ── Where is the page? ──
  /** Is it in the newest picture? Then that one does not go into the film. */
  function lookForPage() {
    const [w, h] = [film.width, film.height];
    const whole = new OffscreenCanvas(w, h);
    const ctx = whole.getContext("2d", { alpha: false, willReadFrequently: true });
    ctx.drawImage(under, 0, 0, w, h);
    const at = findSeal(ctx.getImageData(0, 0, w, h).data, w, h);
    if (!at) return void keepPage();
    how.cover = "all";
    probing.done(mapFrom(at, probing.seal, probing.sizes.map((size) => w / size)));
  }

  /**
   * The page shows its strip at `seal` once `ready` said so. `sizes`: how wide
   * the film may be in pixels of the page: its screen, its window, itself.
   */
  function probe(seal, ready, sizes = []) {
    probing?.done(null);
    how.cover = how.seal = null;
    if (under) {
      film ||= canvas(under.displayWidth, under.displayHeight);
      keepPage();
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => probing?.done(null), PATIENCE);
      probing = {
        seal,
        sizes,
        done(at) {
          clearTimeout(timer);
          probing = null;
          found = at;
          if (at) last = at;
          missed = 0;
          checkedAt = changedAt = performance.now();
          resolve(!!at);
        },
      };
      ready();
    });
  }

  function stage({ smaller: less, ...next }) {
    const early = next.cover && how.cover && how.gone; // back before a picture without it came
    if (next.cover && !how.cover && under) {
      film ||= canvas(under.displayWidth, under.displayHeight);
      keepPage();
    }
    const held = next.cover && next.cover !== "all" && how.cover === "all" && clean; // the page as it was kept: is it this one?
    if (next.seal) changedAt = performance.now();
    if (next.cover) smaller = null;
    if (less) smaller = { cover: less, by: changedAt + 1500 };
    if (next.cover && covers()) missNothing(map());
    if (next.gone && how.cover) {
      if (how.cover === "all" || !how.seal) next = { ...next, cover: null, gone: false };
      goneAt = performance.now();
      // A page that stands still sends no other picture once the dock is gone: the newest is looked at again.
      if (next.halfway) setTimeout(() => how.gone && again(), HALFWAY + 10);
    }
    if (next.cover) next = { gone: false, ...next };
    how = { ...how, ...next };
    if (!how.cover) how.seal = null;
    if (next.cover && covers() && under && map()) {
      ring = lookAround(map(), held || under);
      stale ||= early || (!!held && differ(ring, lookAround(map())));
      if (stale) onStale();
      lookLater();
    }
    if (performance.now() - cameAt > LIVELY) again();
  }

  function end() {
    out = null;
    clearTimeout(looks);
    probing?.done(null);
    if (camera) camera.onPicture = null;
    under?.close();
    under = null;
  }

  /** The film begins: a page that is in it is found right away, and the person must not jump then. */
  const hold = () => void (holds = performance.now() + 300);

  return { step, stage, clear, probe, see, hold, end, knows: () => !!mapOf };
}
