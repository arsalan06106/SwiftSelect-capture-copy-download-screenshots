/**
 * Recording a tab, a window or the screen. Runs in the offscreen document: it
 * outlives the pages a tab goes through, and no page can see it.
 *
 *   open     take the tab's picture and sound, and the microphone when it is
 *            wanted, and check that they can be recorded. The sound is played on at once: Chrome mutes a tab
 *            whose sound is taken.
 *   screen   the same with what Chrome's own picker gives: the whole screen,
 *            a window or a tab. It begins by itself when nobody says so.
 *   begin    start writing. Every second goes to disk (parts.js).
 *   pause, resume, stop, cancel
 *   mute     leave the microphone out for a while, or let it in again
 *   discard  stop, and keep nothing
 *   again    keep nothing so far, and begin anew with the same picture
 *   recover  finish what an interrupted recording left behind
 *   link     an address to download a recording from, until unlink
 *
 * What happens is told to the service worker as "record-state".
 */
import { sendMessage } from "../shared.js";
import { addCapture, getCapture } from "../storage.js";
import { finishMp4 } from "./mp4.js";
import { addPart, beginParts, clearParts, readParts } from "./parts.js";
import { askScreen, steady } from "./screen.js";
import { areaIn, recordingSize, bitRate, stillOf } from "./video.js";

/** H.264 plays everywhere, so it comes first; sound in AAC where Chrome can make it. */
const TYPES = [
  ["avc1.640033", "mp4a.40.2"],
  ["avc1.640033", "opus"],
  ["avc1.42E033", "opus"],
  ["vp09.00.51.08", "opus"],
  ["av01.0.12M.08", "opus"],
];
function pickType(withSound) {
  if (typeof MediaRecorder === "undefined") return "";
  return TYPES.map(([picture, sound]) => `video/mp4;codecs=${picture}${withSound ? `,${sound}` : ""}`).find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

/** The one recording there can be: { state, tabId, about, stream, recorder, … } */
let now = null;
/** Chrome's picker is open: there is nothing yet, but no room for another. */
let choosing = false;

/** Seconds recorded so far, pauses left out. */
const seconds = () => (now ? (now.before + (now.since ? performance.now() - now.since : 0)) / 1000 : 0);

/** "on", "muted", "lost" when it was unplugged, or nothing when it is recorded without the microphone. */
const voiceNow = () => (!now?.mic ? "" : now.mic.getAudioTracks()[0].readyState === "ended" ? "lost" : now.mic.getAudioTracks()[0].enabled ? "on" : "muted");

const report = () => ({
  state: now?.state || (choosing ? "choosing" : "idle"),
  seconds: seconds(),
  ...(now && { tabId: now.about.tabId, width: now.about.width, height: now.about.height, bytes: now.bytes, sound: now.sound, voice: voiceNow(), page: now.page, of: now.of, wide: !!now.steady, left: now.left }),
});
const tell = (more = {}) => sendMessage({ type: "record-state", ...report(), ...more }, null);

/**
 * An area of the tab as a picture of its own. Every frame is handed on with
 * a smaller part of it in view: nothing is drawn or encoded for it.
 */
function cutOut(track, rect) {
  const part = new MediaStreamTrackGenerator({ kind: "video" });
  const crop = new TransformStream({
    transform(frame, out) {
      out.enqueue(new VideoFrame(frame, { visibleRect: rect, displayWidth: rect.width, displayHeight: rect.height }));
      frame.close();
    },
  });
  new MediaStreamTrackProcessor({ track }).readable.pipeThrough(crop).pipeTo(part.writable).catch(() => {});
  return part;
}

function release() {
  if (!now) return;
  now.stream.getTracks().forEach((t) => t.stop());
  now.tab.getTracks().forEach((t) => t.stop());
  now.mic?.getTracks().forEach((t) => t.stop());
  now.speakers?.close().catch(() => {});
}

/** What the speakers play is taken out of it again: it is in the film already. */
const openMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });

/**
 * The sound of the film: what is played, the voice, or both in one track.
 * `aloud`: Chrome took it from the speakers, so it is played on from here.
 */
