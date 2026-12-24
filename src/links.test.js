import test from "node:test";
import assert from "node:assert/strict";
import { issueLink } from "./links.js";

const read = (link) => Object.fromEntries(new URL(link).searchParams);

test("a report is filled in, with its first line as the title", () => {
  const about = "SwiftSelect 4.0.0 · Chrome 159 · Linux";
  const now = read(issueLink({ kind: "problem", text: " The toolbar & the page\nIt hides #1 behind a video. ", about }));
  assert.equal(now.title, "The toolbar & the page");
  assert.equal(now.body, `The toolbar & the page\nIt hides #1 behind a video.\n\n---\n${about}`);
  assert.equal(now.labels, "bug");
  assert.equal(read(issueLink({ kind: "idea", text: "More" })).labels, "enhancement");
});

test("an address never grows too long, and keeps its end", () => {
  const link = issueLink({ kind: "idea", text: "سلام دنیا ".repeat(900), about: "SwiftSelect 4.0.0" });
  assert.ok(link.length <= 5500);
  const now = read(link);
  assert.ok(now.title.length <= 80);
  assert.ok(now.body.endsWith("…\n\n---\nSwiftSelect 4.0.0"));
});
