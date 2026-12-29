// The database of an older version, opened by this one.
//
//   node tools/tests/upgrade.mjs [git ref, or the folder of a built version]
//
// Packages the older version in a folder of its own, takes captures with it,
// then puts the new version in the same folder and the same Chrome profile,
// as an update does, and checks that nothing was lost.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EXT, start, until } from "./kit.mjs";

const from = process.argv[2] || "HEAD";
const work = fs.mkdtempSync(path.join(os.tmpdir(), "swiftselect-upgrade-"));
const old = path.join(work, "old");
const live = path.join(work, "extension");
const profile = path.join(work, "profile");

fs.mkdirSync(old);
if (fs.existsSync(from)) fs.cpSync(from, live, { recursive: true });
else {
  execSync(`git archive ${from} | tar -x -C "${old}"`, { cwd: EXT });
  fs.symlinkSync(path.join(EXT, "node_modules"), path.join(old, "node_modules"));
  execSync("npm run package", { cwd: old, stdio: "ignore" });
  fs.cpSync(path.join(old, "dist/unpacked"), live, { recursive: true });
}

const list = (b) =>
  b.ctl.evaluate(async () => {
    const { listCaptures } = await import("/src/storage.js");
    return Promise.all((await listCaptures()).map(async ({ blob, thumb, ...r }) => ({ ...r, bytes: (await blob.arrayBuffer()).byteLength, thumb: thumb?.size })));
  });
const texts = (b) => b.ctl.evaluate(async () => (await (await import("/src/storage.js")).countTexts?.()) || 0); // an old version kept none
const version = (b) => b.ctl.evaluate(async () => [chrome.runtime.getManifest().version, (await indexedDB.databases())[0].version]);

try {
  let b = await start({ packed: live, profile });
  await b.ctl.evaluate(() => chrome.storage.local.set({ outputDestination: "download", outputFormat: "png" }));
  const p = await b.open("lab.example/words.html");
  for (const mode of ["visible", "full"]) {
    const n = (await list(b)).length;
    await b.run("words", mode);
    await until("the capture", async () => (await list(b)).length > n, 20000);
  }
  await b.ctl.evaluate(async () => {
    const { listCaptures, setFavorite } = await import("/src/storage.js");
    await setFavorite([(await listCaptures())[0].id], true);
  });
  // What 4.1 left with somebody who had SwiftSelect before it and never chose.
  await b.ctl.evaluate(async () => {
    await chrome.storage.local.remove("clipAsked");
    await chrome.storage.local.set({ settingsSchema: 8, clipShelf: false, clipAll: false });
  });
  const before = await list(b);
  const had = await texts(b);
  console.log("before", ...(await version(b)), `${before.length} captures`);
  await b.close();

  fs.rmSync(live, { recursive: true });
  fs.cpSync(process.env.PACKED || path.join(EXT, "dist/unpacked"), live, { recursive: true });
  // An update registers the worker anew. A folder swapped by hand does not,
  // so the old worker is forgotten here.
  fs.rmSync(path.join(profile, "Default/Service Worker"), { recursive: true, force: true });
  const manifest = path.join(live, "manifest.json");
  fs.writeFileSync(manifest, fs.readFileSync(manifest, "utf8").replace(/("version": "[\d.]+)"/, '$1.1"'));
  b = await start({ packed: live, profile });
  const after = await list(b);
  console.log("after ", ...(await version(b)), `${after.length} captures`);
  assert.deepEqual(after.map(({ ...r }) => r), before);
  const clipboard = await until("the clipboard on every page", () => b.ctl.evaluate(async () => {
    const { settingsSchema, clipShelf, clipAll } = await chrome.storage.local.get(["settingsSchema", "clipShelf", "clipAll"]);
    return settingsSchema === 10 && (await chrome.scripting.getRegisteredContentScripts()).length && { clipShelf, clipAll };
  }));
  const remembers = /REMEMBERS = true/.test(fs.readFileSync(path.join(live, "src/edition.js"), "utf8"));
  assert.deepEqual(clipboard, { clipShelf: true, clipAll: remembers }, "it is there, and remembers copies as this version does");
  const q = await b.open("lab.example/words.html");
  await b.run("words", "visible");
  await until("a new capture", async () => (await list(b)).length === 3);
  assert.equal(await texts(b), had + 1, "the new one has text, and those before are as they were");
  await b.close();
  console.log("ok    nothing was lost, and new captures keep their text");
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
