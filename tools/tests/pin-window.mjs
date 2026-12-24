// "Keep above all windows", in a Chrome you can see: headless Chrome crashes
// on it, so this is not part of browser.mjs. The page is on localhost, since
// Chrome hangs on such a window from the made-up addresses of the kit.
//   node tools/tests/pin-window.mjs
import assert from "node:assert/strict";

process.env.SHOW = "1";
const { serve } = await import("../store-assets/lib.mjs");
const { start, sleep, until } = await import("./kit.mjs");
const { pinArea, press } = await import("./cases/pin.mjs");

const site = await serve();
const b = await start();
try {
  const p = await b.browser.newPage();
  await p.goto(`${site.url}lab.html`);
  await p.bringToFront();
  await pinArea(b, p, { l: 100, t: 440, r: 400, b: 640 });
  await press(b, p, "Keep above all windows");
  const win = await until("the window", () => p.evaluate(() => {
    const w = window.documentPictureInPicture.window;
    const c = w?.document.querySelector("canvas");
    return c && { width: w.innerWidth, picture: [c.width, c.height], pixel: [...c.getContext("2d").getImageData(100, 70, 1, 1).data].slice(0, 3) };
  }));
  await sleep(600);
  assert.deepEqual(win.picture, [300, 200]);
  assert.deepEqual(await p.evaluate(() => document.querySelectorAll('[data-qs-role="qs-pin"]').length), 0, "it left the page");
  console.log("ok   ", win);
} finally {
  await b.close();
  site.close();
}
