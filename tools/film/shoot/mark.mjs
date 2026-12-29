// The real mark with its own motion, and the real icons of the features, cut out of
// the extension's own drawings:  node shoot/mark.mjs   → out/mark/toss00.png …, out/mark/i-*.png
import fs from 'node:fs'; import { puppeteer, CHROME, OUT, ROOT } from './rig.mjs';
import { logo } from '../../../src/icons/logo.js'; import { bead } from '../../../src/icons/index.js';
const css = ['tokens', 'theme', 'glass', 'icons'].map((f) => fs.readFileSync(`${ROOT}/design/${f}.css`, 'utf8')).join('\n'), dir = OUT + '/mark/'; fs.mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--disable-gpu', '--hide-scrollbars', '--force-color-profile=srgb'], defaultViewport: { width: 900, height: 900 } }), p = await b.newPage();
await p.setContent(`<style>${css}</style><style>html,body{margin:0;background:transparent!important}#m{position:absolute;left:150px;top:170px;width:600px;height:600px;display:block}#i{position:absolute;left:0;top:0;width:256px;height:256px;display:none}#i .ssi-bead{width:256px!important;height:256px!important;box-shadow:none!important;margin:0}</style><b id="m">${logo()}</b><div id="i"></div>`);
await p.evaluate(() => { document.querySelector('#m').classList.add('is-playing'); for (const a of document.getAnimations()) a.pause(); });
const n = await p.evaluate(() => document.getAnimations().length); if (!n) throw new Error('the mark does not move');
for (let f = 0; f <= 66; f++) { await p.evaluate((t) => { for (const a of document.getAnimations()) a.currentTime = t; }, Math.min(1099, (f * 1000) / 60)); await p.screenshot({ path: `${dir}toss${String(f).padStart(2, '0')}.png`, omitBackground: true }); }
await p.evaluate(() => { document.querySelector('#m').style.display = 'none'; document.querySelector('#i').style.display = 'block'; });
for (const name of 'region template magnifier adjust several full panel across text grid edit pin clipboard shield annotate rect arrow highlighter counter measure crop palette layers record sound cut film gallery search compare convert moon keyboard code puzzle'.split(' ')) { await p.evaluate((h) => { document.querySelector('#i').innerHTML = h; }, bead(name)); await p.screenshot({ path: `${dir}i-${name}.png`, omitBackground: true, clip: { x: 0, y: 0, width: 256, height: 256 } }); }
await b.close(); console.log('mark', n, 'motions, 67 pictures');