function mix(source, mic, aloud) {
  const heard = source.getAudioTracks();
  if (!(heard.length && aloud) && !mic) return { heard, speakers: null };
  const speakers = new AudioContext();
  const both = mic && speakers.createMediaStreamDestination();
  if (heard.length) {
    const played = speakers.createMediaStreamSource(source);
    if (aloud) played.connect(speakers.destination);
    if (both) played.connect(both);
  }
  if (both) speakers.createMediaStreamSource(mic).connect(both);
  return { heard: both ? both.stream.getAudioTracks() : heard, speakers };
}

/** `area` is in the pixels of `width` and `height`; `page` is what the page itself has to know (film.js). */
async function open({ streamId, tabId, width, height, area, page, sound, voice, title, url }) {
  if (now || choosing) return { success: false, reason: "busy" };
  const type = pickType(sound || voice);
  if (!type) return { success: false, reason: "no-type" };
  if (area && typeof MediaStreamTrackGenerator === "undefined") return { success: false, reason: "no-area" };
  const size = recordingSize(width, height);
  const from = { chromeMediaSource: "tab", chromeMediaSourceId: streamId };
  // One size from start to end: the window may change, a film may not.
  const shape = { minWidth: size.width, maxWidth: size.width, minHeight: size.height, maxHeight: size.height, maxFrameRate: 30 };
  let tab;
  try {
    tab = await navigator.mediaDevices.getUserMedia({
      audio: sound && { mandatory: from },
      video: { mandatory: { ...from, ...shape } },
    });
  } catch (err) {
    return { success: false, reason: "no-stream", error: err?.message };
  }
  let mic = null;
  try {
    if (voice) mic = await openMic();
  } catch (err) {
    tab.getTracks().forEach((t) => t.stop());
    return { success: false, reason: "no-voice", error: err?.message };
  }
  const { heard, speakers } = mix(tab, mic, true);
  const [picture] = tab.getVideoTracks();
  if ("contentHint" in picture) picture.contentHint = "detail";
  const rect = area && areaIn(area, size.width / width, size);
  const stream = rect || mic ? new MediaStream([rect ? cutOut(picture, rect) : picture, ...heard]) : tab;
  const { width: w, height: h } = rect || size;
  ready({ tab, mic, stream, speakers, type, page, of: rect ? "area" : "tab" }, { tabId, title, url, width: w, height: h });
  const mine = now;
  // The page went away while it was counting down.
  setTimeout(() => now === mine && cancel(), 20000);
  await makeRoom();
  return { success: true };
}

/** Everything is open: what is left is to begin. */
function ready(parts, about) {
  now = {
    ...{ state: "ready", bytes: 0, sound: parts.tab.getAudioTracks().length > 0, before: 0, since: 0, writing: Promise.resolve() },
    ...parts,
    about: { ...about, startedAt: Date.now(), seconds: 0 },
  };
  const mine = now;
  // The tab or window was closed, or "Stop sharing" pressed in Chrome's bar.
  parts.tab.getVideoTracks()[0].addEventListener("ended", () => now === mine && stop("tab-closed"));
}

/** What an interrupted recording left makes room for this one. */
async function makeRoom() {
  const left = await readParts();
  if (left) await finish(left.about).catch((err) => console.warn("SwiftSelect: an interrupted recording could not be read", err));
}

const NAMES = { monitor: "Screen", window: "Window", browser: "Tab" };
const COUNT = 3; // seconds, as the page counts them

/**
 * Chrome asks which screen, window or tab. The page it was started from
 * counts down and says when to begin; where there is none, or it was left for
 * the window that is filmed, it begins from here a moment later.
 */
