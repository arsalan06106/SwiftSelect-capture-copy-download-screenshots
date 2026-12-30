import test from "node:test";
import assert from "node:assert/strict";
import { changesPins, patternOf, pinKey, siteOf } from "./pins.js";

test("a site is its host with its port, and Chrome is told without the port", () => {
  assert.equal(siteOf(new URL("https://x.com/home?a=1")), "x.com");
  assert.equal(siteOf(new URL("http://localhost:3000/a")), "localhost:3000");
  assert.equal(patternOf("localhost:3000"), "*://localhost/*");
  assert.equal(patternOf(siteOf(new URL("file:///home/a.html"))), "file:///*");
});

test("only a pin that comes or goes is told to Chrome, not one whose bar was moved", () => {
  const k = pinKey("x.com");
  assert.ok(changesPins({ [k]: { newValue: {} } }));
  assert.ok(changesPins({ [k]: { oldValue: {} } }));
  assert.ok(!changesPins({ [k]: { oldValue: { tab: "a" }, newValue: { tab: "b" } } }));
  assert.ok(!changesPins({ theme: { newValue: "dark" } }));
});
