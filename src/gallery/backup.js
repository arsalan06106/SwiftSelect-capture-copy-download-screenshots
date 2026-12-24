/**
 * The whole Gallery in one ZIP, and back.
 *
 *   Captures/, Trash/     the pictures and texts, under names a person can read
 *   swiftselect/          backup.json (titles, dates, favorites, collections),
 *                         the words in each capture, the small previews and
 *                         marks that can still be changed
 *
 * The pictures are plain files: a backup is of use without SwiftSelect too.
 * Coming back adds to what is there; what is there already is left alone.
 */
import { listCaptures, listCollections, addCollection, getTextData, restoreRecords, makeThumbnail, isText } from "../storage.js";
import { stillOf } from "../record/video.js";
import { writeZip, readZip } from "./zip.js";

const LIST = "swiftselect/backup.json";
const FORMAT = 1;
/** What may come back as a capture, whatever a file claims to be. */
const MIME = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  txt: "text/plain", mp4: "video/mp4", gif: "image/gif", bmp: "image/bmp", avif: "image/avif", ico: "image/x-icon",
};
const extOf = (mime) => Object.keys(MIME).find((ext) => MIME[ext] === mime) || (mime.includes("icon") ? "ico" : "png");

const two = (n) => String(n).padStart(2, "0");
/** "2026-12-23 14-05": sorts by name as by date. */
export function stamp(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`;
}

/** A name for a picture in the backup that no other one has. */
export function nameFor(record, ext, taken) {
  let host = "";
  try {
    host = new URL(record.url).hostname;
  } catch {}
  const title = (record.title || host || "Capture")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, "");
  const base = `${record.deletedAt ? "Trash" : "Captures"}/${stamp(record.createdAt)} ${title || "Capture"}`;
  let name = `${base}.${ext}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} (${i}).${ext}`;
  taken.add(name.toLowerCase());
  return name;
}

/** What makes two captures the same one. */
const same = (r) => [r.createdAt, r.blob?.size ?? r.bytes, r.width, r.height].join("|");

/** The Gallery as a ZIP: { blob, count, collections }. */
export async function makeBackup(onStep) {
  const [records, collections] = await Promise.all([listCaptures(), listCollections()]);
  const taken = new Set();
  const entries = [];
  const captures = [];
  for (const [i, r] of records.entries()) {
    if (r.type === "annotate-draft") continue; // on its way to the Studio
    const { id, blob, thumb, size, marks, excerpt, wordCount, ...about } = r;
    const file = nameFor(r, extOf(blob.type), taken);
    const date = new Date(r.createdAt);
    const row = { ...about, file, bytes: blob.size };
    entries.push({ name: file, blob, date });
    if (thumb) entries.push({ name: (row.preview = `swiftselect/previews/${i + 1}.webp`), blob: thumb, date });
    const text = await getTextData(id);
    if (text) entries.push({ name: (row.text = `swiftselect/text/${i + 1}.txt`), blob: new Blob([text]), date });
    if (marks) {
      row.marks = `swiftselect/marks/${i + 1}.json`;
      row.pictures = {};
      entries.push({ name: row.marks, blob: new Blob([JSON.stringify(marks.doc)]), date });
      Object.entries(marks.pictures).forEach(([name, picture], n) => {
        row.pictures[name] = `swiftselect/marks/${i + 1}-${n + 1}.${extOf(picture.type)}`;
        entries.push({ name: row.pictures[name], blob: picture, date });
      });
    }
    captures.push(row);
  }
  const list = { app: "SwiftSelect", format: FORMAT, savedAt: Date.now(), collections, captures };
  entries.unshift({ name: LIST, blob: new Blob([JSON.stringify(list, null, 1)]) });
  return { blob: await writeZip(entries, onStep), count: captures.length };
}

const text = (v, most) => (typeof v === "string" ? v.slice(0, most) : "");
const number = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/** The marks of a capture in the backup, or null: then its finished picture has to do. */
async function marksOf(row, files) {
  try {
    const doc = JSON.parse(await (await files.get(row.marks)()).text());
    const pictures = {};
    for (const [name, file] of Object.entries(row.pictures)) {
      const type = MIME[String(file).split(".").pop().toLowerCase()];
      if (!type) return null;
      pictures[name] = new Blob([await files.get(file)()], { type });
    }
    return { doc, pictures };
  } catch {
    return null;
  }
}

/**
 * Put a backup back. Gives { added, already, damaged }: how many captures
 * came back, were there already, and could not be read.
 */
export async function restoreBackup(file, onStep = () => {}, now = Date.now()) {
  let files;
  let list;
  try {
    files = await readZip(file);
    list = JSON.parse(await (await files.get(LIST)()).text());
  } catch {}
  if (list?.app !== "SwiftSelect" || !Array.isArray(list.captures)) throw new Error("This is not a SwiftSelect backup");
  if (list.format > FORMAT) throw new Error("This backup is from a newer SwiftSelect. Update it first");

  const there = new Set((await listCaptures()).map(same));
  const ids = new Map(); // a collection's id in the backup → its id here
  for (const c of Array.isArray(list.collections) ? list.collections : []) {
    if (text(c?.name, 60).trim()) ids.set(c.id, await addCollection(c.name));
  }
  const out = { added: 0, already: 0, damaged: 0 };
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    await restoreRecords(batch);
    out.added += batch.length;
    batch = [];
  };
  for (const [i, row] of list.captures.entries()) {
    onStep(i + 1, list.captures.length);
    if (there.has(same(row))) {
      out.already += 1;
      continue;
    }
    try {
      const ext = String(row.file).split(".").pop().toLowerCase();
      if (!MIME[ext]) throw new Error("not a picture");
      const blob = new Blob([await files.get(row.file)()], { type: MIME[ext] });
      if (!blob.size) throw new Error("empty");
      if ((ext === "txt") !== isText(row)) throw new Error("not what it says it is");
      const small = files.has(row.preview) ? new Blob([await files.get(row.preview)()], { type: "image/webp" }) : null;
      const words = ext === "txt" ? await blob.text() : "";
      const shape = words || ((small || ext === "mp4") && row.width && row.height) ? row : await makeThumbnail(blob);
      if (!words && !shape.width) throw new Error("not a picture");
      batch.push({
        text: words || (files.has(row.text) ? await (await files.get(row.text)()).text() : ""),
        record: {
          blob,
          thumb: words ? null : small || (ext === "mp4" ? await stillOf(blob) : shape.thumb),
          title: text(row.title, 300),
          url: text(row.url, 2000),
          type: /^[a-z]{1,20}$/.test(row.type) ? row.type : "imported",
          format: ext === "jpeg" ? "jpg" : ext,
          width: number(row.width) || shape.width || 0,
          height: number(row.height) || shape.height || 0,
          createdAt: number(row.createdAt) || now,
          favorite: !!row.favorite,
          // Trash starts its days again, and so does auto-delete: neither
          // may take away at once what was just brought back.
          deletedAt: row.deletedAt ? now : 0,
          restoredAt: now,
          ...(number(row.scale) && { scale: row.scale }),
          ...(number(row.duration) && { duration: row.duration }),
          ...(row.marks && { marks: await marksOf(row, files) }),
          collections: (Array.isArray(row.collections) ? row.collections : []).map((c) => ids.get(c)).filter(Boolean),
        },
      });
      there.add(same(row));
    } catch (err) {
      console.warn("SwiftSelect: a capture in the backup could not be read", row?.file, err);
      out.damaged += 1;
    }
    if (batch.length >= 40) await flush();
  }
  await flush();
  return out;
}
