import { test } from "node:test";
import assert from "node:assert/strict";
import { withSound } from "./aac.js";
import { finishMp4, readMp4 } from "./mp4.js";
import { recording } from "./mp4.test.js";

const byte = async (blob, { offset }) => new Uint8Array(await blob.slice(offset, offset + 1).arrayBuffer())[0];

test("the sound of another file takes the place of its own, and lies beside the picture of its time", async () => {
  const seen = (await finishMp4(recording(20))).blob;
  // The other's bytes say 100 more, so it can be told whose they are.
  const heard = (await finishMp4(recording(20, 100), { without: "vide" })).blob;
  const made = await withSound(seen, heard);
  assert.equal(made.duration, 10);
  const film = await readMp4(made.blob);
  const [picture, sound] = ["vide", "soun"].map((kind) => film.tracks.find((t) => t.kind === kind));
  assert.deepEqual([picture.samples.length, sound.samples.length], [300, 500]);
  for (const at of [0, 77, 299]) assert.equal(await byte(made.blob, picture.samples[at]), Math.floor(at / 15));
  for (const at of [0, 130, 499]) {
    assert.equal(await byte(made.blob, sound.samples[at]), 100 + Math.floor(at / 25));
    assert.equal(sound.samples[at].time, at * 960);
  }
  // A player reads both from one place: not all of the picture first, and the sound behind it.
  const far = Math.max(...sound.samples.map((s) => Math.abs(s.offset - picture.samples.find((p) => p.time / 30000 >= s.time / 48000 - 0.04).offset)));
  assert.ok(far < 2000, `${far} bytes apart`);
  // And it can be cut as any other.
  assert.equal((await readMp4((await finishMp4(made.blob, { from: 2, to: 4 })).blob)).duration, 2);
});
