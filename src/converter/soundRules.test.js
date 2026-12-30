import test from "node:test";
import assert from "node:assert/strict";
import { Mp3Encoder } from "@breezystack/lamejs";
import { clock, framesIn, isSoundFile, normalizeSound, rateFor, soundKey } from "./soundRules.js";

test("what has a sound is known by its type or its name", () => {
  assert.ok(isSoundFile({ type: "video/mp4", name: "a" }) && isSoundFile({ type: "", name: "Talk.MKV" }) && isSoundFile({ type: "audio/ogg" }));
  assert.ok(!isSoundFile({ type: "image/png", name: "a.png" }) && !isSoundFile(null));
});

test("the quality counts only where there is one", () => {
  assert.deepEqual(normalizeSound({ soundFormat: "x", soundRate: 5 }), { soundFormat: "mp3", soundRate: 192 });
  assert.equal(soundKey({ soundFormat: "mp3", soundRate: "320" }), "mp3|320");
  assert.equal(soundKey({ soundFormat: "wav", soundRate: 128 }), soundKey({ soundFormat: "wav", soundRate: 320 }));
  assert.deepEqual([48000, 44100, 22050, 96000, 8000].map(rateFor), [48000, 44100, 44100, 48000, 48000]);
  assert.deepEqual([0, 75, 3723].map(clock), ["0:00", "1:15", "1:02:03"]);
});

test("MP3 is cut into its frames wherever the pieces end", () => {
  const lame = new Mp3Encoder(2, 44100, 192);
  const wave = Int16Array.from({ length: 44100 }, (_, i) => Math.sin(i / 20) * 9000);
  const all = [lame.encodeBuffer(wave, wave), lame.flush()].flatMap((b) => [...b]);
  let rest = new Uint8Array();
  const frames = [];
  for (let i = 0; i < all.length; i += 1000) {
    const got = framesIn(Uint8Array.from([...rest, ...all.slice(i, i + 1000)]));
    frames.push(...got.frames);
    rest = got.rest;
  }
  assert.equal(rest.length, 0);
  assert.equal(frames.reduce((n, f) => n + f.length, 0), all.length, "nothing is lost");
  assert.ok(Math.abs(frames.length - 44100 / 1152) < 3);
});
