// When things go wrong: a full disk, a page that did not load, an update.
import assert from "node:assert/strict";
import { drag, sleep, until } from "../kit.mjs";
import { PACKED } from "../../store-assets/lib.mjs";

const inWorker = async (b, fn) => (await (await b.browser.waitForTarget((t) => t.type() === "service_worker")).worker()).evaluate(fn);
/** The size of a PNG, read without the extension. */
const sizeOf = ({ bytes }) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
const issues = (b) => b.ctl.evaluate(async () => (await chrome.storage.local.get("issues")).issues || []);

export const trouble = {
  "a capture the Gallery cannot take becomes a file, and that is said": async (b) => {
    await b.set({ outputDestination: "none", saveToGallery: true });
    const p = await b.open("lab.example/lab.html");
    await inWorker(b, () => {
      self.realAdd = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = () => {
        throw new DOMException("The disk is full", "QuotaExceededError");
      };
    });
    try {
      await b.run("lab", "region");
      await b.toolbar(p);
      await drag(p, [100, 100], [300, 220]);
      const img = await b.look((await b.saved()).bytes);
      assert.deepEqual([img.width, img.height], [200, 120]);
      assert.match(await b.status(p, /Not kept/), /Downloads/);
      const [issue] = await issues(b);
      assert.match(`${issue.title} ${issue.detail}`, /not kept in the Gallery The disk is full/);
      // On the clipboard already: no file that nobody asked for.
      await b.set({ outputDestination: "clipboard" });
      await b.run("lab", "visible");
      assert.match(await b.status(p, /Not kept.*clipboard/), /You have it on your clipboard/);
      await sleep(400);
      await assert.rejects(b.saved(/./, 300));
    } finally {
      await inWorker(b, () => void (IDBObjectStore.prototype.add = self.realAdd));
      await b.ctl.evaluate(() => chrome.storage.local.remove("issues"));
    }
  },

  "a page that did not load says so on the icon": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await p.goto("http://localhost:59999/").catch(() => {});
    await b.ctl.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true });
      return chrome.runtime.sendMessage({ type: "run-capture", mode: "region", tabId: tab.id });
    });
    const popup = () => b.ctl.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true });
      return chrome.action.getPopup({ tabId: tab.id });
    });
    await until("its explanation", async () => /view=refused/.test(await popup()));
    assert.equal((await issues(b))?.length || 0, 0, "it is not an error");
    await b.ctl.evaluate(() => chrome.storage.local.remove("issues"));
    // The next page is an ordinary one again.
    await p.goto("http://lab.example/lab.html");
    await until("the icon as it was", async () => !/view=refused/.test(await popup()));
  },

  "a Gallery that cannot be read is not shown as an empty one": async (b) => {
    const p = await b.browser.newPage();
    await p.evaluateOnNewDocument(() => {
      if (!sessionStorage.once) IDBFactory.prototype.open = () => { throw new DOMException("no", "UnknownError"); };
      sessionStorage.once = 1;
    });
    await p.goto(`chrome-extension://${b.id}/gallery.html`);
    await until("what happened", () => p.$eval("#empty-title", (t) => t.textContent === "The Gallery did not open"));
    await p.evaluate(() => document.querySelector("#empty-cta").click());
    await until("the Gallery", () => p.$eval("#empty-title", (t) => /fill this space/.test(t.textContent)).catch(() => false));
    // And a press that fails is answered.
    await p.evaluate(() => {
      const key = document.body.appendChild(Object.assign(document.createElement("button"), { id: "bad", style: "position:fixed;z-index:9999;left:50%;top:50%" }));
      key.textContent = "Bad";
      // What a page script throws; one from here would be kept from the page.
      key.onclick = () => dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise: Promise.resolve(), reason: new DOMException("full", "QuotaExceededError") }));
    });
    await p.click("#bad");
    await until("an answer", () => p.evaluate(() => /That did not work.*disk is full/s.test(document.querySelector(".ss-toast")?.textContent || "")));
  },

  // Last: it takes the page the tests give their orders from with it.
  "after an update what was left on a page still works, or says what to do": async (b) => {
    await b.set({ outputDestination: "download", clipShelf: false });
    const p = await b.open("lab.example/lab.html");
    const wrong = [];
    p.on("pageerror", (err) => wrong.push(err.message));
    await b.run("lab", "region");
    await b.toolbar(p);
    await b.browser.installExtension(PACKED);
    await sleep(800);
    // The picture was taken already, so the area can still be had.
    await drag(p, [100, 100], [300, 220]);
    assert.deepEqual(sizeOf(await b.saved()), [200, 120]);
    assert.match(await b.status(p, /updated/), /Reload the page/);
    // The new version works beside it, with nothing left of the old one.
    const ctl = await b.page("popup.html?view=restricted");
    await ctl.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "*://lab.example/*" });
      await chrome.tabs.update(tab.id, { active: true });
      return chrome.runtime.sendMessage({ type: "run-capture", mode: "region", tabId: tab.id });
    });
    await until("its toolbar", () => p.evaluate(() => !!document.querySelector('[data-qs-role="qs-guide"]')));
    await sleep(700);
    await drag(p, [100, 100], [250, 220]);
    assert.deepEqual(sizeOf(await b.saved()), [150, 120]);
    assert.equal(await p.evaluate(() => document.querySelectorAll('[data-qs-role="qs-status"]').length), 1);
    assert.deepEqual(wrong, []);
  },
};
