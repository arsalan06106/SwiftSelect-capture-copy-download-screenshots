// The smart features on real pages: hiding details as a page is used, the
// speed of videos, voice messages, GIFs, and the side panel beside it all.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sleep, until } from "../kit.mjs";

const LAB = "lab.example/lab.html";
const GIF = "R0lGODlhAQABAIAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==";
/** What is painted over, as text. */
const hidden = (p) => p.evaluate(() => [...(CSS.highlights.get("ss-hidden") || [])].map((r) => {
  const range = document.createRange();
  range.setStart(r.startContainer, r.startOffset);
  range.setEnd(r.endContainer, r.endOffset);
  return range.toString();
}));
const put = (p, html) => p.evaluate((html) => document.body.insertAdjacentHTML("afterbegin", html), html);
const near = (a, b) => Math.abs(a - b) < 0.011;
/** A video that really plays, drawn on the spot. */
const video = (p) => p.evaluate(async () => {
  const c = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
  const g = c.getContext("2d");
  const draw = setInterval(() => (g.fillStyle = `hsl(${Date.now() % 360} 70% 50%)`, g.fillRect(0, 0, 480, 270)), 30);
  const rec = new MediaRecorder(c.captureStream(30));
  const parts = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  rec.start();
  await new Promise((r) => setTimeout(r, 1500));
  await new Promise((r) => ((rec.onstop = r), rec.stop()));
  clearInterval(draw);
  const v = Object.assign(document.createElement("video"), { src: URL.createObjectURL(new Blob(parts)), controls: true, muted: true, id: "v" });
  v.style.cssText = "position:fixed;left:200px;top:150px;width:480px;height:270px;z-index:99999";
  document.body.prepend(v);
  await v.play();
});

