/**
 * Saving from YouTube, for the open version of SwiftSelect only: `npm run package`
 * has it, `npm run package:store` puts youtube.off.js in the place of this file
 * and leaves youtubeHook.js out, so nothing of it is in what Chrome's store gets.
 *
 * YouTube names no file: the pieces are kept as its own player gets them, while
 * a second one, out of sight, goes through the film (youtubeHook.js). To
 * everything else it is a download like any other, a job of the kind "film".
 *
 *   YOUTUBE            is it in here?
 *   SCRIPTS            what is registered for its pages
 *   filmOf(tab)        → { title, seconds, ways: [{ height, width, bytes, save, sound }] }, two jobs for each quality; null where no film is
 *   lookAt(tabId, send)  the same, asked by the side panel
 *   filmHandlers       messages for the service worker
 *   gather(job, send)  in the engine: → { url, soundUrl }, two files in the page's memory
 *   heard(message)     in the engine: what the page says meanwhile
 */
import { barredVideo, jobOf, nameOfPage } from "./rules.js";

export const YOUTUBE = true;
export const SCRIPTS = [{ id: "swiftselect-youtube", js: ["src/video/youtubeHook.js"], matches: ["*://www.youtube.com/*"], runAt: "document_start", world: "MAIN", allFrames: true }];
const isFilmPage = (url) => /^https:\/\/www\.youtube\.com\/(?:watch\?|shorts\/)/.test(url);
const SILENT = 150000; // a page in the background may be quiet for a minute

/** Run in the page: hands an order to youtubeHook.js and its answers back. */
function talk(does, id, pick, span) {
  return new Promise((done) => {
    let there = false;
    const end = (said) => {
      document.removeEventListener("ss-film-says", on);
      if (does === "go") chrome.runtime.sendMessage({ type: "offscreen-video", does: "heard", id, ...said }).catch(() => {});
      done(said);
    };
    const on = (e) => {
      const said = JSON.parse(e.detail || "{}");
      if (said.id !== id) return;
      there = true;
      if (said.part >= 0) chrome.runtime.sendMessage({ type: "offscreen-video", does: "heard", id, part: said.part, bytes: said.bytes }).catch(() => {});
      else end(said);
    };
    document.addEventListener("ss-film-says", on);
    document.dispatchEvent(new CustomEvent(`ss-film-${does}`, { detail: does === "go" ? JSON.stringify({ id, pick, span }) : id }));
    if (does === "stop") return end({});
    setTimeout(() => there || end({ why: "Reload the video's page, then try again" }), 2500);
  });
}
const ask = async ({ tabId }, does, id, pick = "", span = null) => (await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: talk, args: [does, id, pick, span], injectImmediately: true }))[0]?.result;

export async function filmOf(tab) {
  if (!tab?.id || !isFilmPage(tab.url)) return null;
  const about = (await ask({ tabId: tab.id }, "about", crypto.randomUUID()).catch(() => null)) || {};
  const title = about.title || nameOfPage(tab.title, tab.url).replace(/ - YouTube$/, "");
  const video = { ...(barredVideo(tab) || {}), title, seconds: about.seconds || 0, page: tab.url };
  // Which size its player really got is known at the end: the name does not say one.
  const job = (way, sound) => ({ ...jobOf(video, { ...way, height: 0 }, { sound, tab, page: tab.url }), pick: way.pick, inPage: { tabId: tab.id, frame: 0 } });
  const ways = (about.ways?.length ? about.ways : [{ pick: "", width: 0, height: 0, bytes: 0 }]).map((w) => ({ ...w, kind: "film", url: "" }));
  return { title, seconds: video.seconds, ways: ways.map((w) => ({ ...w, save: job(w, false), sound: job(w, true) })) };
}
/** For the side panel: what `filmOf` says of a tab. */
export const lookAt = (tabId, send) => send({ type: "video-film", tabId });
export const filmHandlers = {
  "video-film": async ({ tabId }) => {
    const film = await filmOf(await chrome.tabs.get(tabId));
    return film ? { success: true, ...film } : { success: false };
  },
  "video-film-go": ({ at, id, pick, span }) => (ask(at, "go", id, pick, span).catch(() => chrome.runtime.sendMessage({ type: "offscreen-video", does: "heard", id, why: "Its page was closed. Open it, then try again" }).catch(() => {})), { success: true }),
  "video-film-stop": ({ at, id }) => ask(at, "stop", id).then(() => ({ success: true }), () => ({ success: false })),
};

const runs = new Map(); // job → what hears of it
export function heard({ id, ...said }) {
  runs.get(id)?.(said);
}
export function gather(job, send, tell) {
  return new Promise((done, fail) => {
    let late = 0;
    const end = (work) => {
      clearTimeout(late);
      runs.delete(job.id);
      work();
    };
    const wait = () => {
      clearTimeout(late);
      late = setTimeout(() => end(() => fail(new Error("Its page was closed. Open it, then try again"))), SILENT);
    };
    runs.set(job.id, (said) => {
      if (said.done) return end(() => done(said.done));
      if (said.why) return end(() => fail(new Error(said.why)));
      wait();
      Object.assign(job, { part: said.part, bytes: said.bytes || 0 });
      tell();
    });
    job.ended.signal.addEventListener("abort", () => (send({ type: "video-film-stop", at: job.inPage, id: job.id }), end(() => fail(new Error("Stopped")))), { once: true });
    wait();
    send({ type: "video-film-go", at: job.inPage, id: job.id, pick: job.pick, span: job.moment ? { from: job.moment.from, to: job.moment.to } : null });
  });
}
