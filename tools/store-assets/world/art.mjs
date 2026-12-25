// The landscapes on the made-up pages: site/art/*.jpg. node world/art.mjs [names]
import fs from 'node:fs';
import path from 'node:path';
import { HERE, serve, gpuChrome } from '../lib.mjs';

const ART = {
  viaduct: { seed: 3, s0: '#2f5f9e', s1: '#f0a7a0', s2: '#ffd9b0', sunC: '#ffb37a', far_: '#8a86b8', near_: '#12313f', wat: '#2d6a7c', water: 0.17, train: 0.27, trees: 1, sun: [1.22, 0.66], haze: 0.9 },
  train: { seed: 3, s0: '#2f5f9e', s1: '#f0a7a0', s2: '#ffd9b0', sunC: '#ffb37a', far_: '#8a86b8', near_: '#12313f', wat: '#2d6a7c', water: 0.17, train: 0.27, trees: 1, sun: [1.06, 0.55], sunR: 0.05, haze: 0.9, view: [0.8, 0.385, 1.62] },
  dawn: { seed: 11, s0: '#6a5aa8', s1: '#ff8f86', s2: '#ffe0b3', sunC: '#ffc08a', far_: '#c77f9c', near_: '#3b1d44', wat: '#7a3f6a', water: 0.3, trees: 0.6, sun: [0.55, 0.52], haze: 0.9 },
  aurora: { seed: 21, s0: '#07122f', s1: '#0c2a55', s2: '#1f6f86', sunC: '#1c4a6a', far_: '#1f5a78', near_: '#04121f', wat: '#063246', water: 0.28, stars: 1, trees: 1, sun: [0.3, 0.2], sunR: 0, haze: 0.55 },
  lagoon: { seed: 32, s0: '#2a8fd6', s1: '#8fdcf0', s2: '#e6fbf4', sunC: '#fff3cf', far_: '#7cc3cf', near_: '#0b4f55', wat: '#0fa3a6', water: 0.34, trees: 0.8, sun: [1.2, 0.8], haze: 0.85 },
  dunes: { seed: 44, s0: '#e85f5c', s1: '#ff9e6b', s2: '#ffe3a8', sunC: '#ffd58a', far_: '#f09a6c', near_: '#7c2333', wat: '#7c2333', water: 0, trees: 0, sun: [0.95, 0.58], sunR: 0.085, haze: 0.7, peaks: 0.12 },
  pines: { seed: 57, s0: '#3c7a86', s1: '#a9d6c0', s2: '#f3f2d2', sunC: '#fff0b8', far_: '#7fb3a4', near_: '#0d3b34', wat: '#0d3b34', water: 0, trees: 1.7, sun: [0.42, 0.7], sunR: 0.035, haze: 0.95 },
  violet: { seed: 63, s0: '#3a2c86', s1: '#a56be0', s2: '#ffc3d8', sunC: '#ffa3c4', far_: '#8d74d6', near_: '#1d1450', wat: '#4a3aa6', water: 0.26, trees: 0.7, sun: [1.05, 0.6], sunR: 0.07, haze: 0.9 },
};
const b = await gpuChrome();
const srv = await serve();
const p = await b.newPage();
p.on('pageerror', (e) => console.log(e.message));
await p.goto(srv.url + 'world/art.html');
await p.waitForFunction(() => document.title === 'ready');
fs.mkdirSync(path.join(HERE, 'site/art'), { recursive: true });
for (const [name, a] of Object.entries(ART)) if (!process.argv[2] || process.argv[2].split(',').includes(name)) fs.writeFileSync(path.join(HERE, 'site/art', name + '.jpg'), Buffer.from(await p.evaluate((a) => paint(a), a), 'base64'));
await b.close(); srv.close();
