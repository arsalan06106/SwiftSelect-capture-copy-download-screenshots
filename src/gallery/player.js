/**
 * A recording in the Gallery's preview: the film, and under it a strip of
 * its pictures to move through it and to cut both ends off.
 *
 * Trimming never touches the recording: it saves the part between the two
 * handles as a recording of its own. Nothing is encoded again
 * (src/record/mp4.js), so it is quick and loses nothing. The same part can
 * leave as a GIF, and the picture on screen as a capture of its own.
 */
import { bead, keyIcon, toast, confirmButton, formatNumber } from "../pageKit.js";
import { addCapture, trashCaptures } from "../storage.js";
import { finishMp4 } from "../record/mp4.js";
import { GIF_MOST, clock, gifOf, openFilm, pictureAt, stillOf } from "../record/video.js";

const STILLS = 12;
const SHORTEST = 0.3; // seconds
const SPEEDS = [1, 1.5, 2, 0.5];

let showing = null; // what is open: { el, stop }

/** 7.34 → "0:07.3": trimming needs to see tenths. */
const fine = (s) => `${clock(s)}.${Math.floor(((s + 0.001) % 1) * 10)}`;

export function closePlayer() {
  showing?.stop();
  showing = null;
}
export const isPlayerOpen = () => !!showing;

/** Keys of the preview that belong to the film. True when one was used. */
export const playerKey = (e) => showing?.key(e) || false;
export const fullScreen = () => showing?.video.requestFullscreen?.().catch(() => {});

