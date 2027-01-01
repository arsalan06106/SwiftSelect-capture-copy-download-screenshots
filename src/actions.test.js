import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ACTIONS, MODES, MENU_CHOICES, actionForCommand, modeForKey } from "./actions.js";
import { normalizeSettings } from "./settings.js";

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const key = (k, more = {}) => ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...more });

test("the manifest's commands and the action table name the same captures", () => {
  const inManifest = Object.keys(JSON.parse(read("manifest.json")).commands).filter((c) => !["pause-recording", "hide-private", "find-images", "open-side-panel", "clip-moment"].includes(c)).sort(); // those capture nothing
  assert.deepEqual(ACTIONS.map((a) => a.command).filter(Boolean).sort(), inManifest);
  for (const command of inManifest) assert.ok(MODES.includes(actionForCommand(command).mode));
  assert.equal(actionForCommand("nope"), null);
  assert.equal(actionForCommand(""), null);
});

test("every capture button in the popup asks for a mode that exists", () => {
  const modes = [...read("popup.html").matchAll(/data-mode="([^"]+)"/g)].map((m) => m[1]);
  // The clipboard has a key of its own, at the foot of the popup.
  assert.match(read("popup.html"), /id="open-clipboard"/);
  // The whole page's words are taken from the bar, the right-click menu and the side panel.
  assert.deepEqual([...modes, "clipboard", "page"].sort(), [...MODES].sort());
});

test("single keys work only when they are turned on, and never with a modifier", () => {
  assert.equal(modeForKey(key("v"), { singleKeys: true }), "visible");
  assert.equal(modeForKey(key("R"), { singleKeys: true }), "last");
  assert.equal(modeForKey(key("v")), "");
  assert.equal(modeForKey(key("v", { ctrlKey: true }), { singleKeys: true }), "");
  assert.equal(modeForKey(key("f", { altKey: true })), "full");
  assert.equal(modeForKey(key("v", { altKey: true }), { singleKeys: true }), "");
});

test("no key starts two different captures", () => {
  for (const list of [ACTIONS.flatMap((a) => a.keys || []), ACTIONS.map((a) => a.alt).filter(Boolean)]) {
    assert.equal(new Set(list).size, list.length);
  }
});

test("every choice in the right-click menu is a value the settings accept", () => {
  for (const { key: k, options } of MENU_CHOICES) for (const [value] of options) assert.equal(normalizeSettings({ [k]: value })[k], value);
});
