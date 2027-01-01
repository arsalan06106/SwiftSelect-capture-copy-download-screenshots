// The videos of a page: found, their qualities told, and each made one whole
// file. ffmpeg looks at what was saved: it reads every picture and sound of it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { until } from "../kit.mjs";

async function panel(b, ...plays) {
  const p = plays[0] === null ? null : await b.open(`lab.example/video.html?${plays.map((u) => `play=${encodeURIComponent(u)}`).join("&")}`);
  const comes = new Promise((done) => b.browser.once("targetcreated", async (t) => done(await t.page())));
  await b.ctl.evaluate(() => chrome.windows.create({ url: "sidepanel.html", type: "popup", width: 400, height: 860 }));
  const w = await comes;
  await w.evaluateOnNewDocument(() => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async (o) => (o?.active ? (await q({})).filter((t) => t.url?.includes("lab.example")) : q(o)); });
  await w.setViewport({ width: 380, height: 820 });
  await until("the panel's own page", () => w.evaluate(() => location.protocol === "chrome-extension:" && document.readyState === "complete").catch(() => false));
  await w.evaluate(() => localStorage.setItem("sideMedia", "video"));
  await w.reload();
  await w.click('[data-view="media"]');
  return { p, w };
}
const cards = (w) => w.evaluate(() => [...document.querySelectorAll(".vd")].map((e) => {
  const [, ways = []] = JSON.parse(e.dataset.state || "[]");
  const busy = /^(?:stop|again)$/.test(e.querySelector(".vd-keys").lastElementChild.dataset.do);
  return { title: e.querySelector("h3").textContent, facts: e.querySelector(".vd-facts").textContent, ways: ways.map(([name]) => name), tag: e.querySelector(".ss-file-tag")?.textContent || "", site: e.querySelector(".vd-site img")?.naturalWidth || 0, picture: e.querySelector(".vd-pic > img")?.src || "", busy };
}));
const ready = (w, what = (c) => c.ways.length) => until("the video", async () => (await cards(w)).some(what), 12000).catch(async (err) => { throw new Error(`${err.message}: ${JSON.stringify(await cards(w))} ${await w.evaluate(() => document.querySelector(".vds")?.textContent)}`); });
const press = (w, sel) => w.evaluate((sel) => document.querySelector(sel).click(), sel);
const history = (w) => w.evaluate(() => [...document.querySelectorAll(".vd-old .vd-row")].map((e) => [e.querySelector("h3").textContent, e.querySelector(".vd-facts").textContent, e.querySelector(".vd-from").textContent.trim(), !!e.querySelector(".vd-small img")]));
const files = (b) => fs.readdirSync(b.downloads, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/\.crdownload$/.test(f.name)).map((f) => path.join(f.parentPath, f.name));
/** What ffmpeg finds in it; it throws if one piece of it cannot be read. */
function look(file) {
  const errors = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] }).toString();
  assert.equal(errors, "");
  const { streams, format } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", file]));
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  return { size: v ? `${v.width}x${v.height}` : "", frames: Number(v?.nb_read_frames || 0), sound: a ? Math.round(Number(a.duration)) : 0, seconds: Math.round(Number(format.duration)), box: format.format_name };
}
/** The names the extension asks for. Driven like this, Chrome writes each file under a name of its own. */
async function asked(b) {
  const worker = await (await b.browser.waitForTarget((t) => t.type() === "service_worker")).worker();
  await worker.evaluate(() => {
    self.askedNames = [];
    self.realDownload ||= chrome.downloads.download.bind(chrome.downloads);
    chrome.downloads.download = (o) => (self.askedNames.push(o.filename), self.realDownload(o));
  });
  return () => worker.evaluate(() => self.askedNames);
}
const saved = async (w, b, n = 1) => {
  await until("the file", () => files(b).length === n, 20000).catch(async (err) => { throw new Error(`${err.message}: ${JSON.stringify(w && (await cards(w)))}`); });
  return files(b).map(look);
};

