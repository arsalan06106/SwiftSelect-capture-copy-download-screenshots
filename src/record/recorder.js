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
 *   camera   let go of the camera, or open it again
 *   discard  stop, and keep nothing
 *   again    keep nothing so far, and begin anew with the same picture
 *   recover  finish what an interrupted recording left behind
 *   link     an address to download a recording from, until unlink
 *
 * What happens is told to the service worker as "record-state".
 */
import { sendMessage } from "../shared.js";
import { addCapture, getCapture } from "../storage.js";
import { withAac } from "./aac.js";
import { finishMp4 } from "./mp4.js";
import { addPart, beginParts, clearParts, readParts } from "./parts.js";
import { createCamera } from "./camera.js";
import { createPainter } from "./painter.js";
import { askScreen, fitIn, steady } from "./screen.js";
import { areaIn, recordingSize, bitRate, stillOf } from "./video.js";

/** H.264 plays everywhere, so it comes first; sound in AAC where Chrome can make it, or at the end (aac.js). */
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
/** One that was cut short is being finished: { hurry, done }. */
let mending = null;

/** Seconds recorded so far, pauses left out. */
const seconds = () => (now ? (now.before + (now.since ? performance.now() - now.since : 0)) / 1000 : 0);

/** "on", "muted", "lost" when it was unplugged, or nothing when it is recorded without the microphone. */
const voiceNow = () => (!now?.mic ? "" : now.mic.getAudioTracks()[0].readyState === "ended" ? "lost" : now.mic.getAudioTracks()[0].enabled ? "on" : "muted");

const report = () => ({
  state: now?.state || (choosing ? "choosing" : "idle"),
  seconds: seconds(),
  ...(now && { tabId: now.about.tabId, width: now.about.width, height: now.about.height, bytes: now.bytes, sound: now.sound, voice: voiceNow(), face: now.camera?.state() || "", page: now.page, of: now.of, wide: !!now.steady, left: now.left }),
  looking: !!look || !!mending, // nobody shuts this document meanwhile
});
const tell = (more = {}) => sendMessage({ type: "record-state", ...report(), ...more }, null);

/** The picture of a tab with something done to it on its way into the film. */
function through(track, steps) {
  const made = new MediaStreamTrackGenerator({ kind: "video" });
  const read = new MediaStreamTrackProcessor({ track }).readable;
  steps.reduce((pictures, step) => pictures.pipeThrough(step), read).pipeTo(made.writable).catch((err) => err && console.debug("SwiftSelect: the picture ended:", err?.message || err));
  return made;
}

/**
 * An area of the tab as a picture of its own. Every frame is handed on with
 * a smaller part of it in view: nothing is drawn or encoded for it.
 */
const cutOut = (rect) =>
  new TransformStream({
    transform(frame, out) {
      out.enqueue(new VideoFrame(frame, { visibleRect: rect, displayWidth: rect.width, displayHeight: rect.height }));
      frame.close();
    },
  });

function release() {
  if (!now) return;
  now.stream.getTracks().forEach((t) => t.stop());
  now.tab.getTracks().forEach((t) => t.stop());
  now.played?.getTracks().forEach((t) => t.stop());
  now.mic?.getTracks().forEach((t) => t.stop());
  now.painter?.end();
  now.camera?.end();
  now.speakers?.close().catch(() => {});
  staged = {};
}

/**
 * Chrome on Linux has no sound of a screen or a window, and elsewhere a person
 * may not have ticked it. Then it is that of the tab it was started from.
 */
async function soundOfTab(tabId) {
  if (!tabId) return null;
  try {
    const { streamId } = await sendMessage({ type: "record-tab-sound", tabId });
    return streamId ? await navigator.mediaDevices.getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } } }) : null;
  } catch (err) {
    console.debug("SwiftSelect: the tab's sound could not be taken", err);
    return null;
  }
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

// ─── What the page says of itself ────────────────────────────────────
// The page being recorded, or getting ready for it, holds a line to here
// (capture/line.js): how the person is shown, where its own keys are.

/** Before a recording: the camera and the microphone, for the person to see and hear that they work. */
let look = null; // { port, camera, mic, ear, asking }
let staged = {}; // what the page said of itself, for a film that begins after it

const canPaint = () => typeof MediaStreamTrackGenerator !== "undefined";