async function screen({ tabId, page, sound, voice }) {
  if (now || choosing) return { success: false, reason: "busy" };
  if (!pickType(true)) return { success: false, reason: "no-type" };
  if (typeof MediaStreamTrackGenerator === "undefined") return { success: false, reason: "no-screen" };
  choosing = true;
  // However long somebody looks at the picker: the service worker stays awake.
  const awake = setInterval(tell, 15000);
  let mic = null;
  let stream = null;
  try {
    // First of all: Chrome opens the picker only right after a click.
    const got = await askScreen({ sound });
    if (!got.stream) return { success: false, ...got };
    stream = got.stream;
    try {
      if (voice) mic = await openMic();
    } catch (err) {
      return { success: false, reason: "no-voice", error: err?.message };
    }
    const [picture] = stream.getVideoTracks();
    if ("contentHint" in picture) picture.contentHint = "detail";
    const even = steady(picture);
    const none = new Promise((r) => setTimeout(r, 8000)); // a window folded away sends no picture
    const size = await Promise.race([even.size, none, new Promise((r) => picture.addEventListener("ended", r))]);
    if (!size || picture.readyState === "ended") return { success: false, reason: "no-picture" };
    const { heard, speakers } = mix(stream, mic, false);
    const of = picture.getSettings().displaySurface || "monitor";
    const film = new MediaStream([even.track, ...heard]);
    ready({ tab: stream, mic, stream: film, speakers, type: pickType(heard.length > 0), page, of, steady: even }, { tabId, title: `${NAMES[of]} recording`, url: "", ...size });
    const mine = now;
    stream = mic = null; // the recording's from now on
    await makeRoom();
    if (now !== mine) return { success: false, reason: "called-off" }; // the sharing was stopped again
    count(mine);
    return { success: true, of, sound: mine.sound };
  } finally {
    choosing = false;
    clearInterval(awake);
    for (const left of [stream, mic]) left?.getTracks().forEach((t) => t.stop());
  }
}

/** 3, 2, 1 on the icon. */
function count(mine) {
  mine.left = COUNT;
  tell();
  const timer = setInterval(() => {
    if (now !== mine || mine.state !== "ready") return clearInterval(timer);
    mine.left--;
    if (mine.left > 0) return tell();
    clearInterval(timer);
    setTimeout(() => now === mine && begin(), 600);
  }, 1000);
}

async function begin() {
  // The page and the recorder both count: whoever is first begins it.
  if (now?.steady && ["starting", "recording"].includes(now.state)) return { success: true };
  if (now?.state !== "ready") return { success: false, reason: "not-ready" };
  const mine = now;
  mine.state = "starting";
  await beginParts(mine.about);
  const recorder = new MediaRecorder(mine.stream, { mimeType: mine.type, videoBitsPerSecond: bitRate(mine.about), audioBitsPerSecond: 128000, videoKeyFrameIntervalDuration: 500 });
  mine.recorder = recorder;
  recorder.ondataavailable = ({ data }) => {
    if (!data.size || mine.dropped) return;
    mine.heardAt = performance.now();
    mine.bytes += data.size;
    mine.about = { ...mine.about, seconds: seconds() };
    // One after another: they have to come out in the order they went in.
    mine.writing = mine.writing.then(() => addPart(data, mine.about)).catch(() => stop("disk"));
    tell();
  };
  recorder.onerror = () => stop("failed");
  recorder.start(1000);
  mine.steady?.again();
  if (mine.steady) watch(mine, recorder);
  mine.about.startedAt = Date.now();
  mine.since = performance.now();
  mine.state = "recording";
  tell();
  return { success: true };
}

/**
 * A film of the screen brings something every second. When nothing comes for
 * long the encoder is stuck: better to end it and keep what there is.
 */
function watch(mine, recorder) {
  mine.heardAt = performance.now();
  let asleep = performance.now();
  const timer = setInterval(() => {
    if (now !== mine || mine.recorder !== recorder || recorder.state === "inactive") return clearInterval(timer);
    const slept = performance.now() - asleep > 15000; // the computer was, not the encoder
    asleep = performance.now();
    if (slept || mine.state !== "recording") mine.heardAt = asleep;
    else if (asleep - mine.heardAt > 20000) stop("failed");
  }, 5000);
}

function pause() {
  if (now?.state !== "recording") return report();
  now.recorder.pause();
  now.before += performance.now() - now.since;
  now.since = 0;
  now.state = "paused";
  tell();
  return report();
}

