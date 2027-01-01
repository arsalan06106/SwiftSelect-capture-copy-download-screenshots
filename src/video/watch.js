/**
 * Which videos a tab has asked for. A stream's list is asked for once, when it
 * begins, so it is noted as it goes by: its address only, in Chrome's memory
 * for this session, until the tab is closed. Nothing is read or held back.
 *
 * Facebook and Instagram fetch a film piece by piece out of whole files, one of
 * the picture and one of the sound. Without the piece in it, the address is that
 * of the file, and it says whose it is: a `piece`, of the film with that number.
 *
 * A site may hand one whole file to its player part by part (`fed`): only used
 * where nothing else is known of a player (fedTo() in rules.js).
 *
 *   watchVideos()        begin; to be called as the service worker starts
 *   seenIn(tabId)        → [{ url, type, bytes, doc, at, piece }]
 *   pieceOf(url)         → { url, film, sound, seconds, rate }, or null
 */
const quiet = () => {};
const MOST = 200;
const LISTS = ["*://*/*.m3u8*", "*://*/*.mpd*", "*://*/*m3u8*"];
const PIECES = ["*://*.fbcdn.net/*bytestart=*", "*://*.cdninstagram.com/*bytestart=*"];
const FED = ["*://*/*.mp4*", "*://*/*.m4s*", "*://*/*.webm*", "*://*/*mime=video*", "*://*/*mime_type=video*"];
const key = (tabId) => `videos:${tabId}`;
const fresh = new Map(); // tab → addresses noted while this worker runs

export function pieceOf(url) {
  const u = URL.parse(url);
  if (!u?.searchParams.has("bytestart")) return null;
  try {
    const its = JSON.parse(atob(u.searchParams.get("efg").replace(/-/g, "+").replace(/_/g, "/")));
    u.searchParams.delete("bytestart");
    u.searchParams.delete("byteend");
    return { url: u.href, film: String(its.video_id || its.xpv_asset_id || ""), sound: /audio/.test(its.vencode_tag || ""), seconds: Number(its.duration_s) || 0, rate: Number(its.bitrate) || 0 };
  } catch {
    return null;
  }
}

const FILE = /^(?:video\/(?:mp4|webm)|audio\/(?:mp4|webm)|application\/octet-stream|binary\/octet-stream)$/;
let turn = Promise.resolve();
/** What is kept of an answer, or null when it is nothing to save a video from. */
export function notedOf(d, piece = pieceOf(d.url)) {
  const head = (name) => d.responseHeaders?.find((h) => h.name.toLowerCase() === name)?.value || "";
  const type = head("content-type").split(";")[0].toLowerCase();
  if (d.type === "media" && /^(?:audio|image|text)\//.test(type) && !/mpegurl/.test(type)) return null;
  const fed = !piece && d.type === "xmlhttprequest" && FILE.test(type); // one of Facebook's says itself whose it is, whatever it is sent as
  if (fed && !(d.statusCode === 206 && Number(/\/(\d+)$/.exec(head("content-range"))?.[1]) > 300000)) return null; // a piece that is a file of its own
  return { url: piece?.url || d.url, type, bytes: piece ? 0 : Number(/\/(\d+)$/.exec(head("content-range"))?.[1] || head("content-length")) || 0, doc: d.documentId || "", at: d.timeStamp, ...(fed && { fed }), ...(piece && { piece }) };
}
function note(d) {
  if (d.tabId < 0 || d.statusCode >= 400 || d.url.startsWith(chrome.runtime.getURL(""))) return;
  const seen = fresh.get(d.tabId) || fresh.set(d.tabId, new Set()).get(d.tabId);
  const piece = pieceOf(d.url);
  const url = piece?.url || d.url;
  const mark = `${d.documentId || ""} ${url}`;
  if (seen.has(mark)) return; // a live list comes by every few seconds
  if (seen.size > 2000) seen.clear();
  seen.add(mark);
  const one = notedOf(d, piece);
  if (!one) return;
  turn = turn.then(async () => {
    const { [key(d.tabId)]: was = [] } = await chrome.storage.session.get(key(d.tabId));
    const all = [...was.filter((w) => w.url !== one.url), one];
    // A list is asked for once, what is handed over in parts has hundreds of addresses: those go first.
    while (all.length > MOST) all.splice(Math.max(0, all.findIndex((w) => w.fed)), 1);
    await chrome.storage.session.set({ [key(d.tabId)]: all });
  }).catch(quiet);
}

export function watchVideos() {
  chrome.webRequest.onResponseStarted.addListener(note, { urls: ["<all_urls>"], types: ["media"] }, ["responseHeaders"]);
  chrome.webRequest.onResponseStarted.addListener(note, { urls: LISTS, types: ["xmlhttprequest", "other"] }, ["responseHeaders"]);
  chrome.webRequest.onResponseStarted.addListener(note, { urls: PIECES, types: ["xmlhttprequest", "other"] }, ["responseHeaders"]);
  chrome.webRequest.onResponseStarted.addListener(note, { urls: FED, types: ["xmlhttprequest"] }, ["responseHeaders"]);
  chrome.tabs.onRemoved.addListener((tabId) => {
    fresh.delete(tabId);
    turn = turn.then(() => chrome.storage.session.remove([key(tabId), `videosOf:${tabId}`])).catch(quiet);
  });
}

export const seenIn = async (tabId) => (await turn, (await chrome.storage.session.get(key(tabId)))[key(tabId)] || []);
