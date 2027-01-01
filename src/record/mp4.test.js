import { test } from "node:test";
import assert from "node:assert/strict";
import { finishMp4, readMp4, writeMp4 } from "./mp4.js";
import { bitRate, clock, recordingSize, shortClock } from "./video.js";

// ─── A recording as Chrome writes one, made by hand ──────────────────

const u32 = (...v) => {
  const out = Buffer.alloc(v.length * 4);
  v.forEach((n, i) => out.writeUInt32BE(n >>> 0, i * 4));
  return out;
};
const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]);
};
const SCALE = { vide: 30000, soun: 48000 };

function trak(id, kind) {
  return box(
    "trak",
    box("tkhd", u32(3, 0, 0, id, 0, 0), Buffer.alloc(60)),
    box("mdia", box("mdhd", u32(0, 0, 0, SCALE[kind], 0, 0)), box("hdlr", u32(0, 0), Buffer.from(kind), Buffer.alloc(13)), box("minf", box("vmhd", u32(0)), box("dinf"), box("stbl", box("stsd", u32(0, 1), Buffer.from("facts")), box("stts", u32(0, 0))))),
  );
}

/** Half a second per fragment: 15 pictures of 40 bytes, 25 bits of sound of 10. Every byte says which second it is from. */
export function recording(fragments, more = 0) {
  const parts = [box("ftyp", Buffer.from("isom")), box("moov", box("mvhd", u32(0, 0, 0, 1000, 0), Buffer.alloc(80)), trak(1, "vide"), trak(2, "soun"), box("mvex", box("trex", u32(0, 1, 1, 0, 0, 0)), box("trex", u32(0, 2, 1, 0, 0, 0))))];
  for (let f = 0; f < fragments; f++) {
    const run = (id, kind, count, size, offset) =>
      box(
        "traf",
        box("tfhd", u32(0x20020, id, id === 1 ? 0x1010000 : 0x2000000)),
        box("tfdt", u32(0, (f * SCALE[kind]) / 2)),
        box("trun", u32(id === 1 ? 0x305 : 0x301, count, offset), id === 1 ? u32(0x2000000) : Buffer.alloc(0), ...Array.from({ length: count }, () => u32(SCALE[kind] / 2 / count, size))),
      );
    const moof = (offset) => box("moof", box("mfhd", u32(0, f + 1)), run(1, "vide", 15, 40, offset), run(2, "soun", 25, 10, offset + 600));
    parts.push(moof(moof(0).length + 8), box("mdat", Buffer.alloc(850, (f + more) % 251)));
  }
  return new Blob(parts);
}
const firstByte = async (blob, sample) => new Uint8Array(await blob.slice(sample.offset, sample.offset + 1).arrayBuffer())[0];

test("a chain of fragments becomes one film of the same length", async () => {
  const film = await finishMp4(recording(8));
  assert.equal(film.duration, 4);
  const read = await readMp4(film.blob);
  assert.equal(read.duration, 4);
  assert.deepEqual(read.tracks.map((t) => [t.kind, t.samples.length]), [["vide", 120], ["soun", 200]]);
  assert.equal(await firstByte(film.blob, read.tracks[0].samples[45]), 3);
  assert.deepEqual(read.tracks[0].samples.flatMap((s, i) => (s.key ? [i] : [])), [0, 15, 30, 45, 60, 75, 90, 105]);
});

test("the last picture is held as long as the clock ran", async () => {
  const film = await finishMp4(recording(2), { length: 7.5 });
  assert.equal(film.duration, 7.5);
  assert.equal((await readMp4(film.blob)).duration, 7.5);
});

test("a part keeps the whole picture it starts from, and can be cut again", async () => {
  const part = await finishMp4(recording(8), { from: 1.2, to: 3.1 });
  assert.ok(Math.abs(part.duration - 1.9) < 1e-9);
  const read = await readMp4(part.blob);
  const [picture] = read.tracks;
  assert.ok(picture.samples[0].key && picture.samples[0].time < 0, "it starts before what is shown");
  assert.equal(await firstByte(part.blob, picture.samples[0]), 2);
  assert.ok(Math.abs(read.duration - 1.9) < 0.002);
  const again = await finishMp4(part.blob, { from: 1, to: 1.5 }); // 2.2 to 2.7 of the first
  const deep = await readMp4(again.blob);
  assert.equal(await firstByte(again.blob, deep.tracks[0].samples[0]), 4);
  assert.ok(Math.abs(deep.duration - 0.5) < 0.002);
});

