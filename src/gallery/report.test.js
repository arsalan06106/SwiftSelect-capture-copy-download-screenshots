import test from "node:test";
import assert from "node:assert/strict";
import { reportLinks, reportText, withoutAddresses } from "./report.js";

const issue = { title: "Panel capture failed", detail: "Failed to fetch https://bank.example/me?id=77 now", raw: "TypeError at chrome-extension://abc/x.js:3", source: "https://bank.example/me?id=77", count: 3 };

test("a report on GitHub names no page and no site", () => {
  const url = decodeURIComponent(reportLinks(issue, "SwiftSelect 4.3.0").github);
  assert.doesNotMatch(url, /bank|77|chrome-extension/);
  assert.match(url, /Panel\+capture\+failed/);
  assert.match(url, /3[+ ]times/);
  assert.match(url, /4\.3\.0/);
});

test("a letter may name the site, never the whole address", () => {
  const url = decodeURIComponent(reportLinks(issue, "").mail);
  assert.match(url, /On bank\.example/);
  assert.doesNotMatch(url, /id=77/);
});

test("the same words are not said twice", () => {
  assert.equal(reportText({ title: "A", detail: "b", raw: "b" }).match(/> b/g).length, 1);
  assert.equal(withoutAddresses("no address"), "no address");
});
