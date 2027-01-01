/**
 * Fetches a video and makes one file of it, on this computer: every piece is
 * got from the site itself, picture and sound are laid into an MP4 as they
 * are, without a loss, and written to disk as they come. Runs in the offscreen
 * document (built into videoEngine.js), so it goes on when the panel is shut.
 *
 *   handleVideo({ does, ... })
 *     "start" { job: { id, url, text, kind, height, sound, name, page, title, icon, inPage: { tabId, frame } when only its page can read it, soundUrl when its sound is there apart,
 *               moment: { from, to, as: "video" | "gif" | "sound" } when only that part of it is wanted } }
 *     "stop"  { id }   a live one is kept as far as it got; any other is given up
 *     "drop"  { id }   takes one that ended off the list
 *     "again" { id }   begins one that failed anew
 *     "list"           → { jobs }
 *     "picture" { job, wide }  → { picture }, one of its first seconds as a data: address, or ""
 *   Every change is told as { type: "video-jobs", jobs }.
 */
import { ADTS, BlobSource, BufferSource, CanvasSink, Conversion, CustomPathedSource, HLS, Input, Logging, LogLevel, MkvOutputFormat, MP3, MP4, Mp4OutputFormat, MPEG_TS, Output, QUALITY_VERY_HIGH, StreamTarget, UrlSource, WEBM } from "mediabunny";
import { gifOf } from "../record/video.js";
import { aacReady } from "./aac.js";
import { gather, heard } from "./youtube.js";
import { listFor, MADE, piecesIn, readStream } from "./streams.js";

// Where two pieces of a stream overlap, the doubled moment is left out, as it should be. The library
// warns of it, and Chrome would list that among the extension's errors.
Logging.level = LogLevel.Errors;

