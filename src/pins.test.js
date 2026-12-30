import test from "node:test";
import assert from "node:assert/strict";
import { changesPins, forgetPin, patternsOf, PIN_HANDLERS, siteOf } from "./pins.js";

const held = {};
globalThis.chrome = { storage: { session: {
  get: async (k) => (k === null ? { ...held } : k in held ? { [k]: held[k] } : {}),
  set: async (o) => void Object.assign(held, o),
  remove: async (k) => void delete held[k],
} } };

test("a site is its host with its port, with or without www, and Chrome is told without the port", () => {
  assert.equal(siteOf(new URL("https://www.x.com/home?a=1")), "x.com");
  assert.equal(siteOf(new URL("http://localhost:3000/a")), "localhost:3000");
  assert.equal(siteOf(new URL("chrome://extensions")), "");
  assert.deepEqual(patternsOf("localhost:3000"), ["*://localhost/*"]);
  assert.deepEqual(patternsOf("x.com"), ["*://x.com/*", "*://www.x.com/*"]);
  assert.deepEqual(patternsOf("file"), ["file:///*"]);
});

test("only a pin that comes or goes is told to Chrome, not one whose bar was moved", () => {
  assert.ok(changesPins({ "pin:4": { newValue: {} } }));
  assert.ok(changesPins({ "pin:4": { oldValue: {} } }));
  assert.ok(!changesPins({ "pin:4": { oldValue: { tab: "a" }, newValue: { tab: "b" } } }));
});

test("a pin is for its tab and its site, and is forgotten once the tab was elsewhere", async () => {
  const at = (id, url) => ({ url, tab: { id, url } });
  const here = async (id, url) => (await PIN_HANDLERS["pin-here"]({}, at(id, url))).pin?.tab;
  await PIN_HANDLERS["pin-keep"]({ pin: { tab: "media" } }, at(1, "https://a.example/1"));
  await forgetPin(1, "https://www.a.example/2");
  assert.equal(await here(1, "https://a.example/2"), "media");
  assert.equal(await here(2, "https://a.example/2"), undefined, "not in another tab");
  await forgetPin(1, "https://b.example/");
  assert.equal(await here(1, "https://a.example/1"), undefined, "back again, it is gone");
  await PIN_HANDLERS["pin-keep"]({ pin: { tab: "media" } }, { url: "https://a.example/1", tab: { id: 1, url: "https://b.example/" } });
  assert.equal(await here(1, "https://a.example/1"), undefined, "a late word of the page before brings nothing back");
});
