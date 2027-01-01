/**
 * Recordings as MP4 files.
 *
 * Chrome writes a recording as a chain of fragments, each a fraction of a
 * second long and starting with a whole picture. That is what makes it safe
 * to write while recording, but such a file does not know how long it is and
 * some players cannot jump in it. finishMp4() turns the chain into an
 * ordinary MP4, with one table of contents at the front, and can leave out
 * what is before `from` and after `to`, keep only some `parts` of it, or only
 * its pictures or its sound. Neither is ever encoded again: they are slices of
 * the same file, so nothing is lost and nothing large is held in memory.
 */

const text = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
const big = (view, at) => view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);

/** The boxes lying in a view between two places: { type, at, head, size }. */
function* boxes(view, from = 0, to = view.byteLength) {
  for (let at = from; at + 8 <= to; ) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= to) {
      size = big(view, at + 8);
      head = 16;
    }
    if (size < head) return;
    yield { type: text(view, at + 4), at, head, size };
    at += size;
  }
}
const inside = (view, box) => boxes(view, box.at + box.head, box.at + box.size);
function find(view, box, ...path) {
  for (const type of path) {
    box = [...inside(view, box)].find((b) => b.type === type);
    if (!box) return null;
  }
  return box;
}
const bytesOf = (view, box) => new Uint8Array(view.buffer.slice(view.byteOffset + box.at, view.byteOffset + box.at + box.size));

function readTrack(view, trak) {
  const tkhd = find(view, trak, "tkhd");
  const mdia = find(view, trak, "mdia");
  const mdhd = find(view, mdia, "mdhd");
  const minf = find(view, mdia, "minf");
  const v1 = view.getUint8(tkhd.at + 8) === 1;
  return {
    id: view.getUint32(tkhd.at + 8 + (v1 ? 20 : 12)),
    kind: text(view, find(view, mdia, "hdlr").at + 16),
    timescale: view.getUint32(mdhd.at + 8 + (view.getUint8(mdhd.at + 8) === 1 ? 20 : 12)),
    tkhd: bytesOf(view, tkhd),
    hdlr: bytesOf(view, find(view, mdia, "hdlr")),
    // What says how to read the samples; the tables themselves are new.
    media: [...inside(view, minf)].filter((b) => b.type !== "stbl").map((b) => bytesOf(view, b)),
    stsd: bytesOf(view, find(view, minf, "stbl", "stsd")),
    defaults: { duration: 0, size: 0, flags: 0 },
    samples: [],
  };
}

/** The samples of a finished file, from its tables: what writeMp4 made, read back. */
function readTables(view, trak, track, movieScale) {
  const stbl = find(view, trak, "mdia", "minf", "stbl");
  const numbers = (type) => {
    const b = find(view, stbl, type);
    return b && { at: b.at + 12, n: (i) => view.getUint32(b.at + 12 + i * 4) };
  };
  const [stts, stsc, stsz, stss, co64, stco] = ["stts", "stsc", "stsz", "stss", "co64", "stco"].map(numbers);
  const count = stsz.n(1);
  const samples = Array.from({ length: count }, (_, i) => ({ time: 0, duration: 0, size: stsz.n(0) || stsz.n(2 + i), offset: 0, key: !stss }));
  for (let i = 0; stss && i < stss.n(0); i++) samples[stss.n(1 + i) - 1].key = true;
  // Where the film begins is said apart: a wait before it, or a bit to skip.
  let time = 0;
  const elst = find(view, trak, "edts", "elst");
  for (let i = 0; elst && i < view.getUint32(elst.at + 12); i++) {
    const at = elst.at + 16 + i * 12;
    const from = view.getInt32(at + 4);
    time += from === -1 ? Math.round((view.getUint32(at) / movieScale) * track.timescale) : -from;
  }
  for (let i = 0, s = 0; i < stts.n(0); i++) {
    for (let k = 0; k < stts.n(1 + i * 2) && s < count; k++, s++) {
      samples[s].time = time;
      time += samples[s].duration = stts.n(2 + i * 2);
    }
  }
  const chunks = (co64 || stco).n(0);
  for (let c = 0, s = 0, run = 0; c < chunks; c++) {
    while (run + 1 < stsc.n(0) && stsc.n(1 + (run + 1) * 3) <= c + 1) run++;
    let offset = co64 ? big(view, co64.at + 4 + c * 8) : stco.n(1 + c);
    for (let k = 0; k < stsc.n(2 + run * 3) && s < count; k++, s++) {
      samples[s].offset = offset;
      offset += samples[s].size;
    }
  }
  track.samples = samples;
}

