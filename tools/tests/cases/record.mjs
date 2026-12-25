// Recording a tab. It starts with a real click on the toolbar icon: without
// one, Chrome does not let an extension record.
import assert from "node:assert/strict";
import { near, sleep, until } from "../kit.mjs";

const state = (b) => b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: "recording-now" }));
const recorder = (b, does) => b.ctl.evaluate((does) => chrome.runtime.sendMessage({ type: "offscreen-record", does }), does);
const badge = (b) => b.ctl.evaluate(() => chrome.action.getBadgeText({}));
export const paint = (p, colour) =>
  p.evaluate((colour) => {
    let el = document.getElementById("paint");
    if (!el) {
      el = document.body.appendChild(document.createElement("div"));
      el.id = "paint";
      el.style.cssText = "position:fixed;inset:0;z-index:9";
    }
    el.style.background = colour;
  }, colour);

/** Click the icon and choose Record: the bar that asks how is there. */
export async function askedHow(b, p) {
  await b.icon(p);
  await b.toolbar(p);
  await b.run(new URL(p.url()).host.split(".")[0] === "tally" ? "dash" : p.url().split("/").pop().split(".")[0], "record");
  await until("the question", () => b.own(p, "qs-record", (root) => !root.host.inert && !!root.querySelector(".qs-record-go"))); // one that is leaving takes no keys
}

/** From there on: the countdown, and the recording. */
async function runs(b, p) {
  await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
  await until("the recording", async () => (await state(b)).state === "recording");
}

/** All of the tab, as Enter does it. */
export async function record(b, p) {
  await askedHow(b, p);
  await p.keyboard.press("Enter");
  await runs(b, p);
}

/**
 * The newest recording (or the nth), looked at: its facts, colours at moments, and how
 * loud it is. Colours are up to 23 off here: without a graphics card Chrome
 * mixes up two colour standards when it hands over a tab. With one they are
 * exact (checked in a visible Chrome).
 */
export async function watch(b, moments = [], nth = 0) {
  await b.ctl.bringToFront(); // Chrome loads no film in a tab behind another
  return b.ctl.evaluate(async (moments, nth) => {
    const { listCaptures } = await import("/src/storage.js");
    const { openFilm, pictureAt } = await import("/src/record/video.js");
    const r = (await listCaptures())[nth];
    const { video, done } = await openFilm(r.blob);
    const at = [];
    for (const [t, x, y] of moments) {
      const canvas = await pictureAt(video, t, 4096);
      at.push([...canvas.getContext("2d").getImageData(x, y, 1, 1).data].slice(0, 3));
    }
    const facts = { type: r.type, format: r.format, mime: r.blob.type, title: r.title, duration: r.duration, plays: video.duration, width: video.videoWidth, height: video.videoHeight, thumb: !!r.thumb, at };
    done();
    const sound = await new AudioContext().decodeAudioData(await r.blob.arrayBuffer()).catch(() => null);
    facts.loud = sound ? sound.getChannelData(0).reduce((most, v) => Math.max(most, Math.abs(v)), 0) : null;
    return facts;
  }, moments, nth);
}

const kept = (b, n = 1) => until("the recording in the Gallery", async () => (await b.captures()).filter((r) => r.type === "recording").length === n, 15000);

