import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { writeZip, readZip } from "./zip.js";

const entries = [
  { name: "Captures/Ünïcode 1.png", blob: new Blob([new Uint8Array(5000).map((_, i) => i * 7)]), date: new Date(2026, 4, 3, 10, 20, 30) },
  { name: "swiftselect/backup.json", blob: new Blob(['{"a":1}']) },
  { name: "empty.txt", blob: new Blob([]) },
];
const same = async (files) => {
  assert.deepEqual([...files.keys()], entries.map((e) => e.name));
  for (const e of entries) assert.deepEqual(await (await files.get(e.name)()).bytes(), await e.blob.bytes());
};

test("what goes in comes out", async () => {
  const steps = [];
  await same(await readZip(await writeZip(entries, (n, of) => steps.push(`${n}/${of}`))));
  assert.deepEqual(steps, ["1/3", "2/3", "3/3"]);
});

test("past 4 GB or 65,535 files the wide form is used", async () => {
  await same(await readZip(await writeZip(entries, undefined, { big: 100, many: 2 })));
});

test("other programs can read it, and theirs can be read", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ss-zip-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, limits] of [["plain", {}], ["wide", { big: 100, many: 2 }]]) {
    const at = path.join(dir, `${name}.zip`);
    fs.writeFileSync(at, await (await writeZip(entries, undefined, limits)).bytes());
    const py = `import sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
w = zipfile.ZipFile(sys.argv[2], "w", zipfile.ZIP_DEFLATED)
for i in z.infolist(): w.writestr(i.filename, z.read(i))
w.close(); print(z.infolist()[0].date_time)`;
    const again = path.join(dir, `${name}-again.zip`);
    assert.match(execFileSync("python3", ["-I", "-c", py, at, again]).toString(), /2026, 5, 3, 10, 20, 30/);
    await same(await readZip(new Blob([fs.readFileSync(again)])));
  }
});

test("a file that is not a ZIP, or a damaged one, is refused", async () => {
  await assert.rejects(readZip(new Blob(["hello"])), /not a ZIP/);
  const bytes = await (await writeZip(entries)).bytes();
  bytes[60] ^= 1;
  const files = await readZip(new Blob([bytes]));
  await assert.rejects(files.get(entries[0].name)(), /damaged/);
});