test("cut while the page stands still, it begins with the picture that was on screen", async () => {
  const blob = recording(8);
  const film = await readMp4(blob);
  const [picture] = film.tracks;
  const still = (keys) => ({ ...film, tracks: [{ ...picture, samples: picture.samples.filter((s) => s.key).map((s, i) => ({ ...s, key: keys(i), duration: SCALE.vide / 2 })) }, film.tracks[1]] });
  // One whole picture every half second: the one from 1.0 is on screen from 1.2 to 1.45.
  const one = writeMp4(still(() => true), blob, { from: 1.2, to: 1.45 });
  const [shown] = (await readMp4(one.blob)).tracks;
  assert.deepEqual(shown.samples.map((s) => s.time), [0]);
  assert.equal(await firstByte(one.blob, shown.samples[0]), 2);
  // It needs those before it, but it is the one that is seen.
  const two = writeMp4(still((i) => i === 0), blob, { from: 1.2, to: 1.8 });
  const [chain] = (await readMp4(two.blob)).tracks;
  assert.deepEqual(chain.samples.map((s) => Math.round((s.time / SCALE.vide) * 10) / 10), [-1.2, -0.7, 0, 0.3]);
  assert.equal(await firstByte(two.blob, chain.samples[2]), 2);
});

test("parts are put together without encoding, and the sound stays with the picture", async () => {
  const blob = recording(20); // ten seconds
  const film = await finishMp4(blob, { parts: [[0.7, 2.2], [4.3, 5.1], [8.25, 9.5]] });
  assert.ok(Math.abs(film.duration - 3.55) < 1e-9);
  const read = await readMp4(film.blob);
  assert.ok(Math.abs(read.duration - 3.55) < 0.03, `${read.duration}`);
  const [picture, sound] = read.tracks;
  const at = (track, t) => track.samples.findLast((s) => s.time / track.timescale <= t + 1e-6);
  // Every byte says which half second it is from.
  for (const [t, was] of [[0.05, 0.75], [1.45, 2.15], [1.56, 4.36], [2.25, 5.05], [2.36, 8.31], [3.5, 9.45]]) {
    for (const track of read.tracks) assert.equal(await firstByte(film.blob, at(track, t)), Math.floor(was * 2), `${track.kind} at ${t}`);
  }
  // What is only needed to read the next picture is over in a moment.
  for (const joint of [1.5, 2.3]) {
    const shown = picture.samples.filter((s) => s.time / picture.timescale >= joint - 1e-6 && s.time / picture.timescale < joint + 0.002);
    assert.ok(shown.length > 1 && shown[0].key, `a whole picture first at ${joint}`);
  }
  assert.ok(picture.samples.every((s, i, all) => !i || s.time > all[i - 1].time), "pictures follow each other");
  assert.ok(sound.samples.slice(0, -1).every((s) => Math.abs(s.duration - 960) <= 1), "and no bit of sound is stretched");
});

test("the sound can be left out, or taken by itself", async () => {
  const kinds = async (without) => (await readMp4((await finishMp4(recording(4), { without })).blob)).tracks.map((t) => t.kind);
  assert.deepEqual(await kinds("soun"), ["vide"]);
  assert.deepEqual(await kinds("vide"), ["soun"]);
});

test("what a crash left half written is left out", async () => {
  const all = recording(8);
  const film = await finishMp4(all.slice(0, all.size - 300));
  assert.equal(film.duration, 3.5);
});

test("something else is not a recording", async () => {
  assert.equal(await finishMp4(new Blob(["a text that is certainly no film"])), null);
  assert.equal(await finishMp4(new Blob([])), null);
});

test("an hour is finished in seconds", async () => {
  const began = performance.now();
  const film = await finishMp4(recording(7200));
  assert.equal(film.duration, 3600);
  assert.ok(performance.now() - began < 8000, `${Math.round(performance.now() - began)} ms`);
});

test("sizes, bit rates and clocks", () => {
  assert.deepEqual(recordingSize(1001, 699), { width: 1000, height: 698 });
  const big = recordingSize(5120, 2880);
  assert.ok(big.width <= 4096 && big.height <= 2304 && Math.abs(big.width / big.height - 16 / 9) < 0.01);
  const tall = recordingSize(1200, 5000);
  assert.ok(tall.height <= 4096 && tall.width <= 2304);
  assert.equal(bitRate({ width: 400, height: 300 }), 2.5e6);
  assert.equal(bitRate({ width: 3840, height: 2160 }), 16e6);
  assert.deepEqual([clock(0), clock(65.4), clock(3700)], ["0:00", "1:05", "1:01:40"]);
  assert.deepEqual([shortClock(59), shortClock(599), shortClock(600), shortClock(7300)], ["0:59", "9:59", "10m", "2h"]);
});