export const recording = {
  "a tab is recorded with its sound, paused, and saved": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await p.mouse.click(5, 690); // Chrome plays sound after a click only
    await p.evaluate(() => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator();
      const quiet = ctx.createGain();
      quiet.gain.value = 0.02; // it comes out of the speakers too
      tone.connect(quiet).connect(ctx.destination);
      tone.start();
    });
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    assert.equal(await b.own(p, "qs-countdown-card", (root) => !!root), null, "the page is clear");
    await sleep(1500);
    assert.match(await badge(b), /^0:0\d$/);
    await recorder(b, "pause");
    await paint(p, "rgb(30, 160, 30)"); // must not be in it
    await until("the pause on the icon", async () => (await badge(b)) === "II");
    await sleep(1200);
    await paint(p, "rgb(30, 30, 200)");
    await sleep(300);
    await recorder(b, "resume");
    await sleep(1500);
    recorder(b, "stop");
    await b.status(p, /Recording Saved/);
    await b.saved(/\.mp4$/);
    await kept(b);
    const film = await watch(b, [[0.6, 500, 300], [2.6, 500, 300]]);
    assert.deepEqual([film.type, film.format, film.mime, film.width, film.height, film.thumb], ["recording", "mp4", "video/mp4", 1000, 700, true]);
    assert.ok(film.duration > 2.6 && film.duration < 4.4, `without the pause: ${film.duration} s`);
    assert.ok(Math.abs(film.duration - film.plays) < 0.2, `the file knows its length: ${film.plays}`);
    assert.ok(near(film.at[0], [200, 30, 30], 26), `first red: ${film.at[0]}`);
    assert.ok(near(film.at[1], [30, 30, 200], 26), `then blue: ${film.at[1]}`);
    assert.ok(film.loud > 0.01 && film.loud < 0.04, `its sound: ${film.loud}`);
    assert.equal(await badge(b), "");
  },

  "Voice asks Chrome once, and the microphone goes in": async (b) => {
    // The microphone here is Chrome's own pretended one, which beeps.
    const may = (state) => b.ctl.createCDPSession().then((c) => c.send("Browser.setPermission", { origin: `chrome-extension://${b.id}`, permission: { name: "microphone" }, setting: state }));
    await may("denied");
    await b.set({ recordSound: false, outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    const voice = () => b.own(p, "qs-record", (root) => root.querySelector("[data-with=recordVoice]").getAttribute("aria-checked"));
    assert.equal(await voice(), "false", "off until somebody wants it");
    const window = b.browser.waitForTarget((t) => t.url().endsWith("/microphone.html"), { timeout: 5000 });
    await b.tap(p, "[data-with=recordVoice]", "qs-record");
    const ask = await (await window).asPage();
    await until("what stands in the way", () => ask.$eval("#title", (t) => t.textContent === "Chrome keeps it off"));
    await until("it to be off again", async () => (await voice()) === "false");
    await may("granted");
    await until("the yes", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("recordVoice")).recordVoice === true));
    await until("it on in the bar", async () => (await voice()) === "true");
    await until("the window to go", async () => !(await b.browser.targets()).some((t) => t.url().endsWith("/microphone.html")));
    await p.bringToFront();
    await p.keyboard.press("Enter");
    await runs(b, p);
    await sleep(2400);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording-mute:not([hidden])");
    await popup.click("#recording-mute");
    await until("it muted", async () => (await state(b)).voice === "muted");
    await popup.close();
    recorder(b, "stop");
    await kept(b);
    const film = await watch(b);
    assert.ok(film.loud > 0.005, `the voice: ${film.loud}`);
    await may("prompt");
  },

  "a still page without sound is as long as it was": async (b) => {
    await b.set({ recordSound: false, outputDestination: "clipboard" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await sleep(3000);
    recorder(b, "stop");
    await b.status(p, /Saved to Gallery/);
    await kept(b);
    const film = await watch(b);
    assert.equal(film.loud, null, "no sound");
    assert.ok(film.plays > 2.8 && film.plays < 3.8, `its length: ${film.plays}`);
  },

  "it goes on through a new page, and is kept when the tab closes": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await p.goto("http://tally.example/dash.html");
    await paint(p, "rgb(30, 160, 30)");
    await sleep(1500);
    await p.close();
    await kept(b);
    const film = await watch(b, [[1.6, 500, 300]]);
    assert.ok(near(film.at[0], [30, 160, 30], 26), `the second page: ${film.at[0]}`);
    assert.equal((await state(b)).state, "idle");
  },

  "Esc calls it off, and without a click Chrome refuses": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "record");
    await b.status(p, /Click the SwiftSelect icon first/);
    assert.equal(await b.own(p, "qs-record", () => true), null, "it is not asked in vain");
    await askedHow(b, p);
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await askedHow(b, p);
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await until("the recorder to let go", async () => (await state(b)).state === "idle");
    assert.equal((await b.captures()).length, 0);
  },

  "the icon opens the controls, and the shortcut stops it": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    const popup = await b.page("popup.html?view=recording"); // what the icon opens now
    const opens = () => b.ctl.evaluate(async () => chrome.action.getPopup({ tabId: (await chrome.tabs.query({ url: "*://lab.example/*" }))[0].id }));
    assert.match(await opens(), /view=recording/);
    await popup.waitForSelector("#recording:not([hidden])");
    const time = () => popup.$eval("#recording-time", (el) => el.textContent);
    await until("a second", async () => (await time()) >= "0:01");
    await popup.click("#recording-pause");
    await until("the pause", async () => (await state(b)).state === "paused");
    const stood = await time();
    await sleep(1200);
    assert.equal(await time(), stood, "time stands still");
    await popup.click("#recording-pause");
    await until("the rest", async () => (await state(b)).state === "recording");
    await popup.close();
    // The same mode again stops it: that is what the shortcut asks for.
    await b.ctl.evaluate(() => chrome.runtime.sendMessage({ type: "run-capture", mode: "record" }));
    await kept(b);
    await until("the icon to be itself again", async () => !/recording/.test(await opens()));
  },

  "a recording that was cut short is finished later": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(3200);
    // A busy computer writes late, and what is not on the disk yet is lost.
    await until("some of it on the disk", () => b.ctl.evaluate(async () => (await (await import("/src/record/parts.js")).readParts())?.blob.size > 5000));
    await b.ctl.evaluate(() => chrome.offscreen.closeDocument()); // as a crash would
    await sleep(300);
    assert.equal((await b.captures()).length, 0);
    await b.page("gallery.html");
    await kept(b);
    const film = await watch(b, [[1, 500, 300]]);
    assert.ok(film.plays > 1.8, `most of it: ${film.plays} s`);
    assert.ok(near(film.at[0], [200, 30, 30], 26));
  },

  "the Gallery plays it, and saves the part between the handles": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(1000);
    await paint(p, "rgb(30, 160, 30)");
    await sleep(1100);
    // Soon after the cut below, which begins while the page stands still.
    await paint(p, "rgb(30, 30, 200)");
    await sleep(2500);
    recorder(b, "stop");
    await kept(b);
    const g = await b.page("gallery.html");
    const card = await g.waitForSelector(".card.is-film");
    assert.equal(await card.$('[data-action="copy"], [data-action="annotate"]'), null, "nothing a film cannot do");
    await card.$eval(".card-thumb", (el) => el.click());
    await until("the strip", () => g.$$eval(".film-stills canvas", (all) => all.length === 12));
    await g.keyboard.press(" ");
    await until("it to play", () => g.$eval(".film video", (v) => v.currentTime > 0.3));
    await g.keyboard.press(" ");
    assert.ok(await g.$eval(".film video", (v) => v.paused));
    const strip = await g.$eval(".film-strip", (el) => el.getBoundingClientRect().toJSON());
    const at = (part) => [strip.x + strip.width * part, strip.y + 24];
    await g.mouse.move(strip.x - 6, strip.y + 24);
    await g.mouse.down();
    await g.mouse.move(at(0.4)[0] - 6, at(0.4)[1], { steps: 4 });
    await g.mouse.up();
    await g.mouse.move(strip.x + strip.width + 6, strip.y + 24);
    await g.mouse.down();
    await g.mouse.move(at(0.6)[0] + 6, at(0.6)[1], { steps: 4 });
    await g.mouse.up();
    await g.click(".film-save");
    await kept(b, 2);
    const film = await watch(b, [[0.05, 500, 300], [0.9, 500, 300]]);
    const [part, whole] = (await b.captures()).map((r) => r.duration);
    assert.ok(Math.abs(part - whole * 0.2) < 0.15, `a fifth of it: ${part} of ${whole}`);
    assert.ok(Math.abs(film.plays - part) < 0.1, `it plays that long: ${film.plays}`);
    // A busy computer paints late: the first film says what belongs there.
    const first = await watch(b, [0.05, 0.9].map((t) => [whole * 0.4 + t, 500, 300]), 1);
    assert.ok(film.at.every((colour, i) => near(colour, first.at[i], 12)), `the same pictures: ${film.at} | ${first.at}`);
  },

  "a part of it leaves as a GIF, and one picture of it as a capture": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await record(b, p);
    await sleep(900);
    await paint(p, "rgb(30, 30, 200)");
    await sleep(900);
    recorder(b, "stop");
    await kept(b);
    const g = await b.page("gallery.html");
    await (await g.waitForSelector(".card.is-film .card-thumb")).evaluate((el) => el.click());
    await until("the strip", () => g.$$eval(".film-stills canvas", (all) => all.length === 12));
    await g.click(".film-speed");
    assert.deepEqual(await g.$eval(".film", (el) => [el.querySelector("video").playbackRate, el.querySelector(".film-speed").textContent]), [1.5, "1.5×"]);
    await g.click(".film-still");
    await until("the picture", async () => (await b.captures()).length === 2);
    await g.click(".film-gif");
    await until("the GIF", async () => (await b.captures()).some((r) => r.format === "gif"), 20000);
    await b.ctl.bringToFront(); // Chrome loads no film in a tab behind another
    const seen = await b.ctl.evaluate(async () => {
      const { listCaptures } = await import("/src/storage.js");
      const all = await listCaptures();
      const gif = all.find((r) => r.format === "gif");
      const decoder = new ImageDecoder({ data: await gif.blob.arrayBuffer(), type: "image/gif" });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack.frameCount;
      const at = async (frameIndex) => {
        const { image } = await decoder.decode({ frameIndex });
        const canvas = new OffscreenCanvas(gif.width, gif.height);
        canvas.getContext("2d").drawImage(image, 0, 0);
        return [...canvas.getContext("2d").getImageData(300, 200, 1, 1).data].slice(0, 3);
      };
      const still = all.find((r) => r.type === "visible");
      // A busy computer paints late: the film says what belongs in it.
      const { openFilm, pictureAt } = await import("/src/record/video.js");
      const { video, done } = await openFilm(all.find((r) => r.type === "recording").blob);
      const film = [];
      for (let t = 0.05; t < video.duration; t += 0.2) film.push([...(await pictureAt(video, t, 4096)).getContext("2d").getImageData(500, 300, 1, 1).data].slice(0, 3).join(" "));
      done();
      return { film, size: [gif.width, gif.height], count, first: await at(0), last: await at(count - 1), still: [still.format, still.width, still.height] };
    });
    assert.deepEqual([seen.size, seen.still], [[720, 504], ["png", 1000, 700]]);
    assert.ok(seen.count > 1 && seen.count < 12, `only what changed: ${seen.count} pictures of ${seen.film.join(" | ")}`);
    assert.ok(near(seen.first, [200, 30, 30], 30) && near(seen.last, [30, 30, 200], 30), `red, then blue: ${seen.first} | ${seen.last}`);
  },

  "the question opens where it stays": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    // Its motion taken back to a moment half way: only its size may differ.
    const middles = await b.own(p, "qs-record", (root) => {
      const el = root.querySelector(".qs-record");
      const middle = () => { const { left, right } = el.getBoundingClientRect(); return Math.round((left + right) / 2); };
      const moves = el.getAnimations();
      const early = moves.map((a) => { a.pause(); a.currentTime = 200; return middle(); });
      moves.forEach((a) => a.finish());
      return [...early, middle(), innerWidth / 2];
    });
    assert.ok(middles.length > 2 && middles.every((x) => Math.abs(x - middles.at(-1)) <= 1), `always the middle: ${middles}`);
    await p.keyboard.press("Escape");
  },

  "the question goes away when something else begins": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.run("lab", "visible");
    assert.equal(await b.own(p, "qs-record", () => true), null, "it is not in the picture");
    await until("the picture", async () => (await b.captures()).length === 1);
    await askedHow(b, p);
    await b.icon(p);
    await b.toolbar(p);
    assert.equal(await b.own(p, "qs-record", () => true), null, "nor under the toolbar");
    assert.doesNotMatch((await b.own(p, "qs-status", (root) => root.querySelector(".qs-status-text")?.textContent)) || "", /Canceled/);
  },

  "an area is recorded, with its frame and keys outside of it": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await askedHow(b, p);
    await b.tap(p, '[data-way="area"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the selection", () => b.own(p, "qs-ovl", () => true));
    await p.mouse.move(200, 150);
    await p.mouse.down();
    await p.mouse.move(520, 390, { steps: 5 });
    await p.mouse.up();
    await p.keyboard.press("Enter");
    await runs(b, p);
    const box = (sel) => b.own(p, "qs-film", (root, sel) => root.querySelector(sel)?.getBoundingClientRect().toJSON() || null, sel);
    assert.deepEqual(await box(".qs-film-frame").then((r) => [r.x, r.y, r.width, r.height]), [200, 150, 320, 240]);
    assert.ok((await box(".qs-film-keys")).y > 392, "the keys are under it");
    await sleep(1200);
    await b.tap(p, "[data-do=pause]", "qs-film");
    await until("the pause", async () => (await state(b)).state === "paused");
    await b.tap(p, "[data-do=pause]", "qs-film");
    await until("the rest", async () => (await state(b)).state === "recording");
    await sleep(600);
    await b.tap(p, "[data-do=stop]", "qs-film");
    await kept(b);
    assert.equal(await box(".qs-film-frame"), null, "the page is clear again");
    // The very edges: the frame is not in it.
    const film = await watch(b, [[0.5, 1, 1], [0.5, 318, 238], [0.5, 160, 120]]);
    assert.deepEqual([film.width, film.height], [320, 240]);
    for (const colour of film.at) assert.ok(near(colour, [200, 30, 30], 26), `only the page: ${film.at.join(" | ")}`);
  },

  "clicks show as rings, also on the next page": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(240, 240, 240)");
    await record(b, p);
    const press = async () => {
      await p.mouse.move(400, 300);
      await p.mouse.down();
      await sleep(700);
      const there = await b.own(p, "qs-film", (root) => !!root.querySelector(".qs-film-click"));
      await p.mouse.up();
      return there;
    };
    assert.ok(await press(), "a ring under the pointer");
    await until("it to fade", async () => !(await b.own(p, "qs-film", (root) => !!root.querySelector(".qs-film-click"))));
    await p.goto("http://tally.example/dash.html");
    await until("the next page to know", () => b.own(p, "qs-film", () => true));
    assert.ok(await press(), "and there as well");
    recorder(b, "stop");
    await kept(b);
    const film = await watch(b, [[0.1, 379, 300], [0.6, 379, 300]]);
    assert.ok(film.at.some(([r, g]) => r - g > 60), `it is in the film: ${film.at.join(" | ")}`);
  },

  "one that went wrong is thrown away": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await sleep(1300);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    await popup.click("#recording-drop");
    assert.equal((await state(b)).state, "recording", "the first press only asks");
    await popup.click("#recording-drop");
    await until("the end", async () => (await state(b)).state === "idle");
    await sleep(500);
    assert.equal((await b.captures()).length, 0, "nothing is kept");
    assert.equal(await badge(b), "");
  },

  "a recording goes into a backup and comes back": async (b) => {
    await b.set({ outputDestination: "none" });
    const p = await b.open("lab.example/lab.html");
    await record(b, p);
    await sleep(1500);
    recorder(b, "stop");
    await kept(b);
    const back = await b.ctl.evaluate(async () => {
      const { makeBackup, restoreBackup } = await import("/src/gallery/backup.js");
      const { listCaptures, deleteCaptures } = await import("/src/storage.js");
      const [was] = await listCaptures();
      const { blob } = await makeBackup(() => {});
      await deleteCaptures([was.id]);
      const done = await restoreBackup(blob);
      const [now] = await listCaptures();
      return { added: done.added, same: now.blob.size === was.blob.size, type: now.blob.type, kind: now.type, length: now.duration === was.duration, thumb: !!now.thumb };
    });
    assert.deepEqual(back, { added: 1, same: true, type: "video/mp4", kind: "recording", length: true, thumb: true });
  },
};