/** The samples of one fragment, added to their tracks. `base` is where it starts in the file. */
function readFragment(view, moof, base, tracks) {
  for (const traf of inside(view, moof)) {
    if (traf.type !== "traf") continue;
    const tfhd = find(view, traf, "tfhd");
    const track = tracks.find((t) => t.id === view.getUint32(tfhd.at + 12));
    if (!track) continue;
    const flags = view.getUint32(tfhd.at + 8) & 0xffffff;
    let at = tfhd.at + 16;
    const take = (flag, bytes = 4) => {
      if (!(flags & flag)) return null;
      at += bytes;
      return bytes === 8 ? big(view, at - 8) : view.getUint32(at - 4);
    };
    const from = take(0x1, 8) ?? base;
    take(0x2);
    const usual = { duration: take(0x8) ?? track.defaults.duration, size: take(0x10) ?? track.defaults.size, flags: take(0x20) ?? track.defaults.flags };
    const tfdt = find(view, traf, "tfdt");
    let time = !tfdt ? 0 : view.getUint8(tfdt.at + 8) === 1 ? big(view, tfdt.at + 12) : view.getUint32(tfdt.at + 12);
    let offset = from;
    for (const trun of inside(view, traf)) {
      if (trun.type !== "trun") continue;
      const has = view.getUint32(trun.at + 8) & 0xffffff;
      const count = view.getUint32(trun.at + 12);
      let p = trun.at + 16;
      const next = () => view.getUint32((p += 4) - 4);
      if (has & 0x1) offset = from + (next() | 0);
      const first = has & 0x4 ? next() : null;
      for (let i = 0; i < count; i++) {
        const duration = has & 0x100 ? next() : usual.duration;
        const size = has & 0x200 ? next() : usual.size;
        const own = has & 0x400 ? next() : i === 0 && first !== null ? first : usual.flags;
        if (has & 0x800) next(); // shown out of order: Chrome does not record like that
        track.samples.push({ time, duration, size, offset, key: !(own & 0x10000) });
        time += duration;
        offset += size;
      }
    }
  }
}

/**
 * Read a recording: { mvhd, tracks, duration }, or null when it is something
 * else. It may be made of fragments, as Chrome writes them, or be a finished
 * file. A last fragment that was cut short, as after a crash, is left out.
 */
export async function readMp4(blob) {
  const out = { mvhd: null, tracks: [], duration: 0 };
  let pending = null; // the fragment whose pictures have yet to follow
  let ahead = { at: 0, data: new ArrayBuffer(0) };
  const read = async (at, size) => {
    if (at < ahead.at || at + size > ahead.at + ahead.data.byteLength) ahead = { at, data: await blob.slice(at, at + Math.max(size, 16384)).arrayBuffer() };
    return new DataView(ahead.data, at - ahead.at, Math.min(size, ahead.data.byteLength - (at - ahead.at)));
  };
  for (let at = 0; at + 8 <= blob.size; ) {
    let view = await read(at, Math.min(16, blob.size - at));
    let [box] = boxes(view);
    if (!box || at + box.size > blob.size) break;
    if (["moov", "moof"].includes(box.type)) {
      view = await read(at, box.size);
      [box] = boxes(view);
    }
    if (box.type === "moov") {
      out.mvhd = bytesOf(view, find(view, box, "mvhd"));
      out.tracks = [...inside(view, box)].filter((b) => b.type === "trak").map((b) => readTrack(view, b));
      const mvex = find(view, box, "mvex");
      if (!mvex) {
        const scale = new DataView(out.mvhd.buffer).getUint32(out.mvhd[8] === 1 ? 28 : 20);
        const traks = [...inside(view, box)].filter((b) => b.type === "trak");
        out.tracks.forEach((track, i) => readTables(view, traks[i], track, scale));
      }
      for (const trex of mvex ? inside(view, mvex) : []) {
        const track = trex.type === "trex" && out.tracks.find((t) => t.id === view.getUint32(trex.at + 12));
        if (track) track.defaults = { duration: view.getUint32(trex.at + 20), size: view.getUint32(trex.at + 24), flags: view.getUint32(trex.at + 28) };
      }
    }
    if (box.type === "moof") pending = { view, box, at };
    if (box.type === "mdat" && pending) {
      readFragment(pending.view, pending.box, pending.at, out.tracks);
      pending = null;
    }
    at += box.size;
  }
  out.tracks = out.tracks.filter((t) => t.samples.length);
  if (!out.mvhd || !out.tracks.length) return null;
  for (const track of out.tracks) {
    // Fragments say when they start: what lies between two is the length of the last sample.
    track.samples.forEach((s, i, all) => {
      if (all[i + 1]) s.duration = Math.max(0, all[i + 1].time - s.time);
    });
    const last = track.samples.at(-1);
    out.duration = Math.max(out.duration, (last.time + last.duration) / track.timescale);
  }
  return out;
}

