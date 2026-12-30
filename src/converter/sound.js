/**
 * The Converter's hand on soundEngine.js (soundWorker.js), a worker that is
 * made when the first video or sound comes.
 *
 *   lookAtSound(file)                               → { seconds, width, height, picture }
 *   makeSound(item, prefs, { signal, onProgress })  → { blob, ext }
 *   forgetSounds()                                  what an earlier day left on the disk
 */
import { normalizeSound, SOUNDS } from "./soundRules.js";

const OURS = "converted-";
let worker = null;
let turn = 0;
const waits = new Map(); // id → { yes, no, on }

function engine() {
  if (worker) return worker;
  worker = new Worker("soundEngine.js", { type: "module" });
  worker.onmessage = ({ data: { id, part, said, error } }) => {
    const one = waits.get(id);
    if (!one) return;
    if (part !== undefined) return one.on?.(part);
    waits.delete(id);
    error ? one.no(new Error(error)) : one.yes(said);
  };
  worker.onerror = () => drop(new Error("Could not convert"));
  return worker;
}
function drop(why) {
  worker?.terminate();
  worker = null;
  for (const { no } of waits.values()) no(why);
  waits.clear();
}
const ask = (what, on) => new Promise((yes, no) => {
  const id = ++turn;
  waits.set(id, { yes, no, on });
  engine().postMessage({ id, ...what });
});

export const lookAtSound = (file) => ask({ does: "look", file });

export async function makeSound({ blob }, prefs, { signal, onProgress } = {}) {
  const { soundFormat: format, soundRate: kbps } = normalizeSound(prefs);
  const { ext } = SOUNDS[format];
  const stop = () => drop(new DOMException("Stopped", "AbortError")); // the only way to stop it at once
  signal?.throwIfAborted();
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const { file } = await ask({ does: "make", file: blob, format, kbps, name: `${OURS}${crypto.randomUUID()}.${ext}` }, (part) => onProgress?.(Math.min(99, Math.round(part * 100))));
    return { blob: file, ext };
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

export async function forgetSounds() {
  const all = await navigator.storage.getDirectory();
  for await (const [name, kept] of all.entries()) {
    if (name.startsWith(OURS) && Date.now() - (await kept.getFile()).lastModified > 864e5) await all.removeEntry(name).catch(() => {});
  }
}
