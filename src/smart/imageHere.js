/**
 * The key on an image (imageKey.js): of that one picture the largest there is is
 * found as the pointer comes to the key, so that it can say how large it is, and
 * goes to Downloads or the clipboard at the press, under the name and in the folder the person
 * chose for images. Runs in the service worker.
 *
 *   lookHere({ url, wide }, { tabId, frame, page }, with)   → { width, height, type, bytes }
 *   saveHere({ url, alt, wide }, …, with)                   the same, and saves it
 *   pngOf(…)                                                the same as a PNG, for the clipboard: a data URL, or ""
 *   with: { imagesOf, readImage, lend, download }
 */
import { getSettings } from "../settings.js";
import { imagePath, keysOf, knowsHost, largerOf, MIME_EXT, sameKey } from "./imageRules.js";

const TRIES = 6;
const KEEPS = 8; // pictures at hand
const SCAN = 20000; // a look through a page holds this long
const FRESH = 180000;
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const quiet = () => null;

const dataOf = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/jpeg"};base64,${btoa(text)}`;
};
const sizeOf = (blob) => createImageBitmap(blob).then((b) => { const size = [b.width, b.height]; b.close(); return size; }, () => [0, 0]);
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

/** What the page has to offer, for all its pictures at once: one after the other is asked for, and the look itself is what takes long. */
const scans = new Map(); // tab → { at, page, it: Promise of its images }
function offers({ tabId, page }, url, imagesOf) {
  const look = () => {
    const one = { at: Date.now(), page, it: imagesOf({ tabId, who: crypto.randomUUID() }).then((r) => r?.all || [], () => []) };
    scans.set(tabId, one);
    setTimeout(() => scans.get(tabId) === one && scans.delete(tabId), SCAN).unref?.();
    return one.it;
  };
  const was = scans.get(tabId);
  if (!was || was.page !== page || Date.now() - was.at > SCAN) return look();
  // It may have come to the page since.
  return was.it.then((all) => (all.some((i) => i.url === url) || Date.now() - was.at < 1500 ? all : look()));
}

async function find({ url, wide = 0 }, { tabId, frame, page }, { imagesOf, readImage, lend }) {
  /** `guess`: nobody has said that it exists, so a plain no is believed, and it is not waited for long. */
  const get = async (from, { guess = false, signal = null } = {}) => {
    let no = false;
    const ask = () => fetch(from, { credentials: "include", signal: AbortSignal.any([AbortSignal.timeout(guess ? 12000 : 25000), ...(signal ? [signal] : [])]) }).then(async (r) => {
      no = [400, 404, 410].includes(r.status);
      const blob = r.ok ? await r.blob() : null;
      return blob?.size && !/^(?:text|application\/json)/.test(blob.type) ? blob : null;
    }).catch(quiet);
    if (/^data:/.test(from)) return ask();
    const got = from.startsWith("blob:") ? null : (await ask()) || (!(guess && no) && !signal?.aborted && (await lend({ host: URL.parse(from)?.hostname, page }).catch(quiet))?.success && (await ask()));
    if (got || guess) return got || null;
    const said = await readImage({ tabId, frame, url: from }).catch(quiet);
    return said?.data ? fetch(said.data).then((r) => r.blob()) : null;
  };
  let best = null;
  const weigh = async (from, blob) => {
    const [width, height] = blob ? await sizeOf(blob) : [0, 0];
    if (width > (best?.width || 0)) best = { blob, width, height, from };
    return width;
  };
  /** All are asked for at once, and looked at in their order; `enough(width, from)`: the others are not needed. */
  const among = async (list, enough) => {
    const stop = new AbortController();
    const all = list.slice(0, TRIES).map((from) => [from, get(from, { guess: true, signal: stop.signal })]);
    for (const [from, it] of all) if (enough(await weigh(from, await it), from)) break;
    stop.abort();
  };
  // Where a host's own way to the largest is known, that is asked for at once.
  // What the page shows may be told in smaller pixels than it has (a sharp screen),
  // so nothing is said of it by its width alone.
  const sure = knowsHost(url);
  const shown = sure ? null : get(url); // it is needed anyway where nothing larger is found
  if (sure) await among(largerOf(url), (width) => width && width >= wide);
  if (!best || best.width <= wide) {
    // Other versions of it: those on the page and in its data, and those its host can be asked for.
    const all = await offers({ tabId, page }, url, imagesOf);
    const keys = keysOf(all);
    const it = all.find((i) => i.url === url);
    const mine = it ? keys.get(it) : sameKey(url);
    const size = (i) => Math.max(i.width || 0, i.height || 0);
    const others = all.filter((i) => i.url !== url && keys.get(i) === mine && size(i) > Math.max(wide, it ? size(it) : 0)).sort((a, b) => size(b) - size(a)).map((i) => i.url);
    const list = [...new Set([...others.slice(0, 2), ...largerOf(others[0] || url), ...(others[0] && !sure ? largerOf(url) : [])])].filter((from) => from !== url);
    await among(list, (width, from) => width && from === others[0] && !largerOf(from).length);
  }
  // Only what is larger than what is shown is taken for it; the shown one itself is always there.
  if (!best || best.width <= wide) {
    const was = best;
    best = null;
    await weigh(url, await (shown || get(url)));
    if (!best || was?.width > best.width) best = was || best;
  }
  return best;
}

const found = new Map(); // picture → { at, it: Promise }
async function whole(m, where, tools) {
  const { imageType } = await getSettings();
  const key = `${imageType} ${m.url}`;
  let one = found.get(key);
  if (!one || Date.now() - one.at > FRESH) {
    one = { at: Date.now(), it: find(m, where, tools).then(async (best) => best && { ...best, made: await asType(best.blob, imageType) }) };
    // What did not come is asked for again the next time.
    one.it.then((best) => best || found.delete(key), () => found.delete(key));
  }
  found.delete(key);
  found.set(key, one);
  if (found.size > KEEPS) found.delete(found.keys().next().value);
  return one.it;
}

const told = ({ width, height, made }) => ({ success: true, width, height, type: MIME_EXT[made.type] || "", bytes: made.size });

export async function lookHere(m, where, tools) {
  const best = await whole(m, where, tools).catch(quiet);
  return best ? told(best) : { success: false };
}

export async function saveHere(m, where, tools) {
  const best = await whole(m, where, tools).catch(quiet);
  if (!best) return { success: false };
  const s = await getSettings();
  const name = imagePath({ url: /^https?:/.test(best.from) ? best.from : /^https?:/.test(m.url) ? m.url : "", alt: m.alt || "" }, { page: where.page, folder: s.imageFolder, bySite: false, names: s.imageNames === "own" ? "own" : "site", word: s.imageWord, ext: MIME_EXT[best.made.type] || "" });
  await tools.download(await dataOf(best.made), name);
  return told(best);
}

export async function pngOf(m, where, tools) {
  const best = await whole(m, where, tools).catch(quiet);
  const png = best && (await asType(best.blob, "png").catch(quiet));
  return png?.type === "image/png" ? dataOf(png) : "";
}
