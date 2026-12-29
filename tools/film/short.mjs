// The short film for X, where a free account may post 140 seconds:  node short.mjs
// Whole stretches of the film, joined on the bars of the music, so the beat goes on.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url)), SRC = HERE + 'out/film-1080.mp4', TO = HERE + '../../Chrome Web Store assets/v4/video/SwiftSelect-4.0-short-for-X.mp4';
/** From bar, to bar, and how many pictures the new scene needs until it stands. */
const CUT = [[0, 15, 0], [28, 34, 9], [54, 60, 9], [64, 69, 9], [79, 82, 0], [82, 90, 9], [94, 100, 9], [115, 117, 9], [120, 124.5, 0], [159.5, 164, 0], [165, 21782 / 128, 0]];
const BAR = 128, FPS = 60, EARLY = 14, MIX = 10, SOFT = 0.04, s = (f) => (f / FPS).toFixed(5);
const args = [], v = [], a = []; let at = 0, V = 'v0', A = 'a0';
CUT.forEach(([from, to, wait], i) => {
  const f = from * BAR, n = Math.round((to - from) * BAR), last = i === CUT.length - 1, first = !i, w = first ? 0 : wait, end = last ? n : n - EARLY + MIX, soft = first ? 0 : SOFT;
  args.push('-ss', s(Math.max(0, f + w - 0.3)), '-t', s(end - w), '-i', SRC, '-ss', (f / FPS - soft).toFixed(5), '-t', (n / FPS + soft).toFixed(5), '-i', HERE + 'out/sound/master.wav');
  v.push(`[${2 * i}:v]setpts=PTS-STARTPTS,fps=60,format=yuv420p${first ? '' : `,tpad=start_mode=clone:start=${EARLY + w}`},settb=1/60[v${i}]`);
  a.push(`[${2 * i + 1}:a]asetpts=PTS-STARTPTS[a${i}]`);
  if (!first) { v.push(`[${V}][v${i}]xfade=transition=fade:duration=${s(MIX)}:offset=${s(at - EARLY)}[x${i}]`); a.push(`[${A}][a${i}]acrossfade=d=${SOFT}:c1=qsin:c2=qsin[y${i}]`); V = 'x' + i; A = 'y' + i; }
  at += n;
});
console.log(at, 'pictures,', (at / FPS).toFixed(2), 's');
if (at / FPS >= 140) throw new Error('too long for X');
execFileSync('ffmpeg', ['-y', '-v', 'error', ...args, '-filter_complex', [...v, ...a].join(';'), '-map', `[${V}]`, '-map', `[${A}]`, '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-crf', '17', '-maxrate', '16M', '-bufsize', '32M', '-g', '120', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', TO], { stdio: 'inherit' });
