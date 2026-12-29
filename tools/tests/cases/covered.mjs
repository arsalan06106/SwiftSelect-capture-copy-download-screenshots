// Pages that put something over themselves: a dialog, a full screen, an effect.
import assert from "node:assert/strict";
import { drag, near, sleep, until } from "../kit.mjs";

const PAGE = "lab.example/covered.html";
const GREEN = [10, 125, 79];
const YELLOW = [255, 208, 0];

/** Press a key of ours with the mouse, as a person has to. */
const pressOn = async (p, b, role, label) => {
  const at = await until(`the key ${label}`, () => b.own(p, role, (root, label) => {
    const key = [...root.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") || "").startsWith(label) || x.textContent.trim() === label);
    const r = key?.getBoundingClientRect();
    return r?.width ? [r.x + r.width / 2, r.y + r.height / 2] : null;
  }, label));
  await sleep(500); // it may still be springing into place
  const now = await b.own(p, role, (root, label) => {
    const r = [...root.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") || "").startsWith(label) || x.textContent.trim() === label).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, label);
  await p.mouse.click(...(now || at));
};

export const covered = {
  "beside an open dialog everything works, and it stays open": async (b) => {
    const p = await b.open(PAGE);
    await p.evaluate(() => ask.showModal());
    await b.run("covered", "region");
    await b.toolbar(p);
    const box = await p.evaluate(() => { const r = ask.getBoundingClientRect(); return [r.x, r.y]; });
    await drag(p, [box[0] + 20, box[1] + 20], [box[0] + 360, box[1] + 160]);
    const img = await b.look((await b.saved()).bytes, [[5, 5], [200, 100]]);
    assert.deepEqual([img.width, img.height], [340, 140]);
    assert.ok(near(img.at[0], YELLOW) && near(img.at[1], GREEN));
    // The message lies outside the dialog, and still takes a press.
    await b.status(p, /Saved/);
    await pressOn(p, b, "qs-status", "Copy text");
    await b.status(p, /Copied 4 words/);
    await pressOn(p, b, "qs-status", "View & edit");
    await until("the text", () => b.own(p, "qs-text", (root) => root.querySelector("textarea")?.value === "Words in the dialog"));
    await p.keyboard.type("Four ");
    assert.equal(await b.own(p, "qs-text", (root) => root.querySelector("textarea").value), "Four Words in the dialog");
    await pressOn(p, b, "qs-text", "Save to Gallery");
    await until("it to be kept", async () => (await b.captures()).some((c) => c.type === "text"));
    await p.keyboard.press("Escape");
    await until("the window gone", () => p.evaluate(() => !document.querySelector("[data-qs-role=qs-text]")));
    // Escape is for the selection, not for the dialog.
    await b.run("covered", "region");
    await b.toolbar(p);
    await p.keyboard.press("Escape");
    await b.status(p, /Canceled/);
    assert.deepEqual(await p.evaluate(() => [ask.open, pressed.join()]), [true, ""]);
    // Once it is closed, the next message is on the page again.
    await sleep(1600);
    await p.evaluate(() => ask.close());
    await b.run("covered", "visible");
    await b.saved();
    await b.status(p, /Saved/);
    assert.ok(await p.evaluate(() => document.querySelector("[data-qs-role=qs-status]").parentNode === document.body));
  },

  "what a page opens later, or its own rules, do not cover the clipboard": async (b) => {
    await b.set({ clipShelf: true });
    const p = await b.open(PAGE);
    await until("the clipboard", () => p.evaluate(() => document.querySelector('[data-qs-role="qs-clips"]')?.matches(":popover-open")));
    await sleep(900);
    const onTop = () => p.evaluate(() => {
      const host = document.querySelector('[data-qs-role="qs-clips"]');
      const r = host.shadowRoot.querySelector(".clip-drop").getBoundingClientRect();
      const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2;
      return document.elementFromPoint(x, r.top + r.height / 2) === host;
    });
    assert.ok(await onTop(), "at first");
    const bar = (where) => p.evaluate((where) => {
      const d = document.createElement("div");
      d.popover = "manual";
      d.style.cssText = "position:fixed;inset:0;width:auto;height:auto;margin:0;border:0;background:#223";
      if (where === "shadow") document.body.appendChild(document.createElement("div")).attachShadow({ mode: "closed" }).append(d);
      else document.body.append(d);
      d.showPopover();
    }, where);
    await bar("page");
    await until("it over a bar of the page", onTop, 1500);
    await bar("shadow");
    await until("it over one inside a shadow", onTop, 3000);
    await p.evaluate(() => document.querySelector('[data-qs-role="qs-clips"]').hidePopover());
    await until("it back after the page shut it", onTop, 3000);
    await p.addStyleTag({ content: "body > div { position: relative !important; z-index: 1 !important; transform: translateX(-90px) !important }" });
    await sleep(1200);
    assert.ok(await onTop(), "the page's rules move it");
  },

  "the Studio opens over a dialog": async (b) => {
    const p = await b.open(PAGE);
    await p.evaluate(() => ask.showModal());
    await b.run("covered", "annotate");
    const at = await until("the Studio", () => p.evaluate(() => { const r = document.querySelector('#swiftselect-annotate-root [data-tool="rect"]')?.getBoundingClientRect(); return r?.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; }));
    await sleep(700);
    await p.mouse.click(...at);
    await until("the tool", () => p.evaluate(() => { const k = document.querySelector('#swiftselect-annotate-root [data-tool="rect"]'); return k.getAttribute("aria-pressed") === "true" || /active|on\b/.test(k.className); }));
    assert.ok(await p.evaluate(() => ask.open));
  },

  "in full screen the toolbar and the message are on top": async (b) => {
    const p = await b.open(PAGE);
    await p.click("#full");
    await until("full screen", () => p.evaluate(() => !!document.fullscreenElement));
    await sleep(300);
    await b.run("covered", "region");
    await b.toolbar(p);
    const top = (role) => p.evaluate((role) => {
      const host = document.querySelector(`[data-qs-role=${role}]`);
      const r = host.shadowRoot.querySelector("button").getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === host;
    }, role);
    await until("the toolbar on top", () => top("qs-guide"));
    await drag(p, [100, 300], [300, 400]);
    // Driven like this, the picture of a full screen has a scale of its own.
    const img = await b.look((await b.saved()).bytes, [[50, 30]]);
    assert.equal(img.width / img.height, 2);
    assert.ok(near(img.at[0], [20, 20, 120]));
    await b.status(p, /Saved/);
    await until("the message on top", () => top("qs-status"));
  },

  "an effect on the body moves nothing of ours": async (b) => {
    const p = await b.open(PAGE);
    await p.evaluate(() => ((document.body.style.filter = "saturate(1)"), scrollTo(0, 300)));
    await b.run("covered", "region");
    await b.toolbar(p);
    await p.mouse.move(90, 110);
    await p.mouse.down();
    await p.mouse.move(350, 250, { steps: 4 });
    await until("the selection under the pointer", () => b.own(p, "qs-ovl", (root) => { const r = root.querySelector(".qs-box")?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height].map(Math.round).join() === "90,110,260,140"; }));
    await p.mouse.up();
    const img = await b.look((await b.saved()).bytes, [[5, 5], [15, 15], [245, 125]]);
    assert.ok(!near(img.at[0], GREEN) && near(img.at[1], GREEN) && near(img.at[2], GREEN), JSON.stringify(img));
    const r = await until("the message", () => b.own(p, "qs-status", (root) => { const r = root.querySelector(".qs-status").getBoundingClientRect(); return r.height && r.bottom; }));
    assert.ok(r > 500 && r <= 700, `at the foot of the window: ${r}`);
  },
};
