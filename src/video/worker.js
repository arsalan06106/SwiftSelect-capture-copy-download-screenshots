/**
 * Videos, on the service worker's side: what a tab has of them, and the way
 * from the engine (src/video/engine.js, in the offscreen document) into Downloads.
 */
import { deepVideos, findVideos, openInPage, readFilmPage, readInPage, shutInPage } from "./find.js";
import { callOf, fewWays, fedTo, goodWay, isBarred, isMeta, isOfLength, jobOf, playedIn, pressedOf, sortVideos } from "./rules.js";
import { keepSaved, thumbOf } from "./saved.js";
import { askedOf, isSite, siteVideos, toldIn } from "./sites.js";
import { createStudy, nameOf } from "./study.js";
import { seenIn } from "./watch.js";
import { filmHandlers, filmOf } from "./youtube.js";

const quiet = () => {};
const films = new Map(); // a film of Facebook's → the versions its own page names, for as long as this worker runs

/** The same player, asked in two worlds one after the other: a feed may have changed in between. */
function twinOf(p, i, deep) {
  const same = (d) => d && d.src === p.src && Math.abs(d.seconds - p.seconds) < 0.5;
  return same(deep[i]) ? deep[i] : deep.find(same) || deep.find((d) => !d.src && !p.src && d.wide === p.shown && d.seconds === p.seconds);
}

const told = new Map(); // what a site answered of a film → { at, versions }
async function toldBy(url) {
  const was = told.get(url);
  if (was && Date.now() - was.at < 120000) return was.versions; // signed for some minutes only
  const r = await fetch(url, { credentials: "include", signal: AbortSignal.timeout(8000) }).catch(() => null);
  const versions = toldIn(r?.ok ? await r.json().catch(() => null) : null);
  told.set(url, { at: Date.now(), versions });
  if (told.size > 50) told.delete(told.keys().next().value);
  return versions;
}

/** `frame`: only that one, for the key on a video; the panel looks in all. */
async function videosOf({ tabId, frame }) {
  const target = frame === undefined ? { tabId, allFrames: true } : { tabId, frameIds: [frame] };
  // At once: a frame that never finishes loading would hold up all of them.
  const run = (func, more) => chrome.scripting.executeScript({ target, func, injectImmediately: true, ...more });
  const [frames, seen] = await Promise.all([run(findVideos).catch(() => chrome.scripting.executeScript({ target: { tabId }, func: findVideos })), seenIn(tabId)]);
  const deep = frames.some((f) => f.result?.players.length) ? await run(deepVideos, { world: "MAIN" }).catch(() => chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: deepVideos }).catch(() => [])) : [];
  // Some sites give their player no address, but have them elsewhere in the page.
  const readers = frames.some((f) => isSite(f.result?.page) && f.result.players.length) ? await run(siteVideos, { world: "MAIN" }).catch(() => []) : [];
  const top = frames.find((f) => f.frameId === 0)?.result || frames[0]?.result;
  const tabPage = top?.page || "";
  const all = await Promise.all(frames.filter((f) => f.result).map(async ({ frameId, documentId, result }) => {
    // What was asked for by a page that is not there any more is not on this one.
    const its = seen.filter((s) => s.doc === documentId);
    const pieces = its.flatMap((s) => s.piece || []);
    const deeper = deep.find((d) => d.frameId === frameId)?.result || [];
    const read = isSite(result.page) ? readers.find((d) => d.frameId === frameId)?.result || [] : [];
    const players = await Promise.all(result.players.map(async (p, i) => {
      const twin = twinOf(p, i, deeper);
      const player = { ...p, ...(twin?.poster && { poster: twin.poster, sure: true }), film: twin?.film || "", versions: (twin?.versions || []).filter((v) => !v.text || isOfLength(v.text, p.seconds)) };
      const site = twinOf(p, i, read);
      if (site) {
        player.film ||= site.film;
        player.title = site.title || player.title;
        // What the reader found is surely this player's; of the rest nobody knows.
        if (site.versions.length) player.versions = site.versions;
      }
      if (p.inPage || p.protected || p.shown < 100 || site?.versions.length) return player;
      const full = () => player.versions.some((v) => v.text);
      const film = player.film || p.links[0] || "";
      // It does not say what it plays, or only one or two files of it: its film has a page to itself, which knows all sizes.
      if (isMeta(result.page) && !full() && film) {
        if (films.has(film)) player.versions.push(...films.get(film));
        else if (frame === undefined ? p.inView : p.wanted) {
          const urls = [...new Set([...(player.film && /facebook\.com$/.test(new URL(result.page).hostname) ? [`${new URL(result.page).origin}/reel/${player.film}/`] : []), ...p.links])];
          const got = urls.length ? await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: readFilmPage, args: [urls], injectImmediately: true }).catch(() => []) : [];
          // Such a page names other films as well: only one that is just as long is this one.
          const found = (got[0]?.result || []).filter((v) => !v.text || (p.seconds && isOfLength(v.text, p.seconds))).slice(0, 1);
          if (p.seconds) films.set(film, found); // asked once, whatever it said
          if (films.size > 300) films.delete(films.keys().next().value);
          player.versions.push(...found);
        }
      }
      if (player.versions.length || /^https?:/.test(p.src)) return player;
      const passed = playedIn(player, pieces);
      if (passed) Object.assign(player, { film: player.film || passed.film, versions: [passed] });
      if (passed) return player;
      const asked = askedOf(tabPage || result.page) || askedOf(result.page);
      if (asked && !its.some((s) => !s.piece && !s.fed)) player.versions = await toldBy(asked);
      else if (!asked) {
        const fed = result.players.filter((o) => o.shown >= 100).length === 1 && fedTo(player, its);
        if (fed) player.versions = [fed];
      }
      return player;
    }));
    return { frame: frameId, ...result, players, seen: its.filter((s) => !s.piece && !s.fed) };
  }));
  return { success: true, doc: (frames.find((f) => f.frameId === 0) || frames[0])?.documentId || "", page: top?.page || "", title: top?.title || "", poster: top?.poster || "", frames: all };
}