// ─── The screen, a window or a tab through Chrome's own picker ───────

const REAL = !!process.env.SHOW; // a screen there is something on
const command = (b, does) => b.ctl.evaluate((does) => chrome.runtime.sendMessage({ type: "offscreen-record", does }), does);
const keys = (b, p) =>
  b.own(p, "qs-film", (root) => {
    const box = root.querySelector(".qs-film-keys")?.getBoundingClientRect();
    return !!box && box.width > 120 && box.bottom < innerHeight && box.top > innerHeight - 120; // where they can be seen
  });
const front = async (b, p) => {
  await p.bringToFront();
  await until("the tab to be in front", () => p.evaluate(() => document.visibilityState === "visible"));
  await sleep(300);
};

/** Choose Screen or window in the bar, and let the countdown run. */
async function recordScreen(b, p) {
  await askedHow(b, p);
  await b.tap(p, '[data-way="screen"]', "qs-record");
  await p.keyboard.press("Enter");
  await runs(b, p);
}

export const screens = {
  "the screen is recorded from tab to tab, and the keys come only while it is paused": async (b) => {
    await b.set({ outputDestination: "none" });
    const other = await b.open("tally.example/dash.html");
    await paint(other, "rgb(30, 160, 30)");
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await recordScreen(b, p);
    assert.equal(await b.own(p, "qs-countdown-card", (root) => !!root), null, "the page is clear");
    assert.ok(!(await keys(b, p)), "nothing of ours in the film");
    await sleep(1600);
    await front(b, other);
    await until("the next tab to show clicks", () => b.own(other, "qs-film", () => true));
    assert.ok(!(await keys(b, other)));
    await sleep(1500);
    await command(b, "pause");
    await until("the keys", () => keys(b, other));
    await front(b, p);
    await until("the keys to come along", () => keys(b, p));
    await sleep(600);
    await b.tap(p, "[data-do=pause]", "qs-film");
    await until("the rest", async () => (await state(b)).state === "recording");
    assert.ok(!(await keys(b, p)), "gone before it goes on");
    await sleep(1200);
    await command(b, "stop");
    await b.status(p, /Saved to Gallery/);
    await kept(b);
    const now = await state(b);
    assert.equal(now.state, "idle");
    const film = await watch(b, [[0.6, 500, 400], [2.9, 500, 400]]);
    assert.equal(film.title, "Screen recording");
    assert.ok(film.width >= 800 && film.height >= 600, `${film.width} × ${film.height}`);
    assert.ok(film.duration > 3.9 && film.duration < 6.2, `without the pause: ${film.duration}`);
    assert.ok(Math.abs(film.duration - film.plays) < 0.2);
    if (REAL) assert.ok(film.at[0][0] - film.at[0][1] > 90, `first red: ${film.at[0]}`);
    if (REAL) assert.ok(film.at[1][1] - film.at[1][0] > 60, `then green: ${film.at[1]}`);
    assert.equal(await badge(b), "");
    assert.equal(await b.own(other, "qs-film", () => true), null, "the other tab is clear too");
  },

  "a still screen is as long as it was, with the voice, and what was cut short is kept": async (b) => {
    await b.ctl.createCDPSession().then((c) => c.send("Browser.setPermission", { origin: `chrome-extension://${b.id}`, permission: { name: "microphone" }, setting: "granted" }));
    await b.set({ outputDestination: "none", recordVoice: true });
    const p = await b.open("lab.example/lab.html");
    await recordScreen(b, p);
    await sleep(3600);
    assert.equal((await state(b)).voice, "on");
    await until("some of it on the disk", () => b.ctl.evaluate(async () => (await (await import("/src/record/parts.js")).readParts())?.about.seconds > 2.5));
    await b.ctl.evaluate(() => chrome.offscreen.closeDocument()); // as a crash would
    await b.page("gallery.html");
    await kept(b);
    const film = await watch(b);
    assert.ok(film.plays > 2.4, `most of it: ${film.plays}`);
    assert.ok(film.loud > 0.005, `the voice: ${film.loud}`);
  },

  "start over keeps the picture and drops the first try": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await paint(p, "rgb(200, 30, 30)");
    await recordScreen(b, p);
    await sleep(2500);
    await paint(p, "rgb(30, 30, 200)");
    await sleep(400);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    assert.match(await popup.$eval("#recording-facts", (el) => el.textContent), /Whole screen/);
    await popup.click("#recording-again");
    await popup.click("#recording-again");
    await until("it to begin anew", async () => (await state(b)).seconds < 1.5);
    await front(b, p);
    await sleep(1500);
    await command(b, "stop");
    await kept(b);
    const film = await watch(b, [[1.3, 500, 400]]);
    assert.ok(film.duration < 4, `only the second try: ${film.duration}`);
    if (REAL) assert.ok(film.at[0][2] - film.at[0][0] > 90, `blue: ${film.at[0]}`);
  },

  "the menu that stops it is not in the film": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const p = await b.open("lab.example/lab.html");
    await recordScreen(b, p);
    await sleep(2000);
    const popup = await b.page("popup.html?view=recording");
    await popup.waitForSelector("#recording:not([hidden])");
    const opened = (await state(b)).seconds;
    await sleep(2500);
    await popup.click("#recording-stop");
    await kept(b);
    const film = await watch(b);
    assert.ok(film.duration <= opened + 0.1 && film.plays <= opened + 0.3, `it ends where the menu came: ${film.duration} of ${opened}`);
  },

  "the pin keeps the keys on every page, and Enter skips the countdown": async (b) => {
    await b.set({ outputDestination: "none", recordKeys: true });
    const other = await b.open("tally.example/dash.html");
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
    await p.keyboard.press("Enter");
    await until("the recording", async () => (await state(b)).state === "recording", 1500);
    await until("the keys", () => keys(b, p));
    await front(b, other);
    await until("the keys there", () => keys(b, other));
    await b.tap(other, "[data-do=keep]", "qs-film");
    assert.ok(!(await keys(b, other)), "unpinned, they go");
    await front(b, p);
    await until("them to go here too", async () => !(await keys(b, p)));
    await askedHowNext(b, p);
  },

  "from a page Chrome protects, it begins by itself": async (b) => {
    await b.set({ outputDestination: "none", recordSound: false });
    const popup = await b.page("popup.html?view=restricted");
    await until("the way in", () => popup.$$eval(".ss-notice-main b", (all) => all.some((el) => el.textContent === "Record the screen")));
    await popup.$$eval(".ss-notice-main", (all) => all.find((el) => /Record the screen/.test(el.textContent)).click());
    await until("the count on the icon", async () => /^[123]$/.test(await badge(b)));
    await until("the recording", async () => (await state(b)).state === "recording");
    await sleep(1200);
    await command(b, "stop");
    await kept(b);
  },

  "Esc in the countdown lets go of the screen": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the countdown", () => b.own(p, "qs-countdown-card", (root) => !!root.querySelector(".qs-countdown-num")?.textContent));
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    await sleep(3500);
    assert.equal((await state(b)).state, "idle");
    assert.equal((await b.captures()).length, 0);
  },
};

