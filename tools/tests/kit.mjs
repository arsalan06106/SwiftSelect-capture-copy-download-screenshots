// What the browser tests share: a Chrome with the packaged extension, and
// the few things a person does in it. The browser itself comes from
// tools/store-assets/lib.mjs; run `npm install` there once.
import fs from "node:fs";
import path from "node:path";
import { start as startChrome, sleep, EXT } from "../store-assets/lib.mjs";

export { sleep, EXT };

/** Wait until `test` gives something, or fail saying what never came. */
export async function until(what, test, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await test();
    if (got) return got;
    if (Date.now() > end) throw new Error(`${what} never came`);
    await sleep(40);
  }
}

/** Until nothing in there swings any more; it is measured after that. */
export async function settled(p, sel) {
  const moving = () =>
    p.evaluate((sel) => {
      const [host, inside] = sel.split(" >>> ");
      const all = [...document.querySelectorAll(host)].map((n) => (inside ? n.shadowRoot?.querySelector(inside) : n)).filter(Boolean);
      return all.some((n) => (inside && n.style.transform) || n.getAnimations({ subtree: true }).some((a) => a.playState === "running" && a.effect.getComputedTiming().iterations !== Infinity));
    }, sel);
  await sleep(120);
  await until("it to be still", async () => !(await moving()), 4000);
}

export async function drag(p, a, b, { release = true, steps = 6 } = {}) {
  await p.mouse.move(...a);
  await p.mouse.down();
  await p.mouse.move(...b, { steps });
  if (release) await p.mouse.up();
}

