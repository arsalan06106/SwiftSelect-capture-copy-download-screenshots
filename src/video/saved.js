/**
 * The videos that were saved, the newest first: what each was, of which page,
 * with a small picture. Kept in this browser until the person clears it; none
 * from an incognito window.
 *
 *   thumbOf(url)            → a small picture of it as a data: address, or ""
 *   keepSaved(job, more)    adds one ({ download, name, bytes })
 *   listSaved()             → [{ id, title, page, icon, thumb, sound, seconds, width, height, bytes, name, download, at, of }]
 *   dropSaved(id)           one, or all without an id
 *   putBack(some)           what was just taken away
 *   KEY                     where they are, for who listens to changes
 */
export const KEY = "videoHistory";
const MOST = 200;
const WIDE = 224;
let turn = Promise.resolve();

export async function thumbOf(url) {
  if (!/^(?:https?|data):/.test(url || "")) return "";
  try {
    const r = await fetch(url, { credentials: "include", signal: AbortSignal.timeout(2500) });
    const picture = await createImageBitmap(await r.blob());
    const high = Math.round((WIDE * 9) / 16);
    const canvas = new OffscreenCanvas(WIDE, high);
    const k = Math.max(WIDE / picture.width, high / picture.height);
    canvas.getContext("2d").drawImage(picture, (WIDE - picture.width * k) / 2, (high - picture.height * k) / 2, picture.width * k, picture.height * k);
    picture.close();
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality: 0.72 })).arrayBuffer());
    return `data:image/webp;base64,${btoa(String.fromCharCode(...bytes))}`;
  } catch {
    return ""; // it is not given to us, or is none
  }
}

export const listSaved = async () => (await chrome.storage.local.get(KEY))[KEY] || [];
const change = (how) => (turn = turn.catch(() => {}).then(async () => chrome.storage.local.set({ [KEY]: how(await listSaved()).slice(0, MOST) })));
export function keepSaved({ id, title, page, icon, thumb = "", sound = false, about = {}, seconds = 0 }, { download = 0, name = "", bytes = 0 }) {
  if (about.secret) return turn;
  const one = { id, title, page, icon: /^https?:/.test(icon || "") ? icon : "", thumb, sound, seconds: Math.round(seconds || about.seconds || 0), width: about.width || 0, height: about.height || 0, bytes: bytes || about.bytes || 0, name, download, at: Date.now(), of: about.of || "" };
  return change((all) => [one, ...all.filter((s) => s.id !== id)]);
}
export const dropSaved = (id) => change((all) => (id ? all.filter((s) => s.id !== id) : []));
export const putBack = (some) => change((all) => [...some, ...all].sort((a, b) => b.at - a.at));