/** How many bytes one way has: asked of its files where it is made of whole ones, or else what its rate makes. */
async function bytesOf(way) {
  if (!way.whole) return { save: way.bytes, sound: 0 };
  const size = async (url) => {
    if (!url) return 0;
    const r = await fetch(url, { credentials: "include", headers: { range: "bytes=0-0" }, signal: AbortSignal.timeout(6000) }).catch(() => null);
    r?.body?.cancel().catch(quiet);
    return r?.ok ? Number(/\/(\d+)$/.exec(r.headers.get("content-range") || "")?.[1]) || 0 : 0;
  };
  const [see, hear] = await Promise.all([size(way.whole.see), size(way.whole.hear)]);
  return { save: see ? see + hear : way.bytes, sound: hear };
}

/**
 * The video whose own badge asks. → { ways: [{ name, bytes, save, sound }], good, live }: its
 * qualities, for each what is fetched for all of it and for its sound; `good` is the one for who does not choose.
 */
async function videoOn({ tab, frameId }, { lendAddress }) {
  const film = frameId === 0 && (await filmOf(tab)); // YouTube, in one's own copy
  if (film) return { ways: film.ways.map((w) => ({ name: callOf(w), bytes: w.bytes, save: w.save, sound: w.sound })), good: film.ways.indexOf(goodWay(film.ways)), live: false };
  const said = await videosOf({ tabId: tab.id, frame: frameId });
  const [frame] = said.frames;
  const player = frame?.players.find((p) => p.wanted);
  if (!player || isBarred(frame.page)) return { why: "It cannot be saved" };
  const page = tab.url || said.page;
  const { known, study, settle } = createStudy({ page: () => page, lend: async (url, from) => (await lendAddress({ host: URL.parse(url)?.hostname, page: from })).success });
  const all = sortVideos([frame], { ...said, title: said.title || tab.title });
  await Promise.all(all.filter((v) => v.wanted || !v.shown).flatMap((v) => v.sources.slice(0, 8)).map((s) => study(s).catch(quiet)));
  const v = pressedOf(all, player, settle, (s) => known.get(nameOf(s)));
  if (v?.locked) return { why: "Protected, it cannot be saved", locked: true };
  if (!v?.ways.length) return { why: "Not found. Let it play a moment, then press again" };
  const good = goodWay(v.ways);
  const few = [...new Set([...fewWays(v.ways, 5), good])].sort((a, b) => b.height - a.height);
  const ways = few.map((way) => ({ name: callOf(way), way, save: jobOf(v, way, { tab, page }), sound: jobOf(v, way, { sound: true, tab, page }) }));
  return { ways, good: few.indexOf(good), live: v.live };
}

