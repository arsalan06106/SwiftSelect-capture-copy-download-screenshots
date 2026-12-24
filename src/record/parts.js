/**
 * A recording on its way to being a file: every second of it is written to
 * disk as it comes in, in a small database of its own. If Chrome or the
 * computer stops half way, what was written is still there the next time.
 */
const DB_NAME = "swiftselect_recording";

const asked = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

function open() {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore("parts", { autoIncrement: true });
    req.result.createObjectStore("about");
  };
  return asked(req);
}

async function change(work) {
  const db = await open();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["parts", "about"], "readwrite");
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("The recording could not be written"));
      work(tx.objectStore("parts"), tx.objectStore("about"));
    });
  } finally {
    db.close();
  }
}

/** Begin a new one: `about` says which page it is of. */
export const beginParts = (about) =>
  change((parts, store) => {
    parts.clear();
    store.put(about, "now");
  });

/** Add what came in, and how long the recording is by now. */
export const addPart = (blob, about) =>
  change((parts, store) => {
    parts.add(blob);
    store.put(about, "now");
  });

export const clearParts = () =>
  change((parts, store) => {
    parts.clear();
    store.clear();
  });

/** What is there: { blob, about }, or null. */
export async function readParts() {
  const db = await open();
  try {
    const tx = db.transaction(["parts", "about"]);
    const [parts, about] = await Promise.all([asked(tx.objectStore("parts").getAll()), asked(tx.objectStore("about").get("now"))]);
    return parts.length && about ? { blob: new Blob(parts, { type: "video/mp4" }), about } : null;
  } finally {
    db.close();
  }
}

/** Is there one? Without making the database when there never was. */
export async function anyParts() {
  const there = await indexedDB.databases();
  return there.some((d) => d.name === DB_NAME) && !!(await readParts());
}
