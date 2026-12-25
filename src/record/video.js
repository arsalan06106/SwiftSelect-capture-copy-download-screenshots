/** Small facts about recordings, for the recorder and the Gallery. */
import { createGif, makePalette } from "./gif.js";

/** The most H.264 allows in one picture. */
const MOST = { width: 4096, height: 2304 };

/**
 * The size a window is recorded at: its own pixels, fewer when that is too
 * many. A film has even sides. Chrome fits a window with an odd side into
 * them by scaling it, less than a pixel over the whole page; every other way
 * of asking was tried, and does the same.
 */
export function recordingSize(width, height) {
  const scale = Math.min(1, MOST.width / Math.max(width, height), MOST.height / Math.min(width, height), Math.sqrt((3840 * 2160) / (width * height)));
  const even = (n) => Math.max(2, Math.floor((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/**
 * Where an area lies in a film of the whole tab, `scale` times its size:
 * even places and sides, for the picture's colours come in pairs, and only
 * whole pixels of the area, for its frame lies right outside.
 */
export function areaIn({ left, top, width, height }, scale, whole) {
  const span = (from, size, most) => {
    const a = Math.min(most - 16, Math.max(0, Math.ceil((from * scale) / 2) * 2));
    const b = Math.min(most, Math.floor(((from + size) * scale) / 2) * 2);
    return [a, Math.max(16, b - a)];
  };
  const [x, w] = span(left, width, whole.width);
  const [y, h] = span(top, height, whole.height);
  return { x, y, width: w, height: h };
}

/** Enough for small text to stay sharp while a page scrolls. */
export const bitRate = ({ width, height }, smooth = false) => Math.round(Math.min(smooth ? 24e6 : 16e6, Math.max(2.5e6, width * height * (smooth ? 48 : 30) * 0.15)));

/** 65 → "1:05", 3700 → "1:01:40" */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds + 0.001));
  const two = (n) => String(n).padStart(2, "0");
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** The toolbar icon has room for four letters. */
export const shortClock = (seconds) => (seconds < 600 ? clock(seconds) : seconds < 6000 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds / 3600)}h`);

export const isRecording = (record) => record?.type === "recording" || /^video\//.test(record?.blob?.type || record?.mime || "");

const event = (target, name) =>
  new Promise((resolve, reject) => {
    target.addEventListener(name, resolve, { once: true });
    target.addEventListener("error", () => reject(target.error || new Error("The recording cannot be played")), { once: true });
  });

/** A film ready to be looked at: { video, done }. */
export async function openFilm(blob) {
  const video = document.createElement("video");
  const url = URL.createObjectURL(blob);
  const done = () => {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  };
  video.muted = true;
  video.preload = "auto";
  video.src = url;
  try {
    if (video.readyState < 2) await event(video, "loadeddata");
  } catch (err) {
    done();
    throw err;
  }
  return { video, done };
}

/** One picture of an open film, at most `width` wide. */
export async function pictureAt(video, seconds, width) {
  if (Math.abs(video.currentTime - seconds) > 0.001) {
    const there = event(video, "seeked");
    video.currentTime = seconds;
    await there;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(width, video.videoWidth);
  canvas.height = Math.max(1, Math.round((canvas.width * video.videoHeight) / video.videoWidth));
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Where a GIF stops being one: it would be larger than the film, and slower. */
export const GIF_MOST = 30; // seconds
const GIF_WIDE = 720;

/** `length` seconds of a film as a GIF; `at` says which moment is shown when. `onStep` hears how far it is, from 0 to 1. */
export async function gifOf(blob, { length: wanted, at = (t) => t, onStep = () => {}, stopped = () => false }) {
  const { video, done } = await openFilm(blob);
  try {
    const length = Math.min(GIF_MOST, wanted);
    const rate = length <= 8 ? 12 : 10;
    const read = async (when) => {
      const canvas = await pictureAt(video, at(when), GIF_WIDE);
      return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    };
    const total = Math.max(1, Math.round(length * rate));
    const samples = [];
    const few = Math.min(8, total);
    for (let i = 0; i < few; i++) samples.push(await read(((i + 0.5) / few) * length));
    const gif = createGif(samples[0].width, samples[0].height, makePalette(samples.map((s) => s.data)));
    for (let i = 0; i < total; i++) {
      if (stopped()) return null;
      gif.add((await read((i / total) * length)).data, length / total);
      onStep((i + 1) / total);
    }
    return { blob: gif.finish(), width: samples[0].width, height: samples[0].height };
  } finally {
    done();
  }
}

/** The still a recording shows in the Gallery: early on, past the first moment. */
export async function stillOf(blob) {
  try {
    const { video, done } = await openFilm(blob);
    try {
      const canvas = await pictureAt(video, Math.min(0.5, video.duration / 2), 640);
      return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    } finally {
      done();
    }
  } catch (err) {
    console.debug("SwiftSelect: no still of the recording", err);
    return null;
  }
}