const inPage = async ({ tabId, frame }, func, args, world = "ISOLATED") => (await chrome.scripting.executeScript({ target: { tabId, frameIds: [frame] }, world, func, args }))[0]?.result;

/** `on` has { withOffscreen(work), saveFile(url, name), startFile(url, name) → does it come? }. */
export function videoHandlers({ withOffscreen, saveFile, startFile, lendAddress }) {
  const engine = (m) => chrome.runtime.sendMessage({ ...m, type: "offscreen-video" });
  const pictureOf = (job, wide) => withOffscreen(() => engine({ does: "picture", job, wide })).then((said) => said?.picture || "", () => "");
  const save = async ({ job }) => {
    job = { ...job, thumb: job.thumb || (await thumbOf(job.about?.poster)), about: { ...job.about, poster: "" } };
    if (job.kind === "file" && !job.sound && !job.inPage) {
      const download = await startFile(job.url, job.name);
      if (download) {
        // The history may have to wait for its picture; the person does not.
        const seen = job.thumb ? Promise.resolve(null) : pictureOf(job);
        seen.then((picture) => keepSaved({ ...job, thumb: job.thumb || picture || "" }, { download, name: job.name })).catch(quiet);
        return { success: true, direct: true };
      }
    }
    return withOffscreen(() => engine({ does: "start", job }));
  };
  return {
    ...filmHandlers,
    "smart-videos": videosOf,
    // A badge asks before it offers its keys: is there something to save, and how large is it?
    "video-look": async (_, sender) => {
      const { ways, good, live, why, locked } = await videoOn(sender, { lendAddress });
      if (!ways) return { success: false, why, locked };
      const sized = await Promise.all(ways.map(async ({ way, ...w }) => ({ ...w, bytes: live ? 0 : way ? (await bytesOf(way)).save : w.bytes })));
      return { success: true, ways: sized, good, live };
    },
    // Its key was pressed. `job` is what it was told then; without one it is looked for now.
    "video-here": async ({ sound = false, job }, sender) => {
      const found = job ? {} : await videoOn(sender, { lendAddress });
      const one = job || found.ways?.[found.good]?.[sound ? "sound" : "save"];
      if (!one) return { success: false, why: found.why };
      const id = crypto.randomUUID();
      return { ...(await save({ job: { ...one, id } })), id };
    },
    // A plain file Chrome fetches by itself, unless the site gives it only to its own pages.
    "video-save": save,
    // One of its frames, for a card whose page has no picture of it.
    "video-picture": async ({ job }) => ({ success: true, picture: await pictureOf(job, 480) }),
    "video-does": async ({ does, id }) => ((await chrome.offscreen.hasDocument()) ? engine({ does, id }) : { success: true, jobs: [] }),
    // For the engine: a video that only its page can read.
    "video-page-open": async ({ at, url }) => {
      for (const world of ["ISOLATED", "MAIN"]) {
        const got = await inPage(at, openInPage, [url], world);
        if (got) return { success: true, ...got };
      }
      return { success: false };
    },
    "video-page-part": async ({ at, url, from, to }) => ({ success: true, data: await inPage(at, readInPage, [url, from, to]) }),
    "video-page-shut": async ({ at, url }) => void (await inPage(at, shutInPage, [url]).catch(quiet)),
    "video-made": async ({ url, name, job }) => {
      const said = await saveFile(url, name);
      if (said.success && job) await keepSaved(job, { download: said.id, name: said.filename, bytes: job.bytes }).catch(quiet);
      return said;
    },
  };
}

/** Is one still being fetched? Then the offscreen document stays. */
export const fetching = async () => {
  const said = await chrome.runtime.sendMessage({ type: "offscreen-video", does: "list" }).catch(quiet);
  return !!said?.jobs?.some((j) => ["waiting", "running", "saving"].includes(j.state));
};
