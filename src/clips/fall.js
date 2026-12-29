/**
 * What was just taken is thrown to the clipboard as a drop of liquid, and
 * caught: it is off at once with a tail and a few splashes behind it, comes in
 * with all its speed, and the glass stops it. There it is not gone: it comes
 * to rest in it, and whoever asked for it takes over from what lies there.
 */
import { neck, round, toss } from "./liquid.js";
import { make } from "./parts.js";
import { reducedMotion } from "../jelly.js";

const SVG = "http://www.w3.org/2000/svg";
const smooth = (t) => t * t * (3 - 2 * t);
const part = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from)));

/**
 * From `from` (a rectangle in the window) into `into()` ({ x, y, r }, asked
 * again on the way: it may move; `r` is that of the glass). `face` rides on the
 * drop, and lies in the glass at the end with the radius `rest`. Resolves as
 * the drop touches the glass; it goes on by itself, and once it lies still
 * `landed(face, layer)` has to do with both as it likes, and to remove them.
 */
export function fall(root, { from, into, hue = "iris", face = null, size = 23, rest = 21, landed = (face, layer) => layer.remove() }) {
  if (reducedMotion() || document.visibilityState !== "visible") return Promise.resolve(false);
  const layer = make("div", "clip-fall");
  layer.dataset.hue = hue;
  const svg = document.createElementNS(SVG, "svg");
  const path = document.createElementNS(SVG, "path");
  svg.append(path);
  layer.append(svg);
  if (face) {
    face.classList.add("clip-fall-face");
    layer.append(face);
  }
  root.append(layer);

  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const far = Math.hypot(into().x - start.x, into().y - start.y);
  const time = Math.max(320, Math.min(470, 300 + far * 0.17));
  let touched = null;
  const done = new Promise((resolve) => (touched = resolve));
  // Its clock goes on by what is seen, not by what the page takes its time
  // for: on a busy page it would else be there in three jumps.
  let before = 0;
  let gone = 0;

  const frame = (now) => {
    if (before) gone += Math.min(now - before, 26);
    before = now;
    const t = Math.min(1, gone / time);
    const goal = into();
    const way = toss(start, goal);
    // There, on its way without slowing down, and stopped.
    const gather = smooth(part(t, 0, 0.16));
    const go = (late = 0) => {
      return part(t, 0.06 + late * 1.5, 0.84 + late) ** 1.35;
    };
    const sunk = smooth(part(t, 0.78, 0.98)); // its tail runs into it, and it lies down in the glass
    const swell = t < 0.16 ? 1 + Math.sin(gather * Math.PI) * 0.16 : 1;
    const head = { ...way(go()), r: (size + (rest - size) * sunk) * gather * swell };
    const tail = { ...way(go(0.036)), r: size * 0.68 * gather * (1 - sunk * 0.6) };
    const splash = [
      { ...way(go(0.072)), r: 8.5 * gather },
      { ...way(go(0.112)), r: 4.2 * gather },
    ];
    let d = round(head) + round(tail) + neck(head, tail, { reach: 3, full: 0.74 });
    d += splash.map(round).join("") + neck(tail, splash[0], { reach: 3, full: 0.62 }) + neck(splash[0], splash[1], { reach: 2.8 });
    // The glass reaches out for it.
    if (t > 0.5) d += neck({ ...goal, r: goal.r * (1 - sunk) }, head, { reach: 1.7, full: 0.56 });
    path.setAttribute("d", d);
    if (face) {
      const r = Math.max(0, head.r - 2.5 * (1 - sunk));
      face.style.transform = `translate(${head.x - 20}px, ${head.y - 20}px) scale(${(r / 20).toFixed(3)})`;
      face.style.opacity = String(gather);
    }
    if (touched && Math.hypot(head.x - goal.x, head.y - goal.y) < goal.r * 0.7) {
      touched(true);
      touched = null;
    }
    if (t < 1 && layer.isConnected) return requestAnimationFrame(frame);
    touched?.(true);
    if (layer.isConnected) landed(face, layer);
  };
  requestAnimationFrame(frame);
  // A window that is covered draws no frames.
  setTimeout(() => (touched?.(false), layer.remove()), time + 2200);
  return done;
}
