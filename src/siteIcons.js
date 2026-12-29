/**
 * The own icons of the sites captures come from, kept small beside them, so
 * the Gallery shows them without asking any site again. One is fetched where
 * the browser already has it from: the page somebody just captured. Never
 * from an incognito window, and none for a site without a capture.
 */
const KEY = "siteIcons"; // { host: { src, at } }
const MOST = 200;
const FRESH = 30 * 24 * 60 * 60 * 1000;
const SIZE = 48;

export function siteName(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return /^https?:$/.test(protocol) ? hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

async function dataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${blob.type};base64,${btoa(raw)}`;
}

/** Small and plain: a picture of 48 points, or the drawing itself when it is an SVG. */
async function small(url) {
  const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(6000) });
  if (!res.ok) return "";
  const blob = await res.blob();
  if (blob.size > 600_000 || !blob.size) return "";
  if (/svg/.test(blob.type)) return blob.size < 12_000 ? dataUrl(new Blob([blob], { type: "image/svg+xml" })) : "";
  const bitmap = await createImageBitmap(blob);
  const k = Math.min(1, SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return dataUrl(await canvas.convertToBlob({ type: "image/png" }));
}

/** `{ host: address of its icon }`, for the pages of SwiftSelect. */
export async function siteIcons() {
  const { [KEY]: kept = {} } = await chrome.storage.local.get(KEY);
  return Object.fromEntries(Object.entries(kept).map(([host, { src }]) => [host, src]));
}

let turn = Promise.resolve();
/** Keep the icon of this tab's site, unless there is a fresh one. Never throws. */
export function rememberIcon(tab) {
  const host = siteName(tab?.url);
  if (!host || tab.incognito || !/^(https?|data):/.test(tab.favIconUrl || "")) return turn;
  turn = turn.then(async () => {
    const { [KEY]: kept = {} } = await chrome.storage.local.get(KEY);
    if (Date.now() - (kept[host]?.at || 0) < FRESH) return;
    const src = await small(tab.favIconUrl);
    if (!src) return;
    const all = Object.entries({ ...kept, [host]: { src, at: Date.now() } }).sort((a, b) => b[1].at - a[1].at);
    await chrome.storage.local.set({ [KEY]: Object.fromEntries(all.slice(0, MOST)) });
  }).catch(() => {});
  return turn;
}
