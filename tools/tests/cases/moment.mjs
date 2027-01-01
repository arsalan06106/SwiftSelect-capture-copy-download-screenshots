// A moment of a video: opened, its ends pulled, and what is saved of it is
// laid beside the film it was cut from, frame by frame.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sleep, until } from "../kit.mjs";

const FILM = fileURLToPath(new URL("../site/video/fox_360p.mp4", import.meta.url));
const photo = (p, name) => process.env.PHOTOS && p.screenshot({ path: path.join(process.env.PHOTOS, `moment-${name}.png`) });
const files = (b) => fs.readdirSync(b.downloads, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/\.crdownload$/.test(f.name)).map((f) => path.join(f.parentPath, f.name));
const W = 64, H = 36;
/** Its frames, small and grey, 25 a second. */
const framesOf = (file) => {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=25,scale=${W}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  return Array.from({ length: raw.length / (W * H) }, (_, i) => raw.subarray(i * W * H, (i + 1) * W * H));
};
let film = null;
/** Which second of the film a frame is from. */
const secondOf = (frame) => {
  film ||= framesOf(FILM);
  const far = (one) => one.reduce((n, v, i) => n + (v - frame[i]) ** 2, 0);
  return film.map((one, i) => [far(one), i]).sort((a, b) => a[0] - b[0])[0][1] / 25;
};
const about = (file) => {
  const { streams, format } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  assert.equal(execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "null", "-"]).toString(), "");
  return { size: v ? `${v.width}x${v.height}` : "", codec: v?.codec_name || "", hear: a?.codec_name || "", sound: a ? Number(a.duration) : 0, seconds: Number(format.duration) };
};
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);

async function open(b, url, { fed = false, css = "" } = {}) {
  const p = await b.open(`lab.example/video.html?play=${encodeURIComponent(url)}`);
  if (css) await p.addStyleTag({ content: css });
  // A list is played as its player does it: fed piece by piece.
  if (fed) await p.evaluate(async () => {
    const v = document.querySelector("video");
    const media = new MediaSource();
    v.src = URL.createObjectURL(media);
    await new Promise((done) => media.addEventListener("sourceopen", done, { once: true }));
    const into = media.addSourceBuffer('video/mp4; codecs="avc1.64001e"');
    into.appendBuffer(await (await fetch("/video/meta/see.mp4")).arrayBuffer());
    await new Promise((done) => into.addEventListener("updateend", done, { once: true }));
    media.endOfStream();
  });
  await until("the film", () => p.evaluate(() => document.querySelector("video").readyState > 2));
  await p.evaluate(() => { const v = document.querySelector("video"); v.muted = true; v.currentTime = 6; return v.play(); });
  await ask(b, p);
  await until("the pane", () => read(b, p));
  await sleep(500);
  return p;
}
const ask = (b, p) => b.ctl.evaluate(async (url) => {
  const tab = (await chrome.tabs.query({})).filter((t) => t.url === url).at(-1);
  return chrome.runtime.sendMessage({ type: "video-moment", tabId: tab.id, seconds: 0 });
}, p.url());
const read = (b, p) => b.own(p, "qs-moment", (r) => {
  const box = (s) => { const x = r.querySelector(s).getBoundingClientRect(); return [x.x, x.y, x.width, x.height]; };
  const at = (side) => Number(r.querySelector(`[data-side="${side}"][role]`).getAttribute("aria-valuenow"));
  return { from: at("from"), to: at("to"), line: box(".moment-line"), pane: box(".moment"), says: r.querySelector("small").textContent, mood: r.querySelector(".moment").dataset.mood || "", gif: !r.querySelector('[data-as="gif"]').disabled };
}).catch(() => null);
/** Pulls an end to a second of this film of 8, all of which lies on the line. */
async function pull(b, p, side, second) {
  const now = await read(b, p);
  const [x, y, w, h] = now.line;
  const px = (s) => x + (s / 8) * w;
  await p.mouse.move(px(now[side]), y + h / 2);
  await p.mouse.down();
  await p.mouse.move(px(second), y + h / 2, { steps: 12 });
  await p.mouse.up();
  await sleep(150);
}
const press = (b, p, as) => b.own(p, "qs-moment", (r, as) => r.querySelector(`[data-as="${as}"]`).click(), as);
async function save(b, p, as) {
  const had = files(b);
  await press(b, p, as);
  let says = "";
  await until(`the ${as}`, async () => ((says = (await read(b, p))?.says), files(b).length > had.length), 30000).catch((err) => { throw new Error(`${err.message}: “${says}”`); });
  return files(b).find((f) => !had.includes(f));
}

