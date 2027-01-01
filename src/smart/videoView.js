/**
 * The videos of the page in front, each on its own picture: what it is, the
 * quality it is taken in, and two keys, for all of it and for its sound. A feed
 * takes its videos away as one goes on; here they stay as long as the page does.
 * Beside them the history: what was saved, when, from where. What is being
 * fetched goes on when the panel is shut.
 *
 *   mountVideos(root, bar) → { look(tab), bar }   `bar`: { label, kinds, pick } of the one bar of the media
 */
import { white } from "../icons/index.js";
import { bead, formatRelative, icon, send, siteIcon, toast } from "../pageKit.js";
import { fileTag } from "../labels.js";
import { LINKS } from "../links.js";
import { formatBytes } from "../shared.js";
import { dayOf, make, mountBar } from "../sideParts.js";
import { barredVideo, callOf, goodWay, isBarred, jobOf, joinTwins, keepVideos, ownerOf, sortVideos, videoPath } from "../video/rules.js";
import { dropSaved, KEY, listSaved, putBack } from "../video/saved.js";
import { createStudy } from "../video/study.js";
import { getSubtitles, subtitlePath } from "../video/subtitles.js";
import { lookAt, YOUTUBE } from "../video/youtube.js";
import { jellyIn, jellyOut, slideIn } from "../jelly.js";
import { lend } from "./imageGet.js";
import { lay, leave, letGoOfLight, lightAnew, turnPage } from "./videoMotion.js";