/** Nothing waits for the camera. What was open to look at goes on in the film. */
function takeCamera(wanted) {
  const open = look?.camera;
  if (look) look.camera = null;
  if (!wanted || !canPaint()) return void open?.end();
  if (open && open.state() !== "lost") return open;
  open?.end();
  return createCamera({ onChange: cameraChanged });
}
const say = (port, message) => {
  try {
    port?.postMessage(message);
  } catch {} // the page is gone
};
const isStale = () => say(now?.port, { stale: true });
function cameraChanged(state) {
  say(now ? now.port : look?.port, { camera: state });
  if (now) tell();
}
/** The page shows the person to themselves: small pictures for whoever holds the line. */
function showOn(port) {
  const camera = now ? now.camera : look?.camera;
  if (camera) camera.show = port ? (picture) => say(port, { picture }) : null;
}

/** How loud it is, ten times a second, from 0 to 1. */
function listen(mic, say) {
  const ctx = new AudioContext();
  const ear = ctx.createAnalyser();
  ear.fftSize = 1024;
  ctx.createMediaStreamSource(mic).connect(ear);
  const wave = new Float32Array(ear.fftSize);
  const timer = setInterval(() => {
    ear.getFloatTimeDomainData(wave);
    say(Math.min(1, Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) * 6));
  }, 100);
  return () => {
    clearInterval(timer);
    ctx.close().catch(() => {});
  };
}

function hush() {
  look?.ear?.();
  look?.mic?.getTracks().forEach((t) => t.stop());
  if (look) look.ear = look.mic = null;
}

const allowed = (name) => navigator.permissions.query({ name }).then(({ state }) => state === "granted", () => true);

async function getReady(port, { camera, voice }) {
  if (now || choosing) return;
  if (look && look.port !== port) stopLooking();
  look ||= { port, camera: null, mic: null, ear: null, asking: false };
  const mine = look;
  mine.wants = camera;
  if (!camera) {
    mine.camera?.end();
    mine.camera = null;
  } else if (await allowed("camera")) {
    if (look !== mine || !mine.wants || now) return;
    if (!mine.camera) {
      mine.camera = createCamera({ onChange: cameraChanged });
      showOn(port);
    }
    say(port, { camera: mine.camera.state() });
  }
  if (!voice) return hush();
  if (mine.mic || mine.asking) return;
  mine.asking = true;
  const mic = await openMic().catch(() => null);
  mine.asking = false;
  if (!mic) return say(port, { level: -1 });
  if (look !== mine || now) return mic.getTracks().forEach((t) => t.stop());
  mine.mic = mic;
  mine.ear = listen(mic, (level) => say(port, { level }));
}

function stopLooking() {
  hush();
  look?.camera?.end();
  look = null;
}

/** A page took the line: what goes on is told to it from now on, and the one before it clears its keys away. */
function takeLine(port) {
  if (!now || now.port === port) return;
  say(now.port, { left: true });
  now.port = port;
  showOn(port);
}

export function handleStage(port) {
  port.onDisconnect.addListener(() => {
    if (look?.port === port) {
      stopLooking();
      sendMessage({ type: "record-looked" }, null); // nothing keeps this document open now
    }
    if (now?.port !== port) return;
    now.port = null;
    showOn(null);
    now.painter?.stage({ gone: true, loose: false });
  });
  port.onMessage.addListener(async ({ look: wants, over, stage, probe, sizes, seen, id }) => {
    if (seen) (now ? now.camera : look?.camera)?.seen();
    if (wants) getReady(port, wants);
    if (over && look?.port === port) stopLooking();
    if (stage) {
      staged = { ...staged, ...stage };
      takeLine(port);
      if (stage.cover) await now?.painter?.clear();
      if (now?.port === port) now.painter?.stage(stage); // another page may have the line by now
    }
    let found = false;
    if (probe) {
      takeLine(port);
      found = await now?.painter?.probe(probe, () => say(port, { show: id }), sizes);
    }
    if (id) say(port, { done: id, painted: !!now?.painter, knows: !!now?.painter?.knows(), found: !!found, free: !now?.port, voice: voiceNow(), camera: now?.camera?.state() || "" });
  });
}

