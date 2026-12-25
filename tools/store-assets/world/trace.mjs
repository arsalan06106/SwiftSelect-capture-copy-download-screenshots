// Traces the scenes of the store pictures into out/plates/.
//   node world/trace.mjs [names] [passes] [width]
import fs from 'node:fs';
import path from 'node:path';
import { OUT, gpuChrome, gpuDone, serve } from '../lib.mjs';
import { SCENES } from './scenes.mjs';

export const PLATES = path.join(OUT, 'plates');
let stopping = false; // told to end: do not begin again
for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => { stopping = true; setTimeout(() => process.exit(1), 1500); });
export async function trace(names = Object.keys(SCENES), passes = 160, width = 0) {
  fs.mkdirSync(PLATES, { recursive: true });
  const srv = await serve();
  for (const name of names) for (let go = 1; ; go++) {
    const b = await gpuChrome(), p = await b.newPage();
    p.on('pageerror', (e) => console.log(e.message.slice(0, 900)));
    try {
      await p.goto(srv.url + 'world/tracer.html');
      await p.waitForFunction(() => document.title === 'ready', { timeout: 60000 });
      const s = SCENES[name], [w, h] = s.view || [1280, 800], W = width || w * 2, H = Math.round((W * h) / w);
      const said = await p.evaluate((...a) => window.trace(...a), s, W, H, passes);
      fs.writeFileSync(path.join(PLATES, name + '.png'), Buffer.from(await p.evaluate(() => png()), 'base64'));
      console.log(name, JSON.stringify(said)); break;
    } catch (e) { console.log(name, 'stopped:', e.message.split('\n')[0]); if (go > 2 || stopping) throw e; } finally { await b.close().catch(() => {}); gpuDone(); }
  }
  srv.close();
}
if (process.argv[1].endsWith('trace.mjs')) { await trace(process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : undefined, +process.argv[3] || undefined, +process.argv[4] || 0); process.exit(0); }