export function openPlayer(host, record, { title, poster, reload, open }) {
  closePlayer();
  const el = document.createElement("div");
  el.className = "film";
  el.style.setProperty("--w", record.width || 1280);
  el.style.setProperty("--h", record.height || 720);
  el.innerHTML = `
    <video playsinline preload="auto"></video>
    <div class="film-bar glass glass-dense">
      <button type="button" class="btn btn-icon film-play" data-tip="Play · Space"></button>
      <div class="film-strip">
        <div class="film-stills" aria-hidden="true"></div>
        <i class="film-out" data-side="from"></i><i class="film-out" data-side="to"></i>
        <div class="film-kept"></div>
        <button type="button" class="film-end" role="slider" data-side="from" aria-label="Start"></button>
        <button type="button" class="film-end" role="slider" data-side="to" aria-label="End"></button>
        <i class="film-now"></i>
      </div>
      <span class="film-time"></span>
      <button type="button" class="btn btn-icon film-speed"></button>
      <button type="button" class="btn btn-icon film-sound"></button>
      <button type="button" class="btn btn-icon film-still" aria-label="Save this picture" data-tip="Save this picture">${bead("camera")}</button>
      <button type="button" class="btn film-gif">${bead("film")}<span>GIF</span></button>
      <button type="button" class="btn btn-primary film-save">${keyIcon("cut", true)}Save this part</button>
    </div>`;
  const $ = (s) => el.querySelector(s);
  const video = $("video");
  const strip = $(".film-strip");
  const [fromEnd, toEnd] = el.querySelectorAll(".film-end");
  const url = URL.createObjectURL(record.blob);
  video.poster = poster;
  video.src = url;
  video.setAttribute("aria-label", title);
  host.append(el);

  let length = record.duration || 0;
  let from = 0;
  let to = length;
  let frame = 0;
  let saving = false;
  let gone = false;
  const cut = () => from > 0.01 || to < length - 0.01;

  const draw = () => {
    const at = (s) => `${length ? (s / length) * 100 : 0}%`;
    strip.style.setProperty("--from", at(from));
    strip.style.setProperty("--to", at(to));
    strip.style.setProperty("--now", at(Math.min(video.currentTime, length)));
    const time = $(".film-time");
    time.textContent = cut() ? `${fine(from)} – ${fine(to)}` : `${clock(video.currentTime)} / ${clock(length)}`;
    el.classList.toggle("is-cut", cut());
    const save = $(".film-save");
    save.disabled = !cut() || saving;
    save.dataset.tip = cut() ? "The recording stays as it is" : "Drag an end of the strip first";
    const gif = $(".film-gif");
    const long = to - from > GIF_MOST + 0.05;
    gif.disabled = long || saving;
    gif.dataset.tip = long ? `Choose ${GIF_MOST} seconds or fewer` : cut() ? "This part as a GIF" : "All of it as a GIF";
    for (const [end, value] of [[fromEnd, from], [toEnd, to]]) {
      end.setAttribute("aria-valuemin", "0");
      end.setAttribute("aria-valuemax", length.toFixed(1));
      end.setAttribute("aria-valuenow", value.toFixed(1));
      end.setAttribute("aria-valuetext", fine(value));
    }
  };
  const drawKeys = () => {
    $(".film-play").innerHTML = bead(video.paused ? "play" : "pause");
    $(".film-play").setAttribute("aria-label", video.paused ? "Play" : "Pause");
    $(".film-play").dataset.tip = video.paused ? "Play · Space" : "Pause · Space";
    $(".film-sound").innerHTML = bead(video.muted ? "soundOff" : "sound");
    $(".film-sound").setAttribute("aria-label", video.muted ? "Sound on" : "Sound off");
    $(".film-sound").dataset.tip = video.muted ? "Sound on" : "Sound off";
    const speed = $(".film-speed");
    speed.textContent = `${formatNumber(video.playbackRate)}×`;
    speed.setAttribute("aria-label", `Speed, ${formatNumber(video.playbackRate)} times`);
    speed.dataset.tip = "Speed";
    el.classList.toggle("is-playing", !video.paused);
  };
  const follow = () => {
    cancelAnimationFrame(frame);
    // Playing shows what will be kept: it stops at the end handle.
    if (video.currentTime >= to - 0.02 && !video.paused) {
      video.pause();
      video.currentTime = to;
    }
    draw();
    if (!video.paused) frame = requestAnimationFrame(follow);
  };
  const toggle = () => {
    if (!video.paused) return video.pause();
    if (video.currentTime >= to - 0.05 || video.currentTime < from) video.currentTime = from;
    video.play().catch(() => {});
  };
  const goTo = (s) => {
    video.currentTime = Math.max(0, Math.min(length, s));
    draw();
  };
  const move = (side, s) => {
    if (side === "from") from = Math.max(0, Math.min(s, to - SHORTEST));
    else to = Math.min(length, Math.max(s, from + SHORTEST));
    video.pause();
    goTo(side === "from" ? from : to);
  };

  video.addEventListener("loadedmetadata", () => {
    const whole = to >= length;
    if (Number.isFinite(video.duration)) length = video.duration;
    if (whole) to = length;
    draw();
  });
  for (const type of ["play", "pause", "volumechange", "ratechange"]) video.addEventListener(type, drawKeys);
  video.addEventListener("play", follow);
  video.addEventListener("seeked", draw);
  video.addEventListener("error", () => toast("This recording cannot be played", { error: true }));
  video.addEventListener("click", toggle);
  $(".film-play").addEventListener("click", toggle);
  $(".film-sound").addEventListener("click", () => (video.muted = !video.muted));

  $(".film-speed").addEventListener("click", () => {
    video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
    drawKeys();
  });

  // What is on screen, as a capture like any other.
  $(".film-still").addEventListener("click", async (e) => {
    const key = e.currentTarget;
    video.pause();
    const canvas = await pictureAt(video, video.currentTime, video.videoWidth);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const { id } = await addCapture({ blob, title: record.title, url: record.url, type: "visible", width: canvas.width, height: canvas.height });
    await reload();
    confirmButton(key);
    toast("Picture saved", { icon: "camera", detail: `At ${fine(video.currentTime)} of the recording`, action: "Open", onAction: () => open(id) });
  });

  $(".film-gif").addEventListener("click", async (e) => {
    const key = e.currentTarget;
    const says = key.querySelector("span");
    saving = true;
    video.pause();
    draw();
    try {
      const gif = await gifOf(record.blob, { from, to, onStep: (part) => (says.textContent = `${Math.round(part * 100)}%`), stopped: () => gone });
      if (!gif) return; // the preview was closed
      const { id } = await addCapture({ ...gif, title: record.title, url: record.url, type: "converted" });
      await reload();
      confirmButton(key, "Saved");
      toast("GIF saved", { icon: "film", detail: { width: gif.width, height: gif.height, format: "gif", bytes: gif.blob.size }, action: "Open", duration: 6000, onAction: () => open(id) });
    } catch (err) {
      console.warn("SwiftSelect: no GIF", err);
      toast("The GIF could not be made", { error: true });
    } finally {
      says.textContent = "GIF";
      saving = false;
      if (!gone) draw();
    }
  });

  // One pointer on the strip: it holds a handle, or moves through the film.
  strip.addEventListener("pointerdown", (e) => {
    if (e.button || !length) return;
    e.preventDefault();
    const box = strip.getBoundingClientRect();
    const side = e.target.dataset?.side && e.target.matches(".film-end") ? e.target.dataset.side : "";
    const secondsAt = (x) => ((x - box.left) / box.width) * length;
    const off = side ? e.clientX - (box.left + ((side === "from" ? from : to) / length) * box.width) : 0;
    const go = (ev) => (side ? move(side, secondsAt(ev.clientX - off)) : goTo(secondsAt(ev.clientX)));
    if (side) e.target.focus();
    go(e);
    strip.setPointerCapture(e.pointerId);
    strip.addEventListener("pointermove", go);
    const end = () => {
      strip.removeEventListener("pointermove", go);
      strip.removeEventListener("lostpointercapture", end);
    };
    strip.addEventListener("lostpointercapture", end);
  });

  $(".film-save").addEventListener("click", async (e) => {
    const save = e.currentTarget;
    saving = true;
    draw();
    try {
      const film = await finishMp4(record.blob, { from, to });
      if (!film) throw new Error("this file cannot be read");
      const { id } = await addCapture({
        blob: film.blob,
        thumb: await stillOf(film.blob),
        duration: film.duration,
        title: record.title,
        url: record.url,
        type: "recording",
        width: record.width,
        height: record.height,
      });
      await reload();
      confirmButton(save, "Saved");
      toast(`Saved ${clock(film.duration)} as a new recording`, {
        icon: "film",
        action: "Trash the original",
        duration: 7000,
        onAction: async () => {
          await trashCaptures([record.id]);
          await reload();
          open(id);
        },
      });
    } catch (err) {
      console.warn("SwiftSelect: trimming failed", err);
      toast("This part could not be saved", { error: true });
    }
    saving = false;
    draw();
  });

  // The strip's pictures come in one after another, from a film of their own.
  (async () => {
    const { video: source, done } = await openFilm(record.blob);
    try {
      for (let i = 0; i < STILLS && !gone; i++) {
        $(".film-stills").append(await pictureAt(source, ((i + 0.5) / STILLS) * source.duration, 160));
      }
    } finally {
      done();
    }
  })().catch(() => {});

  draw();
  drawKeys();
  $(".film-play").focus();

  showing = {
    el,
    video,
    key(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const side = document.activeElement?.closest?.(".film-end")?.dataset.side;
      const by = (e.key === "ArrowRight") - (e.key === "ArrowLeft");
      if (side && by) move(side, (side === "from" ? from : to) + by * (e.shiftKey ? 1 : 0.1));
      else if (e.key === " " && !document.activeElement?.closest?.("button:not(.film-play, .film-end)")) toggle();
      else if (e.key === "i") move("from", video.currentTime);
      else if (e.key === "o") move("to", video.currentTime);
      else if (e.key === "," || e.key === ".") goTo(video.currentTime + (e.key === "." ? 1 : -1) / 30);
      else return false;
      e.preventDefault();
      return true;
    },
    stop() {
      gone = true;
      cancelAnimationFrame(frame);
      video.pause();
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      el.remove();
    },
  };
}