/** `area` is in the pixels of `width` and `height`; `page` is what the page itself has to know (film.js). */
async function open({ streamId, tabId, width, height, area, page, sound, voice, camera: wanted, face, smooth, title, url }) {
  if (now || choosing) return { success: false, reason: "busy" };
  const type = pickType(sound || voice);
  if (!type) return { success: false, reason: "no-type" };
  if (area && typeof MediaStreamTrackGenerator === "undefined") return { success: false, reason: "no-area" };
  const size = recordingSize(width, height);
  const from = { chromeMediaSource: "tab", chromeMediaSourceId: streamId };
  // One size from start to end: the window may change, a film may not.
  const shape = { minWidth: size.width, maxWidth: size.width, minHeight: size.height, maxHeight: size.height, maxFrameRate: smooth ? 60 : 30 };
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
  hush();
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
  const camera = takeCamera(wanted);
  stopLooking();
  // Chrome fits a window that changed its size into the film.
  const mapOf = (view) => {
    const fit = fitIn(view.width, view.height, size);
    return { k: fit.width / view.width, x: fit.x - (rect?.x || 0), y: fit.y - (rect?.y || 0) };
  };
  const painter = canPaint() ? createPainter({ camera, mapOf, onStale: isStale }) : null;
  painter?.stage({ ...staged, face, cover: null, seal: null, loose: false });
  const steps = [rect && cutOut(rect), painter?.step].filter(Boolean);
  const stream = steps.length || mic ? new MediaStream([steps.length ? through(picture, steps) : picture, ...heard]) : tab;
  const { width: w, height: h } = rect || size;
  ready({ tab, mic, camera, painter, stream, speakers, type, page, smooth, of: rect ? "area" : "tab" }, { tabId, title, url, width: w, height: h });
  const mine = now;
  // The page went away while it was counting down.
  setTimeout(() => now === mine && cancel(), 20000);
  await makeRoom();
  return { success: true, face: now === mine ? report().face : "" };
}

/** Everything is open: what is left is to begin. */
function ready(parts, about) {
  now = {
    ...{ state: "ready", bytes: 0, sound: (parts.played || parts.tab).getAudioTracks().length > 0, tabSound: !!parts.played, before: 0, since: 0, writing: Promise.resolve() },
    ...parts,
    about: { ...about, startedAt: Date.now(), seconds: 0 },
  };
  const mine = now;
  // The tab or window was closed, or "Stop sharing" pressed in Chrome's bar.
  parts.tab.getVideoTracks()[0].addEventListener("ended", () => now === mine && stop("tab-closed"));
}

/** What an interrupted recording left makes room for this one. */
async function makeRoom() {
  mending?.hurry.abort();
  await mending?.done;
  const left = await readParts();
  // Somebody waits to begin: its sound stays as it was recorded.
  if (left) await finish(left.about, Infinity, { signal: AbortSignal.abort() }).catch((err) => console.warn("SwiftSelect: an interrupted recording could not be read", err));
}

const NAMES = { monitor: "Screen", window: "Window", browser: "Tab" };
const COUNT = 3; // seconds, as the page counts them

/**
 * Chrome asks which screen, window or tab. The page it was started from
 * counts down and says when to begin; where there is none, or it was left for
 * the window that is filmed, it begins from here a moment later.
 */
async function screen({ tabId, page, sound, voice, camera: wanted, face, smooth, seconds: count = COUNT }) {
  if (now || choosing) return { success: false, reason: "busy" };
  if (!pickType(true)) return { success: false, reason: "no-type" };
  if (typeof MediaStreamTrackGenerator === "undefined") return { success: false, reason: "no-screen" };
  choosing = true;
  // However long somebody looks at the picker: the service worker stays awake.
  const awake = setInterval(tell, 15000);
  let mic = null;
  let stream = null;
  let camera = null;
  let painter = null;
  let played = null; // the sound of a tab, for a screen that has none
  try {
    // First of all: Chrome opens the picker only right after a click.
    const got = await askScreen({ sound, rate: smooth ? 60 : 30 });
    if (!got.stream) return { success: false, ...got };
    stream = got.stream;
    hush();
    try {
      if (voice) mic = await openMic();
    } catch (err) {
      return { success: false, reason: "no-voice", error: err?.message };
    }
    const [picture] = stream.getVideoTracks();
    if ("contentHint" in picture) picture.contentHint = "detail";
    camera = takeCamera(wanted);
    const { port } = look || {};
    stopLooking();
    if (camera && port) camera.show = (picture) => say(port, { picture });
    painter = createPainter({ camera, onLost: () => say(now?.port, { lost: true }), onStale: isStale });
    painter.stage({ face, cover: null, seal: null, loose: false });
    const even = steady(picture, painter.step);
    const none = new Promise((r) => setTimeout(r, 8000)); // a window folded away sends no picture
    const size = await Promise.race([even.size, none, new Promise((r) => picture.addEventListener("ended", r))]);
    if (!size || picture.readyState === "ended") return { success: false, reason: "no-picture" };
    const of = picture.getSettings().displaySurface || "monitor";
    if (sound && of !== "browser" && !stream.getAudioTracks().length) played = await soundOfTab(tabId);
    const { heard, speakers } = mix(played || stream, mic, !!played);
    const film = new MediaStream([even.track, ...heard]);
    ready({ tab: stream, played, mic, camera, painter, smooth, stream: film, speakers, type: pickType(heard.length > 0), page, of, steady: even }, { tabId, title: `${NAMES[of]} recording`, url: "", ...size });
    const mine = now;
    stream = mic = camera = painter = played = null; // the recording's from now on
    await makeRoom();
    if (now !== mine) return { success: false, reason: "called-off" }; // the sharing was stopped again
    countDown(mine, count);
    return { success: true, of, sound: mine.sound, tabSound: mine.tabSound, face: report().face };
  } finally {
    choosing = false;
    clearInterval(awake);
    painter?.end();
    camera?.end();
    for (const left of [stream, mic, played]) left?.getTracks().forEach((t) => t.stop());
  }
}

