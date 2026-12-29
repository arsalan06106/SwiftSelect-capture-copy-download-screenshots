/**
 * The key on an image was pressed (imageKey.js): of that one picture the largest
 * there is goes to Downloads, under the name and in the folder the person chose
 * for images. Runs in the service worker.
 *
 *   saveHere({ url, alt, wide }, { tabId, frame, page }, { imagesOf, readImage, lend, download })
 */
import { getSettings } from "../settings.js";
import { imagePath, keysOf, largerOf, MIME_EXT, sameKey } from "./imageRules.js";

const TRIES = 5;
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const quiet = () => null;

const dataOf = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/jpeg"};base64,${btoa(text)}`;
};
const widthOf = (blob) => createImageBitmap(blob).then((b) => (b.close(), b.width), () => 0);
async function asType(blob, type) {
  if (!MIME[type] || blob.type === MIME[type]) return blob;
  const picture = await createImageBitmap(blob).catch(quiet);
  if (!picture) return blob; // a drawing has no pixels of its own
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const g = canvas.getContext("2d");
  if (type === "jpg") {
    g.fillStyle = "#fff"; // JPG has no see-through
    g.fillRect(0, 0, picture.width, picture.height);
  }
  g.drawImage(picture, 0, 0);
  return canvas.convertToBlob({ type: MIME[type], quality: 0.94 });
}

export async function saveHere({ url, alt = "", wide = 0 }, { tabId, frame, page }, { imagesOf, readImage, lend, download }) {
  const get = async (from) => {
    const ask = () => fetch(from, { credentials: "include", signal: AbortSignal.timeout(25000) }).then(async (r) => {
      const blob = r.ok ? await r.blob() : null;
      return blob?.size && !/^(?:text|application\/json)/.test(blob.type) ? blob : null;
    }).catch(quiet);
    if (/^data:/.test(from)) return ask();
    const got = from.startsWith("blob:") ? null : (await ask()) || ((await lend({ host: URL.parse(from)?.hostname, page }).catch(quiet))?.success && (await ask()));
    if (got) return got;
    const said = await readImage({ tabId, frame, url: from }).catch(quiet);
    return said?.data ? fetch(said.data).then((r) => r.blob()) : null;
  };
  // Other versions of it: those on the page and in its data, and those its host can be asked for.
  const { all = [] } = (await imagesOf({ tabId, who: crypto.randomUUID() }).catch(quiet)) || {};
  const keys = keysOf(all);
  const it = all.find((i) => i.url === url);
  const mine = it ? keys.get(it) : sameKey(url);
  const size = (i) => Math.max(i.width || 0, i.height || 0);
  const others = all.filter((i) => i.url !== url && keys.get(i) === mine && size(i) > Math.max(wide, it ? size(it) : 0)).sort((a, b) => size(b) - size(a)).map((i) => i.url);
  const seen = new Set();
  let best = null;
  for (const from of [...others.slice(0, 2), ...largerOf(others[0] || url), ...(others[0] ? largerOf(url) : [])].slice(0, TRIES)) {
    if (seen.has(from) || seen.add(from).size > TRIES) continue;
    const blob = await get(from);
    const across = blob ? await widthOf(blob) : 0;
    if (across > (best?.across || wide)) best = { blob, across, from };
    if (best && best.from === others[0] && !largerOf(others[0]).length) break;
  }
  const blob = best?.blob || (await get(url));
  if (!blob) return { success: false };
  const s = await getSettings();
  const made = await asType(blob, s.imageType);
  const name = imagePath({ url: /^https?:/.test(best?.from || url) ? best?.from || url : "", alt: alt || it?.alt || "" }, { page, folder: s.imageFolder, bySite: s.imageBySite, names: s.imageNames === "own" ? "own" : "site", word: s.imageWord, ext: MIME_EXT[made.type] || "" });
  await download(await dataOf(made), name);
  return { success: true, width: best?.across || wide };
}
