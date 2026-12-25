/**
 * The screen, a window or a tab, as Chrome's own picker gives it, made fit
 * for a film.
 *
 *   askScreen({ sound })   opens the picker: { stream } or { reason }
 *   steady(track, step)    the same picture, in one size from start to end;
 *                          `step` works on it before it goes into the film
 *
 * A window can be resized while it is filmed, and in Chrome's own bar a
 * person can go over to another tab. A film cannot change its size, so what
 * no longer fits is fitted in.
 */
import { recordingSize } from "./video.js";

/** A larger screen is scaled to this, or an ordinary computer cannot keep up. */
const MOST = 2560;

/**
 * Chrome says no in words only: the person closed the picker, or the system
 * keeps the screen from Chrome.
 */
export const whyNoScreen = ({ name = "", message = "" } = {}) =>
  name === "NotAllowedError" ? (/system/i.test(message) ? "no-screen-system" : "called-off") : "no-screen";

export async function askScreen({ sound, rate = 30 }) {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "monitor", frameRate: { ideal: rate, max: rate }, width: { max: MOST }, height: { max: MOST } },
      // As it is played: these three are for voices, and spoil music.
      audio: sound && { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      systemAudio: sound ? "include" : "exclude",
      windowAudio: sound ? "window" : "exclude",
      surfaceSwitching: "include",
      selfBrowserSurface: "include",
    });
    return { stream };
  } catch (err) {
    return { reason: whyNoScreen(err), error: err?.message };
  }
}

/** Where a picture lies in a film of another shape: all of it, in the middle. */
export function fitIn(width, height, film) {
  const scale = Math.min(film.width / width, film.height / height);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  return { x: Math.round((film.width - w) / 2), y: Math.round((film.height - h) / 2), width: w, height: h };
}

/**
 * { track, size, again }: `size` comes with the first picture. A screen that
 * stands still sends none, so the last one is kept: `again` shows it once
 * more, and it does so by itself every second. The film then begins at once,
 * and what is on the disk is never far behind.
 */
export function steady(source, step = null) {
  const track = new MediaStreamTrackGenerator({ kind: "video" });
  let film = null;
  let canvas = null;
  let out = null;
  let last = null; // the newest picture, and when it came
  let cameAt = 0;
  let stamp = -1;
  let found;
  const size = new Promise((resolve) => (found = resolve));

  const show = (frame) => {
    stamp = frame.timestamp;
    last?.close();
    last = frame.clone();
    cameAt = performance.now();
    out.enqueue(frame);
  };
  const made = (from, timestamp, init) => new VideoFrame(from, { timestamp: Math.max(Math.round(timestamp), stamp + 1), ...init });

  function fitted(frame) {
    const { displayWidth: w, displayHeight: h, timestamp } = frame;
    // Odd sides: a film has none, and scaling for one pixel would blur it all.
    if (frame.visibleRect?.width === w && w - film.width >= 0 && w - film.width < 2 && h - film.height >= 0 && h - film.height < 2) {
      const { x, y } = frame.visibleRect;
      return made(frame, timestamp, { visibleRect: { x, y, ...film }, displayWidth: film.width, displayHeight: film.height });
    }
    canvas ||= new OffscreenCanvas(film.width, film.height);
    const ctx = canvas.getContext("2d", { alpha: false });
    const at = fitIn(w, h, film);
    ctx.fillStyle = "#15161c";
    ctx.fillRect(0, 0, film.width, film.height);
    ctx.drawImage(frame, at.x, at.y, at.width, at.height);
    return made(canvas, timestamp);
  }

  /**
   * The same picture for a later moment. Chrome keeps the time a picture was
   * taken inside of it, and the encoder goes by that one: so its pixels are
   * put into a new one.
   */
  async function again() {
    const from = last?.clone();
    if (!from) return;
    const since = cameAt;
    try {
      const { format, codedWidth, codedHeight, colorSpace } = from;
      let pixels;
      let how = {};
      if (format) {
        pixels = new Uint8Array(from.allocationSize());
        const layout = await from.copyTo(pixels);
        const { width, height } = from.visibleRect;
        how = { format, layout, colorSpace, codedWidth: width, codedHeight: height };
      } else {
        // It lies in the graphics chip only.
        pixels = new OffscreenCanvas(codedWidth, codedHeight);
        pixels.getContext("2d", { alpha: false }).drawImage(from, 0, 0);
      }
      // A newer one came while this was copied.
      if (out && since === cameAt) show(made(pixels, from.timestamp + (performance.now() - since) * 1000, how));
    } catch (err) {
      console.debug("SwiftSelect: a still picture could not be shown again", err);
    } finally {
      from.close();
    }
  }
  const beat = setInterval(() => performance.now() - cameAt > 950 && again(), 1000);
  // A tab that stands still sends no picture at all, until someone else asks.
  const nudge = setInterval(() => {
    if (film || source.readyState === "ended") return clearInterval(nudge);
    new ImageCapture(source).grabFrame().then((picture) => picture.close(), () => {});
  }, 250);
  const end = () => {
    clearInterval(beat);
    clearInterval(nudge);
    out = null;
    last?.close();
    last = null;
  };
  const fit = new TransformStream({
    start: (controller) => void (out = controller),
    transform(frame) {
      try {
        if (!film) found((film = recordingSize(frame.displayWidth, frame.displayHeight)));
        if (out) show(fitted(frame));
      } finally {
        frame.close();
      }
    },
  });
  const even = new MediaStreamTrackProcessor({ track: source }).readable.pipeThrough(fit);
  (step ? even.pipeThrough(step) : even).pipeTo(track.writable).catch(() => {}).then(end);
  return { track, size, again };
}