const [AT_ONCE, AHEAD, TRIES] = [3, 6, 5];
const SILENT = 30000; // nothing at all comes for so long: the connection is there in name only, and is made anew
const PART = 3 * 1024 * 1024; // how much of a video in a page comes at a time
const send = (m) => chrome.runtime.sendMessage(m).catch(() => null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Why it did not work, in words for the person. */
class Refused extends Error {}
const WORDS = {
  locked: "This video is protected and cannot be saved",
  gone: "The site does not give this video any more. Load its page again",
  piece: "A piece of the video could not be fetched",
  lost: "The connection was lost. Try again",
  mute: "This video has no sound",
  page: "Its page was closed or shows something else now. Open the video there again",
  odd: "This video is made in a way that cannot be saved yet",
  page404: "The site sent a page in place of the video. Load its page again",
  past: "The file of this video does not have that part",
  room: "There is not enough room on this computer",
};
/** The disk is full: that is no fault of the video. */
const isFull = (err) => err?.name === "QuotaExceededError" || /quota|no space|disk/i.test(err?.message || "");
/** Better said before an hour of fetching than after it. */
async function roomFor(bytes) {
  const { quota = 0, usage = 0 } = await navigator.storage.estimate().catch(() => ({}));
  if (bytes > 0 && quota && quota - usage < bytes * 1.03) throw new Refused(WORDS.room);
}
/** Cut short on its way, it says nothing of that: only its length tells. One that is packed has another length. */
const lengthOf = (r) => (r.headers.get("content-encoding") ? 0 : Number(r.headers.get("content-length")) || 0);

const jobs = new Map(); // id → { …, state, part, bytes, seconds, error, stop }
const shown = ({ id, title, name, state, part, bytes, seconds, live, offline, error, detail, page, icon, sound, about, thumb }) => ({ id, title, name, state, part, bytes, seconds, live, offline, error, detail, page, icon, sound, about, thumb });
const STAYS = 45000; // one that is done is on the list this long, for who asked for it; after that it is in the history (saved.js)
const list = () => [...jobs.values()].map(shown);
let telling = 0;
function tell(now = false) {
  if (now) {
    clearTimeout(telling);
    telling = 0;
    return void send({ type: "video-jobs", jobs: list() });
  }
  telling ||= setTimeout(() => tell(true), 400);
}

// ─── Fetching ────────────────────────────────────────────────────────

const lent = new Map(); // host → arranged that its site is named as the one that asks
function lend(url, page) {
  const { host, hostname } = new URL(url);
  if (!lent.has(host)) lent.set(host, send({ type: "smart-image-lend", host: hostname, page, origin: true }).then((r) => !!r?.success || (lent.delete(host), false)));
  return lent.get(host);
}

/** Without the internet nothing is given up: it goes on when that is back. */
async function online(job) {
  if (navigator.onLine) return;
  job.offline = true;
  tell(true);
  while (!navigator.onLine) {
    job.ended.signal.throwIfAborted();
    await sleep(500);
  }
  await sleep(800); // it says so a moment before it is
  job.offline = false;
  tell(true);
}

/** As often as it takes, within reason. Some sites give only to their own pages. */
async function get(url, job, options = {}) {
  for (let tried = 1; ; tried++) {
    job.ended.signal.throwIfAborted();
    let status = 0;
    try {
      const late = new AbortController();
      const waits = setTimeout(() => late.abort(), SILENT);
      const r = await fetch(url, { credentials: "include", ...options, signal: AbortSignal.any([job.ended.signal, late.signal]) }).finally(() => clearTimeout(waits));
      if (r.ok) return r;
      status = r.status;
    } catch (err) {
      if (job.ended.signal.aborted) throw err;
      if (!navigator.onLine) {
        await online(job);
        tried--;
        continue;
      }
    }
    const given = [401, 403].includes(status) || !status;
    if (given && tried === 1 && (await lend(url, job.page))) continue;
    if (tried >= (status >= 400 && status < 500 && status !== 429 && status !== 408 ? 2 : TRIES)) throw new Refused(!status ? WORDS.lost : job.bytes ? WORDS.piece : WORDS.gone);
    await sleep(400 * 2 ** tried);
  }
}

const count = (job, n) => {
  job.bytes += n;
  tell();
};

/** What comes next, or an error when nothing does for too long. */
async function more(from) {
  let waits;
  const silent = new Promise((_, no) => (waits = setTimeout(() => no(new Error("silent")), SILENT)));
  try {
    return await Promise.race([from.read(), silent]);
  } catch (err) {
    from.cancel().catch(() => {});
    throw err;
  } finally {
    clearTimeout(waits);
  }
}

/** One piece, counted as it comes; one that breaks off half way is fetched again. */
async function whole(url, job) {
  for (let tried = 1; ; tried++) {
    const r = await get(url, job);
    const parts = [];
    let size = 0;
    try {
      for (const from = r.body.getReader(); ; ) {
        const { done, value } = await more(from);
        if (done) break;
        parts.push(value);
        size += value.length;
        count(job, value.length);
      }
      if (size < lengthOf(r)) throw new Error("cut short");
      const out = new Uint8Array(size);
      let at = 0;
      for (const p of parts) (out.set(p, at), (at += p.length));
      return out;
    } catch (err) {
      count(job, -size);
      if (job.ended.signal.aborted) throw err;
      if (!navigator.onLine) {
        await online(job);
        tried = 0;
      }
      if (tried >= TRIES) throw new Refused(WORDS.lost);
      await sleep(400 * 2 ** tried);
    }
  }
}

/** The pieces of a list, the next few of them always on their way. */
function ahead(urls, job) {
  const at = new Map(urls.map((url, i) => [url, i]));
  const coming = new Map();
  const fetchOne = (i) => {
    if (i >= urls.length || coming.has(i)) return;
    const one = whole(urls[i], job);
    one.catch(() => {}); // it is told when its turn comes
    coming.set(i, one);
  };
  return {
    has: (url) => at.has(url),
    async take(url) {
      const i = at.get(url);
      for (let n = 0; n <= AHEAD; n++) fetchOne(i + n);
      for (const n of coming.keys()) if (n < i - 1) coming.delete(n);
      return coming.get(i);
    },
  };
}

// ─── On disk ─────────────────────────────────────────────────────────

const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("videos", { create: true });
const clean = async (id) => (await folder()).removeEntry(id).catch(() => {});
/** What an earlier run left behind. */
let swept = null;
const sweep = async () => {
  const dir = await folder();
  for await (const name of dir.keys()) if (!jobs.has(name)) await dir.removeEntry(name).catch(() => {});
};

// ─── One video ───────────────────────────────────────────────────────

const straight = (url, job) => {
  const source = new UrlSource(url, {
    requestInit: { credentials: "include" },
    parallelism: 4,
    getRetryDelay: (tries) => (!navigator.onLine ? 1 : tries >= TRIES ? null : 0.4 * 2 ** tries),
    handleUnhandledError: () => {},
    fetchFn: async (to, init) => {
      // Tried first: what says there is no internet may be wrong, and a site may be on this computer.
      const r = await fetch(to, init).catch(async (err) => {
        await online(job);
        throw err;
      });
      if (r.ok || r.status < 400) return r;
      let next = [401, 403].includes(r.status) && (await lend(url, job.page)) ? await fetch(to, init) : r;
      // The same file lies elsewhere as well: a place that refuses is passed over.
      for (const other of job.others?.[url] || []) {
        if (next.ok) break;
        next = await fetch(other, init).catch(() => next);
        if ([401, 403].includes(next.status) && (await lend(other, job.page))) next = await fetch(other, init).catch(() => next);
      }
      return next;
    },
  });
  source.on("read", ({ start, end }) => count(job, end - start));
  return source;
};

/** A stream as something that can be read like a file. */
async function openStream(job) {
  // Some sites have the list in their page, not at an address.
  const r = job.text ? null : await get(job.url, job);
  const said = r ? readStream(await r.text(), r.url || job.url) : readStream(job.text, job.page);
  if (!said) throw new Refused(WORDS.odd);
  if (said.locked) throw new Refused(WORDS.locked);
  if (said.dash && said.live) throw new Refused("This is live, in a way that cannot be saved yet");
  const way = said.ways.find((w) => w.height === job.height) || said.ways.find((w) => w.height && w.height < job.height) || said.ways[0];
  if (!way) throw new Refused(WORDS.odd);
  // The lists of the one quality are read now: they say what comes, and whether it ends.
  const files = { ...said.files };
  const rows = [];
  const growing = new Set();
  job.live = said.live;
  job.seconds = said.seconds;
  job.others = said.others;
  for (const url of new Set([way.url, way.sound].filter(Boolean))) {
    if (!files[url]) {
      const got = await get(url, job);
      const text = await got.text();
      const its = readStream(text, got.url || url);
      if (!its) throw new Refused(WORDS.odd);
      if (its.locked) throw new Refused(WORDS.locked);
      job.live ||= its.live;
      job.seconds ||= its.seconds;
      if (its.live) {
        growing.add(url); // it is read again and again
        continue;
      }
      // What it names, it names from where it really lies.
      files[url] = text.replace(/URI="([^"]+)"/g, (all, to) => `URI="${URL.parse(to, got.url || url)?.href || to}"`).split(/\r?\n/).map((l) => (l.trim() && !l.startsWith("#") ? URL.parse(l.trim(), got.url || url)?.href || l : l)).join("\n");
    }
    const urls = piecesIn(files[url], url);
    if (urls.length > 1) rows.push(ahead(urls, job));
  }
  const root = `${MADE}${job.id}.m3u8`;
  files[root] = listFor(way, job.sound);
  return new CustomPathedSource(root, async ({ path }) => {
    if (files[path]) return new BufferSource(new TextEncoder().encode(files[path]));
    if (growing.has(path)) {
      // Stopped by the person: then what is there by now is all of it, and nobody waits for more.
      const text = await (await get(path, job, { cache: "no-store" })).text();
      return new BufferSource(new TextEncoder().encode(job.enough.signal.aborted ? `${text.trimEnd()}\n#EXT-X-ENDLIST\n` : text));
    }
    const row = rows.find((one) => one.has(path));
    return row ? new BufferSource(await row.take(path)) : straight(path, job);
  });
}