export const smart = {
  "Private details are painted over, and what comes later too": async (b) => {
    const p = await b.open(LAB);
    await put(p, `<p id="a">Write to jane.doe@corp.com or <b>+1 (415) 555-0134</b>, Harbour Lane 4.</p><input id="i" type="email" value="me@corp.com">`);
    await b.set({ hideLive: true, hideWords: ["Harbour Lane"] });
    const list = await until("the details", async () => ((await hidden(p)).length >= 3 ? hidden(p) : null));
    assert.ok(list.includes("jane.doe@corp.com") && list.some((t) => t.includes("555-0134")) && list.includes("Harbour Lane"), list.join(" | "));
    assert.ok(await p.evaluate(() => document.querySelector("#i").hasAttribute("data-ss-hidden")), "the login field");
    // Before it is painted for the first time
    const at = await p.evaluate(async () => {
      document.body.insertAdjacentHTML("afterbegin", "<p>late@corp.com</p>");
      await new Promise(requestAnimationFrame);
      return [...CSS.highlights.get("ss-hidden")].some((r) => r.startContainer.data === "late@corp.com");
    });
    assert.ok(at, "something new shows before it is hidden");
    await b.set({ hideLive: false });
    await until("all to be back", () => p.evaluate(() => !CSS.highlights.has("ss-hidden") && !document.querySelector("[data-ss-hidden]")));
  },

  "Alt and a click hides a box; a box pointed at stays hidden after a reload": async (b) => {
    const p = await b.open(LAB);
    await b.set({ hideLive: true, hideBoxes: {}, hideWords: [] });
    await until("the script", () => p.evaluate(() => CSS.highlights.has("ss-hidden")));
    await put(p, `<div id="box" style="position:fixed;left:300px;top:200px;width:200px;height:80px;background:#fc0;z-index:9999">Sales</div>`);
    await p.keyboard.down("Alt");
    await p.mouse.click(400, 240);
    await p.keyboard.up("Alt");
    assert.equal(await p.evaluate(() => document.querySelector("#box").getAttribute("data-ss-hidden")), "hand");
    await p.reload();
    await b.ctl.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "*://lab.example/*" });
      for (let i = 0; i < 30; i++) if (await chrome.tabs.sendMessage(tab.id, { type: "ss-smart", does: "pick" }).catch(() => null)) return;
        else await new Promise((r) => setTimeout(r, 100));
    });
    await p.bringToFront();
    const at = await p.evaluate(() => {
      const some = [...document.querySelectorAll("body *")].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 40 && r.width < 700 && r.height > 14 && r.height < 200 && r.y > 0 && r.bottom < innerHeight && document.elementFromPoint(r.x + 20, r.y + r.height / 2) === e;
      });
      const r = some.getBoundingClientRect();
      return [r.x + 20, r.y + r.height / 2];
    });
    await p.mouse.move(...at);
    await p.mouse.click(...at);
    await until("it to be kept", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("hideBoxes")).hideBoxes?.["lab.example"]?.length));
    await p.keyboard.press("Escape");
    await p.reload();
    await until("it to be hidden", () => p.evaluate((at) => getComputedStyle(document.elementFromPoint(...at)).filter.includes("blur"), at));
  },

  "Video speed: keys, the badge, and a page that sets it back": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    const speed = () => p.evaluate(() => document.querySelector("#v").playbackRate);
    await p.keyboard.press("d");
    assert.equal(await speed(), 1, "off, it does nothing");
    await b.set({ videoSpeed: true });
    await until("the badge", () => b.own(p, "qs-speed", (r) => !!r.querySelector(".speed:not([hidden])")));
    await p.bringToFront();
    await p.keyboard.press("d");
    await p.keyboard.press("d");
    assert.ok(near(await speed(), 1.2), `${await speed()}`);
    await p.keyboard.press("r");
    assert.ok(near(await speed(), 1));
    await p.keyboard.press("r");
    assert.ok(near(await speed(), 1.2), "r goes back to it");
    await p.keyboard.press("g");
    assert.ok(near(await speed(), 1.8));
    await p.evaluate(() => (document.querySelector("#v").playbackRate = 1));
    await until("it to be held", async () => near(await speed(), 1.8));
    await p.evaluate(() => document.body.insertAdjacentHTML("afterbegin", '<input id="t">'));
    await p.focus("#t");
    await p.keyboard.type("sd");
    assert.ok(near(await speed(), 1.8), "never while writing");
    await b.own(p, "qs-speed", (r) => r.querySelector(".speed").dispatchEvent(new WheelEvent("wheel", { deltaY: 100, cancelable: true })));
    assert.ok(near(await speed(), 1.7));
    assert.equal(await b.own(p, "qs-speed", (r) => r.querySelector("b").textContent.trim()), "1.7");
    await b.own(p, "qs-speed", (r) => r.querySelector('[data-does="picture"]').click());
    const frame = await b.saved(/\.jpe?g$/);
    assert.deepEqual([...frame.bytes.subarray(0, 2)], [0xff, 0xd8], "a JPG");
    // A press on its number: the next step, after the last one normal; two quick ones: normal at once.
    const [x, y] = await b.own(p, "qs-speed", (r) => {
      const at = r.querySelector(".speed > b").getBoundingClientRect();
      return [at.x + at.width / 2, at.y + at.height / 2];
    });
    for (const next of [1.75, 2, 1, 1.5]) {
      await p.mouse.click(x, y);
      await until(`${next}`, async () => near(await speed(), next), 3000);
      await sleep(600);
    }
    await p.mouse.click(x, y, { count: 2 });
    await until("normal speed", async () => near(await speed(), 1), 3000);
    // ← and → go back and on where the player does not do it; where it does, they are left to it.
    const time = () => p.evaluate(() => document.querySelector("#v").currentTime);
    await p.evaluate(() => { const v = document.querySelector("#v"); v.pause(); v.currentTime = 0; document.activeElement.blur(); });
    await b.set({ speedSkip: 1 });
    await p.keyboard.press("ArrowRight");
    await until("one second on", async () => near(await time(), 1), 2000);
    await p.evaluate(() => addEventListener("keydown", (e) => e.key === "ArrowRight" && (document.querySelector("#v").currentTime = 0)));
    await p.keyboard.press("ArrowRight");
    await sleep(400);
    assert.ok(near(await time(), 0), `only the player's own: ${await time()}`);
    await p.evaluate(() => (document.querySelector("#v").currentTime = 0));
    // A key that was clicked does not hold it open; held down, it goes on.
    const open = () => b.own(p, "qs-speed", (r) => r.querySelector(".speed").matches(".is-open"));
    await until("it to open under the pointer", open, 1500);
    await sleep(700);
    const [px, py] = await b.own(p, "qs-speed", (r) => {
      const at = r.querySelector('[data-does="faster"]').getBoundingClientRect();
      return [at.x + at.width / 2, at.y + at.height / 2];
    });
    await p.mouse.click(px, py);
    assert.ok(near(await speed(), 1.1), `one press: ${await speed()}`);
    await p.mouse.move(px, py);
    await p.mouse.down();
    await sleep(900);
    await p.mouse.up();
    const held = await speed();
    assert.ok(held > 1.35, `held: ${held}`);
    await sleep(300);
    assert.equal(await speed(), held, "let go, it stops");
    await p.mouse.move(5, 5);
    await until("it to shut", async () => !(await open()), 1500);
    await until("it to fade", () => b.own(p, "qs-speed", (r) => getComputedStyle(r.querySelector(".speed")).scale === "0.84"), 16000);
    const [hx, hy] = await b.own(p, "qs-speed", (r) => {
      const at = r.querySelector(".speed").getBoundingClientRect();
      return [at.x + at.width / 2, at.y + at.height / 2];
    });
    await p.mouse.move(hx, hy);
    await until("its full size again", () => b.own(p, "qs-speed", (r) => getComputedStyle(r.querySelector(".speed")).scale === "none"), 3000);
    // Left alone under the pointer it folds away, and comes back when that moves.
    await until("it to fold", async () => !(await open()), 7000);
    await sleep(600);
    assert.ok(!(await open()), "it stays folded");
    await p.mouse.move(hx + 6, hy);
    await until("it to open again", open, 1500);
    // Nothing done elsewhere brings its sign: not a click on the player, not a key, not its own menu.
    await p.mouse.move(5, 5);
    await until("it to shut again", async () => !(await open()), 1500);
    const plain = () => b.own(p, "qs-speed", (r) => r.querySelector(".speed").matches(".is-asleep:not(.is-open)"));
    await p.mouse.click(440, 300);
    await until("its sign to stay a while, and to go", plain, 9000);
    await p.mouse.click(440, 300);
    assert.ok(await plain(), "a click on the film");
    await p.keyboard.press("d");
    assert.ok(await plain(), "a key");
    await p.evaluate(() => (document.querySelector("#v").playbackRate = 2));
    await sleep(200);
    assert.ok(await plain(), "the player's own menu");
    await until("it to be hardly there", () => b.own(p, "qs-speed", (r) => r.querySelector(".speed").matches(".is-faint")), 24000);
    await p.mouse.click(440, 300);
    assert.ok(await b.own(p, "qs-speed", (r) => r.querySelector(".speed").matches(".is-faint")), "a click on the film leaves it so");
    await p.keyboard.press("d");
    assert.ok(!(await b.own(p, "qs-speed", (r) => r.querySelector(".speed").matches(".is-faint"))), "a new speed is seen");
  },

  "A voice message is saved, one not played before as well": async (b) => {
    // The scripts for these sites are put in place; after a busy case that takes its time.
    await sleep(300);
    await until("its scripts", () => b.ctl.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ["swiftselect-voice", "swiftselect-smart"] }).catch(() => [])).length === 2));
    const p = await b.browser.newPage();
    await p.setRequestInterception(true);
    p.on("request", (r) => (r.url() === "https://www.facebook.com/messages" ? r.respond({ contentType: "text/html", body: `<!doctype html><body><div id="m" style="margin:200px;width:260px;height:44px;display:flex;background:#eee;border-radius:22px"><div role="button" id="play" style="width:40px">▶</div><div role="slider" aria-valuemin="0" aria-valuemax="1.2" aria-valuenow="0" style="flex:1"></div><span>0:01</span></div>
      <script>
        document.querySelector("#play").onclick = () => {
          const n = 9600, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
          w(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, n * 2, true);
          const a = new Audio(URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" })));
          window.heard = a; a.play();
        };
      </script>` }) : r.respond({ status: 404, body: "" })));
    await p.goto("https://www.facebook.com/messages");
    await p.mouse.move(300, 222);
    await p.mouse.move(330, 224);
    await until("its key", () => b.own(p, "qs-save-key", (r) => !!r.querySelector(".save-drop:not(.is-away)")));
    await b.own(p, "qs-save-key", (r) => r.querySelector("button").click());
    const file = await b.saved(/\.wav$/); // driven like this, Chrome gives names of its own
    assert.equal(file.bytes.length, 44 + 19200);
    assert.ok(await p.evaluate(() => window.heard.paused), "it was not left playing");
  },

  "A player that resets the speed while it is scrubbed back does not change it": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ videoSpeed: true });
    await until("the badge", () => b.own(p, "qs-speed", (r) => !!r.querySelector(".speed:not([hidden])")));
    const speed = () => p.evaluate(() => document.querySelector("#v").playbackRate);
    await p.bringToFront();
    await p.keyboard.press("g");
    assert.ok(near(await speed(), 1.8));
    await sleep(4300); // past the moments after a press, in which anything is set back
    await p.mouse.click(5, 5); // the hand is on the page
    // The rate first and then the seek, and the other way round
    for (const rateFirst of [true, false]) {
      await p.evaluate(async (rateFirst) => {
        const v = document.querySelector("#v");
        if (rateFirst) v.playbackRate = 1;
        v.currentTime = 0.2;
        await new Promise((r) => setTimeout(r, 60));
        if (!rateFirst) v.playbackRate = 1;
      }, rateFirst);
      await sleep(300);
      assert.ok(near(await speed(), 1.8), `${rateFirst ? "rate" : "seek"} first: ${await speed()}`);
      await sleep(1500);
    }
    // Chosen in the player's own menu, with no seeking, it is still taken.
    await p.mouse.click(5, 5);
    await p.evaluate(() => (document.querySelector("#v").playbackRate = 1.25));
    await sleep(1500);
    assert.ok(near(await speed(), 1.25), `${await speed()}`);
  },

  "Skipping on does not reset the speed, however long the film takes to load": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ videoSpeed: true });
    await until("the badge", () => b.own(p, "qs-speed", (r) => !!r.querySelector(".speed:not([hidden])")));
    const speed = () => p.evaluate(() => document.querySelector("#v").playbackRate);
    await p.bringToFront();
    await p.keyboard.press("g");
    await sleep(4300);
    // The player's own key: it skips, loads for a while, and only then sets its rate anew.
    for (const wait of [1700, 2600]) {
      await p.evaluate((wait) => addEventListener("click", () => {
        const v = document.querySelector("#v");
        v.currentTime = 0.3;
        setTimeout(() => (v.playbackRate = 1), wait);
      }, { once: true }), wait);
      await p.mouse.click(5, 5);
      await sleep(wait + 400);
      assert.ok(near(await speed(), 1.8), `${wait} ms later: ${await speed()}`);
    }
    // …and ours
    await p.keyboard.press("x");
    await p.evaluate(() => setTimeout(() => (document.querySelector("#v").playbackRate = 1), 1500));
    await sleep(1900);
    assert.ok(near(await speed(), 1.8), `ours: ${await speed()}`);
  },

  "A player that stops its film by speed 0, as WhatsApp's status does, chose no speed: neither here nor for the next one": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ videoSpeed: true, speedLast: 1 });
    await until("the badge", () => b.own(p, "qs-speed", (r) => !!r.querySelector(".speed:not([hidden])")));
    await p.bringToFront();
    const says = () => b.own(p, "qs-speed", (r) => r.querySelector(".speed:not([hidden]) output").textContent);
    const rate = (to) => p.evaluate((to) => { const v = document.querySelector("#v"); if (to !== undefined) v.playbackRate = to; return v.playbackRate; }, to);
    // A press on the page, and the player stops; another, and it goes on.
    for (let i = 0; i < 2; i++) {
      await p.mouse.click(20, 640);
      await rate(0);
      await sleep(500);
      assert.deepEqual([await rate(), await says()], [0, "1.0"], "left alone, and no slow speed");
      await p.mouse.click(20, 640);
      await rate(1);
      await sleep(300);
      assert.deepEqual([await rate(), await says()], [1, "1.0"]);
    }
    // A speed that was chosen is there again when the player lets go.
    await p.keyboard.press("g");
    await until("the own speed", async () => near(await rate(), 1.8));
    await p.mouse.click(20, 640);
    await rate(0);
    await sleep(300);
    assert.equal(await rate(), 0);
    await rate(1);
    await until("the own speed again", async () => near(await rate(), 1.8));
    // The next status begins stopped.
    await p.evaluate(() => {
      const next = Object.assign(document.createElement("video"), { id: "next", muted: true, src: document.querySelector("#v").src });
      next.style.cssText = "position:fixed;left:700px;top:150px;width:320px;height:180px";
      next.playbackRate = 0;
      document.body.append(next);
      next.play();
    });
    await sleep(800);
    assert.equal(await p.evaluate(() => document.querySelector("#next").playbackRate), 0);
    await p.evaluate(() => (document.querySelector("#next").playbackRate = 1));
    await until("it on the next", async () => near(await p.evaluate(() => document.querySelector("#next").playbackRate), 1.8));
  },

  "The speed badge stays under a layer the film is seen through, and finds a film that plays already": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ videoSpeed: true });
    const badges = () => b.own(p, "qs-speed", (r) => r.querySelectorAll(".speed:not([hidden])").length).then((n) => n || 0, () => 0);
    await until("the badge", async () => (await badges()) === 1);
    const lay = (html) => p.evaluate((html) => { document.querySelector("#lay")?.remove(); document.body.insertAdjacentHTML("beforeend", `<div id="lay" style="position:fixed;inset:0;z-index:999999">${html}</div>`); }, html);
    await lay('<div style="height:100%;background:rgb(0 0 0 / .6)">Scroll to go on</div>');
    await sleep(1600);
    assert.equal(await badges(), 1, "a hint the film is seen through");
    await lay('<div style="height:100%;background:#fff">A page over it</div>');
    await until("it to go under what covers the film", async () => !(await badges()));
    await lay('<div style="height:100%;background:rgb(0 0 0 / .6)"><div role="dialog">Log in</div></div>');
    await sleep(1600);
    assert.equal(await badges(), 0, "under a dialog it stays away");
    await p.evaluate(() => document.querySelector("#lay").remove());
    await until("it to come back", async () => (await badges()) === 1);
    // Put in while it plays, as feeds do: no event tells of it, and another video is there already.
    await p.evaluate(async () => {
      const old = document.querySelector("#v");
      const next = Object.assign(document.createElement("video"), { src: old.src, muted: true, controls: true, loop: true });
      await next.play();
      old.style.width = old.style.height = "50px";
      next.style.cssText = "position:fixed;left:200px;top:200px;width:480px;height:300px";
      document.body.append(next);
      next.play();
    });
    await until("the badge on the new one", async () => (await badges()) === 1);
  },

  "The speed chosen last goes on to the next video": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ videoSpeed: true, speedLast: 1 });
    await until("the badge", () => b.own(p, "qs-speed", (r) => !!r.querySelector(".speed:not([hidden])")));
    // The next one is on the page before anything is chosen, as in a feed.
    await p.evaluate(() => {
      const next = Object.assign(document.createElement("video"), { id: "next", muted: true, controls: true, src: document.querySelector("#v").src });
      next.style.cssText = "position:fixed;left:700px;top:150px;width:320px;height:180px";
      document.body.append(next);
    });
    await sleep(1000);
    await p.bringToFront();
    await p.keyboard.press("g");
    await p.keyboard.press("s");
    await p.evaluate(async () => (document.querySelector("#v").pause(), await document.querySelector("#next").play()));
    await until("it on the next", async () => near(await p.evaluate(() => document.querySelector("#next").playbackRate), 1.7));
  },

  "The key for a voice message comes to one, also in a chat over a film, and not to the film's own sliders": async (b) => {
    await b.set({ voiceSave: true });
    const p = await b.open(LAB);
    await p.setRequestInterception(true); // the real address, answered here
    p.on("request", (r) => (r.url().includes("facebook.com") ? r.respond({ contentType: "text/html", body: "<!doctype html><title>Chat</title><body>" }) : r.abort()));
    await p.goto("https://www.facebook.com/lab");
    await p.evaluate(() => {
      const slider = (label) => `<button style="width:30px;height:30px">P</button><div role="slider" aria-label="${label}" aria-valuemax="100" style="width:120px;height:20px;background:#888"></div><span>0:12</span>`;
      const row = (id, at, inside) => `<div id="${id}" style="position:absolute;${at};display:flex;width:240px;height:40px">${inside}</div>`;
      document.body.innerHTML = `<div style="position:relative;width:700px;height:420px"><video style="width:700px;height:420px;background:#222"></video>${row("sound", "left:10px;top:10px", slider("Ton"))}</div>
        <div style="position:fixed;left:380px;top:150px;width:280px;height:200px;background:#fff">${row("voice", "left:10px;top:60px", slider("Audio"))}</div>`;
    });
    const shows = () => p.evaluate(() => { const k = document.querySelector('[data-qs-role="qs-save-key"]')?.shadowRoot.querySelector("button"); return !!k && !k.closest(".save-drop").classList.contains("is-away"); });
    await until("it to come to the message", async () => { await p.hover("#voice"); await p.hover("#voice [role=slider]"); await sleep(150); return shows(); });
    await p.mouse.move(800, 600);
    await until("it to go", async () => !(await shows()));
    await p.hover("#sound [role=slider]");
    await sleep(500);
    assert.equal(await shows(), false, "not over a film's own slider");
  },

  "The badge keeps clear of what a site has on its video": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ videoSpeed: true });
    const at = () => b.own(p, "qs-speed", (r) => { const x = r.querySelector(".speed:not([hidden])")?.getBoundingClientRect(); return x && [x.left, x.top, x.right, x.bottom]; });
    const film = await p.evaluate(() => { const r = document.querySelector("#v").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
    await until("the badge", at);
    assert.ok((await at())[0] - film[0] < 14, "at the top left, where nothing is");
    await p.evaluate(([x, y]) => document.body.insertAdjacentHTML("beforeend", `<div role="button" style="position:fixed;left:${x + 8}px;top:${y + 8}px;width:36px;height:36px;z-index:100000;background:#000">S</div>`), film);
    // The nearest free place on the film, and not on the site's key.
    await until("it to make room", async () => {
      const [l, t, r, bottom] = await at();
      const meets = l < film[0] + 44 && r > film[0] + 8 && t < film[1] + 44 && bottom > film[1] + 8;
      return !meets && l >= film[0] && r <= film[2] && t >= film[1] && bottom <= film[3];
    });
  },

  "One badge for players that lie on each other, none for what does not show": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await p.evaluate(async () => {
      const v = document.querySelector("#v");
      const box = Object.assign(document.createElement("div"), { id: "box" });
      box.style.cssText = "position:absolute;left:200px;top:150px;width:480px;height:270px;overflow:hidden;z-index:99";
      document.body.append(box);
      // Two more on it, a little out of place, one that cannot be seen, and one further on in the row.
      for (const [id, css] of [["v2", "left:8px;top:6px"], ["v3", "left:14px;top:12px"], ["v4", "left:0;top:0;opacity:0"], ["v5", "left:480px;top:0"]]) {
        const c = Object.assign(v.cloneNode(), { id, muted: true });
        c.style.cssText = `position:absolute;width:480px;height:270px;${css}`;
        box.append(c);
      }
      v.style.cssText = "position:absolute;left:0;top:0;width:480px;height:270px";
      box.prepend(v);
      document.body.insertAdjacentHTML("beforeend", `<div style="height:3000px"></div>`);
      await v.play();
    });
    await b.set({ videoSpeed: true });
    const shown = () => b.own(p, "qs-speed", (r) => [...r.querySelectorAll(".speed:not([hidden])")].map((x) => Math.round(x.getBoundingClientRect().top)));
    await until("the badge", async () => (await shown())?.length);
    await sleep(1700);
    assert.equal((await shown()).length, 1, "one, not one for each");
    // It is that of the one that plays.
    await b.own(p, "qs-speed", (r) => r.querySelector(".speed:not([hidden])").dispatchEvent(new WheelEvent("wheel", { deltaY: -100, cancelable: true })));
    assert.equal(await p.evaluate(() => document.querySelector("#v").playbackRate), 1.1);
    // The head of a site comes over the film: it is never drawn over that, but below it.
    await p.evaluate(() => document.body.insertAdjacentHTML("beforeend", `<header style="position:fixed;left:0;top:0;width:100%;height:60px;z-index:999;background:#fff">Head</header>`));
    await p.evaluate(() => scrollBy(0, 200));
    await until("it to be clear of the head", async () => (await shown()).every((top) => top >= 60));
    await p.evaluate(() => scrollTo(0, 0));
    await until("it back", async () => (await shown())?.length === 1);
  },

  "A film that its site draws on a canvas, itself see-through, has its badge (TikTok)": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await p.evaluate(async () => {
      const v = document.querySelector("#v");
      const box = document.createElement("div");
      box.style.cssText = "position:absolute;left:200px;top:150px;width:480px;height:270px;z-index:99";
      document.body.append(box);
      box.append(v, Object.assign(document.createElement("canvas"), { id: "drawn" }));
      v.style.cssText = "position:absolute;inset:0;width:100%;height:100%;opacity:0";
      document.querySelector("#drawn").style.cssText = "position:absolute;inset:0;width:100%;height:100%;background:#234;pointer-events:none";
      await v.play();
    });
    await b.set({ videoSpeed: true });
    const shown = () => b.own(p, "qs-speed", (r) => r.querySelectorAll(".speed:not([hidden])").length);
    await until("the badge", shown);
    await sleep(1700);
    assert.equal(await shown(), 1, "and it stays");
    // Without the canvas nobody sees it, and it has none.
    await p.evaluate(() => document.querySelector("#drawn").remove());
    await until("it to go", async () => !(await shown()));
  },

  "A player that comes late, inside a shadow root, has its badge too": async (b) => {
    const p = await b.open(LAB);
    await b.set({ videoSpeed: true });
    await sleep(1500);
    await video(p);
    await p.evaluate(() => {
      const host = document.createElement("div");
      const v = document.querySelector("#v");
      v.before(host);
      host.attachShadow({ mode: "open" }).append(v);
    });
    await sleep(3000);
    assert.equal(await b.own(p, "qs-speed", (r) => [...r.querySelectorAll(".speed")].filter((e) => !e.hidden).length), 1);
  },

  "The toolbar's panel: hiding and the speed of videos are in Capture, each with all it has one step in and back": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ hideLive: false, videoSpeed: true, hideWords: [] });
    await b.run("lab", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await until("the tabs", () => b.own(p, "qs-guide", (r) => [...r.querySelectorAll("[data-tab].qs-panel-tab")].map((t) => t.textContent.trim()).join() === "Capture,Gallery,Media,Settings"));
    await until("the tab", () => b.own(p, "qs-guide", (r) => r.querySelector('.qs-set-list [data-toggle="hideLive"]')?.getAttribute("aria-checked") === "false"));
    if (process.env.SHOTS) await sleep(900), await p.screenshot({ path: `${process.env.SHOTS}/tab-capture.png` });
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-open="hideLive"]').click());
    await b.own(p, "qs-guide", (r) => r.querySelector('.qs-sm-head [data-toggle="hideLive"]').click());
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-kind="phones"]').click());
    await b.own(p, "qs-guide", (r) => { r.querySelector(".qs-pn-word input").value = "Acme"; r.querySelector(".qs-pn-word").requestSubmit(); });
    await until("all of it to be kept", () => b.ctl.evaluate(async () => { const s = await chrome.storage.local.get(["hideLive", "hideKinds", "hideWords"]); return s.hideLive && !s.hideKinds.includes("phones") && s.hideWords[0] === "Acme"; }));
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-pane="hideLive"] [data-do="back"]').click());
    assert.deepEqual(await b.own(p, "qs-guide", (r) => [r.querySelector(".qs-set-one").hidden, r.querySelector('.qs-set-list [data-toggle="hideLive"]').ariaChecked, r.activeElement.dataset.open]), [true, "true", "hideLive"], "back in the list, its switch says it is on");
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-toggle="imageKey"]').click());
    await until("the switch to be kept", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("imageKey")).imageKey === true));
    if (process.env.SHOTS) { await sleep(700); await p.screenshot({ path: `${process.env.SHOTS}/tab-capture-on.png` }); }
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-open="videoSpeed"]').click());
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-speed="1.5"]').click());
    await until("the speed", () => p.evaluate(() => Math.abs(document.querySelector("#v").playbackRate - 1.5) < 0.01));
    const rate = () => p.evaluate(() => Math.round(document.querySelector("#v").playbackRate * 100) / 100);
    const says = () => b.own(p, "qs-guide", (r) => r.querySelector(".qs-sm-jelly b").textContent);
    // Dragged from its middle to under "2.5x", the jelly's end goes there and the video with it.
    await sleep(600);
    const mid = (sel) => b.own(p, "qs-guide", (r, s) => { const q = r.querySelector(s).getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; }, sel);
    const [x, y] = await mid(".qs-sm-jelly b");
    const [to] = await mid('[data-speed="2.5"]');
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move((x + to) / 2, y, { steps: 5 });
    await p.mouse.move(to, y, { steps: 5 });
    await p.mouse.up();
    await until("the dragged speed", async () => (await rate()) === 2.5 && (await says()) === "2.5×");
    // By the keyboard it goes one step on, without being held at the usual ones.
    await p.keyboard.press("ArrowRight");
    await until("one step more", async () => (await rate()) === 2.55);
    // The slider follows the video when its speed changes elsewhere.
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press("r");
    await until("normal speed", async () => (await rate()) === 1 && (await says()) === "1×");
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-step="speedSkip"] [data-by="1"]').click());
    await until("the next jump", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("speedSkip")).speedSkip === 15));
  },

  "The page's media in the toolbar's panel: by its keys on the bar, one bar for all three kinds, and from there to the side panel": async (b) => {
    const p = await b.open("lab.example/media.html");
    await b.run("lab", "region");
    await b.toolbar(p);
    const view = () => p.frames().find((f) => /^chrome-extension:.*media\.html/.test(f.url()));
    const open = () => view()?.evaluate(() => document.querySelector('#view-media > section:not([hidden]) .sg-kinds > [aria-checked="true"]')?.dataset.kindOf).catch(() => "");
    const shown = () => b.own(p, "qs-guide", (r) => !!r.querySelector(".qs-pane-media.is-ready:not([hidden])"));
    await b.tap(p, "[data-action=videos]");
    await until("the videos", async () => (await shown()) && (await open()) === "video");
    await b.tap(p, "[data-action=images]");
    await until("the images, in the same view", async () => (await open()) === "image");
    await until("some images", () => view().evaluate(() => document.querySelectorAll("#md-image img").length > 0));
    await sleep(700);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    // Nobody else can open it: the word was good for one time.
    const src = await b.own(p, "qs-guide", (r) => r.querySelector(".qs-pane-media iframe").src);
    await p.evaluate((src) => { const f = document.createElement("iframe"); f.src = src; f.id = "thief"; document.body.append(f); }, src);
    await sleep(900);
    const second = p.frames().filter((f) => /^chrome-extension:.*media\.html/.test(f.url()));
    assert.equal(second.length, 2);
    assert.deepEqual((await Promise.all(second.map((f) => f.evaluate(() => document.getElementById("view-media").hidden)))).sort(), [false, true]);
    await p.evaluate(() => document.getElementById("thief").remove());
    await b.ctl.evaluate(() => { window.asked = []; chrome.storage.session.onChanged.addListener((c) => c.sideView?.newValue && window.asked.push(c.sideView.newValue)); });
    await view().evaluate(() => document.querySelector('#md-image [data-kind-of="gif"]').click());
    await until("the GIFs, and their bar alone", async () => (await open()) === "gif" && view().evaluate(() => [...document.querySelectorAll(".sg-bar")].filter((x) => x.checkVisibility()).length === 1));
    await b.tap(p, "[data-tab=settings]");
    await sleep(400);
    await b.tap(p, "[data-action=videos]");
    await until("the videos again", async () => (await shown()) && (await open()) === "video");
    await b.tap(p, ".qs-peek-side");
    await until("the side panel to be asked for them", () => b.ctl.evaluate(() => window.asked.join() === "media:video"));
  },

  "The media open on a page with strict rules as well, or say where they are": async (b) => {
    const p = await b.open("strict.example/lab.html");
    await b.run("strict.example", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=images]");
    const how = await until("either", () => b.own(p, "qs-guide", (r) => (r.querySelector(".qs-pane-media.is-ready") ? "shown" : r.querySelector(".qs-md-wait .qs-peek-cta") ? "told" : "")), 9000);
    console.log(`      on the strict page: ${how}`);
  },

  "Escape in the media shuts the panel, and so does its key pressed again": async (b) => {
    const p = await b.open(LAB);
    await b.run("lab", "region");
    await b.toolbar(p);
    const shown = () => b.own(p, "qs-guide", (r) => !!r.querySelector(".qs-pane-media.is-ready"));
    await b.tap(p, "[data-action=images]");
    await until("the media", shown);
    await p.frames().find((f) => /\/media\.html/.test(f.url())).evaluate(() => { const b = document.querySelector("#md-image .sg-kinds button"); b.focus(); b.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    const gone = () => b.own(p, "qs-guide", (r) => !r.querySelector(".qs-peek-drawer"));
    await until("it to shut", gone);
    await b.tap(p, "[data-action=images]");
    await until("the media again", shown);
    await sleep(500);
    await b.tap(p, "[data-action=images]");
    await until("it to shut by its key", gone);
  },

  "Options of a feature that is off are there, and using one turns it on": async (b) => {
    const p = await b.open(LAB);
    await video(p);
    await b.set({ hideLive: false, videoSpeed: false, hideWords: [] });
    await b.run("lab", "region");
    await b.toolbar(p);
    await b.tap(p, "[data-action=expand]");
    await until("the list", () => b.own(p, "qs-guide", (r) => !!r.querySelector("[data-open=hideLive]")));
    await b.own(p, "qs-guide", (r) => r.querySelector("[data-open=hideLive]").click());
    await until("the options", () => b.own(p, "qs-guide", (r) => r.querySelector('[data-kind="emails"]')?.offsetHeight > 0 && r.querySelector('[data-do="pick"]').offsetHeight > 0));
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-kind="phones"]').click());
    await sleep(200);
    const kept = () => b.ctl.evaluate(() => chrome.storage.local.get(["hideLive", "videoSpeed", "hideKinds"]));
    assert.ok(!(await kept()).hideLive, "an option alone does not turn it on");
    const turnTo = async (key) => {
      await b.own(p, "qs-guide", (r) => [...r.querySelectorAll(".qs-sm-pane [data-do=back]")].find((k) => k.checkVisibility()).click());
      await until("its key", () => b.own(p, "qs-guide", (r, key) => { const k = [...r.querySelectorAll(`[data-open=${key}]`)].find((each) => each.offsetHeight); k?.click(); return !!k; }, key));
    };
    await turnTo("videoSpeed");
    await until("its speeds", () => b.own(p, "qs-guide", (r) => { const k = [...r.querySelectorAll('[data-speed="2"]')].find((each) => each.offsetHeight); k?.click(); return !!k; }));
    await until("the speed", () => p.evaluate(() => document.querySelector("#v").playbackRate === 2));
    assert.ok((await kept()).videoSpeed);
    await turnTo("hideLive");
    await b.own(p, "qs-guide", (r) => r.querySelector('[data-do="pick"]').click());
    await until("hiding to be on", async () => (await kept()).hideLive);
    await until("the panel to make room for pointing", () => b.own(p, "qs-guide", (r) => !r.querySelector('[data-do="pick"]')?.offsetHeight).then((gone) => gone !== false));
  },

  "The side panel: the settings changed most are in view, and work": async (b) => {
    await b.set({ imageKey: false, clipShelf: true, clipClosed: false, magnifier: "off", areaShape: "free" });
    const w = await b.page("sidepanel.html");
    const joined = await w.evaluate(() => [...document.querySelectorAll("#side-captures .ss-neck")].length);
    assert.equal(joined, 7, "the tools of a row melt into each other");
    assert.equal(await w.evaluate(() => document.querySelectorAll("#side-captures > h2").length), 3, "each part has its name");
    await w.evaluate(() => document.querySelector('[data-view="set"]').click());
    await w.waitForSelector('.side-quick [data-set="imageKey"][aria-checked="false"]', { visible: true });
    assert.ok(await w.evaluate(() => { const v = document.querySelector("#view-set"); return v.scrollWidth <= v.clientWidth; }), "nothing runs out of it");
    for (const key of ["imageKey", "clipShelf", "magnifier"]) await w.evaluate((key) => document.querySelector(`.side-quick [data-set="${key}"]`).click(), key);
    await w.evaluate(() => document.querySelector('.side-quick [data-seg="areaShape"] [data-value="4:3"]').click());
    const kept = () => b.ctl.evaluate(() => chrome.storage.local.get(["imageKey", "clipShelf", "magnifier", "areaShape"]));
    await until("all to be kept", async () => JSON.stringify(Object.entries(await kept()).sort()) === JSON.stringify([["areaShape", "4:3"], ["clipShelf", false], ["imageKey", true], ["magnifier", "on"]]));
    // Changed elsewhere, it is seen here; and the name of one with more to it leads there.
    await b.set({ imageKey: false });
    await w.waitForSelector('.side-quick [data-set="imageKey"][aria-checked="false"]');
    await w.evaluate(() => document.querySelector('.side-quick [data-go="hide:hideLive"]').click());
    await w.waitForSelector("#view-hide", { visible: true });
  },

  "The side panel: finds GIFs and saves them; its hiding and speed work": async (b) => {
    const p = await b.open(LAB);
    await b.set({ hideLive: true, videoSpeed: true, hideWords: [] });
    await put(p, `<img src="/cat.gif" alt="A cat" width="60"><img data-src="/later/dog.gif?x=1"><div style="background-image:url(/sun.gif)">.</div>`);
    const said = await b.ctl.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "*://lab.example/*" });
      return chrome.runtime.sendMessage({ type: "smart-gifs", tabId: tab.id });
    });
    assert.deepEqual(said.gifs.map((g) => new URL(g.url).pathname).sort(), ["/cat.gif", "/later/dog.gif", "/sun.gif"]);
    const w = await b.page("sidepanel.html");
    for (const view of ["page", "gallery", "clips", "media", "set"]) {
      await w.click(`[data-view="${view}"]`);
      await until(view, () => w.evaluate((v) => !document.querySelector(`#view-${v}`).hidden, view));
    }
    await w.waitForSelector('[data-go="hide:hideLive"]', { visible: true });
    await w.click('[data-go="hide:hideLive"]');
    await until("hiding, as a page of the Settings", () => w.evaluate(() => !document.querySelector("#view-hide").hidden && document.querySelector("#view-set").hidden && document.querySelector('#side-tabs [data-view="set"]').ariaSelected === "true"));
    await w.evaluate(() => document.querySelector('[data-kind="phones"]').click());
    await until("the kind to be off", () => b.ctl.evaluate(async () => !(await chrome.storage.local.get("hideKinds")).hideKinds.includes("phones")));
    await w.type("#hide-form .sm-add input", "Acme, Northwind");
    await w.keyboard.press("Enter");
    await until("the words", () => w.evaluate(() => document.querySelectorAll('#hide-form [data-list="words"] .sm-tag').length === 2));
    assert.ok(GIF);
    await b.ctl.evaluate((data) => chrome.runtime.sendMessage({ type: "smart-save", kind: "gif", gif: { url: `data:image/gif;base64,${data}`, kind: "gif", alt: "Red dot" }, page: "https://www.lab.example/x" }), GIF);
    await until("the list of those saved", () => b.ctl.evaluate(async () => (await chrome.storage.local.get("gifSaved")).gifSaved?.length));
  },

  "The side panel: its Settings are a list of tiles, each a page of its own, and a search looks through all": async (b) => {
    const w = await b.page("sidepanel.html");
    await w.setViewport({ width: 380, height: 820 });
    await w.click('[data-view="set"]');
    const seen = () => w.evaluate(() => [...document.querySelectorAll("#view-set .settings-shell > .group")].filter((g) => g.offsetHeight).map((g) => g.id));
    const tiles = () => w.evaluate(() => [...document.querySelectorAll("#set-places button")].filter((x) => x.offsetHeight).length);
    await until("the tiles alone", async () => (await tiles()) === 12 && !(await seen()).length);
    await until("what each is set to", () => w.evaluate(() => [...document.querySelectorAll("#set-places small")].every((x) => x.textContent)));
    await w.click('#set-places [data-to="set-record"]');
    assert.deepEqual([await seen(), await tiles()], [["set-record"], 0]);
    await w.keyboard.press("Escape");
    assert.equal(await tiles(), 12);
    assert.equal(await w.evaluate(() => document.activeElement.dataset.to), "set-record", "the focus is lost");
    await w.type("#set-search", "clipboard");
    assert.ok((await seen()).length > 1, "a search stays in one section");
    await w.evaluate(() => { const s = document.querySelector("#set-search"); s.value = ""; s.dispatchEvent(new Event("input")); });
    await w.click('#set-places [data-to="set-storage"]');
    assert.deepEqual(await seen(), ["set-storage"]);
    await sleep(600);
    // Nothing runs over the side, and switches stand at the end of their line.
    const off = await w.evaluate(() => [...document.querySelectorAll("#view-set .group:not(.is-elsewhere) .row *")].filter((e) => e.offsetWidth && !e.matches(".ss-pill, .ss-pill *") && e.getBoundingClientRect().right > innerWidth - 20).map((e) => `${e.closest(".row").textContent.trim().slice(0, 30)}: ${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`));
    assert.deepEqual(off, []);
  },

  "The icon opens the side panel, if that was chosen, and not while something is recorded": async (b) => {
    const opens = () => b.ctl.evaluate(async () => (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick);
    await b.set({ actionClick: "side" });
    await until("the icon to open it", opens);
    assert.equal((await b.ctl.evaluate(async () => (await import("/src/settings.js")).getSettings())).actionClick, "side");
    const p = await b.page("popup.html?view=restricted");
    assert.ok(await p.evaluate(() => document.querySelector("#open-side").checkVisibility()), "and the menu has a key for it on closed pages too");
    await b.set({ actionClick: "region" });
    await until("a capture again", async () => !(await opens()));
  },

  "The side panel: its Gallery has one bar, its search runs out over it, its kinds choose": async (b) => {
    await b.ctl.evaluate(async () => (await import("/src/storage.js")).addText({ text: "The heron waits.", title: "Birds · Marsh", url: "http://lab.example/a" }));
    const w = await b.page("sidepanel.html");
    await w.setViewport({ width: 380, height: 820 });
    await w.click('[data-view="gallery"]');
    const cards = () => w.evaluate(() => document.querySelectorAll("#view-gallery .sg-card").length);
    await until("its card", async () => (await cards()) === 1);
    assert.deepEqual(await w.evaluate(() => [document.querySelector("#view-gallery .sg-name h3").textContent, /Marsh$/.test(document.querySelector("#view-gallery .sg-name span").textContent)]), ["Birds", true]);
    await w.click('[data-kind-of="picture"]');
    assert.equal(await cards(), 0);
    await w.click('[data-kind-of="text"]');
    assert.equal(await cards(), 1);
    await w.click('[data-do="find"]');
    await w.keyboard.type("otter");
    assert.equal(await cards(), 0);
    await w.keyboard.press("Escape");
    assert.equal(await cards(), 1, "shut, the search is over");
    await w.hover("#view-gallery .sg-card");
    await sleep(500);
    await w.click('#view-gallery .sg-card [data-do="star"]');
    await until("it to be liked", () => w.evaluate(() => document.querySelector('#view-gallery .sg-card [data-do="star"]')?.getAttribute("aria-pressed") === "true"));
    assert.equal(await w.evaluate(() => document.activeElement?.dataset.do), "star", "the key keeps the focus");
    assert.equal(await w.evaluate(() => [...document.querySelectorAll("#view-gallery *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length), 0);
  },

  "The speed control, hidden by its key, says how it comes back, and does so with several videos too": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await b.open(LAB);
    await video(p);
    await p.evaluate(async () => {
      const v = document.querySelector("#v").cloneNode();
      v.id = "v2";
      v.muted = true;
      document.body.append(v);
      for (const one of document.querySelectorAll("video")) {
        one.loop = true;
        await one.play();
      }
    });
    const shown = () => b.own(p, "qs-speed", (r) => r.querySelectorAll(".speed:not([hidden])").length).then((n) => n || 0);
    await until("the badge", async () => (await shown()) > 0);
    await p.bringToFront();
    const away = () => b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="badge"]').click());
    const says = () => b.own(p, "qs-speed", (r) => r.querySelector(".speed.is-going em")?.textContent);
    await away();
    assert.equal(await says(), "Hidden. V shows it");
    await p.keyboard.press("v");
    await sleep(3000);
    assert.ok((await shown()) > 0, "called back at once, it stays");
    const tell = (to) => b.ctl.evaluate(async (to) => {
      const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.includes("lab.example"));
      return (await chrome.tabs.sendMessage(tab.id, { type: "ss-smart", does: to ? "speed" : "state", to })).speed;
    }, to);
    const panel = async () => {
      assert.equal((await tell()).hidden, true, "the panel is told");
      await tell("show");
    };
    for (const back of [() => p.keyboard.press("v"), panel, () => b.set({ speedBadge: false }).then(() => sleep(300)).then(() => b.set({ speedBadge: true }))]) {
      await away();
      await until("it to go", async () => (await shown()) === 0, 5000);
      await back();
      await until("it to come back", async () => (await shown()) > 0, 3000);
    }
  },

  "The glow in the speed control grows with the speed, and is full at 2.5": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await b.open(LAB);
    await video(p);
    await until("the badge", () => b.own(p, "qs-speed", (r) => r.querySelectorAll(".speed:not([hidden])").length));
    const glow = async (to) => {
      await b.ctl.evaluate(async (to) => {
        const [tab] = (await chrome.tabs.query({})).filter((t) => t.url?.includes("lab.example"));
        await chrome.tabs.sendMessage(tab.id, { type: "ss-smart", does: "speed", to });
      }, to);
      await sleep(700);
      return b.own(p, "qs-speed", (r) => {
        const badge = r.querySelector(".speed:not([hidden])");
        return Number(getComputedStyle(badge, "::after").opacity) / Number(getComputedStyle(badge).getPropertyValue("--ink"));
      });
    };
    const [half, one, more, full, over] = [await glow(0.5), await glow(1), await glow(1.5), await glow(2.5), await glow(4)];
    assert.ok(half < one && one < more && more < full, [half, one, more, full].join(" "));
    assert.ok(full > 0.98 && Math.abs(over - full) < 0.02, `${full} ${over}`);
  },

  "An older copy of the speed control goes, and slow is not carried to the next page": async (b) => {
    await b.set({ videoSpeed: true, speedLast: 0.7 });
    let p = await b.open(LAB);
    await p.evaluate(() => {
      const old = document.createElement("div");
      old.dataset.qsRole = "qs-speed";
      old.id = "old";
      document.documentElement.append(old);
    });
    await video(p);
    const speed = () => p.$eval("#v", (v) => v.playbackRate);
    await until("one control", () => p.evaluate(() => !document.querySelector("#old") && document.querySelectorAll('[data-qs-role="qs-speed"]').length === 1), 4000);
    assert.equal(await speed(), 1, "a slow one kept earlier is not used");
    await p.bringToFront();
    await p.keyboard.press("s");
    assert.ok(Math.abs((await speed()) - 0.9) < 0.01);
    await sleep(400);
    p = await b.open(LAB);
    await video(p);
    await sleep(500);
    assert.equal(await speed(), 1, "the next page is at normal speed");
    await p.bringToFront();
    for (const k of "ddd") await p.keyboard.press(k);
    await sleep(400);
    p = await b.open(LAB);
    await video(p);
    await until("the faster one is carried on", async () => Math.abs((await speed()) - 1.3) < 0.01, 3000);
  },

  "A speed asked for while a video loads is the one it plays at": async (b) => {
    const p = await b.open(LAB);
    await b.set({ videoSpeed: true });
    await sleep(600);
    await p.bringToFront();
    await p.keyboard.press("g"); // there is no video yet
    await sleep(200);
    await video(p);
    const speed = () => p.evaluate(() => document.querySelector("#v").playbackRate);
    await until("the speed asked for early", async () => near(await speed(), 1.8));
    // A film that is only now fetched, in a player that insists on its own rate meanwhile.
    await p.evaluate(() => {
      const v = document.querySelector("#v");
      v.dataset.src = v.src;
      v.removeAttribute("src");
      v.load();
      window.nag = setInterval(() => (v.playbackRate = 1), 90);
    });
    await p.keyboard.press("d");
    await sleep(2500);
    await p.evaluate(async () => {
      clearInterval(window.nag);
      const v = document.querySelector("#v");
      v.src = v.dataset.src;
      await v.play();
      v.playbackRate = 1;
    });
    await until("it at the speed asked for", async () => near(await speed(), 1.9), 3000);
    await sleep(1500);
    assert.ok(near(await speed(), 1.9), `later: ${await speed()}`);
  },

  "The side panel: the dial sets the speed of the video, and the sign follows": async (b) => {
    const p = await b.open(LAB);
    await b.set({ videoSpeed: true });
    await video(p);
    const w = await b.page("sidepanel.html");
    // In a tab of its own the panel would follow itself.
    await w.evaluateOnNewDocument(() => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async (o) => (o?.active ? (await q({})).filter((t) => t.url?.includes("lab.example")) : q(o)); });
    await w.setViewport({ width: 380, height: 820 });
    await w.reload();
    await w.click('#side-tabs [data-view="set"]');
    await w.waitForSelector('[data-go="hide:videoSpeed"]', { visible: true });
    await w.click('[data-go="hide:videoSpeed"]');
    await until("the video's speed", () => w.evaluate(() => /this video/.test(document.querySelector(".sd-says").textContent)));
    const rate = () => p.evaluate(() => Math.round(document.querySelector("#v").playbackRate * 100) / 100);
    await w.click('[data-usual="1.5"]');
    await until("1.5", async () => (await rate()) === 1.5);
    await sleep(700);
    const [from, to] = await w.evaluate(() => { const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }; const [x, y] = c(document.querySelector(".sd")); const k = document.querySelector(".sd").offsetWidth / 320; return [c(document.querySelector(".sd-arm > i")), [x + 104 * Math.sin(Math.PI / 3) * k, y + (32 - 104 * 0.5) * k]]; });
    await w.mouse.move(...from);
    await w.mouse.down();
    await w.mouse.move(...to, { steps: 6 });
    await w.mouse.up();
    await until("2 after the drag", async () => (await rate()) === 2);
    assert.equal(await w.evaluate(() => Number(getComputedStyle(document.querySelector(".sm-sign")).getPropertyValue("--hand"))), 60);
    await until("the gauge on the film", () => b.own(p, "qs-speed", (r) => Number(r.querySelector(".speed")?.style.getPropertyValue("--hand")) === 60));
    await w.keyboard.press("ArrowRight");
    await until("one step on by the keyboard", async () => (await rate()) === 2.05);
  },

  "Every image has its own key: others come while one is still busy, and that one says how it went": async (b) => {
    await b.set({ imageKey: true });
    const p = await b.open("lab.example/media.html");
    const sw = await (await b.browser.waitForTarget((t) => t.type() === "service_worker")).worker();
    // A slow site: everything of it takes its time.
    await sw.evaluate(() => { const real = (self.realFetch ||= self.fetch); self.fetch = async (...it) => { await new Promise((r) => setTimeout(r, 2500)); return real(...it); }; });
    await p.evaluate(() => {
      document.body.innerHTML = `<div style="display:flex;gap:20px;padding:20px">${["fjord", "ceramics", "pavilion"].map((n) => `<img id="${n}" src="/img/${n}.jpg?w=400&busy" style="width:260px;height:200px;object-fit:cover">`).join("")}</div><div style="height:2000px"></div>`;
      return Promise.all([...document.images].map((i) => i.decode()));
    });
    const keys = () => p.evaluate(() => [...document.querySelectorAll('[data-qs-role="qs-save-key"]')].filter((h) => !h.shadowRoot.querySelector(".save-drop").classList.contains("is-away")).map((h) => {
      const r = h.shadowRoot.querySelector("button").getBoundingClientRect();
      const on = [...document.images].find((i) => { const b = i.getBoundingClientRect(); return r.x > b.left && r.x < b.right && r.y > b.top && r.y < b.bottom; });
      const tip = h.shadowRoot.querySelector(".qs-custom-tooltip");
      return { on: on?.id, busy: !!h.shadowRoot.querySelector(".is-busy"), at: [r.x + r.width / 2, r.y + r.height / 2], says: tip?.checkVisibility() ? tip.innerText.trim() : "" };
    }));
    const loads = () => b.ctl.evaluate(async () => (await chrome.downloads.search({ state: "complete" })).length);
    const had = await loads();
    const began = Date.now();
    for (const id of ["fjord", "ceramics", "pavilion"]) {
      const r = await p.$eval(`#${id}`, (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await p.mouse.move(...r, { steps: 4 });
      await until(`the key of ${id}`, async () => (await keys()).some((k) => k.on === id), 1500);
      await sleep(120);
      await p.mouse.click(...(await keys()).find((k) => k.on === id).at);
    }
    assert.ok(Date.now() - began < 2400, "before the first had come");
    await until("all three at work", async () => (await keys()).filter((k) => k.busy).length === 3, 1500);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/imagekeys-busy.png`, captureBeyondViewport: false });
    const before = (await keys()).find((k) => k.on === "fjord").at[1];
    await p.evaluate(() => scrollBy(0, 60));
    await until("them to go along with their pictures", async () => { const k = (await keys()).find((k) => k.on === "fjord"); return k && Math.abs(before - 60 - k.at[1]) < 2; }, 1500);
    await until("each to say so", async () => (await keys()).filter((k) => k.says === "Saved").length >= 2, 12000);
    await until("all three files", async () => (await loads()) >= had + 3, 12000).catch(async (e) => { throw new Error(`${e.message}: ${await loads()} after ${had}, ${JSON.stringify(await keys())}`); });
    await until("them to go", async () => (await keys()).length <= 1, 6000);
    await sw.evaluate(() => { self.fetch = self.realFetch; });
    await b.set({ imageKey: false });
  },
  "The key on an image: only when it is wanted, saves the picture in full and follows no link; small ones and a page with it off have none": async (b) => {
    assert.equal((await b.ctl.evaluate(async () => (await import("/src/settings.js")).getSettings())).imageKey, false);
    await b.set({ imageKey: true });
    const p = await b.open("lab.example/media.html");
    const middle = (sel) => p.evaluate((sel) => { const e = document.querySelector(sel); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
    const key = () => p.evaluate(() => { const h = document.querySelector('[data-qs-role="qs-save-key"]'); const k = h?.shadowRoot.querySelector("button"); if (!k) return null; const [r, tip, copy] = [k.getBoundingClientRect(), h.shadowRoot.querySelector(".qs-custom-tooltip"), h.shadowRoot.querySelector(".save-copy")]; const c = copy.getBoundingClientRect(); return { away: h.shadowRoot.querySelector(".save-drop").classList.contains("is-away"), tip: tip?.checkVisibility() ? tip.innerText.replace(/\s+/g, " ").trim() : "", tag: tip?.querySelector(".ss-file-tag")?.dataset.hue, copies: copy.checkVisibility({ visibilityProperty: true }), wide: r.width, at: [r.x + r.width / 2, r.y + r.height / 2], copyAt: [c.x + c.width / 2, c.y + c.height / 2] }; });
    const here = p.url();
    await until("the key", async () => { await p.mouse.move(2, 2); await p.mouse.move(...(await middle(".face"))); await sleep(200); await p.mouse.move(...(await middle('a > img[alt="Bowls on a shelf"]'))); await sleep(250); return (await key())?.away === false; });
    await sleep(700);
    const rest = await key();
    const { at } = rest;
    const box = await p.evaluate(() => { const r = document.querySelector('a > img[alt="Bowls on a shelf"]').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
    assert.ok(at[0] > box[0] && at[0] < box[2] && at[1] > box[1] && at[1] < box[3], `on its picture: ${at} in ${box}`);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/imagekey-rest.png`, captureBeyondViewport: false });
    await p.mouse.move(...at, { steps: 5 });
    await sleep(400);
    assert.equal((await key()).away, false, "it waits for the pointer");
    assert.ok(rest.wide < 30 && !rest.tip && !rest.copies, `at rest only a small sign: ${rest.wide}`);
    await until("how large it is", async () => /^[\d,]{3,5} × [\d,]{3,5} JPG [\d.]+ [KM]B$/.test((await key()).tip), 15000);
    await sleep(600);
    assert.ok((await key()).wide < 45, "the key itself stays as it is");
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/imagekey-full.png`, captureBeyondViewport: false });
    await p.mouse.click(...at);
    await until("it to say so", async () => /^Saved/.test((await key()).tip), 15000);
    assert.equal(p.url(), here, "the link was not followed");
    await until("what it is again", async () => /^[\d,]+ ×/.test((await key()).tip), 6000);
    const { copyAt, tag } = await key();
    assert.ok(tag, "the format has its colour");
    await p.mouse.move(...copyAt, { steps: 6 });
    await p.mouse.click(...copyAt);
    await until("it copied", async () => /^Copied/.test((await key()).tip), 15000);
    assert.equal(p.url(), here);
    await until("the whole picture", () => fs.readdirSync(b.downloads, { recursive: true, withFileTypes: true }).some((f) => f.isFile() && fs.statSync(path.join(f.parentPath, f.name)).size > 20000));
    await p.mouse.move(...(await middle(".face")));
    await until("it to go from there", async () => (await key())?.away !== false, 6000);
    await b.set({ imageKey: false });
    await until("no key any more", async () => !(await key()));
  },
};
