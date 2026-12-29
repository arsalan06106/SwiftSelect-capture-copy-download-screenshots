// The finished sound, packed as AAC for the film:  node sound/pack.mjs
// Packing makes peaks a little higher than they were, by an amount nobody can know before.
// So the ceiling is lowered step by step, and each try is measured, until the packed sound stays under -1 dB.
import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('../out/sound/', import.meta.url)), file = DIR + 'master.m4a', ff = (a) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...a], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status) { console.error(r.stderr.slice(-800)); process.exit(1); } return r.stderr; };
for (const c of [0.84, 0.81, 0.78, 0.75, 0.72, 0.69]) {
  ff(['-y', '-i', DIR + 'master.wav', '-af', `aresample=192000,alimiter=limit=${c}:attack=4:release=80:level=0:latency=1,aresample=48000`, '-c:a', 'aac', '-b:a', '320k', '-aac_pns', '0', '-aac_tns', '0', '-aac_is', '0', '-cutoff', '20000', file]);
  const s = ff(['-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-']), I = +s.match(/ I:\s+(-?[\d.]+)/)[1], P = +s.match(/Peak:\s+(-?[\d.]+)/)[1];
  console.log(`packed under ${(20 * Math.log10(c)).toFixed(1)} dB: ${I} LUFS, true peak ${P} dB`); if (P <= -1.1) process.exit(0);
}
console.error('the packed sound stays too high'); process.exit(1);
