// The picture for YouTube: a page with an area being marked on it by the
// packaged extension itself, photographed, and over it the extension's real
// message, live, so its glass bends what lies behind.
//   node stage/cover.mjs [file.png]      drawn at twice the size, 1280 x 720 at the end
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOUSE, sleep } from '../../store-assets/lib.mjs';
import { drag, start } from '../../tests/kit.mjs';
import { bead } from '../../../src/icons/index.js';

const FILM = fileURLToPath(new URL('../', import.meta.url)), W = 1280, H = 720;
const ART = 'data:image/jpeg;base64,' + fs.readFileSync(FILM + 'out/art/still.jpg', 'base64');
const LIGHT = 'saturate(1.12) contrast(1.02) brightness(1.09)';
/** The page in its own pixels; `k` makes it larger in the picture, its selection too. */
const PAGE = { w: 480, h: 392, k: 1.62 }, TOP = 52, SIDE = 14;
/** The picture on it: how wide it is drawn, and how much of its left is outside. */
const PIC = { wide: 504, off: 38, h: 314 };
const AREA = { l: 34, t: 62, w: 320, h: 200 };
/** Pixels of the screen for one of the page: one capture and the other come out the same. */
const SHARP = 5, DPR = 2;
const draw = (x, y, k = 1) => `${-(PIC.off + x) * k}px ${-y * k}px/${PIC.wide * k}px auto no-repeat`;
const ready = async (src) => { const i = new Image(); i.src = src; await i.decode(); await document.fonts.ready; };
const lay = (p, html) => p.evaluate((html) => { document.body.style.cssText = 'margin:0;background:#fffdfa'; document.body.innerHTML = html; }, html);

async function chrome(w, h, dpr) {
  const b = await start({ w, h, dpr, args: [`--force-device-scale-factor=${dpr}`, MOUSE] });
  await b.fresh(); await b.set({ userTheme: 'light', uiColour: 'dynamic', saveToGallery: false, outputDestination: 'clipboard', ssLook: { name: 'ocean', at: Date.now() } });
  return { b, p: await b.open('northbound.example/stage.html') };
}

/** The page while the area is drawn on it, exactly as SwiftSelect shows it. */
async function marked() {
  const { b, p } = await chrome(PAGE.w, PAGE.h, SHARP);
  try {
    await lay(p, `<style>*{box-sizing:border-box}</style>
      <nav style="height:${TOP}px;padding-left:150px;display:flex;align-items:center;font:760 19px Inter;letter-spacing:-.045em;color:#231a15">Atelier Form</nav>
      <div style="margin:0 ${SIDE}px;height:${PIC.h}px;border-radius:12px;overflow:hidden"><div style="height:100%;background:url(${ART}) ${draw(0, 0)};filter:${LIGHT}"></div></div>`);
    await p.evaluate(ready, ART); await sleep(300);
    await b.run('stage', 'region'); await b.toolbar(p); await sleep(700);
    await drag(p, [AREA.l, AREA.t], [AREA.l + AREA.w, AREA.t + AREA.h], { release: false, steps: 12 }); await sleep(700);
    return 'data:image/png;base64,' + (await p.screenshot({ encoding: 'base64', captureBeyondViewport: false }));
  } finally { await b.close(); }
}

