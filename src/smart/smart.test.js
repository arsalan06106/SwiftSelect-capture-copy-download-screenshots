import test from "node:test";
import assert from "node:assert/strict";
import { gifName } from "./gifName.js";
import { chordOf } from "./chord.js";
import { writeWav } from "./wav.js";
import { normalizeSmart, ruleFor } from "./settings.js";

test("a GIF is named by itself, or by what it shows, in the folder of its site", () => {
  assert.equal(gifName({ url: "https://a.com/x/cat%20jump.gif?s=1", kind: "gif" }, "https://www.a.com/p", "GIFs"), "GIFs/a.com/cat jump.gif");
  assert.equal(gifName({ url: "https://media.giphy.com/m/giphy.gif", kind: "gif", alt: "Red: dot/" }, "https://b.com", "My/GIFs"), "My/GIFs/b.com/Red dot.gif");
  assert.match(gifName({ url: "https://a.com/../..", kind: "loop" }, "", "GIFs"), /^GIFs\/a\.com\/GIF \w+\.mp4$/);
});
test("a key and what is held with it", () => {
  assert.equal(chordOf({ type: "keydown", code: "KeyS", key: "S", shiftKey: true, ctrlKey: true }), "ctrl+shift+s");
  assert.equal(chordOf({ type: "wheel", deltaY: -3, altKey: true }), "alt+wheelup");
});
test("a WAV has its length written in it", async () => {
  const b = new DataView(await writeWav([new Float32Array([0, 1, -1])], 8000).arrayBuffer());
  assert.deepEqual([b.byteLength, b.getUint32(40, true), b.getInt16(46, true), b.getInt16(48, true)], [50, 6, 32767, -32767]);
});
test("it is off at first, and calls are left alone", () => {
  const s = normalizeSmart({});
  assert.deepEqual([s.videoSpeed, s.hideLive, s.gifAuto], [false, false, false]);
  assert.equal(ruleFor(s.speedRules, "https://meet.google.com/abc")?.off, true);
  assert.equal(ruleFor(s.speedRules, "https://youtube.com/watch"), null);
});
