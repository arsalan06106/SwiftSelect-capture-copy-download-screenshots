// The cut, on a 0.6 s beat. The page, the renderer and the sound all read it.
// takes: [from, to, speed] in seconds of the filmed footage.
// camera: [when, how long, zoom, x, y] in footage time.
const S = [
  { id: 'intro', for: 3.6, colour: ['#b3243f', '#ff7f6a', '#0f8f94'], title: 'Copied the moment you let go', text: '' },
  { id: 'area', for: 5.4, colour: ['#c22a45', '#ff7f6a', '#7d1233'], title: 'Let go. It’s copied.', text: 'Press <kbd>Alt</kbd> <kbd>X</kbd> and drag', url: 'northbound.example', takes: [[0.1, 9, 1]], hit: 'release' },
  { id: 'snap', for: 4.8, colour: ['#a5482a', '#f2a065', '#5f2115'], title: 'Hold Ctrl to snap', text: 'Images and cards outline themselves', url: 'atelierform.example', takes: [[0, 9, 1]], hit: 'release' },
  { id: 'full', for: 8.4, colour: ['#4f35b5', '#9a7bff', '#2b1a77'], title: 'The whole page, top to bottom', text: 'Joined into one picture', url: 'northbound.example', takes: [[0.2, 3.2, 1], [3.2, 8.4, 2.6], [8.4, 20, 1]], fast: [3.2, 8.4], hit: 'release', ripple: 1 },
  { id: 'studio', for: 10.8, colour: ['#a92566', '#ff86ae', '#5e1450'], title: 'Point at what matters', text: 'Arrows, shapes, text and blur', url: 'northbound.example', takes: [[0.2, 1.7, 1.15], [2.6, 20, 1.2]], camera: [[2.7, 1.2, 1.26, 0.3, 0.16]], hit: 'press' },
  { id: 'panel', for: 4.2, colour: ['#0c6b68', '#35c3ab', '#073f4b'], title: 'Recent captures, one click away', text: 'Click to copy', url: 'tally.example', takes: [[0, 9, 1]], camera: [[0.7, 1.1, 1.34, 1, 0]], hit: 'release', ripple: 1 },
  { id: 'gallery', for: 4.8, colour: ['#1c2f78', '#4e86f5', '#0b1440'], title: 'Every capture, easy to find', text: 'They stay on your device', url: 'SwiftSelect Gallery', width: 1400, takes: [[0.55, 9, 1]], hit: 'done' },
  { id: 'outro', for: 4.8, colour: ['#b3243f', '#ff7f6a', '#0f8f94'], title: 'No account. No uploads. No watermark.', text: 'Free on the Chrome Web Store' },
];
let at = 0;
export const SCENES = S.map((s) => { const x = { width: 1120, ...s, at: +at.toFixed(3) }; at += s.for; return x; });
export const LENGTH = +at.toFixed(3);

export function footageTime(s, u) {
  u = Math.max(0, u);
  for (const [a, b, v] of s.takes) { const d = (b - a) / v; if (u <= d) return a + u * v; u -= d; }
  return s.takes.at(-1)[1];
}
/** When a moment of the footage is on screen, in film time. */
export function onScreen(s, ft) {
  let u = 0;
  for (const [a, b, v] of s.takes) { if (ft <= a) break; u += (Math.min(ft, b) - a) / v; }
  return s.at + u;
}
