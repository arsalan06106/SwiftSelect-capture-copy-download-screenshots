// The extension, used the way a person uses it, in a headless Chrome of its
// own. Needs `npm run package` first. All of it, or by name:
//
//   npm run test:browser
//   node tools/tests/browser.mjs area studio
//
// Groups run side by side, each in its own Chrome with an empty Gallery.
import { start } from "./kit.mjs";
import { groups } from "./cases/index.mjs";

const wanted = process.argv.slice(2);
const began = Date.now();
let failed = 0;
let passed = 0;

async function runGroup({ name, cases, options }) {
  const list = Object.entries(cases).filter(([n]) => !wanted.length || wanted.some((w) => n.includes(w) || name === w));
  if (!list.length) return;
  const b = await start(typeof options === "function" ? options() : options);
  try {
    for (const [title, work] of list) {
      const at = Date.now();
      // Every case starts from the same settings, whatever ran before it.
      await b.fresh();
      b.thrown.length = 0;
      try {
        await work(b);
        if (b.thrown.length) throw new Error(`the extension threw: ${b.thrown.join("\n")}`);
        passed++;
        console.log(`ok    ${name}: ${title} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
      } catch (err) {
        failed++;
        console.log(`FAIL  ${name}: ${title}\n      ${String(err.stack || err).split("\n").slice(0, 14).join("\n      ")}`);
      }
      await b.closePages();
    }
  } finally {
    await b.close();
  }
}

const queue = [...groups];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let g; (g = queue.shift()); ) {
      await runGroup(g).catch((err) => {
        failed++;
        console.log(`FAIL  ${g.name}: Chrome did not start\n      ${err.message}`);
      });
    }
  }),
);
console.log(`\n${passed} passed, ${failed} failed, ${((Date.now() - began) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
