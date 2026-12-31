// How it behaves beside what a page has of its own, and what it remembers of
// the person: its tone, its places, its tabs, its waiting, its hints.
import assert from "node:assert/strict";
import { sleep, until } from "../kit.mjs";

const photo = async (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, captureBeyondViewport: false });
const open = async (b, url, part) => {
  const p = await b.open(url);
  await b.run(part, "region");
  await b.toolbar(p);
  await sleep(500);
  return p;
};
const isDark = (b, p) => b.own(p, "qs-guide", (r) => !!r.querySelector(".qs-guide.qs-theme-glass-dark"));

export const manners = {
  "A dark sidebar, head and picture leave a light page light; a dark page is dark, whatever its classes say": async (b) => {
    const school = (more) => `<style>*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui;background:#f6f7fb;color:#20232c}aside{position:fixed;inset:0 auto 0 0;width:230px;padding:22px;background:oklch(0.27 0.05 265);color:#dfe4f5}header{margin-left:230px;height:62px;background:#1d2335;color:#fff;padding:18px 26px}main{margin-left:230px;padding:26px;display:grid;grid-template-columns:repeat(3,1fr);gap:18px}main>div{background:#fff;border-radius:12px;height:210px;padding:16px}main>div>i{display:block;height:110px;background:#24304f;border-radius:8px}${more}</style><aside>Courses<br>Grades<br>Calendar</aside><header>Learning</header><main>${"<div><i></i>A course</div>".repeat(6)}</main>`;
    const dress = (p, html, cls) => p.evaluate((html, cls) => { document.head.querySelectorAll("style, link").forEach((e) => e.remove()); document.body.innerHTML = html; document.documentElement.className = cls; document.body.className = cls; document.documentElement.removeAttribute("style"); }, html, cls);
    for (const [name, more, cls, dark] of [["light", "", "sidebar-dark navbar-dark", false], ["dark", "body{background:#12141c;color:#eee}main>div{background:#1b1e29}", "layout", true]]) {
      const p = await b.open("lab.example/lab.html");
      await dress(p, school(more), cls);
      await b.run("lab", "region");
      await b.toolbar(p);
      await sleep(700);
      await photo(p, `tone-${name}`);
      assert.equal(await isDark(b, p), dark, `${name} page`);
      await p.close();
    }
  },

  "The panel opens on the media if they were open last, and else on Capture": async (b) => {
    const p = await open(b, "lab.example/media.html", "lab");
    const tab = () => b.own(p, "qs-guide", (r) => r.querySelector('.qs-panel-tab[aria-selected="true"]')?.dataset.tab || "");
    const again = async (leave) => {
      await b.tap(p, '[data-action="expand"]');
      await sleep(900);
      const at = await tab();
      if (leave) await b.tap(p, `[data-tab="${leave}"]`);
      await sleep(500);
      await b.tap(p, '[data-action="expand"]');
      await until("it to be shut", async () => !(await tab()));
      return at;
    };
    assert.equal(await again("settings"), "capture");
    assert.equal(await again("gallery"), "capture");
    assert.equal(await again("media"), "capture");
    assert.equal(await again(""), "media");
    assert.equal(await again("capture"), "media");
    assert.equal(await again(""), "capture");
  },

  "Pinned, the panel is not remembered: the next page has the bar alone, only the media come back": async (b) => {
    const p = await open(b, "lab.example/lab.html", "lab");
    const bar = (what, ...args) => b.own(p, "qs-guide", what, ...args).catch(() => null);
    const isOpen = () => bar((r) => !!r.querySelector(".qs-grow"));
    const go = async (tab) => {
      if (!(await isOpen())) await b.tap(p, '[data-action="expand"]');
      await sleep(900);
      await bar((r, tab) => r.querySelector(`[data-tab="${tab}"]`).click(), tab);
      await sleep(500);
    };
    await go("media");
    await bar((r) => r.querySelector(".qs-peek-stay").click());
    for (const tab of ["settings", "gallery", "capture"]) {
      await go(tab);
      await p.goto(`http://lab.example/${tab === "gallery" ? "lab" : "words"}.html`);
      await until("the bar", () => bar((r) => !!r.querySelector(".qs-guide-buttons")));
      await sleep(1200);
      assert.equal(await isOpen(), false, `left open on ${tab}`);
    }
    await go("media");
    await p.reload();
    await until("the media", isOpen);
  },

  "The side panel's key is in one place: on the bar it is not in the head, where Settings has its place": async (b) => {
    await b.set({ barKeys: ["capture-visible", "capture-full", "annotate", "side"] });
    const p = await open(b, "lab.example/lab.html", "lab");
    await b.tap(p, '[data-action="expand"]');
    await sleep(1000);
    const seen = () => b.own(p, "qs-guide", (r) => { const mid = (e) => { const x = e.getBoundingClientRect(); return Math.round(x.y + x.height / 2); }; return { side: [...r.querySelectorAll('[data-action="side"], .qs-peek-side, [data-key="side"]')].filter((e) => e.checkVisibility()).length, line: new Set([...r.querySelectorAll(".qs-peek-head > *, .qs-peek-head [role=tab]")].filter((e) => e.checkVisibility()).map(mid)).size, set: !!r.querySelector('.qs-peek-head > [data-tab="settings"]') }; });
    assert.deepEqual(await seen(), { side: 1, line: 1, set: true });
    // Taken off the bar by hand, it is back in the head at once.
    await b.tap(p, '[data-do="arrange"]');
    await sleep(600);
    await b.tap(p, '.qs-guide-buttons [data-action="side"]');
    await sleep(500);
    await b.tap(p, '[data-do="done"]');
    await until("it back in the head", async () => { const s = await seen(); return s.side === 1 && s.line === 1 && !s.set; }).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await seen())}`); });
  },

  "As the panel opens and folds, its glass keeps its top edge and runs over by a few pixels only": async (b) => {
    const p = await open(b, "lab.example/lab.html", "lab");
    for (const way of ["open", "fold"]) {
      const rows = await b.own(p, "qs-guide", (r) => new Promise((done) => {
        const [bar, glass] = [r.querySelector(".qs-guide"), r.querySelector(".qs-glass-surface")];
        const [rows, from] = [[], performance.now()];
        r.querySelector('[data-action="expand"]').click();
        const look = () => {
          const [a, g] = [bar.getBoundingClientRect(), glass.getBoundingClientRect()];
          rows.push([Math.abs(g.top - a.top), Math.abs(g.bottom - a.bottom), Math.abs(g.left - a.left)]);
          performance.now() - from < 1300 ? requestAnimationFrame(look) : done(rows);
        };
        look();
      }));
      const most = [0, 1, 2].map((i) => Math.max(...rows.map((x) => x[i])));
      assert.ok(most[0] < 0.6, `${way}: its top edge moved ${most[0]}`);
      assert.ok(most[1] > 1.5 && most[1] < 14 && most[2] < 8, `${way}: it ran over by ${most}`);
      assert.ok(rows.at(-1).every((v) => v < 0.6), "and is still at the end");
    }
  },

  "The key on a film's picture lies at the right, and goes when the film plays": async (b) => {
    await b.set({ imageKey: true, videoSpeed: true });
    const p = await b.open("lab.example/media.html");
    await p.evaluate(() => {
      document.body.insertAdjacentHTML("afterbegin", `<div id="film" style="position:relative;width:480px;height:270px"><a href="/watch?v=abc"><img src="/img/fjord.jpg" style="width:480px;height:270px;object-fit:cover;display:block"></a><span style="position:absolute;right:8px;bottom:8px;color:#fff">2:41</span></div>`);
      scrollTo(0, 0);
    });
    const at = () => p.evaluate(() => { const k = document.querySelector('[data-qs-role="qs-save-key"]')?.shadowRoot.querySelector("button"); const r = k?.getBoundingClientRect(); const f = document.querySelector("#film").getBoundingClientRect(); return k?.checkVisibility({ opacityProperty: true }) && r.width ? (r.x + r.width / 2 - f.x) / f.width : null; });
    await until("the key", async () => { await p.mouse.move(700, 600); await sleep(80); await p.mouse.move(240, 130, { steps: 3 }); await sleep(500); return at(); });
    await sleep(500);
    await photo(p, "poster");
    assert.ok((await at()) > 0.8, `at the right: ${await at()}`);
    await p.evaluate(() => { const v = Object.assign(document.createElement("video"), { muted: true }); v.style.cssText = "position:absolute;inset:0;width:480px;height:270px"; document.querySelector("#film").append(v); v.dispatchEvent(new Event("play")); });
    await until("it to go", async () => (await p.evaluate(() => { const k = document.querySelector('[data-qs-role="qs-save-key"]')?.shadowRoot.querySelector("button"); return !k || k.matches(".is-away") || !!k.closest(".is-away") || !k.checkVisibility({ opacityProperty: true }); })), 3000);
  },

  "While it is found out what can be saved, three dots hop in the speed control; then they are gone": async (b) => {
    await b.set({ videoSpeed: true });
    const p = await b.open("lab.example/lab.html");
    // Drawn live: there is no file of it, so it is looked for anew each time somebody points at it.
    await p.evaluate(async () => {
      const c = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
      const g = c.getContext("2d");
      setInterval(() => ((g.fillStyle = "#345"), g.fillRect(0, 0, 480, 270)), 40);
      const v = Object.assign(document.createElement("video"), { srcObject: c.captureStream(25), muted: true });
      v.style.cssText = "position:fixed;left:200px;top:150px;width:480px;height:270px;z-index:99999";
      document.body.prepend(v);
      await v.play();
    });
    const box = await until("the control", () => b.own(p, "qs-speed", (r) => { const x = r.querySelector(".speed:not([hidden])")?.getBoundingClientRect(); return x?.width && [x.x + 16, x.y + x.height / 2]; }));
    const dots = () => b.own(p, "qs-speed", (r) => r.querySelector(".speed:not([hidden]) .speed-waits").checkVisibility());
    await sleep(3000);
    await p.mouse.move(...box, { steps: 4 });
    await until("the dots", dots);
    await sleep(260);
    await photo(p, "dots-1");
    await until("them to go", async () => !(await dots()));
    await sleep(600);
    await photo(p, "dots-2");
    assert.ok(await b.own(p, "qs-speed", (r) => r.querySelector('.speed:not([hidden]) [data-does="save"]').hidden), "no key for what cannot be saved");
  },

  "Annotate without the page in it: the key with Shift, and the tile": async (b) => {
    for (const way of ["key", "tile"]) {
      const p = await open(b, "lab.example/lab.html", "lab");
      if (way === "key") {
        const at = await b.own(p, "qs-guide", (r) => { const x = r.querySelector('[data-action="annotate"]').getBoundingClientRect(); return [x.x + x.width / 2, x.y + x.height / 2]; });
        await p.keyboard.down("Shift");
        await p.mouse.click(...at);
        await p.keyboard.up("Shift");
      } else {
        await b.tap(p, '[data-action="expand"]');
        await sleep(800);
        await b.tap(p, '[data-opens="studio"]');
      }
      await until("the Studio, empty", () => p.evaluate(() => { const r = document.querySelector("#swiftselect-annotate-root"); return r && /paste|drop|open/i.test(r.innerText) && !!r.querySelector(".qs-empty-card:not([hidden])"); }), 12000);
      await sleep(600);
      await photo(p, `own-${way}`);
      await p.close();
    }
  },

  "A hint is not shown where it only says the word on its key": async (b) => {
    const w = await b.page("gallery.html");
    const tip = async (html) => {
      await w.mouse.move(2, 2);
      await w.evaluate((html) => { document.querySelector("#try")?.remove(); document.body.insertAdjacentHTML("beforeend", `<div id="try" style="position:fixed;left:300px;top:300px;z-index:99999">${html}</div>`); }, html);
      await sleep(250);
      await w.mouse.move(320, 312, { steps: 3 });
      await sleep(1300);
      return w.evaluate(() => { const t = [...document.querySelectorAll('[role="tooltip"], .tooltip, .tip')].find((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })); return t?.innerText.trim() || ""; });
    };
    assert.match(await tip('<button data-tip="Download">↓ icon</button>'), /Download/);
    assert.equal(await tip('<button data-tip="Download">Download</button>'), "");
    assert.match(await tip('<button data-tip="Download" data-tip-desc="Into your folder">Download</button>'), /Into your folder/);
  },
};