// ─── Writing ─────────────────────────────────────────────────────────

/** A list as 32-bit numbers. An hour of film has 100,000: too many to pass one by one. */
const list32 = (values) => {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((v, i) => view.setUint32(i * 4, v));
  return new Uint8Array(view.buffer);
};
const u32 = (...values) => list32(values);
const u64 = (v) => u32(Math.floor(v / 2 ** 32), v >>> 0);
function box(type, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 8);
  const out = new Uint8Array(size);
  out.set(u32(size));
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  let at = 8;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
/** A list of numbers as a table: how many, then each. */
const table = (type, rows, width = 1) => box(type, u32(0, rows.length / width), list32(rows));

/** A header box with its duration set. `at` is where that stands in versions 0 and 1. */
function withDuration(bytes, duration, [v0, v1]) {
  const out = bytes.slice();
  const view = new DataView(out.buffer);
  if (out[8] === 1) out.set(u64(duration), v1);
  else view.setUint32(v0, duration);
  return out;
}

/**
 * The samples of a track that are needed to show `from` to `to`.
 *
 * A page that stands still gives one picture a second or fewer, so the one
 * on screen at `from` began before it. Players leave out what begins before
 * the film does, and would show the next picture instead, or black: that one
 * begins at `from`. `whole` leaves the last sample its full length.
 */
function cut(track, from, to, whole = false) {
  const a = Math.round(from * track.timescale);
  const b = to * track.timescale;
  let first = 0;
  let shown = 0;
  track.samples.forEach((s, i) => {
    if (s.time > a) return;
    shown = i;
    if (s.key) first = i;
  });
  const all = track.samples.slice(first);
  const on = all[shown - first];
  if (track.kind === "vide" && on.time < a) {
    const until = on.time + on.duration;
    all[shown - first] = { ...on, time: a, duration: Math.max(1, until - a) };
    const before = all[shown - first - 1];
    if (before) all[shown - first - 1] = { ...before, duration: a - before.time };
  }
  const samples = all.filter((s) => s.time < b);
  const last = samples.at(-1);
  if (!last) return null;
  if (whole) return { ...track, samples };
  const start = samples[0].time;
  const end = Math.min(b, last.time + last.duration);
  return { ...track, start, end, samples: [...samples.slice(0, -1), { ...last, duration: Math.max(1, Math.round(end - last.time)) }] };
}

/**
 * Several parts of a track, one after another, on the clock of the first.
 *
 * A part begins with a whole picture, which may be older than what it shows
 * first. Those in between have to be read but not seen: each gets the
 * shortest moment there is, all of them together about a thousandth of a
 * second. An edit list would say it more politely, but not every player
 * follows one with more than one entry.
 *
 * Sound comes in bits of about 20 ms that stay whole: a part takes the bits
 * that lie nearest to its place, so it never runs away from the picture.
 */
function join(track, parts) {
  const samples = [];
  let at = parts[0][0];
  parts.forEach(([a, b], part) => {
    const shift = Math.round((at - a) * track.timescale);
    const began = Math.round(at * track.timescale);
    for (const s of cut(track, a, b, track.kind === "soun")?.samples || []) {
      let time = s.time + shift;
      const last = samples.at(-1);
      if (part && track.kind === "vide") time = Math.max(time, began, last ? last.time + 1 : 0);
      else if (part && last) {
        const end = last.time + last.duration;
        if (time < end - s.duration / 2) continue;
        if (time < end + s.duration) time = end;
      }
      samples.push({ ...s, time, part });
    }
    at += b - a;
  });
  if (!samples.length) return null;
  samples.forEach((s, i) => {
    if (samples[i + 1]) s.duration = Math.max(1, samples[i + 1].time - s.time);
  });
  const last = samples.at(-1);
  return { ...track, samples, start: samples[0].time, end: last.time + last.duration };
}

/**
 * An ordinary MP4 of a recording, of what lies between `from` and `to`
 * (seconds), or of several `parts` [[from, to], …] in their order.
 * `without` leaves a track out: "soun" or "vide".
 * Gives { blob, duration }.
 */