/** Its pictures are there, but as a cipher: nobody could watch that file. */
const isShut = async (input) => (await input.getTracks().catch(() => [])).some((t) => /^enc[va]/.test(t.internalCodecId || ""));

/**
 * How a part is cut out. What is at its start is mostly no whole picture but a
 * change to the one before: then the few seconds are drawn anew, as sharp as
 * they were, so that it begins where it was asked to. Every program plays H.264.
 */
const CUT = { video: { codec: "avc", bitrate: QUALITY_VERY_HIGH }, copy: { mode: "preferred", boundaryTolerance: 0.06, shiftTolerance: 0.06 } };
/** One in VP9 or AV1 is drawn anew from end to end: with what H.264 needs to look as good, not with many times of it. */
async function cutOf(track) {
  const codec = track && await track.getCodec().catch(() => "avc");
  if (!track || codec === "avc") return CUT;
  const { averageBitrate } = await track.computePacketStats(150).catch(() => ({}));
  return averageBitrate > 0 ? { ...CUT, video: { ...CUT.video, bitrate: Math.round(Math.max(1.2e6, averageBitrate * 3)) } } : CUT;
}
/** And where this computer cannot do that: as it is, from the whole picture before it. */
const ROUGH = { copy: { mode: "forced", shiftTolerance: Infinity } };
/**
 * Sound in an MP4 is AAC, or WhatsApp, iPhones and many programs refuse the file: in a part, in a sound of its own,
 * and beside a picture in H.264. Beside any other picture they would refuse it just the same: that stays as it is.
 */