export const video = {
  "A stream with its sound apart: one video, its sizes, saved whole; then its sound alone": async (b) => {
    const { w } = await panel(b, "/video/sep/master.m3u8");
    await ready(w, (c) => c.ways.length === 2 && /0:08/.test(c.facts));
    const [one, ...more] = await cards(w);
    assert.equal(more.length, 0, "the lists of its sizes are not videos of their own");
    assert.deepEqual([one.title, one.ways], ["A walk by the water", ["360p", "180p"]]);
    await press(w, '[data-do="save"]');
    assert.deepEqual(await saved(w, b), [{ size: "640x360", frames: 200, sound: 8, seconds: 8, box: "mov,mp4,m4a,3gp,3g2,mj2" }]);
    await until("said to be saved", async () => /^Saved · 0:08/.test((await cards(w))[0].facts));
    assert.ok(one.site > 0 && one.tag === "MP4", "the icon of its site, and what file it is");
    await press(w, '.vd [data-do="sound"]');
    const all = await saved(w, b, 2);
    assert.ok(all.some((f) => f.size === "" && f.sound === 8), JSON.stringify(all));
    assert.match(await w.evaluate(() => document.querySelector(".vd-way > small").textContent), /^\d+(?:\.\d)? [KM]B$/, "its size stands beside its quality");
    // The smaller size, from the menu of its qualities.
    await press(w, '.vd [data-do="ways"]');
    assert.deepEqual(await w.evaluate(() => [...document.querySelectorAll(".vd-menu [data-way] > b")].map((e) => e.textContent)), ["360p", "180p"]);
    await press(w, '.vd-menu [data-way="180"]');
    await press(w, '.vd [data-do="save"]');
    assert.ok((await saved(w, b, 3)).some((f) => f.size === "320x180"));
    // All three are in the history, with what they were; taking one off leaves its file.
    await press(w, '#md-video [data-do="history"]');
    await until("the history", async () => (await history(w)).length === 3).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await history(w))}`); });
    const said = await history(w);
    assert.deepEqual(said.map(([title, facts, , picture]) => [title, facts.split(" · ")[0], picture]), [["A walk by the water", "180p", true], ["A walk by the water", "Sound", true], ["A walk by the water", "360p", true]]);
    assert.match(said[2][1], /^360p · 0:08 · \d+(?:\.\d)? KB · MP4$/);
    assert.match(said[2][2], /^lab\.example · Just now$/);
    await press(w, '.vd-old [data-do="forget"]');
    await until("one less", async () => (await history(w)).length === 2);
    assert.equal(files(b).length, 3);
  },

  "H.264 with its sound in Opus: the picture as it is, the sound in AAC, which WhatsApp and phones take": async (b) => {
    const { w } = await panel(b, "/video/sep/opus-master.m3u8");
    await ready(w, (c) => c.ways.length === 1 && /0:08/.test(c.facts));
    const kinds = (file) => execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file]).toString().trim().split(/\s+/).sort();
    await press(w, '[data-do="save"]');
    assert.deepEqual(await saved(w, b), [{ size: "640x360", frames: 200, sound: 8, seconds: 8, box: "mov,mp4,m4a,3gp,3g2,mj2" }]);
    const [whole] = files(b);
    if (process.env.KEEP) fs.copyFileSync(whole, path.join(process.env.KEEP, "whole-opus.mp4"));
    assert.deepEqual(kinds(whole), ["aac", "h264"]);
    await until("said to be saved", async () => /^Saved · 0:08/.test((await cards(w))[0].facts));
    await press(w, '.vd [data-do="sound"]');
    await saved(w, b, 2);
    assert.deepEqual(kinds(files(b).find((f) => f !== whole)), ["aac"]);
  },

  "A stream with a key, a smaller size, and one in DASH": async (b) => {
    const { w } = await panel(b, "/video/key/index.m3u8?guarded=1", "/video/dash/clip.mpd");
    await until("both", async () => (await cards(w)).filter((c) => c.ways.length && /0:08/.test(c.facts)).length === 2, 12000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await cards(w))}`); });
    await w.evaluate(() => document.querySelectorAll('[data-do="save"]').forEach((k) => k.click()));
    for (const f of await saved(w, b, 2)) assert.deepEqual([f.size, f.frames, f.sound], ["640x360", 200, 8]);
  },

  "A plain file, by Chrome itself; and one its site gives only to its own pages": async (b) => {
    const { w } = await panel(b, "/video/fox_360p.mp4", "/video/fox_180p.mp4?guarded=1&other=1");
    await until("both", async () => (await cards(w)).filter((c) => c.ways.length).length === 2, 12000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await cards(w))}`); });
    assert.equal((await cards(w))[0].facts, "0:08");
    assert.match(await w.evaluate(() => document.querySelector(".vd-way > small").textContent), /^\d+(?:\.\d)? KB$/);
    await w.evaluate(() => document.querySelectorAll('[data-do="save"]').forEach((k) => k.click()));
    assert.deepEqual((await saved(w, b, 2)).map((f) => f.size).sort(), ["320x180", "640x360"]);
  },

  "A live one is recorded until it is stopped, and kept": async (b) => {
    const { w } = await panel(b, "/video/live.m3u8");
    await ready(w, (c) => c.ways.length && /Live/.test(c.facts));
    await press(w, '[data-do="save"]');
    // By then the site has nothing new to give: stopping must not wait for it.
    await until("some of it", async () => /Live · 0:0[7-9]/.test((await cards(w))[0].facts), 15000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await cards(w))}`); });
    await press(w, '.vd [data-do="stop"]');
    const [f] = await saved(w, b);
    assert.ok(f.seconds >= 3 && f.frames >= 90, JSON.stringify(f));
  },

  "Without the internet it waits, and goes on when that is back": async (b) => {
    const { w } = await panel(b, "/video/sep/master.m3u8");
    await ready(w, (c) => c.ways.length === 2);
    await w.evaluate(() => chrome.runtime.sendMessage({ type: "record-look" })); // opens the document it is fetched in
    const at = await (await b.browser.waitForTarget((t) => t.url().endsWith("offscreen.html"))).createCDPSession();
    const net = (offline) => at.send("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await at.send("Network.enable");
    await net(true);
    await press(w, '[data-do="save"]');
    await until("said to wait", async () => /No internet/.test((await cards(w))[0].facts)).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await cards(w))}`); });
    await net(false);
    const [f] = await saved(w, b);
    assert.deepEqual([f.frames, f.sound], [200, 8]);
  },

  "Its own key, on one of several that play from memory: that one is saved, never another": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await b.open(`lab.example/video.html?${["/video/sep/master.m3u8", "/video/live.m3u8", "/video/locked/index.m3u8"].map((u) => `play=${encodeURIComponent(u)}`).join("&")}`);
    await p.setViewport({ width: 900, height: 1500 });
    await p.evaluate(() => [...document.querySelectorAll("video")].forEach((v, i) => Object.defineProperty(v, "title", { value: `Number ${i}`, configurable: true })));
    const says = (n, press) => b.own(p, "qs-speed", (r, n, press) => {
      const one = [...r.querySelectorAll(".speed:not([hidden])")].sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top)[n];
      if (press) one.querySelector('[data-does="save"]').click();
      return one ? one.querySelector("small").textContent : null;
    }, n, press);
    await until("the badges", async () => (await says(2)) !== null);
    // Nothing plays yet, so none has a length: no guess is made, and no key offered.
    const offered = () => b.own(p, "qs-speed", (r) => [...r.querySelectorAll('.speed:not([hidden]) [data-does="save"]')].filter((k) => !k.hidden).length);
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal(await offered(), 0);
    await says(2, true);
    await until("it to say so", async () => /^Not found/.test(await says(2)), 15000);
    assert.equal(files(b).length, 0);
  },

  "Its own keys: a stream, its sound alone, a live one, a file and the sound of that": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await b.open(`lab.example/video.html?play=${encodeURIComponent("/video/sep/master.m3u8")}`);
    const badge = (press) => b.own(p, "qs-speed", (r, press) => {
      const one = r.querySelector(".speed:not([hidden])");
      if (press) one.querySelector('[data-does="save"]').click();
      return one && [one.querySelector("small").textContent, one.querySelector('[data-does="save"]').dataset.tip];
    }, press);
    await until("the badge", () => badge());
    await badge(true);
    const [f] = await saved(null, b);
    assert.deepEqual([f.size, f.frames, f.sound], ["640x360", 200, 8]);
    await until("said to be saved", async () => (await badge())[0] === "Saved");
    await until("its key to rest", async () => { const [t, k] = await badge(); return !t && k === "Save this video"; });
    // Only its sound, by the key beside it.
    await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="sound"]').click());
    const both = await saved(null, b, 2);
    assert.ok(both.some((f) => f.size === "" && f.sound === 8), JSON.stringify(both));
    await until("it to rest again", async () => !(await badge())[0]);
    await p.goto(p.url().replace(/play=.*/, `play=${encodeURIComponent("/video/live.m3u8")}`));
    await until("the badge", () => badge());
    await badge(true);
    await until("it to record", async () => { const [t, k] = await badge(); return /^Live 0:0[2-9]/.test(t) && k === "Stop and keep it"; }, 15000).catch(async (e) => { throw new Error(`${e.message} ${await badge()}`); });
    await badge(true);
    assert.equal((await saved(null, b, 3)).length, 3);
    await p.goto(p.url().replace(/play=.*/, `play=${encodeURIComponent("/video/fox_360p.mp4")}`));
    await until("the badge", () => badge());
    await badge(true);
    assert.equal((await saved(null, b, 4)).length, 4);
    await until("it to rest again", async () => !(await badge())[0]);
    await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="sound"]').click());
    assert.equal((await saved(null, b, 5)).filter((f) => f.size === "").length, 2, "of a plain file as well");
  },

  "Videos that only the page has, as in a WhatsApp status: in memory, without an address any more, or from its own worker": async (b) => {
    const { w } = await panel(b, "memory:/video/fox_360p.enc", "gone:/video/fox_180p.enc", "worker:");
    await until("all three", async () => (await cards(w)).filter((c) => c.ways.length).length === 3, 15000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await cards(w))}`); });
    await w.evaluate(() => document.querySelectorAll('[data-do="save"]').forEach((k) => k.click()));
    const all = await saved(w, b, 3);
    assert.deepEqual(all.map((f) => f.size).sort(), ["320x180", "640x360", "640x360"]);
    assert.ok(all.every((f) => f.frames === 200 && f.sound === 8), JSON.stringify(all));
    // And by the key on the video: only its sound.
    await b.set({ videoSpeed: true });
    const { p } = await panel(b, "memory:/video/fox_360p.enc");
    await until("the badge", () => b.own(p, "qs-speed", (r) => !!r.querySelector(".speed:not([hidden])")));
    await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="sound"]').click());
    assert.ok((await saved(null, b, 4)).some((f) => f.size === "" && f.sound === 8));
  },

  "As Facebook has them: past the dead address to the real list, its keys with its size, and saved with its sound": async (b) => {
    await b.set({ videoSpeed: true });
    const { p, w } = await panel(b, "meta:");
    await ready(w, (c) => c.ways.length === 1 && /0:08/.test(c.facts));
    assert.deepEqual((await cards(w)).map((c) => c.ways), [["360p"]], "one video, and nothing of the dead address");
    await p.bringToFront();
    await p.evaluate(() => document.querySelector("video").play());
    const keys = () => b.own(p, "qs-speed", (r) => { const one = r.querySelector(".speed:not([hidden])"); return one && [one.querySelector('[data-does="save"]').hidden, one.querySelector("var").textContent]; });
    await until("its key", async () => (await keys())?.[0] === false, 12000);
    assert.match((await keys())[1], /^360p · \d+ KB$/);
    await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="save"]').click());
    const [f] = await saved(null, b);
    assert.deepEqual([f.size, f.frames, f.sound], ["640x360", 200, 8]);
  },

  "The badge offers every quality with its size, and saves the one that was taken": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await b.open(`lab.example/video.html?play=${encodeURIComponent("/video/sep/master.m3u8")}`);
    // Its player has got something by now.
    await p.evaluate(async () => {
      const [v, from] = [document.querySelector("video"), new MediaSource()];
      v.src = URL.createObjectURL(from);
      await new Promise((r) => from.addEventListener("sourceopen", r, { once: true }));
      const into = from.addSourceBuffer('video/mp4; codecs="avc1.64001e"');
      into.onupdateend = () => from.readyState === "open" && from.endOfStream(); // or it is a live one
      into.appendBuffer(await (await fetch("/video/meta/see.mp4")).arrayBuffer());
      v.muted = true;
      v.play().catch(() => {});
    });
    const one = (f, ...more) => b.own(p, "qs-speed", f, ...more);
    await until("the badge", () => one((r) => !!r.querySelector(".speed:not([hidden])")));
    const at = await one((r) => { const { x, y } = r.querySelector(".speed:not([hidden]) output").getBoundingClientRect(); return [x + 6, y + 6]; });
    await p.mouse.move(at[0] - 20, at[1]);
    await p.mouse.move(...at, { steps: 5 }); // pointed at, it looks
    await until("its key", () => one((r) => r.querySelector('.speed:not([hidden]) [data-does="save"]')?.hidden === false), 15000);
    const said = await one((r) => r.querySelector(".speed-size var").textContent);
    await one((r) => r.querySelector(".speed-size").click());
    const ways = await one((r) => [...r.querySelectorAll(".speed-ways:not([hidden]) > button")].map((k) => [k.firstChild.textContent, k.lastChild.textContent, k.ariaChecked]));
    assert.ok(ways.length > 1, JSON.stringify(ways));
    assert.ok(ways.every(([name, size]) => /^\d+p$/.test(name) && /^\d.* [KM]B$/.test(size)), JSON.stringify(ways));
    assert.equal(ways.filter(([, , on]) => on === "true").length, 1);
    assert.equal(said, ways.find(([, , on]) => on === "true").slice(0, 2).join(" · "));
    await one((r) => [...r.querySelectorAll(".speed-ways > button")].at(-1).click());
    assert.equal(await one((r) => r.querySelector(".speed-size var").textContent), ways.at(-1).slice(0, 2).join(" · "));
    await one((r) => r.querySelector('.speed:not([hidden]) [data-does="save"]').click());
    const [f] = await saved(null, b);
    assert.equal(`${f.size.split("x")[1]}p`, ways.at(-1)[0]);
  },

  "In a feed each video has the words and the sizes of its own post, not of the one beside it": async (b) => {
    const { p, w } = await panel(b, "/video/fox_360p.mp4");
    await p.evaluate(() => {
      const mpd = (sizes) => `<?xml version="1.0"?><MPD type="static" mediaPresentationDuration="PT8.0S"><Period><AdaptationSet contentType="video">${sizes.map(([w, h]) => `<Representation id="${h}" bandwidth="${h * 900}" width="${w}" height="${h}" codecs="avc1.64001e" mimeType="video/mp4"><BaseURL>http://lab.example/video/fox_${h}p.mp4?own=${w}</BaseURL></Representation>`).join("")}</AdaptationSet></Period></MPD>`;
      const post = (words, inside) => `<div role="article" style="padding:12px"><h3><a href="/x">Someone</a></h3>${words ? `<div data-ad-preview="message">${words}</div>` : ""}${inside}</div>`;
      // The first post has no video of its own yet; the second no words; the third is upright, and its player was handed the next film too.
      document.querySelector("main").innerHTML = post("Three things I learned at the market", "<p>A picture is still loading</p>") + post("", '<video muted src="/video/fox_180p.mp4"></video>') + post("How the bowls are glazed", '<video muted style="width:270px;height:480px"></video>') + post("Nothing to do with the bowls", "<p>…</p>");
      const video = document.querySelectorAll("video")[1];
      const source = new MediaSource();
      video.src = URL.createObjectURL(source);
      source.onsourceopen = async () => { const see = source.addSourceBuffer('video/mp4; codecs="avc1.64001e"'); see.onupdateend = () => source.readyState === "open" && source.endOfStream(); see.appendBuffer(await (await fetch("/video/meta/see.mp4")).arrayBuffer()); };
      video.__reactFiber$x = { memoizedProps: {}, return: { memoizedProps: { now: { video_id: "11111111111", manifest: mpd([[640, 360], [320, 180]]) }, next: { video_id: "22222222222", manifest: mpd([[480, 360]]).replace("PT8.0S", "PT41.0S") } } } };
    });
    await until("both", async () => (await cards(w)).filter((c) => c.ways.length).some((c) => c.title === "How the bowls are glazed"), 12000).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await cards(w))}`); });
    const all = await cards(w);
    assert.deepEqual(all.find((c) => c.title === "How the bowls are glazed").ways, ["360p", "180p"], JSON.stringify(all));
    assert.ok(!all.some((c) => /market|Nothing to do/.test(c.title)), JSON.stringify(all.map((c) => c.title)));
  },

  "A feed that lets go of its videos: the list keeps them, with their captions and pictures, also when the panel is opened anew": async (b) => {
    const p = await b.open(`lab.example/video.html?feed&${["/video/fox_360p.mp4?n=1", "/video/fox_180p.mp4?n=2", "/video/fox_360p.mp4?n=3"].map((u) => `play=${encodeURIComponent(u).replace("fox_360p.mp4%3Fn%3D3", "sep%2Fmaster.m3u8")}`).join("&")}`);
    const { w } = await panel(b, null);
    const seen = async (n) => until(`number ${n}`, async () => (await cards(w))[0]?.title === `The caption of number ${n}`, 12000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await cards(w))}`); });
    await seen(1);
    for (const n of [2, 3]) {
      await p.evaluate((n) => scrollTo(0, (n - 1) * 900 + 160), n);
      await seen(n);
    }
    await until("the page to let go of the others", async () => (await p.evaluate(() => document.querySelectorAll("video").length)) === 1);
    const all = await cards(w);
    assert.deepEqual(all.map((c) => c.title), [3, 2, 1].map((n) => `The caption of number ${n}`));
    // Each with a frame of its own film, not with what lay over its player.
    await until("their own pictures", async () => (await cards(w)).every((c) => c.picture.startsWith("data:image/")), 20000).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify((await cards(w)).map((c) => [c.title, c.picture.slice(0, 90), c.ways, c.facts]))}`); });
    await new Promise((r) => setTimeout(r, 1600));
    await w.reload();
    await w.click('[data-view="media"]');
    await until("all of them again", async () => (await cards(w)).length === 3);
    // And one that is gone from the page is still saved.
    await until("its way", async () => (await cards(w))[2].ways.length);
    await w.evaluate(() => document.querySelectorAll(".vd")[2].querySelector('[data-do="save"]').click());
    assert.equal((await saved(w, b))[0].size, "640x360");
  },

  "Found twice, a film is one card; its menu shuts by the key that opened it; what is saved lets go of its light": async (b) => {
    const { w } = await panel(b, null);
    // Two posts with the same film: one has only its best file, the other every size.
    await w.evaluateOnNewDocument(() => {
      const ask = chrome.runtime.sendMessage.bind(chrome.runtime);
      const film = (n, sizes) => ({ src: "blob:x", film: String(n), title: "A film in two posts", seconds: 8, width: 640, height: 360, shown: 90000 / n, inView: true, versions: sizes.map((h) => ({ url: `http://lab.example:1/${n}/${h}p.mp4`, kind: "file", height: h, width: (h * 16) / 9, bytes: h * 5000 })) });
      window.jobs = [];
      chrome.runtime.sendMessage = (m, ...more) => {
        const said = m?.type === "smart-videos" && ({ success: true, doc: "d", page: "http://lab.example/", title: "Lab", frames: [{ page: "http://lab.example/", frame: 0, players: [film(1, [360]), film(2, [360, 180])], seen: [], named: [] }] });
        const back = more.find((one) => typeof one === "function");
        if (said) return back ? void back(said) : Promise.resolve(said);
        return ask(m, ...more);
      };
      // Their addresses lead nowhere: what is asked of them is answered here.
      const get = window.fetch;
      window.fetch = (url, how) => (String(url).startsWith("http://lab.example:1/") ? Promise.resolve(new Response("", { status: 206, headers: { "content-type": "video/mp4", "content-range": `bytes 0-0/${Number(/(\d+)p/.exec(url)[1]) * 5000}` } })) : get(url, how));
      Object.defineProperty(HTMLMediaElement.prototype, "src", { set(url) { const h = Number(/(\d+)p/.exec(url)?.[1]); setTimeout(() => { Object.defineProperties(this, { videoWidth: { value: (h * 16) / 9 }, videoHeight: { value: h }, duration: { value: 8 } }); this.onloadedmetadata?.(); }); } });
    });
    await b.open("lab.example/video.html");
    await w.reload();
    await w.click('[data-view="media"]');
    await ready(w, (c) => c.ways.length === 2);
    const all = await cards(w);
    assert.deepEqual(all.map((c) => [c.title, c.ways]), [["A film in two posts", ["360p", "180p"]]]);
    await new Promise((r) => setTimeout(r, 700));
    const open = () => w.evaluate(() => [document.querySelector(".vd-menu").matches(":popover-open"), document.querySelector(".vd-way").getAttribute("aria-expanded")].join());
    for (let i = 0; i < 2; i++) {
      await w.click(".vd-way");
      await until("the menu", async () => (await open()) === "true,true");
      await new Promise((r) => setTimeout(r, 150));
      await w.click(".vd-way");
      await until("no menu", async () => (await open()) === "false,false");
      await new Promise((r) => setTimeout(r, 400));
      assert.equal(await open(), "false,false", "and it does not come back");
    }
    // A press beside it, and Escape.
    await w.click(".vd-way");
    await until("the menu", async () => (await open()) === "true,true");
    await w.mouse.click(190, 700);
    await until("no menu", async () => (await open()) === "false,false");
    await w.click(".vd-way");
    await until("the menu", async () => (await open()) === "true,true");
    await w.keyboard.press("Escape");
    await until("no menu", async () => (await open()) === "false,false");
    // A download of it: the bar runs full, and then nothing of the light is left.
    const id = await w.evaluate(() => document.querySelector(".vd").dataset.id);
    const say = (state, part) => b.ctl.evaluate((m) => chrome.runtime.sendMessage(m).catch(() => {}), { type: "video-jobs", jobs: [{ id: "j1", state, part, bytes: part * 1.8e6, seconds: 0, error: "", title: "A film in two posts", about: { of: id, bytes: 1.8e6 } }] });
    const light = () => w.evaluate(() => { const c = document.querySelector(".vd"); return [c.matches(".is-coming"), c.querySelector(".vd-bar").hidden, getComputedStyle(c.querySelector(".vd-light")).opacity, c.style.getPropertyValue("--part")].join(); });
    await say("running", 0.5);
    await until("half of it", async () => (await light()).endsWith(",0.5"));
    await say("done", 1);
    await until("its tick", () => w.evaluate(() => document.querySelector('.vd-keys [data-do="save"]')?.dataset.sign === "check"));
    await until("all of it", async () => (await light()).startsWith("true,false") && (await light()).endsWith(",1"));
    await until("no light", async () => (await light()) === "false,true,0,0", 4000);
  },

  "A protected one says so and offers nothing": async (b) => {
    const { w } = await panel(b, "/video/locked/index.m3u8");
    await ready(w, (c) => /^Protected/.test(c.facts));
    assert.equal(await w.evaluate(() => document.querySelector(".vd-keys").checkVisibility()), false);
  },

  "It goes on when the panel is shut, and no number of them is too many": async (b) => {
    const { w } = await panel(b, "/video/sep/master.m3u8");
    await ready(w, (c) => c.ways.length === 2);
    // Eight at once, asked for as the panel does.
    await w.evaluate(async () => {
      for (let i = 0; i < 8; i++) await chrome.runtime.sendMessage({ type: "video-save", job: { id: crypto.randomUUID(), kind: "hls", url: "http://lab.example/video/sep/master.m3u8", height: 180, name: `Videos/Number ${i}.mp4`, title: `Number ${i}`, page: "http://lab.example/video.html" } });
    });
    await w.close();
    for (const f of await saved(null, b, 8)) assert.deepEqual([f.size, f.frames], ["320x180", 200]);
  },

  "Each video has its own name, wherever its page says it, and never that of a button or of the site": async (b) => {
    const p = await b.open("lab.example/named.html");
    const { w } = await panel(b, null);
    await until("all of them", async () => (await cards(w)).filter((c) => c.ways.length).length === 5, 15000).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify((await cards(w)).map((c) => c.title))}`); });
    assert.deepEqual((await cards(w)).map((c) => c.title).sort(), ["A boat comes home", "Firing the kiln at night", "How the fox was drawn", "My cat opens every door in this house", "Two cooks, one pan"].sort());
    await p.close();
    await w.close();
    await b.open("lab.example/session.html");
    const { w: next } = await panel(b, null);
    await ready(next, (c) => c.title === "The long way round");
  },

  "A name can be changed before it is saved, and the file has it": async (b) => {
    const { w } = await panel(b, "/video/sep/master.m3u8");
    await ready(w, (c) => c.ways.length === 2);
    await w.click(".vd-way");
    await w.click('.vd-menu [data-do="name"]');
    await w.waitForSelector(".vd-rename:focus");
    await w.keyboard.type("Evening by the lake");
    await until("another look at the page", () => new Promise((r) => setTimeout(() => r(true), 3000)));
    assert.equal(await w.evaluate(() => document.querySelector(".vd-rename").value), "Evening by the lake", "a look at the page does not take the field away");
    await w.keyboard.press("Enter");
    await ready(w, (c) => c.title === "Evening by the lake");
    const names = await asked(b);
    await press(w, '.vd [data-do="save"]');
    await saved(w, b);
    assert.deepEqual(await names(), ["Videos/Evening by the lake 360p.mp4"]);
    // Left empty, the name of the page is back.
    await w.click(".vd-way");
    await w.click('.vd-menu [data-do="name"]');
    await w.waitForSelector(".vd-rename:focus");
    await w.keyboard.press("Backspace");
    await w.keyboard.press("Enter");
    await ready(w, (c) => c.title === "A walk by the water");
  },

  "All of them are saved with one press, and not what is saved already": async (b) => {
    await b.ctl.evaluate(async (key) => chrome.storage.local.remove(key), (await import("../../../src/video/saved.js")).KEY);
    const { w } = await panel(b, "/video/sep/master.m3u8", "/video/fox_360p.mp4", "/video/fox_180p.mp4");
    await ready(w, () => true);
    const says = () => w.evaluate(() => (document.querySelector(".vd-foot").checkVisibility() ? document.querySelector(".vd-foot .btn span").textContent : ""));
    const n = (await until("the key for all", async () => /^Save all (\d)$/.exec(await says())?.[1], 15000)) * 1;
    await new Promise((r) => setTimeout(r, 1500));
    const many = Number((await says()).match(/\d+/)[0]);
    assert.ok(many >= 2 && many >= n, String(many));
    await press(w, ".vd-foot .btn");
    await until("the files", () => files(b).length === many, 25000);
    await until("nothing left to save", async () => (await says()) === "", 8000);
  },

  "Subtitles are saved beside the video": async (b) => {
    const { w } = await panel(b, "/video/subs/master.m3u8");
    await ready(w, (c) => c.ways.length > 0);
    await w.click(".vd-way");
    assert.match(await w.evaluate(() => document.querySelector(".vd-menu [data-text]").textContent), /SubtitlesEnglish/);
    const names = await asked(b);
    await w.click(".vd-menu [data-text]");
    await until("the file", () => files(b).length === 1);
    assert.deepEqual(await names(), ["Videos/A walk by the water 360p.en.srt"]);
    assert.equal(fs.readFileSync(files(b)[0], "utf8"), "1\n00:00:01,000 --> 00:00:02,500\nThe water is <i>cold</i> & clear\n\n2\n00:00:03,500 --> 00:00:04,500\nOver the edge\n\n3\n00:00:06,000 --> 00:00:07,000\nHome again\n");
  },

  "A player made ready for protection that plays an open film does not hide it": async (b) => {
    const p = await b.open(`lab.example/video.html?play=${encodeURIComponent("/video/sep/master.m3u8")}`);
    await p.evaluate(async () => {
      const keys = await (await navigator.requestMediaKeySystemAccess("org.w3.clearkey", [{ initDataTypes: ["cenc"], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.64001e"' }] }])).createMediaKeys();
      await document.querySelector("video").setMediaKeys(keys);
    });
    const { w } = await panel(b, null);
    await ready(w, (c) => c.ways.length === 2 && !/Protected/.test(c.facts));
  },

  "A page sent in place of the video is never saved as one, and what was broken off can be begun again": async (b) => {
    const { w } = await panel(b, "/video/fox_360p.mp4");
    await ready(w);
    const job = (more) => ({ id: crypto.randomUUID(), kind: "file", height: 360, title: "Not a film", name: "Videos/Not a film.mp4", page: "http://lab.example/video.html", about: {}, ...more });
    await w.evaluate((job) => chrome.runtime.sendMessage({ type: "video-save", job }), job({ url: "http://lab.example/blank.html" }));
    const row = () => w.evaluate(() => [...document.querySelectorAll(".vd-jobs .vd-row")].map((e) => [e.querySelector("h3").textContent, e.querySelector(".vd-facts").textContent, [...e.querySelectorAll("button[data-do]")].filter((k) => k.checkVisibility()).map((k) => k.dataset.do)]));
    await until("said to have failed", async () => /sent a page/.test((await row())[0]?.[1]), 15000).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await row())}`); });
    assert.deepEqual((await row())[0][2], ["page", "again", "drop"]);
    assert.equal(files(b).length, 0, "nothing of it is in Downloads");
    await press(w, '.vd-jobs [data-do="drop"]');
    await until("gone", async () => !(await row()).length);
    // Chrome was closed in the middle of this one.
    await b.ctl.evaluate((job) => chrome.storage.local.set({ videosUndone: [job] }), job({ kind: "hls", url: "http://lab.example/video/sep/master.m3u8", title: "Broken off", name: "Videos/Broken off.mp4" }));
    await w.reload();
    await w.click('[data-view="media"]');
    await until("it says so", async () => /Chrome was closed/.test((await row())[0]?.[1]), 10000);
    const names = await asked(b);
    await press(w, '.vd-jobs [data-do="again"]');
    await until("whole now", () => files(b).length === 1, 20000);
    assert.deepEqual(await names(), ["Videos/Broken off.mp4"]);
    assert.equal(look(files(b)[0]).frames, 200);
    assert.deepEqual(await b.ctl.evaluate(async () => (await chrome.storage.local.get("videosUndone")).videosUndone), []);
  },
};