export const moment = {
  "The last seconds are marked; its ends are pulled; saved, it is that part, to the frame": async (b) => {
    const p = await open(b, "/video/fox_360p.mp4");
    const first = await read(b, p);
    near(first.from, 0, 0.1, "a short film is taken from its start");
    await pull(b, p, "from", 3);
    await pull(b, p, "to", 5.6);
    const now = await read(b, p);
    near(now.from, 3, 0.15, "from");
    near(now.to, 5.6, 0.15, "to");
    await photo(p, "file");
    // The player goes round in it.
    const seen = [];
    for (let i = 0; i < 30; i++) (seen.push(await p.evaluate(() => document.querySelector("video").currentTime)), await sleep(120));
    assert.ok(Math.min(...seen) > now.from - 0.3 && Math.max(...seen) < now.to + 0.4, `it stays in it: ${Math.min(...seen)} to ${Math.max(...seen)}`);
    const file = await save(b, p, "video");
    const its = about(file);
    assert.deepEqual([its.size, its.codec, its.hear], ["640x360", "h264", "aac"]);
    near(its.seconds, now.to - now.from, 0.12, "its length");
    near(its.sound, now.to - now.from, 0.12, "its sound");
    const frames = framesOf(file);
    near(secondOf(frames[0]), now.from, 0.09, "its first frame");
    near(secondOf(frames.at(-1)), now.to, 0.12, "its last frame");
    await until("said", async () => (await read(b, p)).says === "In Downloads");
    await photo(p, "saved");
  },

  "As a GIF, and only its sound": async (b) => {
    const p = await open(b, "/video/fox_360p.mp4");
    await pull(b, p, "from", 2.5);
    await pull(b, p, "to", 4.5);
    const now = await read(b, p);
    const gif = await save(b, p, "gif");
    const its = about(gif);
    assert.equal(its.codec, "gif");
    near(its.seconds, now.to - now.from, 0.2, "its length");
    near(secondOf(framesOf(gif)[0]), now.from, 0.15, "its first frame");
    await until("the keys again", async () => (await read(b, p)).gif && !/%|Fetching|Saving/.test((await read(b, p)).says));
    const sound = about(await save(b, p, "sound"));
    assert.equal(sound.codec, "");
    near(sound.sound, now.to - now.from, 0.12, "its sound");
  },

  "Whatever the site has it in, WhatsApp and phones take it: H.264 with AAC": async (b) => {
    for (const url of ["/video/fox_opus.mp4", "/video/fox_vp9.mp4"]) {
      const p = await open(b, url);
      await pull(b, p, "from", 3);
      await pull(b, p, "to", 5.6);
      const now = await read(b, p);
      const file = await save(b, p, "video");
      if (process.env.KEEP) fs.copyFileSync(file, path.join(process.env.KEEP, `clip-of-${path.basename(url)}-${now.from}.mp4`));
      const its = about(file);
      assert.deepEqual([its.codec, its.hear], ["h264", "aac"], url);
      near(its.sound, now.to - now.from, 0.12, "its sound");
      near(secondOf(framesOf(file)[0]), now.from, 0.09, "its first frame");
      await until("the keys again", async () => (await read(b, p)).gif && !/%|Fetching|Saving/.test((await read(b, p)).says));
      const sound = about(await save(b, p, "sound"));
      assert.deepEqual([sound.codec, sound.hear], ["", "aac"], url);
      near(sound.sound, now.to - now.from, 0.12, "the sound alone");
      await p.close();
    }
  },

  "Of a stream in pieces, with its sound apart, and of one in DASH": async (b) => {
    for (const [url, fed] of [["/video/sep/master.m3u8", true], ["meta:1", false]]) {
      const p = await open(b, url, { fed });
      await pull(b, p, "from", 3.3);
      await pull(b, p, "to", 6.4);
      const now = await read(b, p);
      const file = await save(b, p, "video");
      const its = about(file);
      assert.equal(its.size, "640x360", url);
      near(its.seconds, now.to - now.from, 0.12, `${url}, its length`);
      near(its.sound, now.to - now.from, 0.12, `${url}, its sound`);
      near(secondOf(framesOf(file)[0]), now.from, 0.09, `${url}, its first frame`);
      await p.close();
    }
  },

  "By the keyboard, by the film's own slider, and shut by Escape or the same key": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await open(b, "/video/fox_360p.mp4");
    await pull(b, p, "from", 2);
    await pull(b, p, "to", 4);
    const was = await read(b, p);
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowRight");
    near((await read(b, p)).to, was.to + 0.2, 0.11, "its end, by two steps");
    await p.evaluate(() => (document.querySelector("video").currentTime = 5));
    await until("the moment to go along", async () => (await read(b, p)).from > 4.9);
    await p.keyboard.press("Escape");
    await until("it to shut", async () => !(await read(b, p)));
    await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.press("e");
    await until("the pane, by its key", () => read(b, p));
    await p.keyboard.press("e");
    await until("it to shut again", async () => !(await read(b, p)));
  },

  "On an upright film, a small one, and where there is none": async (b) => {
    for (const [name, css] of [["upright", "video{width:220px!important;height:480px!important;object-fit:cover}"], ["small", "main{margin-top:10px!important}video{width:300px!important;height:170px!important}"]]) {
      const p = await open(b, "/video/fox_360p.mp4", { css });
      const { pane } = await read(b, p);
      const wide = await p.evaluate(() => [innerWidth, innerHeight]);
      assert.ok(pane[0] >= 0 && pane[1] >= 0 && pane[0] + pane[2] <= wide[0] && pane[1] + pane[3] <= wide[1], `in the window: ${pane}`);
      await photo(p, name);
      await p.close();
    }
    const p = await b.open("lab.example/words.html");
    await ask(b, p);
    await until("why", () => b.own(p, "qs-moment", (r) => /^No video here/.test(r.querySelector("small").textContent)));
    await photo(p, "none");
    await until("it goes by itself", () => p.evaluate(() => !document.querySelector('[data-qs-role="qs-moment"]')), 6000);
  },
};