function resume() {
  if (now?.state !== "paused") return report();
  now.recorder.resume();
  now.steady?.again();
  now.since = performance.now();
  now.state = "recording";
  tell();
  return report();
}

function mute() {
  for (const track of now?.mic?.getAudioTracks() || []) track.enabled = !track.enabled;
  return report();
}

/** Called off before it began: nothing was written. */
function cancel() {
  if (now && !now.recorder) {
    release();
    now = null;
    tell();
  }
  return report();
}

/** `at`: where the film ends, when that was earlier than now. */
async function stop(why = "", at = Infinity) {
  if (!now?.recorder) return cancel();
  if (now.state === "saving") return report();
  const mine = now;
  if (mine.since) mine.before += performance.now() - mine.since;
  mine.since = 0;
  mine.about.seconds = mine.before / 1000;
  mine.state = "saving";
  tell();
  await new Promise((done) => {
    if (mine.recorder.state === "inactive") return done();
    mine.recorder.onstop = done;
    mine.recorder.stop();
  });
  release();
  await mine.writing;
  const saved = await finish(mine.about, at).catch((err) => ({ success: false, error: err?.message }));
  now = null;
  tell({ saved, why, tabId: mine.about.tabId, wide: !!mine.steady });
  return report();
}

/** Stop, and keep nothing of it. */
async function discard() {
  if (!now?.recorder) return cancel();
  if (now.state === "saving") return report();
  const mine = now;
  mine.dropped = true;
  mine.state = "saving";
  if (mine.recorder.state !== "inactive") mine.recorder.stop();
  release();
  await mine.writing;
  await clearParts();
  now = null;
  tell({ tabId: mine.about.tabId, discarded: true });
  return report();
}

/** It went wrong: from the start once more, without asking anything again. */
async function again() {
  if (!["recording", "paused"].includes(now?.state)) return report();
  const mine = now;
  const { recorder } = mine;
  mine.state = "starting";
  recorder.ondataavailable = recorder.onerror = null;
  await new Promise((done) => {
    recorder.onstop = done;
    recorder.stop();
  });
  await mine.writing;
  if (now !== mine) return report();
  Object.assign(mine, { state: "ready", bytes: 0, before: 0, since: 0, writing: Promise.resolve() });
  mine.about.seconds = 0;
  await begin();
  tell({ anew: true });
  return report();
}

/** From the parts on disk to a film in the Gallery. */
async function finish(about, at = Infinity) {
  const there = await readParts();
  if (!there) return { success: false, error: "nothing was recorded" };
  const cut = at > 0.5 && at < about.seconds;
  const film = await finishMp4(there.blob, { length: about.seconds, ...(cut && { to: at }) });
  if (!film) throw new Error("the recording could not be read");
  const { id } = await addCapture({
    blob: film.blob,
    thumb: await stillOf(film.blob),
    duration: film.duration,
    title: about.title,
    url: about.url,
    type: "recording",
    width: about.width,
    height: about.height,
    createdAt: about.startedAt,
  });
  await clearParts();
  return { success: true, id, seconds: film.duration, size: film.blob.size };
}

async function recover() {
  if (now || choosing) return { success: false, reason: "busy" };
  const there = await readParts();
  if (!there) return { success: false };
  // One that cannot be read must not come back at every start.
  return finish(there.about).catch(async (err) => {
    await clearParts();
    return { success: false, error: err?.message };
  });
}

/** An address the download can read a recording from. */
let link = "";
async function linkTo({ id }) {
  unlink();
  const record = await getCapture(id);
  if (!record) return { success: false };
  link = URL.createObjectURL(record.blob);
  return { success: true, url: link };
}
function unlink() {
  URL.revokeObjectURL(link);
  link = "";
  return { success: true };
}

const DOES = { open, screen, begin, pause, resume, mute, cancel, discard, again, recover, link: linkTo, unlink, state: report, stop: ({ at }) => stop("", at) };

export const handleRecorder = async (message) => DOES[message.does]?.(message);
