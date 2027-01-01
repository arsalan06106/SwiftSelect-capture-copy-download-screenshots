/**
 * In YouTube's own page: keeps the pieces the player is given of a film, while
 * it runs through it. Not in the package for Chrome's store (youtube.js).
 *
 * That run is not the person's: the same page is opened a second time in a
 * frame nobody sees or hears, and its player goes through the film, while the
 * one in front plays on or goes to another. Only where YouTube does not play
 * in such a frame does the player in front do it itself, under a veil.
 *
 *   heard  "ss-film-go" begin, with { id, pick, span } (`pick`: the quality; `span`: only from there to there), "ss-film-stop" give up, "ss-film-about"; each with the number of the job
 *   told   "ss-film-says" { id } and { title, seconds, ways: [{ pick, width, height, bytes }] } | { part, bytes } | { done: { url, soundUrl } } | { why }
 */
(() => {
  let seat = null;
  try {
    seat = window.frameElement;
  } catch {}
  const aside = window !== window.top && seat?.dataset.swiftFilm !== undefined; // the frame of ours
  if ((window !== window.top && !aside) || window.__swiftFilm) return;
  if (aside) {
    // Without a sound from the first moment on; and what its player remembers is not the person's choice.
    const muted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "muted");
    const play = HTMLMediaElement.prototype.play;
    const quiet = (v) => muted.set.call(v, true);
    Object.defineProperty(HTMLMediaElement.prototype, "muted", { ...muted, set() { quiet(this); } });
    HTMLMediaElement.prototype.play = function () {
      quiet(this);
      return play.call(this);
    };
    Storage.prototype.setItem = () => {};
    // Nothing of it is drawn, and nothing in it moves. Out of sight alone was not enough: Chrome's
    // drawing thread went on with all of its animations, and once took the whole page down with it.
    const still = new CSSStyleSheet();
    still.replaceSync("*, *::before, *::after, *::backdrop { visibility: hidden !important; animation: none !important; transition: none !important; filter: none !important; backdrop-filter: none !important; will-change: auto !important; scroll-behavior: auto !important; view-transition-name: none !important; }");
    document.adoptedStyleSheets.push(still);
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, how) {
      const its = animate.call(this, null, how); // no picture of it: only its end is heard
      try {
        its.finish();
      } catch {} // one without an end
      return its;
    };
    if (document.startViewTransition) document.startViewTransition = undefined;
  }
  const RATES = [16, 16, 8, 4]; // a try that broke is done again: the first at a change of quality, then slower
  const PACK = 24 * 1024 * 1024;
  const tracks = new WeakMap(); // SourceBuffer → its track
  let films = []; // tracks of the film that is gathered now
  let run = null;
  const say = (said) => document.dispatchEvent(new CustomEvent("ss-film-says", { detail: JSON.stringify(said) }));
  const isHead = (b) => (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf) || (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  const add = MediaSource.prototype.addSourceBuffer;
  MediaSource.prototype.addSourceBuffer = function (mime) {
    const buffer = add.call(this, mime);
    const t = { mime, source: new WeakRef(this), head: null, parts: [], kept: [], had: 0, loose: 0, upTo: 0 };
    tracks.set(buffer, t);
    if (run) films.push(t);
    buffer.addEventListener("updateend", () => {
      if (!run) return;
      try {
        // Of a part only what lies there counts: it is not begun at the start of the film.
        const since = Math.max(t.upTo, run.span?.from || 0);
        for (let i = 0; i < buffer.buffered.length; i++) if (buffer.buffered.start(i) <= since + 0.6) t.upTo = Math.max(t.upTo, buffer.buffered.end(i));
      } catch {} // taken off its film
    });
    return buffer;
  };
  const type = SourceBuffer.prototype.changeType;
  SourceBuffer.prototype.changeType = function (mime) {
    if (tracks.has(this)) tracks.get(this).mime = mime;
    return type.call(this, mime);
  };
  const append = SourceBuffer.prototype.appendBuffer;
  SourceBuffer.prototype.appendBuffer = function (data) {
    const t = run && tracks.get(this);
    if (t) {
      const piece = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength).slice();
      t.at = performance.now();
      if (!isHead(piece)) {
        if (t.head) (t.parts.push(piece), (t.had += piece.length), (t.loose += piece.length));
        // Long ones do not lie in the page's memory all at once: Chrome keeps such parts on disk.
        if (t.loose > PACK) (t.kept.push(new Blob(t.parts)), (t.parts = []), (t.loose = 0));
      } else if (!t.head || !same(t.head, piece)) {
        if (t.had > t.head?.length && t.upTo > 0) run.broken = true; // another quality in the middle
        Object.assign(t, { head: piece, parts: [piece], kept: [], had: piece.length, loose: piece.length, upTo: 0 });
      }
    }
    return append.call(this, data);
  };
  const abort = SourceBuffer.prototype.abort;
  SourceBuffer.prototype.abort = function () {
    const t = run && tracks.get(this);
    if (t?.head && t.had > t.head.length) {
      if (t.upTo > 0) run.broken = true;
      else Object.assign(t, { parts: [t.head], kept: [], had: t.head.length, loose: t.head.length }); // half a piece is no use to what comes now
    }
    return abort.call(this);
  };

  const player = () => document.querySelector("#movie_player, #shorts-player");
  const filmHere = () => new URLSearchParams(location.search).get("v") || location.pathname;
  const inAd = (p) => /\bad-(?:showing|interrupting)\b/.test(p.className);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /** The film the player here has: its number and its length, if it may be saved. */
  function filmIn(p) {
    const its = p?.getPlayerResponse?.();
    const id = its?.videoDetails?.videoId;
    const long = Number(its?.videoDetails?.lengthSeconds) || 0;
    if (!id || its.playabilityStatus?.status !== "OK") throw new Error("This one cannot be played");
    if (its.videoDetails.isLive || !long) throw new Error("Live ones are not saved");
    if (its.streamingData?.adaptiveFormats?.some((f) => f.drmFamilies)) throw new Error("Protected, it cannot be saved");
    return { id, long };
  }
  const HIGH = { hd2160: 2160, hd1440: 1440, hd1080: 1080, hd720: 720, large: 480, medium: 360, small: 240, tiny: 144 };
  /** The quality YouTube remembers for this person is what its player begins with. → puts back what it was */
  function likes(pick) {
    const KEY = "yt-player-quality";
    let was;
    try {
      was = localStorage.getItem(KEY);
      if (HIGH[pick]) localStorage.setItem(KEY, JSON.stringify({ data: JSON.stringify({ quality: HIGH[pick], previousQuality: HIGH[pick] }), expiration: Date.now() + 864e5, creation: Date.now() }));
    } catch {
      return () => {};
    }
    return () => (was === null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, was));
  }
  /** `mine` is { id, pick, span, stopped }; `tell(part, bytes)` how far it is. → { see, hear }, two Blobs */
  async function gather(mine, tell) {
    const p = player();
    const { id, long } = filmIn(p);
    const pick = mine.pick || "hd1080";
    const { from, to } = mine.span || { from: 0, to: Infinity };
    run = mine;
    const v = p.querySelector("video");
    const look = v.style.opacity;
    const was = { time: inAd(p) ? 0 : v.currentTime, muted: v.muted, rate: v.playbackRate, paused: v.paused };
    const here = filmHere();
    let asks = 0;
    const liked = likes(pick);
    try {
      for (const rate of RATES) {
        films = [];
        mine.broken = false;
        p.setPlaybackQualityRange?.(pick, pick);
        p.loadVideoById({ videoId: id, startSeconds: from, suggestedQuality: pick });
        let still = performance.now();
        let last = 0;
        while (!mine.broken) {
          await wait(250);
          tell(Math.min(0.99, Math.max(0, last - from) / (Math.min(to, long) - from)), films.reduce((sum, t) => sum + t.had, 0));
          if (mine.stopped) throw new Error("");
          if (filmHere() !== here) throw new Error("Another video was opened");
          const now = p.querySelector("video");
          now.muted = true;
          // It is seen to be busy, not broken; speed.js leaves it alone meanwhile.
          now.dataset.swiftBusy = "";
          now.style.opacity = "0.25";
          if (inAd(p)) {
            mine.began = true;
            still = performance.now(); // it runs as it always does
            continue;
          }
          // It may begin with a small picture, and a moment is over before that gets better: then it is asked again.
          const has = p.getPlaybackQuality?.();
          if (asks < 2 && now.videoHeight > 0 && has && has !== "unknown" && has !== pick && p.getAvailableQualityLevels?.().includes(pick)) {
            asks++;
            break;
          }
          const [see, hear] = ["video", "audio"].map((kind) => films.findLast((t) => t.mime.startsWith(kind) && t.head && Math.abs((t.source.deref()?.duration || 0) - long) < 3));
          const upTo = see && hear ? Math.min(see.upTo, hear.upTo) : 0;
          const end = see ? see.source.deref().duration : long;
          if (upTo > last) [last, still] = [upTo, performance.now()];
          mine.began ||= last > 0;
          if (aside && !mine.began && performance.now() - still > 15000) throw new Error("It does not play here");
          // Its last pieces may still come, after its end is as good as reached.
          const all = (t) => t.source.deref()?.readyState === "ended" || performance.now() - t.at > 2500;
          if (upTo > to + 0.5 || (upTo > end - 0.4 && all(see) && all(hear))) {
            const whole = (t) => new Blob([...t.kept, ...t.parts], { type: t.mime.split(";")[0] });
            return { see: whole(see), hear: whole(hear) };
          }
          if (performance.now() - still > 45000) throw new Error("YouTube gave no more of it");
          // At its end the next one would begin.
          if (now.currentTime > end - 3) now.pause();
          else {
            if (now.playbackRate !== rate) now.playbackRate = rate;
            if (now.paused) now.play().catch(() => {});
          }
        }
      }
      throw new Error("Its quality kept changing. Try again");
    } finally {
      const now = p.querySelector("video");
      films = [];
      run = null;
      liked();
      for (const one of [v, now]) if (one) (one.style.opacity = look), delete one.dataset.swiftBusy;
      p.seekTo?.(was.time, true);
      Object.assign(now, { playbackRate: was.rate, muted: was.muted });
      was.paused ? now.pause() : now.play().catch(() => {});
    }
  }

  window.__swiftFilm = {
    gather,
    ready(id) {
      try {
        return filmIn(player()).id === id;
      } catch {
        return false;
      }
    },
  };
  if (aside) return;

  /** The same film in a frame of its own, out of sight. → as gather; it fails with `began` unset when it never played there. */
  async function gatherAside(mine, tell) {
    const { id } = filmIn(player());
    const at = new URL(/^\/shorts\//.test(location.pathname) ? "/watch" : location.pathname, location.origin);
    at.searchParams.set("v", id);
    const frame = document.createElement("iframe");
    frame.dataset.swiftFilm = "";
    Object.assign(frame, { tabIndex: -1, inert: true, allow: "autoplay; encrypted-media" });
    frame.setAttribute("aria-hidden", "true");
    // In the window, for what is outside of it may be given less time; but never drawn.
    frame.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;border:0;visibility:hidden;pointer-events:none;z-index:-1;contain:strict";
    frame.src = at.href;
    const liked = likes(mine.pick || "hd1080");
    try {
      document.documentElement.append(frame);
      for (let i = 0; ; i++) {
        if (mine.stopped) throw new Error("");
        const there = frame.contentWindow?.__swiftFilm;
        if (there?.ready?.(id)) return await there.gather(mine, tell);
        if (i > 80) throw new Error("It does not open here");
        await wait(250);
      }
    } finally {
      liked();
      // What was gathered is taken over before its page goes.
      setTimeout(() => frame.remove(), 1000);
    }
  }

  const saves = new Map(); // job → { id, pick, stopped, began }
  document.addEventListener("ss-film-go", async ({ detail }) => {
    const { id, pick, span } = JSON.parse(detail);
    if (saves.size) return say({ id, why: "Another one is being saved from this page" });
    const mine = { id, pick, span };
    saves.set(id, mine);
    say({ id, part: 0 });
    const tell = (part, bytes) => say({ id, part, bytes });
    try {
      filmIn(player());
      const got = await gatherAside(mine, tell).catch((err) => {
        if (mine.stopped || mine.began) throw err;
        return gather(mine, tell);
      });
      say({ id, done: { url: URL.createObjectURL(got.see), soundUrl: URL.createObjectURL(got.hear) } });
    } catch (err) {
      say({ id, why: err.message || "Stopped" });
    }
    saves.delete(id);
  });
  document.addEventListener("ss-film-stop", ({ detail: id }) => saves.has(id) && (saves.get(id).stopped = true));
  document.addEventListener("ss-film-about", ({ detail: id }) => {
    const its = player()?.getPlayerResponse?.();
    const all = its?.streamingData?.adaptiveFormats || [];
    const size = (f) => Number(f?.contentLength) || 0;
    const hear = all.filter((f) => /^audio/.test(f.mimeType)).sort((a, b) => size(b) - size(a))[0];
    // One of each quality: the kind of file its player takes first.
    const ways = new Map();
    for (const f of all.filter((f) => /^video/.test(f.mimeType)).sort((a, b) => b.height - a.height || /av01/.test(b.mimeType) - /av01/.test(a.mimeType))) {
      const pick = f.quality || "hd1080";
      if (!ways.has(pick)) ways.set(pick, { pick, width: f.width || 0, height: f.height || 0, bytes: size(f) && size(f) + size(hear) });
    }
    say({ id, title: its?.videoDetails?.title || "", seconds: Number(its?.videoDetails?.lengthSeconds) || 0, ways: [...ways.values()] });
  });
})();