const LOOKS = 2500;
const clock = (s) => {
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), Math.floor(s % 60)];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(sec).padStart(2, "0")}`;
};
const hostOf = (url) => URL.parse(url || "")?.hostname.replace(/^(?:www|web|m)\./, "") || "";
/** How far a download is. Shown while there is one. */
const BAR = '<div class="vd-bar" role="progressbar" aria-label="Saved so far" aria-valuemin="0" aria-valuemax="100"><i></i></div>';
const isBusy = (job) => ["waiting", "running", "saving"].includes(job?.state);
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function mountVideos(root, { label, kinds, pick }) {
  root.className = "vds";
  root.innerHTML = `<h2 class="sr-only">Videos</h2><div class="vd-jobs"></div><div class="vd-list"></div><div class="vd-old" hidden></div><div class="gif-bar vd-foot" hidden><button type="button" class="btn btn-primary" data-do="all"></button></div><div class="vd-menu" popover="manual" role="menu" aria-label="Quality"></div>`;
  const $ = (sel) => root.querySelector(sel);
  const [list, others, old, menu] = [".vd-list", ".vd-jobs", ".vd-old", ".vd-menu"].map($);
  const bar = mountBar(root, { label, kinds, find: "Search by name or site", keys: [["history", "What you saved", "recent"]] }, { pick, typed: () => draw() });
  const past = bar.el.querySelector('[data-do="history"]');
  past.addEventListener("click", () => {
    kind = kind === "saved" ? "here" : "saved";
    root.closest(".side-view")?.scrollTo({ top: 0 });
    draw();
    turnPage(kind === "saved" ? old : list, kind === "saved" ? 1 : -1);
  });
  let kind = "here";
  let tab = null;
  let jobs = [];
  /** The engine knows nothing of those that were broken off when Chrome was closed: they stay until something is done about them. */
  const hear = (all) => (jobs = [...jobs.filter((j) => j.cut && !all.some((a) => a.id === j.id)), ...all]);
  let saved = [];
  const tabs = new Map(); // tab → { doc, page, icon, kept }: what was found there
  const nowhere = { doc: "", page: "", kept: new Map(), all: [] };
  let now = nowhere;
  const choice = new Map(); // video → the height that was chosen
  const cards = new Map(); // video → its card
  const mine = new Map(); // video → its job
  const films = new Map(); // a video on YouTube → what its page says of it, in one's own copy

  // ── What the sources are ──
  const pictureOf = (url) => new Promise((done) => {
    const v = Object.assign(document.createElement("video"), { preload: "metadata", muted: true, src: url });
    const end = (said) => {
      v.onloadedmetadata = v.onerror = null;
      v.removeAttribute("src");
      v.load();
      clearTimeout(late);
      done(said);
    };
    const late = setTimeout(() => end(null), 10000);
    v.onloadedmetadata = () => end({ width: v.videoWidth, height: v.videoHeight, seconds: Number.isFinite(v.duration) ? v.duration : 0 });
    v.onerror = () => end(null);
  });
  const { study, settle, ask } = createStudy({ page: () => now.page, lend, pictureOf });
  function items() {
    const one = barredVideo(tab || { url: now.page });
    if (!one) return joinTwins(settle(now.all).map((v) => {
      const its = now.kept.get(v.id);
      const player = v.near?.length && ownerOf(v);
      if (player) its.owner = { title: player.title || v.title, poster: player.poster, width: player.width, height: player.height };
      const more = its?.owner;
      // The site's own picture of it, or else a frame of the file itself. What only lay over the
      // player may be another one's: it is shown when neither can be had.
      const guess = its?.tried || v.locked || v.sources.some((s) => s.inPage) ? [v.poster, more?.poster] : [];
      const poster = [v.sure && v.poster, its?.shot, ...guess].find((src) => src && !bad.has(src)) || "";
      return { ...v, ...more, ...(its?.named && { title: its.named }), poster, sure: !!poster && (v.sure || poster === its?.shot) };
    }));
    const film = films.get(one.id);
    return [film ? { ...one, film, title: film.title || one.title, ways: film.ways, seconds: film.seconds } : one];
  }
  /** Its page says no picture is its own: then a frame is taken out of it, once. */
  function framed(v) {
    const its = now.kept.get(v.id);
    const way = v.ways.findLast((w) => Math.min(w.height, w.width || w.height) >= 360) || v.ways[0];
    if (!its || its.asked || !way || way.inPage || v.locked) return;
    its.asked = true;
    send({ type: "video-picture", job: jobOf(v, way, { page: now.page }) }).then((said) => {
      // The list may have been read anew since: the entry as it is now.
      const kept = now.kept.get(v.id);
      if (!kept) return;
      Object.assign(kept, { tried: true, shot: said?.picture || "" });
      draw();
    }).catch(() => {});
  }
  /** Its download, also one that was begun before this panel was opened. */
  const idsOf = (v) => [v.id, ...(v.also || [])]; // one film can have been found under two
  const jobIdOf = (v) => idsOf(v).map((id) => mine.get(id)).find(Boolean) || jobs.findLast((j) => j.about?.of && idsOf(v).includes(j.about.of) && j.state !== "done")?.id;
  const wayOf = (v) => {
    const taken = idsOf(v).map((id) => choice.get(id)).find(Boolean);
    return v.ways.find((w) => String(w.height) === taken) || goodWay(v.ways);
  };

  // ── Small parts ──
  const key = (does, label, sign) => {
    const b = make("button", "ss-tray ss-tray-key", bead(sign));
    b.type = "button";
    paint(b, does, label, sign);
    return b;
  };
  function paint(b, does, label, sign) {
    if (b.dataset.sign !== sign) b.innerHTML = bead(sign);
    Object.assign(b.dataset, { do: does, tip: label, sign });
    b.setAttribute("aria-label", label);
  }
  /** The site it comes from, by its own icon. */
  function siteOf(icon, page) {
    const el = make("span", "vd-site", bead("globe"));
    el.dataset.tip = hostOf(page);
    siteIcon(el, icon);
    return el;
  }
  /** "3.1 of 6.5 MB", or without an end that is known "3.1 MB". */
  const soFar = ({ bytes, about, sound }) => {
    if (!bytes) return "";
    const [now, all] = [bytes, about?.bytes || 0].map(formatBytes);
    if (sound || !(about?.bytes > bytes)) return now;
    const unit = all.split(" ").pop();
    return now.endsWith(` ${unit}`) ? `${now.slice(0, -unit.length - 1)} of ${all}` : `${now} of ${all}`;
  };
  const saysOf = (job) => ({
    waiting: "Waits for its turn",
    running: job.offline ? "No internet. It goes on when that is back" : job.live ? `Live · ${clock(job.seconds)} · ${formatBytes(job.bytes)}` : job.bytes || job.part ? [`${Math.floor(job.part * 100)}%`, soFar(job)].filter(Boolean).join(" · ") : "Beginning…",
    saving: "Into Downloads…",
    done: "Saved",
    failed: job.error,
  })[job.state];
  /** The one key of a download: stops it, or tries again. */
  function command(b, job, label = "Save this video") {
    if (!job || job.state === "done") return paint(b, "save", label, job ? "check" : "download");
    if (job.state === "failed") return paint(b, "again", "Try again", "redo");
    b.disabled = job.state === "saving";
    paint(b, "stop", job.live && job.bytes ? "Stop and keep it" : "Stop", job.live ? "stop" : "close");
  }
  /** As much light as has come. */
  function light(el, job) {
    const on = isBusy(job);
    if (on) {
      if (el.matches(".is-full")) lightAnew(el); // saved a second time while the first light still went
      el.classList.remove("is-full");
    } else if (el.matches(".is-full")) return;
    else if (el.matches(".is-coming") && job?.state === "done") return full(el, job);
    el.classList.toggle("is-coming", on);
    el.classList.toggle("is-waiting", on && !job.live && !job.part);
    el.classList.toggle("is-live", on && !!job.live);
    el.style.setProperty("--part", !on ? 0 : job.live || !job.part ? 1 : Math.max(0.05, job.part));
    const line = el.querySelector(".vd-bar");
    line.hidden = !on;
    if (job?.part && !job.live) line.setAttribute("aria-valuenow", String(Math.floor(job.part * 100)));
    else line.removeAttribute("aria-valuenow");
    if (on && job.bytes > Number(el.dataset.bytes || 0) && !still()) el.querySelector(".vd-light").animate([{ filter: "brightness(1.5)" }, { filter: "none" }], { duration: 600, easing: "ease-out" });
    el.dataset.bytes = job?.bytes || 0;
  }

  const ending = new Set(); // downloads whose rows still let go of their light
  /** All of it is there: that is seen first, and then the light goes. */
  function full(el, job) {
    el.classList.remove("is-waiting", "is-live");
    el.classList.add("is-full");
    el.style.setProperty("--part", 1);
    el.querySelector(".vd-bar").setAttribute("aria-valuenow", "100");
    const row = el.matches(".vd-row");
    if (row) ending.add(job.id);
    letGoOfLight(el).then(async () => {
      if (!el.matches(".is-full")) return; // another one began
      if (row) await leave(el);
      ending.delete(job.id);
      const name = el.querySelector(".sg-name > h3");
      const from = name?.getBoundingClientRect().top;
      el.classList.remove("is-full", "is-coming");
      el.querySelector(".vd-bar").hidden = true;
      el.style.setProperty("--part", 0);
      el.dataset.bytes = 0;
      lightAnew(el);
      // The name sinks to where the bar was.
      const by = name && from - name.getBoundingClientRect().top;
      if (by) slideIn([name], 0, by);
      if (row) draw();
    });
  }

  // ── A video of this page ──
  const bad = new Set(); // pictures that did not come
  /** The one its site shows, or a frame of it. */
  function picture(el, v) {
    const pic = el.querySelector(".vd-pic");
    const src = v.poster || "";
    if (!v.sure) framed(v);
    pic.classList.toggle("is-empty", !src);
    if (pic.dataset.src === src.slice(-200)) return;
    pic.dataset.src = src.slice(-200);
    pic.querySelector(":scope > :is(img, .vd-sign)")?.remove();
    if (!src) return void pic.prepend(make("div", "vd-sign", bead("video")));
    const seen = Object.assign(new Image(), { src, alt: "", referrerPolicy: "no-referrer" });
    let tries = 0;
    seen.addEventListener("error", async () => {
      if (!tries++ && /^http/.test(src) && (await lend(src, now.page))) return void (seen.src = src);
      bad.add(src);
      const its = now.kept.get(v.id);
      if (its?.poster === src) Object.assign(its, { poster: "", sure: false, bad: src }); // the next one the page has is taken
      draw();
    });
    pic.prepend(seen);
  }
  function card(v) {
    let el = cards.get(v.id);
    if (!el) {
      el = make("article", "vd", `<div class="vd-pic"><i class="vd-light"></i></div><div class="sg-name" data-hue="violet"><h3></h3>${BAR}<p><span class="vd-facts" role="status"></span></p></div><div class="vd-keys"></div>`);
      el.dataset.id = v.id;
      el.querySelector("p").prepend(siteOf(tab?.favIconUrl || now.icon, v.page || now.page));
      const pill = make("button", "ss-tray vd-way", `<b></b><small></small>${icon("chevron")}`);
      pill.type = "button";
      pill.dataset.do = "ways";
      pill.setAttribute("aria-haspopup", "menu");
      pill.setAttribute("aria-expanded", "false");
      el.lastElementChild.append(pill, key("save", "Save this video", "download"), key("sound", "Save only its sound", "music"), key("moment", "Clip a moment of it", "cut"));
      cards.set(v.id, el);
    }
    const way = wayOf(v);
    const job = jobs.find((j) => j.id === jobIdOf(v));
    if (job) mine.set(v.id, job.id); // one begun on the video itself is followed to its end as well
    const had = saved.some((s) => s.of && idsOf(v).includes(s.of));
    picture(el, v);
    light(el, job);
    const state = JSON.stringify([v.title, v.ways.map((w) => [callOf(w), w.bytes]), v.seconds, v.live, v.locked, v.waits, way?.height, had, job && [job.state, job.part, job.bytes, job.seconds, job.offline, job.live]]);
    if (el.dataset.state === state) return el;
    el.dataset.state = state;
    const pic = el.querySelector(".vd-pic");
    pic.querySelector(".ss-file-tag")?.remove();
    const kindOfFile = v.locked ? "" : way ? videoPath(v, way, {}).split(".").pop() : "";
    if (kindOfFile) pic.append(fileTag(kindOfFile));
    el.querySelector("h3").textContent = v.title || "Video";
    el.querySelector("h3").dataset.tip = v.title || "";
    el.querySelector(".vd-facts").textContent = job && job.state !== "done"
      ? saysOf(job)
      : v.locked
        ? "Protected (DRM). It cannot be saved"
        : v.barred && !way
          ? "Reload its page to save it"
          : v.waits && !way
            ? "Looking at it…"
            : [had && "Saved", v.live ? "Live" : v.seconds ? clock(v.seconds) : ""].filter(Boolean).join(" · ");
    el.classList.toggle("is-failed", job?.state === "failed");
    el.classList.toggle("is-locked", !way);
    const [pill, save, sound, moment] = el.lastElementChild.children;
    el.lastElementChild.hidden = v.locked || !way;
    if (!way) return el;
    const busy = !!job && job.state !== "done";
    if (pill.hidden && !busy && !still()) for (const k of [pill, sound]) requestAnimationFrame(() => jellyIn(k, { from: "0.4 0.6", shift: "14px 0" }));
    pill.hidden = busy;
    moment.hidden = !!v.live || !v.seconds;
    moment.style.visibility = busy ? "hidden" : "";
    sound.style.visibility = busy ? "hidden" : ""; // its room stays: the key that stops it must not move away
    pill.firstElementChild.textContent = callOf(way);
    const size = way.bytes && !v.live ? formatBytes(way.bytes) : "";
    pill.children[1].textContent = size;
    pill.setAttribute("aria-label", `Quality: ${[callOf(way), size].filter(Boolean).join(", ")}. Others, and its address`);
    pill.disabled = !!v.film && v.ways.length < 2;
    save.disabled = false;
    command(save, job, v.live ? "Record this" : had ? "Save it again" : "Save this video");
    return el;
  }

  // ── What was saved, and what is on its way without a card here ──
  const rows = new Map();
  function row(it) {
    const job = it.state ? it : null;
    let el = rows.get(it.id);
    if (!el || el.dataset.old !== String(!job)) {
      el = make("article", "vd-row", `<button type="button" class="vd-small" data-do="page"><i class="vd-light"></i></button><div class="vd-what"><h3></h3>${BAR}<p class="vd-facts" role="status"></p><p class="vd-from"><span></span></p></div>`);
      Object.assign(el.dataset, { id: it.id, old: String(!job) });
      const pic = el.firstElementChild;
      Object.assign(pic.dataset, { tip: "Go to its page" });
      pic.setAttribute("aria-label", `Go to the page of ${it.title || "this video"}`);
      pic.disabled = !/^http/.test(it.page || "");
      pic.prepend(it.thumb ? Object.assign(new Image(), { src: it.thumb, alt: "" }) : make("div", "vd-sign", bead(it.sound ? "music" : "video")));
      el.querySelector(".vd-from").prepend(siteOf(it.icon, it.page));
      if (job) el.append(key("again", "Try again", "redo"), key("stop", "Stop", "close"));
      else el.append(key("folder", "Show it in its folder", "folder"), key("forget", "Take it off this list", "close"));
      rows.set(it.id, el);
    }
    const about = it.about || it;
    const size = it.sound ? "Sound" : about.height ? callOf(about) : "";
    el.querySelector("h3").textContent = it.title || (it.name || "").split("/").pop() || "Video";
    el.querySelector("h3").dataset.tip = it.title || "";
    el.querySelector(".vd-from > :last-child").textContent = [hostOf(it.page), !job && formatRelative(it.at)].filter(Boolean).join(" · ");
    const facts = job ? saysOf(job) : [size, it.seconds ? clock(it.seconds) : "", it.bytes ? formatBytes(it.bytes) : "", /\.(\w+)$/.exec(it.name)?.[1].toUpperCase()].filter(Boolean).join(" · ");
    el.querySelector(".vd-facts").textContent = it.gone ? `${facts} · moved or deleted` : facts;
    el.classList.toggle("is-failed", job?.state === "failed");
    light(el, job);
    if (job) {
      const k = el.lastElementChild;
      k.disabled = false;
      k.previousElementSibling.hidden = job.state !== "failed";
      if (job.state === "failed") paint(k, "drop", "Close", "close");
      else command(k, job);
    } else el.querySelector('[data-do="folder"]').disabled = !!it.gone;
    return el;
  }
  /**
   * On YouTube, in the version that saves nothing there: why not, with the
   * video it is about, and which version does.
   */
  let wayOut = null; // it stays the same one, or its picture would come anew at every look
  function barred(v) {
    if (wayOut?.dataset.of === (v?.id || "")) return wayOut;
    wayOut = make("section", "vd-bars", `<div class="vd-bars-what"><div class="vd-small">${v ? "" : `<div class="vd-sign">${bead("video")}</div>`}</div><div class="vd-what"><h3></h3><p class="vd-from"><span>YouTube</span></p></div></div><b>YouTube does not allow downloading</b><p>So this version saves nothing there. The open version on GitHub is the same SwiftSelect, with saving from YouTube.</p><a class="btn btn-primary" href="${LINKS.open}" target="_blank" rel="noopener noreferrer">${icon("github")}<span>Get the open version</span></a><small>Free. For your own videos, or those you may save.</small>`);
    wayOut.dataset.of = v?.id || "";
    if (v) wayOut.querySelector(".vd-small").append(Object.assign(new Image(), { src: v.poster, alt: "", referrerPolicy: "no-referrer" }));
    wayOut.querySelector("h3").textContent = v?.title || "Videos here";
    wayOut.querySelector(".vd-from").prepend(siteOf(tab?.favIconUrl || now.icon, "https://www.youtube.com"));
    return wayOut;
  }
  const nothing = (sign, head, words) => make("div", "gif-none", `${bead(sign)}<b>${head}</b><p>${words}</p>`);

  // ── All of them at once ──
  const foot = $(".vd-foot");
  let every = []; // what "Save all" takes: what is seen here, whole, and not saved or on its way already
  function footed(some) {
    every = some.filter((v) => !v.film && !v.live && !v.locked && wayOf(v) && !isBusy(jobs.find((j) => j.id === jobIdOf(v))) && !saved.some((s) => s.of && !s.sound && idsOf(v).includes(s.of)));
    foot.hidden = every.length < 2;
    root.classList.toggle("has-foot", !foot.hidden);
    if (foot.hidden) return;
    const bytes = every.reduce((sum, v) => sum + (wayOf(v).bytes || 0), 0);
    const says = `Save all ${every.length}`;
    const b = foot.firstElementChild;
    if (b.dataset.says === `${says}${bytes}`) return;
    b.dataset.says = `${says}${bytes}`;
    b.innerHTML = `${white("download")}<span>${says}</span>${bytes ? `<small>${formatBytes(bytes)}</small>` : ""}`;
  }
  async function saveAll() {
    const some = every;
    const begun = [];
    let bad = 0;
    for (const v of some) {
      const said = await save(v, false, true);
      if (said?.success) !said.direct && begun.push(said.id);
      else bad++;
    }
    const n = some.length - bad;
    if (!n) return toast("They could not be saved", { error: true });
    toast(`${n} are being saved`, { detail: bad ? `${bad} could not be begun` : "A few at a time. They go on when this is shut.", duration: 5000, ...(begun.length && { action: "Stop all", onAction: async () => {
      for (const id of begun) {
        const said = await send({ type: "video-does", does: "stop", id }).catch(() => null);
        if (said?.jobs) hear(said.jobs);
      }
      draw();
    } }) });
  }

  let order = []; // of the cards as they stand
  function draw() {
    const word = bar.input.value.trim().toLowerCase();
    const fits = (...some) => !word || some.some((s) => String(s || "").toLowerCase().includes(word));
    const all = items();
    bar.note("video", all.length ? String(all.length) : "");
    past.setAttribute("aria-pressed", String(kind === "saved"));
    past.dataset.tip = kind === "saved" ? "Back to the videos of this page" : "What you saved";
    past.setAttribute("aria-label", past.dataset.tip);
    list.hidden = kind !== "here";
    old.hidden = kind !== "saved";
    // What is done is in the history; what has a card says it there.
    const here = new Set(kind === "here" ? all.map(jobIdOf) : []);
    const kept = jobs.filter((j) => !here.has(j.id) && (j.state !== "done" || ending.has(j.id) || rows.get(j.id)?.matches(".is-coming")));
    lay(others, kept.map(row));
    if (kind === "saved") footed([]);
    if (kind === "saved") return history(saved.filter((s) => fits(s.title, s.name, s.page)));
    // No card moves away from under the pointer.
    const some = all.filter((v) => fits(v.title, v.by, v.page, ...v.sources.map((s) => s.url)));
    if (list.matches(":hover")) {
      const at = new Map(order.map((id, i) => [id, i]));
      some.sort((a, b) => (at.get(a.id) ?? 1e6) - (at.get(b.id) ?? 1e6));
    }
    order = some.map((v) => v.id);
    footed(some);
    if (!YOUTUBE && isBarred(tab?.url || now.page) && (some.length || !all.length)) return void (list.firstChild === barred(some[0]) && list.childElementCount === 1 || list.replaceChildren(wayOut));
    if (some.length) return void lay(list, some.map(card));
    const [head, words] = all.length ? ["Nothing like that here", "Try other words."] : isBarred(tab?.url || now.page) ? ["No video here yet", "Open one, and it is shown here."] : ["No videos here yet", tab ? "Start one on the page, and it comes here by itself." : "Go to a page to find its videos."];
    list.replaceChildren(nothing("video", head, words));
  }
  function history(some) {
    if (!some.length) return void old.replaceChildren(nothing("recent", saved.length ? "Nothing like that here" : "Nothing saved yet", saved.length ? "Try other words." : "The videos you save are listed here, with their page."));
    const out = [];
    let day = "";
    for (const it of some) {
      if (dayOf(it.at) !== day) {
        day = dayOf(it.at);
        const part = make("section", "sg-day", "<h2></h2>");
        part.firstElementChild.textContent = /\d/.test(day) ? `Saved in ${day}` : `Saved ${day.toLowerCase()}`;
        out.push(part);
      }
      out.at(-1).append(row(it));
    }
    const clear = Object.assign(make("button", "btn vd-clear", "Clear the history"), { type: "button" });
    clear.dataset.do = "clear";
    clear.hidden = some.length < saved.length; // it takes all of it, not only what was searched for
    old.replaceChildren(...out, clear);
  }
  /** The history as it is kept, and whether its files are still where they were put. */
  async function reread() {
    saved = await listSaved();
    draw();
    const lost = await Promise.all(saved.slice(0, 60).map(async (s) => s.download && (await chrome.downloads.search({ id: s.download }).catch(() => []))[0]?.exists === false));
    lost.forEach((gone, i) => (saved[i].gone = gone));
    if (kind === "saved" && lost.some(Boolean)) draw();
  }

  // ── The qualities of one ──
  function choose(v, from) {
    const way = wayOf(v);
    const sizes = v.ways.map((w) => `<button type="button" role="menuitemradio" data-way="${w.height}" aria-checked="${w === way}"><b>${callOf(w)}</b><span>${[w.width && w.height ? `${w.width}×${w.height}` : "", w.bytes && !v.live ? formatBytes(w.bytes) : ""].filter(Boolean).join(" · ")}</span></button>`).join("");
    const texts = v.film ? "" : (v.texts || []).slice(0, 6).map((t, i) => `<button type="button" role="menuitem" data-text="${i}">${bead("type")}<b>Subtitles</b><span></span></button>`).join("");
    const own = v.film ? "" : `<hr>${texts}<button type="button" role="menuitem" data-do="name">${bead("edit")}<b>Change its name</b></button>`;
    const more = own + (/^http/.test(way.url || "") ? `<button type="button" role="menuitem" data-do="copy">${bead("link")}<b>Copy its address</b></button><button type="button" role="menuitem" data-do="open">${bead("external")}<b>Open it by itself</b></button>` : "");
    menu.innerHTML = sizes + more;
    for (const b of menu.querySelectorAll("[data-text]")) b.lastElementChild.textContent = languageOf(v.texts[b.dataset.text]); // a site's own words
    menu.dataset.of = v.id;
    menu.getAnimations().forEach((a) => a.cancel()); // it may be on its way out, or open for another one
    opener?.setAttribute("aria-expanded", "false");
    if (!menu.matches(":popover-open")) menu.showPopover();
    opener = from;
    from.setAttribute("aria-expanded", "true");
    const at = from.getBoundingClientRect();
    const below = at.bottom + 8 + menu.offsetHeight < innerHeight - 8;
    Object.assign(menu.style, { left: `${Math.max(10, Math.min(at.left, document.documentElement.clientWidth - menu.offsetWidth - 10))}px`, top: `${below ? at.bottom + 8 : Math.max(8, at.top - 8 - menu.offsetHeight)}px`, transformOrigin: below ? "30% 0" : "30% 100%" });
    menu.querySelector('[aria-checked="true"]')?.focus();
  }
  /** "en" → "English"; else what the site calls it. */
  function languageOf({ name, lang }) {
    try {
      return (lang && new Intl.DisplayNames(["en"], { type: "language" }).of(lang)) || name;
    } catch {
      return name || lang;
    }
  }
  /** Its name becomes a field, where it stands. */
  function rename(v) {
    const el = cards.get(v.id);
    const head = el?.querySelector("h3");
    if (!head || !now.kept.has(v.id) || v.film || el.querySelector(".vd-rename")) return;
    const field = Object.assign(make("textarea", "vd-rename"), { value: v.title, rows: 2, maxLength: 160, spellcheck: false });
    field.setAttribute("aria-label", "Name of this video");
    head.after(field);
    head.hidden = true;
    field.focus();
    field.select();
    let over = false;
    const end = (keeps) => {
      if (over) return;
      over = true;
      const said = field.value.replace(/\s+/g, " ").trim();
      field.remove();
      head.hidden = false;
      // Left empty, it gets the name its page has for it again.
      // (The page was looked at again since: the entry as it is now.)
      const kept = now.kept.get(v.id);
      if (keeps && kept && said !== v.title) kept.named = said;
      if (keeps && tab) keep(tab.id, now);
      draw();
      el.querySelector(".vd-way")?.focus({ preventScroll: true });
    };
    field.addEventListener("blur", () => end(true));
    field.addEventListener("keydown", (e) => {
      e.stopPropagation(); // Escape also shuts the panel
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      end(e.key === "Enter");
    });
  }
  async function saveText(v, t) {
    const srt = await getSubtitles(t, ask).catch(() => "");
    if (!srt) return toast("These subtitles could not be read", { error: true });
    const url = URL.createObjectURL(new Blob([srt], { type: "application/x-subrip" }));
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    const said = await send({ type: "smart-save", kind: "image", url, name: subtitlePath(v, wayOf(v), t) }).catch(() => null);
    said?.success ? toast("Subtitles saved", { detail: "Beside the video, under its name" }) : toast("They could not be saved", { error: true });
  }
  /** It is drawn back into its key. */
  async function shut() {
    if (!menu.matches(":popover-open")) return;
    opener?.setAttribute("aria-expanded", "false");
    opener = null;
    await jellyOut(menu, { to: "0.7 0.3", duration: 170, into: true });
    if (!opener && menu.matches(":popover-open")) menu.hidePopover();
    if (!opener) menu.getAnimations().forEach((a) => a.cancel());
  }
  let opener = null; // the key it was opened by, while it is open
  addEventListener("pointerdown", (e) => opener && !menu.contains(e.target) && !opener.contains(e.target) && shut(), true);
  addEventListener("blur", () => opener && shut());
  root.closest(".side-view")?.addEventListener("scroll", () => opener && shut(), { passive: true });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      const from = opener;
      shut();
      return from?.focus({ preventScroll: true });
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...menu.querySelectorAll("button")];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  });
  menu.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    const v = b && items().find((one) => one.id === menu.dataset.of);
    if (!v) return;
    e.stopPropagation();
    shut();
    if (b.dataset.do === "name") return rename(v);
    if (b.dataset.text) return saveText(v, v.texts[b.dataset.text]);
    if (b.dataset.way) {
      for (const id of idsOf(v)) choice.set(id, b.dataset.way);
      draw();
    } else if (b.dataset.do === "open") chrome.tabs.create({ url: wayOf(v).url });
    else {
      await navigator.clipboard.writeText(wayOf(v).url);
      toast("Address copied");
    }
    cards.get(v.id)?.querySelector(".vd-way")?.focus({ preventScroll: true });
  });

  // ── What the person does ──
  /** `together`: one of many, for which there is one word at the end. */
  async function save(v, sound = false, together = false) {
    const way = wayOf(v);
    if (!way) return;
    const job = v.film ? { ...(sound ? way.sound : way.save), id: crypto.randomUUID() } : jobOf(v, way, { sound, tab, page: now.page });
    job.icon ||= now.icon || "";
    if (v.film) toast("It is being saved out of sight", { detail: "Go on watching. Only leave this tab open.", duration: 5000 });
    mine.set(v.id, job.id);
    jobs = [...jobs, { ...job, state: "waiting", part: 0, bytes: 0, seconds: 0, error: "" }];
    draw();
    const said = await send({ type: "video-save", job }).catch(() => null);
    if (said?.jobs) hear(said.jobs);
    if (said?.direct || !said?.success) {
      mine.delete(v.id);
      jobs = jobs.filter((j) => j.id !== job.id);
      if (!together) said?.direct ? toast("Chrome is saving it") : toast("It could not be saved", { error: true });
    }
    draw();
    return said && { ...said, id: job.id };
  }
  async function takeOff(some, what) {
    await dropSaved(some.length === 1 ? some[0].id : "");
    toast(what, { action: "Undo", onAction: () => putBack(some.map(({ gone, ...s }) => s)) });
  }
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.closest(".sg-bar, .vd-menu")) return;
    const does = b.dataset.do;
    const v = items().find((one) => one.id === b.closest(".vd")?.dataset.id);
    const id = b.closest(".vd-row")?.dataset.id || (v && jobIdOf(v));
    const was = saved.find((s) => s.id === id);
    if (does === "all") saveAll();
    else if (does === "ways" && v) b === opener ? shut() : choose(v, b);
    else if ((does === "save" || does === "sound") && v) save(v, does === "sound");
    else if (does === "moment" && v) send({ type: "video-moment", tabId: tab.id, seconds: v.seconds });
    else if (does === "page") {
      const url = (was || jobs.find((j) => j.id === id))?.page;
      if (url) chrome.tabs.create({ url });
    } else if (does === "folder" && was) was.download ? chrome.downloads.show(was.download) : chrome.downloads.showDefaultFolder();
    else if (does === "forget" && was) takeOff([was], "Taken off the list. The file stays");
    else if (does === "clear") takeOff(saved, "The history is cleared. The files stay");
    else if (id && ["stop", "drop", "again"].includes(does)) {
      const again = does === "again" && jobs.find((j) => j.id === id);
      const said = await send({ type: "video-does", does: again && !v ? "again" : does === "stop" ? "stop" : "drop", id }).catch(() => null);
      jobs = jobs.filter((j) => j.id !== id);
      if (said?.jobs) hear(said.jobs);
      if (again && v) save(v, again.sound);
      else draw();
    }
  });
  chrome.runtime.onMessage.addListener((m) => {
    if (m?.type !== "video-jobs") return;
    hear(m.jobs);
    draw();
  });
  list.addEventListener("dblclick", (e) => {
    const v = e.target.closest("h3") && items().find((one) => one.id === e.target.closest(".vd").dataset.id);
    if (v) rename(v);
  });
  chrome.storage.onChanged.addListener((changes, area) => area === "local" && changes[KEY] && reread());

  // ── Finding ──
  const nameOf = (id) => `videosOf:${id}`;
  let keeping = 0;
  /** So that they are there again when the panel is opened anew. */
  function keep(id, state) {
    clearTimeout(keeping);
    keeping = setTimeout(() => {
      // Chrome's memory for this is small, and others use it too: the first of them, as many as go in.
      let room = 1.5e6;
      const kept = state.all.filter((v) => (room -= JSON.stringify(v).length) > 0);
      chrome.storage.session.set({ [nameOf(id)]: { doc: state.doc, page: state.page, icon: state.icon, kept } }).catch(() => {});
    }, 1200);
  }
  async function find() {
    if (!tab) return;
    const [asked, state] = [tab.id, now];
    const one = barredVideo(tab);
    if (one && YOUTUBE && !films.has(one.id)) {
      const film = await lookAt(asked, send).catch(() => null);
      if (film?.seconds) films.set(one.id, film);
    }
    const said = await send({ type: "smart-videos", tabId: asked }).catch(() => null);
    if (!said?.success || !said.frames || state !== now) return;
    // Another page was loaded there. A site that only changes its address keeps what was found.
    if (said.doc !== state.doc) {
      if (state.doc) state.kept.clear();
      state.doc = said.doc;
    }
    Object.assign(state, { page: said.page, icon: tab.favIconUrl || state.icon || "" });
    state.all = keepVideos(state.kept, sortVideos(said.frames, said));
    for (const v of state.all) for (const s of v.sources.slice(0, 14)) study(s).then((news) => news && draw(), () => {});
    keep(asked, state);
    draw();
  }
  async function turnTo(next) {
    tab = next;
    if (!tab) {
      now = nowhere;
      return draw();
    }
    let state = tabs.get(tab.id);
    if (!state) {
      state = { doc: "", page: tab.url || "", icon: tab.favIconUrl || "", kept: new Map(), all: [] };
      tabs.set(tab.id, state);
      const { [nameOf(tab.id)]: was } = await chrome.storage.session.get(nameOf(tab.id)).catch(() => ({}));
      if (was) Object.assign(state, was, { kept: new Map(was.kept.map((v) => [v.id, v])) });
    }
    if (tab !== next) return; // another one by now
    now = state;
    find();
  }
  send({ type: "video-does", does: "list" }).then((said) => said?.jobs && (hear(said.jobs), draw())).catch(() => {});
  reread();
  setInterval(() => !document.hidden && root.offsetParent && find(), LOOKS);

  return {
    bar,
    look(next) {
      if (next?.id !== tab?.id || !tab) turnTo(next);
      else {
        tab = next;
        find();
      }
    },
  };
}
