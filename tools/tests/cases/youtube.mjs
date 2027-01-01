// Saving from YouTube, in one's own copy only (src/video/youtube.js), on a
// stand-in for its player: the copy here takes that page for YouTube's.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EXT, until } from "../kit.mjs";

const from = process.env.PACKED || path.join(EXT, "dist/unpacked");
const isIn = fs.existsSync(path.join(from, "src/video/youtubeHook.js"));
function copy() {
  const to = fs.mkdtempSync(path.join(os.tmpdir(), "ss-youtube-"));
  process.on("exit", () => fs.rmSync(to, { recursive: true, force: true }));
  fs.cpSync(from, to, { recursive: true });
  for (const f of ["src/video/youtube.js"]) {
    const at = path.join(to, f);
    const was = fs.readFileSync(at, "utf8");
    const now = was.replaceAll("https:\\/\\/www\\.youtube\\.com\\/(?:watch\\?|shorts\\/)", "http:\\/\\/lab\\.example\\/tube").replaceAll("*://www.youtube.com/*", "*://lab.example/tube*");
    assert.notEqual(now, was, `${f} names YouTube's pages`);
    fs.writeFileSync(at, now);
  }
  const rules = path.join(to, "src/video/rules.js");
  fs.writeFileSync(rules, fs.readFileSync(rules, "utf8").replace("youtu\\.be", "lab\\.example"));
  return to;
}
const badge = (b, p) => b.own(p, "qs-speed", (r) => { const one = r.querySelector(".speed:not([hidden])"); return one && { hidden: one.querySelector('[data-does="save"]').hidden, size: one.querySelector("var").textContent, says: one.querySelector("small").textContent }; });
const press = (b, p, does) => b.own(p, "qs-speed", (r, does) => r.querySelector(`.speed:not([hidden]) [data-does="${does}"]`).click(), does);
const saved = (b) => fs.readdirSync(b.downloads, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/\.crdownload$/.test(f.name)).map((f) => path.join(f.parentPath, f.name));
async function open(b, more = "") {
  await b.set({ videoSpeed: true });
  await until("its script", () => b.ctl.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).some((s) => s.id === "swiftselect-youtube")));
  const p = await b.open(`lab.example/tube.html${more}`);
  await until("the key", async () => (await badge(b, p))?.hidden === false, 15000);
  return p;
}
function look(file) {
  assert.equal(execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] }).toString(), "");
  const { streams, format } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", file]));
  return { kinds: streams.map((s) => s.codec_type).sort(), frames: Number(streams.find((s) => s.codec_type === "video")?.nb_read_frames || 0), seconds: Math.round(Number(format.duration)) };
}