/** What was recorded last is chosen the next time. */
async function askedHowNext(b, p) {
  await command(b, "stop");
  await kept(b);
  await until("the icon to be itself again", () => b.ctl.evaluate(async () => !/recording/.test(await chrome.action.getPopup({ tabId: (await chrome.tabs.query({ url: "*://lab.example/*" }))[0].id }))));
  await askedHow(b, p);
  assert.equal(await b.own(p, "qs-record", (root) => root.querySelector("[aria-checked=true][data-way]").dataset.way), "screen");
  await p.keyboard.press("Escape");
}

export const sharedTabs = {
  "a tab chosen in Chrome's window: it stands still, sounds once, and is kept when it closes": async (b) => {
    await b.set({ outputDestination: "none" });
    const other = await b.open("tally.example/dash.html");
    await other.evaluate(() => (document.title = "Tally"));
    await other.mouse.click(5, 690);
    await other.evaluate(() => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator();
      const quiet = ctx.createGain();
      quiet.gain.value = 0.02;
      tone.connect(quiet).connect(ctx.destination);
      tone.start();
    });
    await paint(other, "rgb(30, 160, 30)");
    const p = await b.open("lab.example/lab.html");
    await askedHow(b, p);
    await b.tap(p, '[data-way="screen"]', "qs-record");
    await p.keyboard.press("Enter");
    await until("the recording", async () => (await state(b)).state === "recording", 12000);
    assert.deepEqual([(await state(b)).of, (await state(b)).sound], ["browser", true]);
    await sleep(1600);
    await paint(other, "rgb(30, 30, 200)");
    await sleep(1800);
    await other.close(); // as "Stop sharing" ends it: Chrome ends the picture
    await kept(b);
    const film = await watch(b, [[0.8, 500, 300], [2.9, 500, 300]]);
    assert.deepEqual([film.width, film.height], [1000, 700]);
    assert.ok(near(film.at[0], [30, 160, 30], 30), `the tab: ${film.at[0]}`);
    assert.ok(near(film.at[1], [30, 30, 200], 30), `and what became of it: ${film.at[1]}`);
    assert.ok(film.loud > 0.01 && film.loud < 0.04, `its sound: ${film.loud}`);
  },
};