export async function start(options = {}) {
  const b = await startChrome({ w: 1000, h: 700, dpr: 1, ...options });
  const own = (p, role, fn, ...args) =>
    p.evaluate(
      (role, src, args) => {
        const root = document.querySelector(`[data-qs-role="${role}"]`)?.shadowRoot;
        return root ? new Function(`return (${src})`)()(root, ...args) : null;
      },
      role,
      fn.toString(),
      args,
    );
  for (const site of ["lab", "strict", "northbound", "tally"]) {
    await b.browser.defaultBrowserContext().overridePermissions(`http://${site}.example`, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]).catch(() => {}); // not on an http page
  }
  // What the extension throws, wherever it runs: on a page or on its own.
  const thrown = [];
  b.browser.on("targetcreated", async (target) => {
    const p = await target.page().catch(() => null);
    p?.on("pageerror", (err) => /chrome-extension:/.test(err?.stack || "") && thrown.push(String(err.stack).split("\n").slice(0, 4).join("\n")));
  });
  return {
    ...b,
    own,
    thrown,
    /** Settings, Gallery and last area as on the day of the install. */
    fresh: () =>
      b.ctl.evaluate(async () => {
        const { DEFAULTS } = await import("/src/settings.js");
        const { listCaptures, deleteCaptures, listCollections, deleteCollection } = await import("/src/storage.js");
        await chrome.storage.session.remove(Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith("pin:")));
        await chrome.storage.local.remove(["lastArea", "annotateStyle", "studioLooks", "lastBackup", "steps"]);
        for (const c of (await listCollections?.()) || []) await deleteCollection(c.id);
        await chrome.storage.local.set({ ...DEFAULTS, clipShelf: false, clipAll: false, uiColour: "calm", outputFormat: "png", outputDestination: "download" });
        await deleteCaptures((await listCaptures()).map((r) => r.id));
      }).then(() => {
        // A file the case before did not ask for is not this one's.
        for (const name of fs.readdirSync(b.downloads)) if (name !== "read") fs.rmSync(path.join(b.downloads, name), { recursive: true, force: true });
      }),
    closePages: async () => {
      for (const p of await b.browser.pages()) if (p !== b.ctl) await p.close().catch(() => {});
    },
    /** Colours at points of an image file: { width, height, at: [[r,g,b]…] }. */
    look: (bytes, points = []) =>
      b.ctl.evaluate(
        async (data, points) => {
          const blob = await (await fetch(`data:application/octet-stream;base64,${data}`)).blob();
          const bitmap = await createImageBitmap(blob);
          const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true });
          ctx.drawImage(bitmap, 0, 0);
          return { width: bitmap.width, height: bitmap.height, at: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3)) };
        },
        Buffer.from(bytes).toString("base64"),
        points,
      ),
    /** The next file saved: { name, bytes }. */
    saved: (match = /./, ms = 15000, size = -1) =>
      until(`the saved file ${match}`, () => {
        const name = fs.readdirSync(b.downloads).find((n) => n !== "read" && !n.endsWith(".crdownload") && !n.startsWith(".") && match.test(n));
        if (!name) return null;
        // Chrome makes the file first and fills it after: wait for all of it.
        let bytes;
        try {
          bytes = fs.readFileSync(path.join(b.downloads, name));
        } catch {
          return null; // still changing its name
        }
        if (!bytes.length || size !== bytes.length) return (size = bytes.length), null;
        // Driven like this, Chrome writes over a file of the same name instead
        // of adding "(1)": two saves in one second would look like one.
        const read = path.join(b.downloads, "read");
        fs.mkdirSync(read, { recursive: true });
        fs.renameSync(path.join(b.downloads, name), path.join(read, name));
        return { name, bytes };
      }, ms),
    /** What the status message says, once it matches. */
    status: (p, match = /./, ms = 12000) =>
      until(`the message ${match}`, async () => {
        const text = await own(p, "qs-status", (root) => (root.host.style.display === "none" ? "" : root.querySelector(".qs-status-text")?.textContent || ""));
        return text && match.test(text) ? text : null;
      }, ms),
    /** The newest captures, in the panel of the toolbar. */
    async peek(p) {
      await own(p, "qs-guide", (root) => root.querySelector('[data-action="expand"]').click());
      await until("the panel", () => own(p, "qs-guide", (root) => !!root.querySelector('[data-tab="gallery"]')));
      await own(p, "qs-guide", (root) => root.querySelector('[data-tab="gallery"]').click());
    },
    toolbar: (p) => until("the toolbar", () => own(p, "qs-guide", (root) => !!root.querySelector(".qs-guide-btn"))),
    /** The picture on the clipboard, as PNG bytes. */
    clipboard: async (p) => {
      const b64 = await p.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        const bytes = new Uint8Array(await (await item.getType("image/png")).arrayBuffer());
        let out = "";
        for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(out);
      });
      return Buffer.from(b64, "base64");
    },
    clipboardText: async (p) => {
      const read = () => p.evaluate(() => navigator.clipboard.readText());
      // Only a page in front may read it.
      return read().catch(() => p.bringToFront().then(read));
    },
    file: (name) => path.join(b.downloads, "read", name),
    /** All the text of a saved PDF, as Chrome's own viewer copies it. */
    readPdf: async (name) => {
      const p = await b.browser.newPage();
      await p.goto(`file://${path.join(b.downloads, "read", name)}`);
      const at = await b.browser.newPage(); // the clipboard is read elsewhere
      await at.goto("http://lab.example/lab.html");
      await at.bringToFront();
      const before = await at.evaluate(() => navigator.clipboard.readText());
      return until("the text of the PDF", async () => {
        await p.bringToFront();
        await p.mouse.click(500, 400);
        await p.keyboard.down("Control");
        await p.keyboard.press("a");
        await p.keyboard.press("c");
        await p.keyboard.up("Control");
        await sleep(200);
        await at.bringToFront();
        const text = await at.evaluate(() => navigator.clipboard.readText());
        return text !== before && text;
      }, 12000);
    },
    /** Everything the Gallery holds, without the pictures. */
    captures: () =>
      b.ctl.evaluate(async () => {
        const { listCaptures } = await import("/src/storage.js");
        return (await listCaptures()).map(({ blob, thumb, ...r }) => ({ ...r, bytes: blob.size, thumb: !!thumb }));
      }),
  };
}

export const near = (a, b, by = 6) => a.every((v, i) => Math.abs(v - b[i]) <= by);