async function soundOf(job, see, track) {
  const codec = await track?.getCodec().catch(() => "");
  if (!codec || job.live || job.moment?.as === "gif") return null;
  if (codec === "aac") return job.moment ? { codec } : null;
  if (!job.moment && !job.sound && (await see?.getCodec().catch(() => "")) !== "avc") return null;
  await aacReady();
  return { codec: "aac", bitrate: 192000, numberOfChannels: Math.min(2, await track.getNumberOfChannels()) };
}
/** The picture as it is, only the sound made anew. */
const HEARD = { copy: { mode: "preferred", shiftTolerance: Infinity } };
/** Its place in the file. A player counts a stream from its first piece, whatever number that has. */
async function placeOf({ kind, inPage, moment: { from, to } }, input) {
  const first = inPage || /^fil[em]/.test(kind) ? 0 : await input.getFirstTimestamp();
  // Where only its part was gathered (youtube.js), the library takes the end of the first piece for that of the film.
  const end = kind === "film" ? Infinity : await input.computeDuration().catch(() => Infinity);
  if (first + from >= end - 0.05) throw new Refused(WORDS.past);
  return { start: first + from, end: Math.min(end, first + to) };
}

/** `beside`: its sound, where that is a file of its own. */
async function make(job, source, beside = null) {
  const formats = [HLS, MP4, MPEG_TS, WEBM, ADTS, MP3];
  const inputs = [source, beside].filter(Boolean).map((from) => new Input({ source: from, formats, formatOptions: { hls: { offsetTimestampsByDateTime: false } } }));
  const dispose = () => inputs.forEach((input) => input.dispose());
  job.ended.signal.addEventListener("abort", dispose, { once: true });
  const see = job.sound ? null : await inputs[0].getPrimaryVideoTrack().catch(() => null);
  if (see) job.about = { ...job.about, width: await see.getDisplayWidth(), height: await see.getDisplayHeight() };
  const places = job.moment && await Promise.all(inputs.map((input) => placeOf(job, input)));
  const audio = await soundOf(job, see, await inputs.at(-1).getPrimaryAudioTrack().catch(() => null));
  const without = job.sound ? { video: { discard: true } } : job.moment?.as === "gif" ? { audio: { discard: true } } : {};
  const build = async (format, how = ROUGH) => {
    const file = await (await folder()).getFileHandle(job.id, { create: true });
    const output = new Output({ format, target: new StreamTarget(await file.createWritable(), { chunked: true, chunkSize: 4 * 1024 * 1024 }) });
    const conversions = [];
    for (const [i, input] of inputs.entries()) conversions.push(await Conversion.init({ input, output, tracks: "primary", composable: true, showWarnings: false, ...how, ...(audio && how !== ROUGH && { audio }), ...without, ...(places && { trim: places[i] }) }));
    if (job.title) output.setMetadataTags({ title: job.title });
    return { file, output, conversions };
  };
  let made = await build(new Mp4OutputFormat({ fastStart: false }), places ? await cutOf(see) : audio ? HEARD : ROUGH);
  const lost = () => made.conversions.some((c) => c.discardedTracks.some((t) => t.reason !== "discarded_by_user"));
  const none = () => !made.conversions.some((c) => c.utilizedTracks.length);
  if ((places || audio) && (lost() || none())) {
    await made.output.cancel().catch(() => {});
    made = await build(new Mp4OutputFormat({ fastStart: false }));
  }
  if (lost() || none()) {
    // Something in it has no place in an MP4: then in the box that takes all.
    await made.output.cancel().catch(() => {});
    made = await build(new MkvOutputFormat());
    if (none()) {
      await made.output.cancel().catch(() => {});
      throw new Refused((await isShut(inputs[0])) ? WORDS.locked : job.sound ? WORDS.mute : WORDS.odd);
    }
    job.name = job.name.replace(/\.\w+$/, ".mkv");
  }
  const { file, output, conversions } = made;
  conversions[0].onProgress = (part) => {
    if (!job.isHeld) job.part = job.live ? 0 : job.moment?.as === "gif" ? part / 2 : part;
    tell();
  };
  await output.start();
  // Nobody knows how long a live one gets: then it says how long it has been running.
  const began = Date.now();
  const clock = job.live && setInterval(() => {
    job.seconds = Math.round((Date.now() - began) / 1000);
    tell();
  }, 1000);
  await Promise.all(conversions.map((c) => c.execute({ pauseSignal: job.enough.signal }))).finally(() => clearInterval(clock));
  job.ended.signal.throwIfAborted();
  await output.finalize();
  dispose();
  return file.getFile();
}

