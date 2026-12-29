import test from "node:test";
import assert from "node:assert/strict";
import { finderFor, isLabel, learnFrom, pictureName } from "./hideWords.js";
import { normalizeSmart, ruleFor, SMART } from "./settings.js";

const all = (more = {}) => finderFor({ ...normalizeSmart({}), ...more });
const hidden = (text, more) => all(more).find(text).map((f) => text.slice(f.from, f.to));

test("own words are found whole, in any case, over any space", () => {
  assert.deepEqual(hidden("Ask Jo about the job, JO", { hideWords: ["jo"] }), ["Jo", "JO"]);
  assert.deepEqual(hidden("Acme \n Tools and acme tools", { hideWords: ["Acme Tools"] }), ["Acme \n Tools", "acme tools"]);
  assert.deepEqual(hidden("東京タワー", { hideWords: ["東京"] }), ["東京"]);
  assert.deepEqual(hidden("C++ (x)", { hideWords: ["C++"] }), ["C++"]);
});

test("the kinds, each only while it is on", () => {
  assert.deepEqual(hidden("mail me: jo@site.org or @jo_smith"), ["jo@site.org", "@jo_smith"]);
  assert.deepEqual(hidden("jo@site.org @jo", { hideKinds: ["handles"] }), ["@jo"]);
  assert.deepEqual(hidden("Order 576460752303423488 shipped"), ["576460752303423488"]);
  assert.deepEqual(hidden("Shop Code: USLCQ7XYZ12"), ["USLCQ7XYZ12"]);
  assert.deepEqual(hidden("Nothing in 2026 cost $1,200.50"), []);
});

test("a label is not hidden, only what it names", () => {
  assert.ok(isLabel("Shop Code:"));
  assert.ok(isLabel(" Customer ID "));
  assert.ok(!isLabel("Shop Code: X1"));
});

test("it learns whom a page greets", () => {
  assert.deepEqual(learnFrom("Good morning, Acme Tools Official Shop.\nSales"), [{ what: "name", word: "Acme Tools Official Shop" }, { what: "name", word: "Acme Tools" }]);
  assert.deepEqual(learnFrom("Welcome back, there!"), []);
  assert.deepEqual(learnFrom("Seller ID: 74963X21"), [{ what: "code", word: "74963X21" }]);
});

test("one picture in many sizes", () => {
  assert.equal(pictureName("https://cdn.example/a/logo-77.png~48x48.webp?x=1"), "logo-77.png");
  assert.equal(pictureName("data:image/png;base64,AAAA"), "");
});

test("the rules of sites for videos", () => {
  assert.equal(ruleFor(SMART.speedRules, "https://meet.google.com/abc").off, true);
  assert.equal(ruleFor(SMART.speedRules, "https://video.example/"), null);
  assert.equal(ruleFor([{ site: "/^https:\\/\\/a\\./", speed: 2 }], "https://a.example/").speed, 2);
  assert.equal(ruleFor([{ site: "/(/", speed: 2 }], "https://a.example/"), null);
});