const cases = {
  "It is gathered whole though its quality changed, picture and sound in one file, and the person is back where they were": async (b) => {
    const p = await open(b);
    assert.match((await badge(b, p)).size, /^1080p · \d(?:\.\d)? MB$/);
    await b.own(p, "qs-speed", (r) => r.querySelector(".speed:not([hidden]) .speed-size").click());
    await b.own(p, "qs-speed", (r) => [...r.querySelectorAll(".speed:not([hidden]) .speed-ways > button")].at(-1).click());
    assert.match((await badge(b, p)).size, /^360p · \d+ KB$/);
    // The person's own player is left alone: it plays on as it did.
    await p.evaluate(() => { const v = document.querySelector("video"); window.touched = []; for (const t of ["ratechange", "seeking", "volumechange", "emptied"]) v.addEventListener(t, () => window.touched.push(t)); });
    // The test's browser gives files names of its own; asked for is this one.
    await b.ctl.evaluate(() => { window.names = new Set(); chrome.runtime.onMessage.addListener((m) => m?.type === "video-jobs" && m.jobs.forEach((j) => window.names.add(j.name))); });
    await press(b, p, "save");
    await until("it to be saved", async () => /^(?:Saved|In Downloads)$/.test((await badge(b, p)).says), 40000).catch(async (err) => { throw new Error(`${err.message}: ${JSON.stringify(await badge(b, p))}`); });
    const [file] = saved(b);
    assert.match((await b.ctl.evaluate(() => [...window.names])).join(), /^Videos\/A walk by the water\.mp4$/);
    assert.deepEqual(look(file), { kinds: ["audio", "video"], frames: 200, seconds: 8 });
    const now = await p.evaluate(() => { const v = document.querySelector("video"); return [v.playbackRate, v.currentTime >= 2.5]; });
    assert.deepEqual(now, [1, true]);
    assert.deepEqual(await p.evaluate(() => [window.touched, [...new Set(window.asked)]]), [[], ["medium"]]);
    await until("its frame to be gone", () => p.evaluate(() => !document.querySelector("iframe")));
  },
  "Where it does not play in a frame, its own player does it, and is put back": async (b) => {
    const had = new Set(saved(b));
    const p = await open(b, "?v=filmalone&alone");
    await press(b, p, "save");
    await until("it to be saved", () => saved(b).some((f) => !had.has(f)), 60000).catch(async (err) => { throw new Error(`${err.message}: ${JSON.stringify(await badge(b, p))}`); });
    assert.deepEqual(look(saved(b).find((f) => !had.has(f))), { kinds: ["audio", "video"], frames: 200, seconds: 8 });
    assert.equal(await p.evaluate(() => document.querySelector("video").playbackRate), 1);
  },
  "Only its sound": async (b) => {
    const had = new Set(saved(b));
    const p = await open(b);
    await press(b, p, "sound");
    await until("its sound", () => saved(b).some((f) => !had.has(f)), 40000);
    const file = saved(b).find((f) => !had.has(f));
    assert.deepEqual([look(file).kinds, look(file).seconds], [["audio"], 8]);
  },
  "From the side panel: its size and length, how far it is, the badge says the same, and it is in the history": async (b) => {
    const had = saved(b).length;
    const p = await open(b, "?v=filmfilm");
    const w = await b.page("sidepanel.html");
    await w.evaluateOnNewDocument(() => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async (o) => (o?.active ? (await q({})).filter((t) => t.url?.includes("tube.html")) : q(o)); localStorage.setItem("sideMedia", "video"); });
    await w.setViewport({ width: 380, height: 820 });
    await w.reload();
    await w.click('[data-view="media"]');
    const facts = () => w.evaluate(() => document.querySelector(".vd .vd-facts")?.textContent || "");
    const size = () => w.evaluate(() => document.querySelector(".vd-way > small")?.textContent || "");
    await until("its size and length", async () => (await facts()) === "0:08" && /^\d+(?:\.\d)? [KM]B$/.test(await size())).catch(async (e) => { throw new Error(`${e.message}: ${await facts()}`); });
    await w.evaluate(() => { window.said = new Set(); new MutationObserver(() => { const line = document.querySelector(".vd-bar"); if (line && !line.hidden && line.ariaValueNow) window.said.add(`line ${line.ariaValueNow}`); window.said.add(document.querySelector(".vd .vd-facts")?.textContent); }).observe(document.querySelector(".vd-list"), { subtree: true, childList: true, characterData: true }); document.querySelector('.vd [data-do="save"]').click(); });
    await until("the file", () => saved(b).length > had, 40000).catch(async (e) => { throw new Error(`${e.message}: ${await facts()}`); });
    await until("said to be saved", async () => /^Saved/.test(await facts()));
    assert.ok((await w.evaluate(() => [...window.said])).some((s) => /^\d+% · /.test(s)), "it said how far it was");
    assert.ok((await w.evaluate(() => [...window.said])).some((s) => /^line [1-9]/.test(s)), "and its line grew");
    await w.click('#md-video [data-do="history"]');
    await until("its line", () => w.evaluate(() => /^360p · 0:08 · /.test(document.querySelector(".vd-old .vd-facts")?.textContent))).catch(async (e) => { throw new Error(`${e.message}: ${await w.evaluate(() => document.querySelector(".vd-old")?.innerText)}`); });
    assert.equal(await p.evaluate(() => document.querySelector("video").style.filter), "");
  },
  "A moment of it: only the pieces up to its end are gathered": async (b) => {
    const had = new Set(saved(b));
    const p = await open(b, "?v=filmfilm&slow");
    await until("half of it", () => p.evaluate(() => document.querySelector("video").currentTime > 4));
    await p.evaluate(() => { const v = document.querySelector("video"); v.muted = true; return v.play(); });
    await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="moment"]').click());
    const pane = (does, ...more) => b.own(p, "qs-moment", does, ...more);
    await until("the pane", () => pane((r) => !!r.querySelector(".moment-line")));
    await pane((r) => r.querySelector('[role="slider"][data-side="to"]').focus());
    for (let i = 0; i < 5; i++) await p.keyboard.press("PageDown"); // a second each
    const at = await pane((r) => [...r.querySelectorAll('[role="slider"]')].map((e) => Number(e.getAttribute("aria-valuenow"))));
    await p.evaluate(() => { window.most = 0; document.addEventListener("ss-film-says", (e) => (window.most = Math.max(window.most, JSON.parse(e.detail).bytes || 0))); });
    await pane((r) => r.querySelector('[data-as="video"]').click());
    await until("it to be saved", () => saved(b).some((f) => !had.has(f)), 40000).catch(async (err) => { throw new Error(`${err.message}: ${await pane((r) => r.querySelector("small").textContent)}`); });
    const its = look(saved(b).find((f) => !had.has(f)));
    assert.deepEqual([its.kinds, its.seconds], [["audio", "video"], Math.round(at[1] - at[0])]);
    const whole = ["see", "hear"].reduce((n, f) => n + fs.statSync(path.join(EXT, `tools/tests/site/video/meta/${f}.mp4`)).size, 0);
    assert.ok((await p.evaluate(() => window.most)) < whole * 0.9, `not all of it was fetched: ${await p.evaluate(() => window.most)} of ${whole} for ${at}`);
  },
  "A moment from its middle: what lies before it is not fetched either": async (b) => {
    const had = new Set(saved(b));
    const p = await open(b, "?v=filmfilm&slow");
    await until("most of it", () => p.evaluate(() => document.querySelector("video").currentTime > 6.5));
    await p.evaluate(() => { window.most = 0; document.addEventListener("ss-film-says", (e) => (window.most = Math.max(window.most, JSON.parse(e.detail).bytes || 0))); });
    await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="moment"]').click());
    const pane = (does, ...more) => b.own(p, "qs-moment", does, ...more);
    await until("the pane", () => pane((r) => !!r.querySelector(".moment-line")));
    await pane((r) => r.querySelector('[role="slider"][data-side="from"]').focus());
    for (let i = 0; i < 4; i++) await p.keyboard.press("PageUp");
    const at = await pane((r) => [...r.querySelectorAll('[role="slider"]')].map((e) => Number(e.getAttribute("aria-valuenow"))));
    assert.ok(at[0] > 2.5, String(at));
    await pane((r) => r.querySelector('[data-as="video"]').click());
    await until("it to be saved", () => saved(b).some((f) => !had.has(f)), 40000).catch(async (err) => { throw new Error(`${err.message}: ${await pane((r) => r.querySelector("small").textContent)}`); });
    const its = look(saved(b).find((f) => !had.has(f)));
    assert.deepEqual(its.kinds, ["audio", "video"]);
    assert.ok(Math.abs(its.frames / 25 - (at[1] - at[0])) < 0.1, `${its.frames} frames for ${at}, of ${await p.evaluate(() => window.most)} bytes`);
    const whole = ["see", "hear"].reduce((n, f) => n + fs.statSync(path.join(EXT, `tools/tests/site/video/meta/${f}.mp4`)).size, 0);
    assert.ok((await p.evaluate(() => window.most)) < whole - 50000, "what is before it was left out");
  },
  "A protected one says so": async (b) => {
    const p = await open(b, "?v=filmfilm&locked");
    await press(b, p, "save");
    await until("why not", async () => /Protected/.test((await badge(b, p)).says));
  },
};

