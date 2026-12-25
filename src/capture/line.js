/**
 * The line from a page to the recorder (record/recorder.js), open while the
 * page is recorded or gets ready for it.
 *
 *   tell(message)             { stage }, { look }, { over }, { seen }
 *   ask(message, show)        the same with an answer: { painted, knows, found,
 *                             free, voice, camera }, or null when nobody is there.
 *                             `show` is called when it is time to show the dock
 *   hears.picture = …         what is said without being asked: picture,
 *                             camera, level, voice, lost, left, stale
 *   hangUp()
 */
import { stillHere } from "../shared.js";

export const hears = { picture: null, camera: null, level: null, voice: null, lost: null, left: null, stale: null };

let port = null;
let last = 0;
const waiting = new Map(); // id -> { show, answer }

function open() {
  if (port || !stillHere()) return port;
  const mine = chrome.runtime.connect({ name: "stage" });
  port = mine;
  mine.onMessage.addListener((said) => {
    if (said.show) return waiting.get(said.show)?.show?.();
    if (said.done) return waiting.get(said.done)?.answer(said);
    for (const word of Object.keys(said)) hears[word]?.(said[word]);
  });
  mine.onDisconnect.addListener(() => {
    void chrome.runtime.lastError; // there is no recorder now
    if (port !== mine) return;
    port = null;
    for (const { answer } of waiting.values()) answer(null);
  });
  return port;
}

export function tell(message) {
  try {
    open()?.postMessage(message);
  } catch {
    port = null;
  }
}

export function ask(message, show = null, patience = 1500) {
  const id = ++last;
  return new Promise((resolve) => {
    const answer = (said) => {
      clearTimeout(timer);
      waiting.delete(id);
      resolve(said);
    };
    const timer = setTimeout(answer, patience, null);
    waiting.set(id, { show, answer });
    tell({ ...message, id });
  });
}

export function hangUp() {
  const mine = port;
  port = null;
  for (const word of Object.keys(hears)) hears[word] = null;
  for (const { answer } of waiting.values()) answer(null);
  mine?.disconnect();
}