/** One that is a file already, from a site that gives it only to its own pages. Broken off, it goes on where it was. */
async function carry(job) {
  const file = await (await folder()).getFileHandle(job.id, { create: true });
  const to = await file.createWritable();
  let all = 0;
  for (let tried = 1; ; tried++) {
    const r = await get(job.url, job, job.bytes ? { headers: { range: `bytes=${job.bytes}-` } } : {});
    if (/^(?:text\/|application\/(?:json|xml))/.test(r.headers.get("content-type") || "")) {
      await to.abort().catch(() => {});
      throw new Refused(WORDS.page404);
    }
    if (r.status !== 206) job.bytes = 0; // from the beginning, whatever was asked
    if (!all) await roomFor((all = lengthOf(r)));
    try {
      for (const from = r.body.getReader(); ; ) {
        const { done, value } = await more(from);
        if (done) break;
        await to.write({ type: "write", position: job.bytes, data: value });
        count(job, value.length);
        job.part = all ? job.bytes / all : 0;
        tried = 1;
      }
      if (job.bytes < all) throw new Error("cut short");
      await to.truncate(job.bytes);
      await to.close();
      return file.getFile();
    } catch (err) {
      if (job.ended.signal.aborted || tried >= TRIES) {
        await to.abort().catch(() => {}); // or what there is of it could not be taken off the disk
        throw job.ended.signal.aborted ? err : new Refused(WORDS.lost);
      }
      if (isFull(err)) {
        await to.abort().catch(() => {});
        throw err;
      }
      await online(job);
      await sleep(400 * 2 ** tried);
    }
  }
}