/** 3, 2, 1 on the icon. */
function countDown(mine, from) {
  mine.left = from;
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
  const recorder = new MediaRecorder(mine.stream, { mimeType: mine.type, videoBitsPerSecond: bitRate(mine.about, mine.smooth), audioBitsPerSecond: 128000, videoKeyFrameIntervalDuration: 500 });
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
  if (mine.steady) {
    mine.painter?.hold(); // the page is about to say where it is
    mine.steady.again();
    watch(mine, recorder);
  }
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
  say(now?.port, { voice: voiceNow() });
  return report();
}

/** The person leaves the picture, or comes into it; the camera is off meanwhile. */
function camera() {
  if (now?.camera) now.camera.toggle();
  else if (now?.painter) {
    now.camera = createCamera({ onChange: cameraChanged });
    now.painter.see(now.camera);
    showOn(now.port);
    cameraChanged(now.camera.state());
  }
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
  const faceless = mine.camera?.state() === "lost";
  tell();
  await new Promise((done) => {
    if (mine.recorder.state === "inactive") return done();
    mine.recorder.onstop = done;
    mine.recorder.stop();
  });
  release();
  await mine.writing;
  let told = performance.now();
  const onPart = (part) => {
    if (performance.now() - told < 1000) return;
    told = performance.now();
    tell({ part, wide: !!mine.steady });
  };
  const saved = await finish(mine.about, at, { onPart }).catch((err) => ({ success: false, error: err?.message }));
  now = null;
  tell({ saved, why, faceless, tabId: mine.about.tabId, wide: !!mine.steady });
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
async function finish(about, at = Infinity, how = {}) {
  const there = await readParts();
  if (!there) return { success: false, error: "nothing was recorded" };
  const cut = at > 0.5 && at < about.seconds;
  const film = await finishMp4(there.blob, { length: about.seconds, ...(cut && { to: at }) });
  if (!film) throw new Error("the recording could not be read");
  const { blob, clean } = await withAac(film.blob, how);
  const { id } = await addCapture({
    blob,
    thumb: await stillOf(blob),
    duration: film.duration,
    title: about.title,
    url: about.url,
    type: "recording",
    width: about.width,
    height: about.height,
    createdAt: about.startedAt,
  });
  await clearParts();
  await clean();
  return { success: true, id, seconds: film.duration, size: blob.size };
}

async function recover() {
  if (now || choosing || mending) return { success: false, reason: "busy" };
  const hurry = new AbortController();
  const awake = setInterval(tell, 15000); // the service worker, too
  const mend = async () => {
    const there = await readParts();
    if (!there) return { success: false };
    // One that cannot be read must not come back at every start.
    return finish(there.about, Infinity, { signal: hurry.signal }).catch(async (err) => {
      await clearParts();
      return { success: false, error: err?.message };
    });
  };
  mending = { hurry, done: mend().catch((err) => ({ success: false, error: err?.message })) };
  const done = await mending.done;
  clearInterval(awake);
  mending = null;
  return done;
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

const DOES = { open, screen, begin, pause, resume, mute, camera, cancel, discard, again, recover, link: linkTo, unlink, state: report, stop: ({ at }) => stop("", at) };

export const handleRecorder = async (message) => DOES[message.does]?.(message);
