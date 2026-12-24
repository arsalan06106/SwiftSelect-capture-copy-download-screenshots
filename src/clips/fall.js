/**
 * What was just taken falls into the clipboard as a drop of liquid: it
 * gathers where it was on the page, is tossed over with a tail and a few
 * splashes behind it, and runs into the glass, which swallows it.
 */
import { neck, round, toss } from "./liquid.js";
import { make } from "./parts.js";
import { reducedMotion } from "../jelly.js";

const SVG = "http://www.w3.org/2000/svg";
const smooth = (t) => t * t * (3 - 2 * t);
const part = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from)));

/**
 * From `from` (a rectangle in the window) into `into()` ({ x, y, r }, asked
 * again on the way: it may move). `face` rides on the drop. Resolves as the
 * drop touches the glass; it goes on by itself.
 */
export function fall(root, { from, into, hue = "iris", face = null, size = 23 }) {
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
  const time = Math.max(680, Math.min(1080, 620 + far * 0.42));
  let touched = null;
  const done = new Promise((resolve) => (touched = resolve));
  let began = 0;

  const frame = (now) => {
    began ||= now;
    const t = Math.min(1, (now - began) / time);
    const goal = into();
    const way = toss(start, goal);
    // Gathering, on its way (slow off the ground, drawn in at the end), in.
    const gather = smooth(part(t, 0, 0.2));
    const go = (late = 0) => {
      const k = part(t, 0.14 + late, 0.88 + late * 0.4);
      return k < 0.5 ? 2 * k * k : 1 - (1 - k) ** 2 * 2;
    };
    const lost = smooth(part(t, 0.86, 1)); // into the glass
    const swell = t < 0.2 ? 1 + Math.sin(gather * Math.PI) * 0.16 : 1;
    const head = { ...way(go()), r: size * gather * swell * (1 - lost * 0.72) };
    const tail = { ...way(go(0.036)), r: size * 0.68 * gather * (1 - lost) };
    const splash = [
      { ...way(go(0.072)), r: 8.5 * gather * (1 - lost) },
      { ...way(go(0.112)), r: 4.2 * gather * (1 - lost) },
    ];
    let d = round(head) + round(tail) + neck(head, tail, { reach: 3, full: 0.74 });
    d += splash.map(round).join("") + neck(tail, splash[0], { reach: 3, full: 0.62 }) + neck(splash[0], splash[1], { reach: 2.8 });
    // The glass reaches out for it.
    if (t > 0.5) d += neck(goal, head, { reach: 1.7, full: 0.56 });
    path.setAttribute("d", d);
    if (face) {
      const r = Math.max(0, head.r - 2.5);
      face.style.transform = `translate(${head.x - 20}px, ${head.y - 20}px) scale(${(r / 20).toFixed(3)})`;
      face.style.opacity = String(gather * (1 - lost));
    }
    if (touched && Math.hypot(head.x - goal.x, head.y - goal.y) < goal.r * 0.7) {
      touched(true);
      touched = null;
    }
    if (t < 1 && layer.isConnected) return requestAnimationFrame(frame);
    touched?.(true);
    layer.remove();
  };
  requestAnimationFrame(frame);
  // A window that is covered draws no frames.
  setTimeout(() => (touched?.(false), layer.remove()), time + 700);
  return done;
}