const LIES = `position: absolute; left: 640px; top: 42px; width: ${PAGE.w * PAGE.k}px; height: ${PAGE.h * PAGE.k}px; transform-origin: 0 50%; transform: rotateY(-13deg) rotateX(4deg) rotateZ(1.6deg); border-radius: 28px`;
const scene = (page) => `<link rel="stylesheet" href="/design/tokens.css"><link rel="stylesheet" href="/design/glass.css"><link rel="stylesheet" href="/design/icons.css"><style>
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden }
  .bg { position: absolute; inset: 0; background: linear-gradient(112deg, #3410d8 0%, #4a2bf0 34%, #2f6bff 74%, #16a6ff 100%) }
  .world { position: absolute; inset: 0; perspective: 2100px; perspective-origin: 40% 40% }
  .page { ${LIES}; background: url(${page}) 0 0/100% 100%; will-change: transform }
  .under { ${LIES}; box-shadow: 0 2px 5px #0b055055, -14px 26px 44px #0b05503d, -36px 64px 110px #0b055059 }
  .words { position: absolute; left: 60px; color: #fff; font-family: Inter; white-space: nowrap }
  .name { top: 38px; display: flex; align-items: center; font: 760 43px/1 Inter; letter-spacing: -.05em }
  .name img { height: 84px; margin: 0 9px 0 -13px }
  .do { top: 164px; display: grid; gap: 24px; font: 800 112px/1 Inter; letter-spacing: -.06em; --bead: 104px }
  .do span { display: flex; align-items: center; gap: 24px }
  .do b { font-weight: 800; translate: 0 -5px }
</style><div class="bg"></div><div class="world"><div class="under"></div><div class="page"></div></div>
<div class="words name"><img src="/design/logo/swiftselect-1024.png">SwiftSelect</div>
<div class="words do">${[['region', 'Capture'], ['words', 'Copy'], ['record', 'Record']].map(([i, t]) => `<span>${bead(i)}<b>${t}</b></span>`).join('')}</div>`;

const page = await marked();
const { b, p } = await chrome(W, H, DPR);
try {
  // First the same piece lies there alone, and is really captured.
  const k = SHARP / DPR, [w, h] = [AREA.w * k, AREA.h * k];
  await lay(p, `<div class="act" style="position:absolute;left:100px;top:100px;width:${w}px;height:${h}px;background:url(${ART}) ${draw(AREA.l - SIDE, AREA.t - TOP, k)};filter:${LIGHT}"></div>`);
  await p.evaluate(ready, ART); await p.screenshot({ captureBeyondViewport: false }); await sleep(500);
  await b.run('stage', 'region'); await b.toolbar(p); await sleep(500); await drag(p, [100, 100], [100 + w, 100 + h], { steps: 10 }); await b.status(p, /Copied/);
  const rest = async () => { const [x, y] = await p.evaluate(() => { const r = document.querySelector('[data-qs-role="qs-status"]').shadowRoot.querySelector('.qs-status-text').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 4]; }); await p.mouse.move(x, y); };
  await rest(); const size = await b.own(p, 'qs-status', (r) => (r.textContent.match(/[\d,]+ × [\d,]+/) || [''])[0]);
  await p.evaluate(async (html) => { document.querySelector('.act').remove(); document.body.insertAdjacentHTML('afterbegin', html); await Promise.all([...document.images].map((i) => i.decode())); await document.fonts.ready; }, scene(page)); await sleep(900);
  // The message, as it is, larger and at its place. The corner below it stays free: YouTube writes the length there.
  await p.evaluate(() => { const host = document.querySelector('[data-qs-role="qs-status"]'), box = () => { const all = [...host.shadowRoot.children].filter((e) => e.offsetWidth && !/STYLE|LINK/.test(e.tagName)).map((e) => e.getBoundingClientRect()); return { r: Math.max(...all.map((r) => r.right)), b: Math.max(...all.map((r) => r.bottom)) }; }; host.style.setProperty('scale', 1.18, 'important'); const a = box(); host.style.setProperty('translate', `${innerWidth - 44 - a.r}px ${innerHeight - 58 - a.b}px`, 'important'); });
  await rest(); await sleep(400); await p.screenshot({ captureBeyondViewport: false }); await p.evaluate(() => { document.querySelector('.name').style.opacity = 0.9999; }); await sleep(600); // a glass that has just come is frosted from the second painting on
  const to = path.resolve(process.argv[2] || FILM + 'out/cover.png'); fs.writeFileSync(to, await p.screenshot({ captureBeyondViewport: false })); console.log(path.basename(to), size);
} finally { await b.close(); }
