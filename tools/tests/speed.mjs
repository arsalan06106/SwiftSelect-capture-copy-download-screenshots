// How long a person waits, in milliseconds (the middle of five tries):
//
//   node tools/tests/speed.mjs          measure, next to the last saved numbers
//   node tools/tests/speed.mjs save     keep these numbers to compare with
import fs from "node:fs";
import { drag, sleep, start, until } from "./kit.mjs";

const FILE = new URL("./speed.json", import.meta.url);
const PAGE = "northbound.example/journal.html";
const middle = (list) => Math.round(list.sort((a, b) => a - b)[Math.floor(list.length / 2)]);

/** In the page: note the moment `test` first holds, frame by frame. */
const watch = (p, name, test) =>
  p.evaluate(
    (name, test) => {
      const check = new Function(`return (${test})()`);
      const step = () => (check() ? (window[name] = performance.timeOrigin + performance.now()) : requestAnimationFrame(step));
      window[name] = 0;
      step();
    },
    name,
    test.toString(),
  );
const when = (p, name) => until(name, () => p.evaluate((n) => window[n], name));
const now = (b) => b.ctl.evaluate(() => performance.timeOrigin + performance.now());

const toolbarShown = () => !!document.querySelector("#qs-guide-host")?.shadowRoot.querySelector(".qs-guide-btn");
const copied = () => /Copied/.test(document.querySelector("[data-qs-role=qs-status]")?.shadowRoot.textContent || "");
const studioShown = () => {
  const root = document.querySelector("#swiftselect-annotate-root");
  return !!root && !root.classList.contains("qs-preparing") && !!root.querySelector("canvas");
};

const b = await start({ w: 1280, h: 800, dpr: 2 });
await b.fresh();
await b.set({ outputDestination: "clipboard", outputFormat: "jpg" });
const times = { "toolbar, first time on a page": [], "toolbar, after that": [], "release to Copied": [], "Studio open": [] };
for (let i = 0; i < 5; i++) {
  const p = await b.open(PAGE);
  // Before SwiftSelect listens: it keeps the release from the page.
  await p.evaluate(() => addEventListener("pointerup", () => (window.__released = performance.timeOrigin + performance.now()), true));
  for (const name of ["toolbar, first time on a page", "toolbar, after that"]) {
    await watch(p, "__shown", toolbarShown);
    const from = await now(b);
    await b.run("journal", "region");
    times[name].push((await when(p, "__shown")) - from);
    if (name.endsWith("page")) await p.keyboard.press("Escape");
    await sleep(700);
  }
  await watch(p, "__copied", copied);
  await drag(p, [100, 100], [800, 600]);
  const end = await when(p, "__copied");
  times["release to Copied"].push(end - (await p.evaluate(() => window.__released)));
  await sleep(600);
  await watch(p, "__studio", studioShown);
  const from = await now(b);
  await b.run("journal", "annotate");
  times["Studio open"].push((await when(p, "__studio")) - from);
  await p.close();
}
await b.close();
const result = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, middle(v)]));
const before = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};
for (const [k, v] of Object.entries(result)) console.log(`${k.padEnd(32)} ${String(v).padStart(5)} ms${before[k] ? `   was ${before[k]}` : ""}`);
if (process.argv[2] === "save") fs.writeFileSync(FILE, `${JSON.stringify(result, null, 2)}\n`);
