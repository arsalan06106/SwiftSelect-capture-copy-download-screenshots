// What a listener would notice, in numbers: loudness as ears weigh it, balance of the bands.
import { SR, Bus, eq } from './dsp.mjs';
/** Loudness (LUFS, ungated) of each stretch [from, to] in seconds. */
export function loud(b, spans) {
  const k = new Bus(b.n / SR); k.L.set(b.L); k.R.set(b.R); eq(k, 'high', 1682, 0.71, 4); eq(k, 'hp', 38, 0.5);
  return spans.map(([a, z]) => { let e = 0; const i0 = Math.max(0, Math.round(a * SR)), i1 = Math.min(b.n, Math.round(z * SR)); for (let i = i0; i < i1; i++) e += k.L[i] ** 2 + k.R[i] ** 2; return -0.691 + 10 * Math.log10(e / (i1 - i0) + 1e-12); });
}
/** Energy in seven bands, in dB against the whole. */
export function bands(b, a, z) {
  const edges = [20, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 16000], out = []; let all = 0; const i0 = Math.round(a * SR), n = Math.round((z - a) * SR);
  for (let k = 0; k + 1 < edges.length; k++) { const c = new Bus(n / SR); c.L.set(b.L.subarray(i0, i0 + c.n)); c.R.set(b.R.subarray(i0, i0 + c.n)); eq(eq(c, 'hp', edges[k]), 'hp', edges[k]); eq(eq(c, 'lp', edges[k + 1]), 'lp', edges[k + 1]); let e = 0; for (let i = 0; i < c.n; i++) e += c.L[i] ** 2 + c.R[i] ** 2; out.push(e); all += e; }
  return out.map((e) => +(10 * Math.log10(e / all + 1e-9)).toFixed(1));
}
/** How far apart the ears are, 1 the same, 0 unrelated, below 0 against each other. */
export const together = (b, a, z) => { let lr = 0, ll = 0, rr = 0; for (let i = Math.round(a * SR); i < Math.min(b.n, z * SR); i++) { lr += b.L[i] * b.R[i]; ll += b.L[i] ** 2; rr += b.R[i] ** 2; } return +(lr / Math.sqrt(ll * rr + 1e-12)).toFixed(2); };