/** Nothing of it is in what Chrome's store gets, and nothing to test then. */
export const youtube = { name: "youtube", cases: isIn ? cases : {}, options: () => ({ packed: copy() }) };

// ── In what Chrome's store gets: nothing is saved there, and it says who does ──
function without() {
  const to = fs.mkdtempSync(path.join(os.tmpdir(), "ss-barred-"));
  process.on("exit", () => fs.rmSync(to, { recursive: true, force: true }));
  fs.cpSync(from, to, { recursive: true });
  fs.copyFileSync(path.join(EXT, "src/video/youtube.off.js"), path.join(to, "src/video/youtube.js"));
  return to;
}
export const youtubeOff = {
  name: "youtube barred",
  options: () => ({ packed: without() }),
  cases: {
    "It says that YouTube does not allow it, shows the video small, and leads to the open version": async (b) => {
      await b.open("lab.example/video.html"); // a page that lets extensions in, said to be YouTube's
      const w = await b.page("sidepanel.html");
      await w.setRequestInterception(true);
      const photo = fs.readFileSync(path.join(EXT, "tools/store-assets-v2/images/editorial_nordic_fjord_1795345825548.jpg"));
      w.on("request", (r) => (/^https:\/\/i\.ytimg\.com\//.test(r.url()) ? r.respond({ contentType: "image/jpeg", body: photo }) : r.continue()));
      await w.evaluateOnNewDocument(() => {
        const q = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async (o) => (o?.active ? [{ ...(await q({})).find((t) => t.url?.includes("lab.example")), url: window.name || "https://www.youtube.com/watch?v=aqz-KE-bpKQ", title: "A walk by the water - YouTube", favIconUrl: "" }] : q(o));
        localStorage.setItem("sideMedia", "video");
      });
      await w.setViewport({ width: 380, height: 760 });
      const look = async (theme, name = theme) => {
        await b.set({ userTheme: theme });
        await w.reload();
        await w.click('[data-view="media"]');
        await until("the section", () => w.evaluate(() => document.querySelector(".vd-bars")?.checkVisibility())).catch(async (e) => { if (process.env.SHOTS) await w.screenshot({ path: `${process.env.SHOTS}/barred-none.png` }); throw e; });
        await new Promise((r) => setTimeout(r, 900));
        if (process.env.SHOTS) await w.screenshot({ path: `${process.env.SHOTS}/barred-${name}.png` });
      };
      await look("dark");
      await look("light");
      const said = await w.evaluate(() => { const s = document.querySelector(".vd-bars"); const i = s.querySelector("img"); return { head: s.querySelector("b").textContent, title: s.querySelector("h3").textContent, to: s.querySelector("a").href, wide: i.getBoundingClientRect().width, there: i.naturalWidth > 0, cards: document.querySelectorAll(".vd, .vd-keys").length, over: document.documentElement.scrollWidth > innerWidth }; });
      assert.deepEqual(said, { head: "YouTube does not allow downloading", title: "A walk by the water", to: "https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots#install-the-open-version", wide: 104, there: true, cards: 0, over: false });
      // It stays as it is while the page is looked at again and again.
      await w.evaluate(() => (document.querySelector(".vd-bars").mark = true));
      await new Promise((r) => setTimeout(r, 5500));
      assert.ok(await w.evaluate(() => document.querySelector(".vd-bars").mark), "not made anew");
      await w.evaluate(() => (window.name = "https://www.youtube.com/"));
      await look("light", "home");
      assert.equal(await w.evaluate(() => document.querySelector(".vd-bars h3").textContent), "Videos here");
    },
  },
};
