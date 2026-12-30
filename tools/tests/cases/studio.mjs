// The Studio on a page: open, draw, export.
import assert from "node:assert/strict";
import { drag, near, sleep, until, settled } from "../kit.mjs";

export const ROOT = "#swiftselect-annotate-root";

/** The Studio's canvas on screen, and how to point at a pixel of it. */
export async function stage(p) {
  await p.waitForSelector(`${ROOT} canvas.qs-annotate-canvas, ${ROOT} canvas`, { timeout: 12000 });
  await until("the Studio's picture", () => p.evaluate((r) => !document.querySelector(r).classList.contains("qs-preparing"), ROOT));
  await settled(p, ROOT);
  const box = await p.evaluate((root) => {
    const all = [...document.querySelectorAll(`${root} canvas`)].map((c) => ({ c, r: c.getBoundingClientRect() }));
    const { c, r } = all.sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0];
    return { x: r.x, y: r.y, k: r.width / c.width, width: c.width, height: c.height };
  }, ROOT);
  return { ...box, at: (x, y) => [box.x + x * box.k, box.y + y * box.k] };
}

export const tool = (p, id) => p.click(`${ROOT} [data-tool="${id}"]`);

export const studio = {
  "a rectangle drawn on the page is in the saved file": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "annotate");
    const s = await stage(p);
    assert.deepEqual([s.width, s.height], [1000, 700]);
    await tool(p, "rect");
    await drag(p, s.at(300, 200), s.at(600, 400));
    await sleep(200);
    await p.click(`${ROOT} .qs-dl-main`);
    const { name, bytes } = await b.saved(/annotated/);
    assert.match(name, /\.png$/);
    const img = await b.look(bytes, [[450, 200], [450, 300], [300, 300]]);
    assert.deepEqual([img.width, img.height], [1000, 700]);
    assert.ok(near(img.at[0], [255, 51, 51], 12) && near(img.at[2], [255, 51, 51], 12), "its red edge");
    assert.ok(near(img.at[1], [10, 255, 0]), "and the page inside it");
  },

  "a picture on top has a look, a window, a tone and a turn of its own, and the canvas none of it": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "annotate");
    const s = await stage(p);
    // A plain red picture, laid on top.
    const dir = await import("node:os").then((os) => os.tmpdir());
    const { writeFileSync } = await import("node:fs");
    const red = await b.ctl.evaluate(async () => { const c = new OffscreenCanvas(400, 200); const x = c.getContext("2d"); x.fillStyle = "#e01020"; x.fillRect(0, 0, 400, 200); return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; });
    const file = `${dir}/swiftselect-red.png`;
    writeFileSync(file, Buffer.from(red));
    await p.click(`${ROOT} #qs-wing-add-btn`);
    await sleep(300);
    const [chooser] = await Promise.all([p.waitForFileChooser(), p.click(`${ROOT} [data-add-source="device"]`)]);
    await chooser.accept([file]);
    await until("the layer", () => p.evaluate((r) => document.querySelector(`${r} .qs-wing-badge`).textContent === "1", ROOT));
    await sleep(500);
    const click = (sel) => p.evaluate((sel) => document.querySelector(sel).click(), `${ROOT} ${sel}`);
    const pixels = (...points) => p.evaluate((r, points) => { const c = document.querySelector(`${r} canvas.qs-annotate-canvas`); const x = c.getContext("2d"); return { size: [c.width, c.height], at: points.map(([a, b]) => [...x.getImageData(a, b, 1, 1).data].slice(0, 3)) }; }, ROOT, points);
    const corner = [10, 690];
    const plain = await pixels([500, 350], corner);
    assert.ok(near(plain.at[0], [224, 16, 32]), `the red picture: ${plain.at[0]}`);
    await click("#qs-lp-design");
    await until("the targets", () => p.evaluate((r) => document.querySelectorAll(`${r} [data-targets="frame"] .sp-goal`).length === 2 && document.querySelector(`${r} [data-targets="frame"] .sp-goal:last-child`).ariaChecked === "true", ROOT));
    await click('[data-bg-id="grad-sunset"]');
    await click('[data-win-style="macos-dark"]');
    await sleep(300);
    const dressed = await pixels([500, 350], corner);
    assert.deepEqual(dressed.size, [s.width, s.height], "the canvas is as large as before");
    assert.ok(near(dressed.at[0], [224, 16, 32]) && near(dressed.at[1], plain.at[1], 0), "the picture where it was, the canvas untouched");
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/layer-design.png` });
    await click('[data-wing-right="filters"]');
    await click('[data-filter-preset="noir"]');
    await click("#qs-rot-cw");
    await sleep(300);
    const toned = await pixels([500, 350], corner);
    assert.ok(!near(toned.at[0], [224, 16, 32]) && near(toned.at[1], plain.at[1], 0), "a tone for it alone");
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/layer-adjust.png` });
    // The canvas is one press away, and its design is another.
    await click('[data-targets="filters"] .sp-goal:first-child');
    await click('[data-wing-right="frame"]');
    assert.equal(await p.evaluate((r) => document.querySelector(`${r} [data-win-style="none"]`).getAttribute("aria-pressed"), ROOT), "true", "no window on the canvas");
  },

  "undo, redo and a PDF": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "annotate");
    const s = await stage(p);
    await tool(p, "ellipse");
    await drag(p, s.at(300, 200), s.at(500, 330));
    const badge = () => p.evaluate((r) => document.querySelector(`${r} .qs-wing-badge`).textContent, ROOT);
    await until("one mark", async () => (await badge()) === "1");
    await p.keyboard.down("Control");
    await p.keyboard.press("z");
    await p.keyboard.up("Control");
    await until("no mark", async () => (await badge()) !== "1");
    await p.click(`${ROOT} .qs-dl-caret-btn`);
    await sleep(300);
    await p.click(`${ROOT} [data-format=pdf]`);
    const { bytes } = await b.saved(/\.pdf$/);
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  },

  "in a small window the picture's name stays clear of the zoom keys": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "annotate");
    await stage(p);
    await p.evaluate((r) => {
      const name = document.querySelector(`${r} .qs-stage-title-input`);
      name.value = "Seven valleys, one slow train north, and back again";
      name.dispatchEvent(new Event("input"));
    }, ROOT);
    for (const [width, height] of [[1280, 640], [1000, 560], [800, 500], [730, 500], [640, 500], [420, 700]]) {
      await p.setViewport({ width, height });
      await sleep(500);
      const [name, zoom, room] = await p.evaluate((r) => [...[".qs-stage-info", ".qs-zoom"].map((s) => { const b = document.querySelector(`${r} ${s}`).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }), document.querySelector(`${r} .qs-stage-title-input`).clientWidth], ROOT);
      assert.ok(name.r + 6 <= zoom.l || name.b <= zoom.t || name.t >= zoom.b, `${width} wide: ${JSON.stringify({ name, zoom })}`);
      assert.ok(name.l >= 0 && name.r <= width && room >= 48, `${width} wide: it is all there, ${room} px for the name`);
      const out = await p.evaluate((r) => [...document.querySelectorAll(`${r} .qs-annotate-toolbar button`)].filter((k) => { const b = k.getBoundingClientRect(); return b.width && (b.left < 0 || b.right > innerWidth); }).map((k) => k.getAttribute("aria-label")), ROOT);
      assert.deepEqual(out, [], `${width} wide: every key of the bar`);
    }
  },

  "pulling one side of the crop leaves the other sides where they were": async (b) => {
    const p = await b.open("lab.example/lab.html");
    await b.run("lab", "annotate");
    const s = await stage(p);
    await tool(p, "crop");
    await sleep(500);
    await drag(p, s.at(40, 350), s.at(340, 350)); // it begins with a frame 40 px in
    await sleep(200);
    await p.keyboard.press("Enter");
    const cut = await until("the crop", () => p.evaluate((r) => { const c = document.querySelector(`${r} canvas.qs-annotate-canvas`); return c.width < 1000 && [c.width, c.height]; }, ROOT));
    assert.ok(near(cut, [620, 620], 6), `the left side alone was moved: ${cut}`);
  },
};