/** One that is only in its page: from there in parts, into `name`. */
async function carryOut(job, name, url = job.url) {
  const at = job.inPage;
  const got = await send({ type: "video-page-open", at, url });
  if (!got?.success) throw new Refused(WORDS.page);
  let to = null;
  try {
    const file = await (await folder()).getFileHandle(name, { create: true });
    to = await file.createWritable();
    const had = job.bytes;
    for (let from = 0; from < got.bytes; from += PART) {
      job.ended.signal.throwIfAborted();
      const said = await send({ type: "video-page-part", at, url: got.url, from, to: from + PART });
      if (!said?.data) throw new Refused(WORDS.page);
      const raw = atob(said.data);
      await to.write(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
      count(job, raw.length);
      if (!job.isHeld) job.part = (job.bytes - had) / got.bytes;
    }
    await to.close();
    return file.getFile();
  } catch (err) {
    await to?.abort().catch(() => {});
    throw err;
  } finally {
    send({ type: "video-page-shut", at, url: got.url });
  }
}

// ─── A picture of one ────────────────────────────────────────────────

/** A little into it: the very first is often black. */
async function pictureIn(source, wide = 224, seconds = 0) {
  const input = new Input({ source, formats: [HLS, MP4, MPEG_TS, WEBM], formatOptions: { hls: { offsetTimestampsByDateTime: false } } });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return "";
    const sink = new CanvasSink(track, { width: wide });
    const from = await track.getFirstTimestamp();
    const small = new OffscreenCanvas(1, 1);
    let got = null;
    // One that is all black or all one colour says nothing: then a later one.
    for (const at of [seconds ? Math.min(seconds * 0.1, 5) : 1.5, seconds * 0.3, seconds * 0.6, 0]) {
      const next = await sink.getCanvas(from + at).catch(() => null);
      if (!next) continue;
      got = next;
      Object.assign(small, { width: got.canvas.width, height: got.canvas.height });
      const g = small.getContext("2d", { willReadFrequently: true });
      g.drawImage(got.canvas, 0, 0);
      const some = g.getImageData(0, 0, small.width, small.height).data;
      let [least, most] = [765, 0];
      for (let i = 0; i < some.length; i += 1204) {
        const light = some[i] + some[i + 1] + some[i + 2];
        [least, most] = [Math.min(least, light), Math.max(most, light)];
      }
      if (most - least > 120) break;
    }
    if (!got) return "";
    const bytes = new Uint8Array(await (await small.convertToBlob({ type: "image/webp", quality: 0.72 })).arrayBuffer());
    let raw = "";
    for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return `data:image/webp;base64,${btoa(raw)}`;
  } finally {
    input.dispose();
  }
}
let looking = Promise.resolve(); // one after another, beside what is being fetched
function pictureOf(asked, wide) {
  const job = { ...asked, id: `look-${asked.id}`, bytes: 0, ended: new AbortController(), enough: new AbortController() };
  return (looking = looking.then(async () => {
    const late = setTimeout(() => job.ended.abort(), 12000);
    const never = new Promise((_, fail) => job.ended.signal.addEventListener("abort", () => fail(new Error("late"))));
    const work = (async () => pictureIn(job.kind === "file" ? straight(job.url, job) : await openStream(job), wide, job.about?.seconds))();
    work.catch(() => {});
    return Promise.race([work, never]).catch(() => "").finally(() => (clearTimeout(late), job.ended.abort()));
  }));
}

/** A part of it, as what it is wanted as. */
async function momentOf(job) {
  const film = await wholeOf(job);
  if (job.moment.as !== "gif") return film;
  job.thumb = await pictureIn(new BlobSource(film)).catch(() => "");
  job.isHeld = true;
  const gif = await gifOf(film, {
    length: job.moment.to - job.moment.from,
    stopped: () => job.ended.signal.aborted,
    onStep: (part) => {
      job.part = 0.5 + part / 2;
      tell();
    },
  });
  job.ended.signal.throwIfAborted();
  job.about = { ...job.about, width: gif.width, height: gif.height };
  return gif.blob;
}
const fetched = (job) => (job.moment ? momentOf(job) : wholeOf(job));

/** What there is of it on disk at the end. */
async function wholeOf(job) {
  if (job.kind === "film") {
    // Its page gathers it (youtube.js); how far that is, is how far all of it is.
    const { url, soundUrl } = await gather(job, send, tell).catch((err) => { throw new Refused(err.message); });
    if (!url) throw new Refused(WORDS.odd);
    Object.assign(job, { url, soundUrl, bytes: 0, part: 0.99, isHeld: true });
  }
  if (job.soundUrl) {
    const hear = new BlobSource(await carryOut(job, `${job.id}.sound`, job.soundUrl));
    return job.sound ? make(job, hear) : make(job, new BlobSource(await carryOut(job, `${job.id}.whole`)), hear);
  }
  if (job.inPage) return job.sound || job.moment ? make(job, new BlobSource(await carryOut(job, `${job.id}.whole`))) : carryOut(job, job.id);
  if (job.kind !== "file") return make(job, await openStream(job));
  return job.sound || job.moment ? make(job, straight(job.url, job)) : carry(job); // whose sound is wanted alone is opened, too
}