export function writeMp4(recording, source, { from = 0, to = Infinity, parts = [[from, to]], without = "" } = {}) {
  parts = parts.map(([a, b]) => [Math.max(0, a), Math.min(recording.duration, b)]).filter(([a, b]) => b > a);
  if (!parts.length) throw new Error("Nothing left of the recording");
  from = parts[0][0];
  to = from + parts.reduce((sum, [a, b]) => sum + b - a, 0);
  const tracks = recording.tracks
    .filter((t) => t.kind !== without)
    .map((t) => (parts.length > 1 ? join(t, parts) : cut(t, ...parts[0])))
    .filter(Boolean);
  if (!tracks.length) throw new Error("Nothing left of the recording");

  // Neighbouring samples of a track are one chunk; chunks follow in the
  // order they were recorded, so picture and sound stay close together.
  const chunks = [];
  tracks.forEach((track, t) => {
    let chunk = null;
    for (const s of track.samples) {
      const part = s.part || 0;
      const time = s.time / track.timescale;
      if (!chunk || part !== chunk.part || s.offset !== chunk.offset + chunk.size || (recording.isMixed && time > chunk.time + 0.5)) chunks.push((chunk = { t, part, time, offset: s.offset, size: 0, count: 0 }));
      chunk.size += s.size;
      chunk.count++;
    }
  });
  // Sound that came from another file (aac.js) lies all behind the picture there: then the clock says what goes where.
  chunks.sort((a, b) => a.part - b.part || (recording.isMixed ? a.time - b.time : a.offset - b.offset));

  const mvhd = new DataView(recording.mvhd.buffer);
  const movieScale = mvhd.getUint32(recording.mvhd[8] === 1 ? 28 : 20);
  const seconds = (n) => Math.max(1, Math.round(n * movieScale));

  const moovWith = (start) => {
    let at = start;
    for (const c of chunks) {
      c.to = at;
      at += c.size;
    }
    const traks = tracks.map((track, t) => {
      const { samples, timescale } = track;
      const own = chunks.filter((c) => c.t === t);
      const stts = [];
      for (const { duration } of samples) {
        if (stts.at(-1) === duration) stts[stts.length - 2]++;
        else stts.push(1, duration);
      }
      const stsc = [];
      own.forEach((c, i) => {
        if (stsc.at(-2) !== c.count) stsc.push(i + 1, c.count, 1);
      });
      const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
      const length = track.end - track.start;
      const wait = Math.max(0, track.start / timescale - from); // it starts later than the picture
      const skip = Math.max(0, Math.round(from * timescale - track.start)); // or before it
      const edits = [];
      if (wait > 0.001) edits.push(seconds(wait), 0xffffffff, 0x10000);
      edits.push(seconds((length - skip) / timescale), skip, 0x10000);
      return box(
        "trak",
        withDuration(track.tkhd, seconds(to - from), [28, 36]),
        box("edts", box("elst", u32(0, edits.length / 3), u32(...edits))),
        box(
          "mdia",
          box("mdhd", u32(0, 0, 0, timescale, Math.round(length), 0x55c40000)),
          track.hdlr,
          box(
            "minf",
            ...track.media,
            box(
              "stbl",
              track.stsd,
              table("stts", stts, 2),
              ...(keys.length < samples.length ? [table("stss", keys)] : []),
              table("stsc", stsc, 3),
              box("stsz", u32(0, 0, samples.length), list32(samples.map((s) => s.size))),
              box("co64", u32(0, own.length), list32(own.flatMap((c) => [Math.floor(c.to / 2 ** 32), c.to >>> 0]))),
            ),
          ),
        ),
      );
    });
    return box("moov", withDuration(recording.mvhd, seconds(to - from), [24, 32]), ...traks);
  };

  const total = chunks.reduce((n, c) => n + c.size, 0);
  const ftyp = box("ftyp", new TextEncoder().encode("isom"), u32(512), new TextEncoder().encode("isomiso2avc1mp41"));
  // Its size does not depend on the places in it: once to measure, once for real.
  const start = ftyp.length + moovWith(0).length + 16;
  const mdat = new Uint8Array([...u32(1), ...new TextEncoder().encode("mdat"), ...u64(total + 16)]);
  // Slices that follow each other in the source are one slice.
  const slices = [];
  for (const c of chunks) {
    const last = slices.at(-1);
    if (last && last[1] === c.offset) last[1] += c.size;
    else slices.push([c.offset, c.offset + c.size]);
  }
  return {
    blob: new Blob([ftyp, moovWith(start), mdat, ...slices.map(([a, b]) => source.slice(a, b))], { type: "video/mp4" }),
    duration: to - from,
  };
}

/**
 * Both in one: the finished file of a recording, or null when it is not one
 * we can read. `length` is how long it ran by the clock: Chrome sends no new
 * picture while a page stands still, so the last one is held until then.
 */
export async function finishMp4(blob, { length = 0, ...range } = {}) {
  const recording = await readMp4(blob);
  if (!recording) return null;
  recording.duration = Math.max(recording.duration, length);
  for (const { kind, samples, timescale } of recording.tracks) {
    const last = samples.at(-1);
    if (kind === "vide") last.duration = Math.max(last.duration, Math.round(recording.duration * timescale - last.time));
  }
  return writeMp4(recording, blob, range);
}
