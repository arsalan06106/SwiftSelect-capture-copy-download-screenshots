import test from "node:test";
import assert from "node:assert/strict";

globalThis.chrome = { storage: { local: { get: (_, then) => (then ? then({}) : Promise.resolve({})), set: async () => {} }, onChanged: { addListener() {} } }, runtime: { getManifest: () => ({}) } };
// A site that has these, each as wide as is said; a picture here is its width in words.
let has = {};
let asked = [];
globalThis.fetch = async (url) => {
  asked.push(url);
  const width = has[url];
  return { ok: !!width, blob: async () => new Blob([String(width)], { type: "image/png" }) };
};
globalThis.createImageBitmap = async (blob) => ({ width: Number(await blob.text()), height: 10, close() {} });
const { lookHere } = await import("./imageHere.js");
const where = { tabId: 1, frame: 0, page: "https://x.com/home" };
let looked = 0;
const tools = { imagesOf: async () => (looked++, { all: [] }), readImage: async () => null, lend: async () => ({ success: false }) };
const X = "https://pbs.twimg.com/media/";

test("X: a WebP in the feed, uploaded as a PNG: the original is found, without a look through the page", async () => {
  asked = [];
  has = { [`${X}A?format=webp&name=small`]: 680, [`${X}A?format=png&name=orig`]: 4000, [`${X}A?format=jpg&name=4096x4096`]: 3000 };
  const it = await lookHere({ url: `${X}A?format=webp&name=small`, wide: 680 }, where, tools);
  assert.deepEqual([it.success, it.width, looked], [true, 4000, 0]);
  const before = asked.length;
  await lookHere({ url: `${X}A?format=webp&name=small`, wide: 680 }, where, tools);
  assert.equal(asked.length, before, "it is asked for once");
});

test("X: no original is given: the largest it makes; and nothing larger at all: the one that is shown", async () => {
  has = { [`${X}B?format=jpg&name=small`]: 680, [`${X}B?format=jpg&name=4096x4096`]: 2048 };
  assert.equal((await lookHere({ url: `${X}B?format=jpg&name=small`, wide: 680 }, where, tools)).width, 2048);
  has = { [`${X}C?format=jpg&name=small`]: 680 };
  assert.equal((await lookHere({ url: `${X}C?format=jpg&name=small`, wide: 680 }, where, tools)).width, 680);
});

test("what comes to nothing is asked for again the next time", async () => {
  has = {};
  assert.equal((await lookHere({ url: "https://a.example/x.png", wide: 10 }, where, tools)).success, false);
  has = { "https://a.example/x.png": 10 };
  assert.equal((await lookHere({ url: "https://a.example/x.png", wide: 10 }, where, tools)).success, true);
});