/** What came is looked at before it is called a video: its own first bytes say what kind of file it is. */
async function checked(file, job) {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const words = new TextDecoder("latin1").decode(head);
  if (/^\s*(?:<!doctype|<html|<\?xml|\{"|#EXTM3U)/i.test(words)) throw new Refused(WORDS.page404);
  if (job.kind !== "file" || job.sound || job.inPage || job.moment) return;
  const is = head[0] === 0x1a && head[1] === 0x45 ? (/webm/.test(words) ? "webm" : "mkv") : words.slice(4, 8) === "ftyp" ? (words.slice(8, 10) === "qt" ? "mov" : "mp4") : "";
  if (is && !job.name.endsWith(`.${is}`)) job.name = job.name.replace(/\.\w+$/, `.${is}`);
  const input = new Input({ source: new BlobSource(file), formats: [MP4, WEBM] });
  const shut = is && (await isShut(input));
  input.dispose();
  if (shut) throw new Refused(WORDS.locked);
}

async function run(job) {
  try {
    await (swept ||= sweep().catch(() => {}));
    await roomFor(job.about?.bytes);
    job.state = "running";
    tell(true);
    const file = await fetched(job);
    if (!file.size) throw new Refused(WORDS.odd);
    await checked(file, job);
    Object.assign(job, { state: "saving", part: 1, bytes: file.size });
    tell(true);
    if (!job.thumb && !job.sound) job.thumb = await pictureIn(new BlobSource(file), 224, job.about?.seconds).catch(() => "");
    const url = URL.createObjectURL(new File([file], job.name, { type: job.sound ? "audio/mp4" : { gif: "image/gif", mkv: "video/x-matroska", webm: "video/webm", mov: "video/quicktime" }[job.name.split(".").pop()] || "video/mp4" }));
    const said = await send({ type: "video-made", url, name: job.name, job: shown(job) });
    URL.revokeObjectURL(url);
    if (!said?.success) throw new Refused("Chrome could not save the file");
    job.state = "done";
    setTimeout(() => jobs.get(job.id)?.state === "done" && (jobs.delete(job.id), tell(true)), STAYS);
  } catch (err) {
    if (job.ended.signal.aborted) jobs.delete(job.id);
    else {
      job.state = "failed";
      job.error = err instanceof Refused ? err.message : isFull(err) ? WORDS.room : /fetch|network/i.test(err?.message) ? WORDS.lost : WORDS.odd;
      job.detail = String(err?.stack || err).slice(0, 600);
      job.ended.abort();
    }
  }
  send({ type: "video-ended", id: job.id });
  await clean(job.id);
  if (job.inPage) for (const end of ["whole", "sound"]) await clean(`${job.id}.${end}`);
  tell(true);
  next();
}

const running = () => [...jobs.values()].filter((j) => j.state === "running" || j.state === "saving").length;
/** As many as one likes, a few at a time. */
function next() {
  for (const job of jobs.values()) if (job.state === "waiting" && running() < AT_ONCE) {
    job.state = "running";
    run(job);
  }
}

export async function handleVideo({ does, job, id, ...said }) {
  if (does === "heard") return void heard({ id, ...said });
  if (does === "picture") return { success: true, picture: await pictureOf(job, said.wide) };
  const one = jobs.get(id);
  if (does === "start") {
    jobs.set(job.id, { ...job, state: "waiting", part: 0, bytes: 0, seconds: 0, live: false, error: "", ended: new AbortController(), enough: new AbortController() });
    next();
  } else if (does === "stop" && one) {
    if (one.live && one.state === "running" && one.bytes) one.enough.abort();
    else if (one.state === "waiting") {
      jobs.delete(id);
      send({ type: "video-ended", id });
    }
    else if (one.state === "running") one.ended.abort();
  } else if (does === "again" && one?.state === "failed") {
    // The same once more, as it was asked for.
    const { ended, enough, state, error, detail, offline, isHeld, soundUrl, ...asked } = one;
    jobs.delete(id);
    return handleVideo({ does: "start", job: { ...asked, ...(asked.kind !== "film" && soundUrl && { soundUrl }) } });
  } else if (does === "drop" && one && ["done", "failed"].includes(one.state)) jobs.delete(id);
  if (does !== "list") tell(true);
  return { success: true, jobs: list() };
}
