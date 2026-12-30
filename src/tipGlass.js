/**
 * The glass of a tooltip: one piece, bubble and tail, on any side.
 *
 *   tipGlass(tip, side, at)
 *   tipIn(tip), tipOut(tip)   it swells out of its tail, and is drawn back into it
 *
 * `side` is where the bubble lies from what it speaks about ("top" has its
 * tail below), `at` how far along that edge the tail points, in pixels. The
 * frost is cut to the outline, and the lit edge and the shadow follow the
 * outline too, round the tail and back, so the arrow is never a second piece
 * stuck on. Colours, and why only the layers fade: design/glass.css.
 */
import { dropIn, dropOut, stretchTo } from "./jelly.js";

const TAIL = 7; // how far it reaches
const HALF = 9; // half its foot
let count = 0;

/** Outline, in a box as large as the bubble; the tail reaches outside it. */
export function bubblePath(W, H, side, at, radius = 13) {
  const upright = side === "left" || side === "right";
  const [w, h] = upright ? [H, W] : [W, H];
  const r = Math.min(radius, w / 2, h / 2);
  const x = Math.max(r * 0.8 + HALF, Math.min(w - r * 0.8 - HALF, at));
  const put = {
    top: (a, b) => [a, b],
    bottom: (a, b) => [a, H - b],
    left: (a, b) => [b, a],
    right: (a, b) => [W - b, a],
  }[side];
  const p = (...list) => {
    const out = [];
    for (let i = 0; i < list.length; i += 2) out.push(put(list[i], list[i + 1]).map((v) => Math.round(v * 100) / 100).join(" "));
    return out.join(" ");
  };
  const k = r * 0.4477; // a quarter of a circle, as a curve
  const rl = Math.min(r, x - HALF);
  const rr = Math.min(r, w - x - HALF);
  const kl = rl * 0.4477;
  const kr = rr * 0.4477;
  return (
    `M${p(r, 0)}L${p(w - r, 0)}C${p(w - k, 0, w, k, w, r)}L${p(w, h - rr)}C${p(w, h - kr, w - kr, h, w - rr, h)}` +
    `L${p(x + HALF, h)}C${p(x + HALF * 0.52, h, x + 4, h + TAIL * 0.42, x + 2.1, h + TAIL * 0.82)}` +
    `Q${p(x, h + TAIL * 1.18, x - 2.1, h + TAIL * 0.82)}C${p(x - 4, h + TAIL * 0.42, x - HALF * 0.52, h, x - HALF, h)}` +
    `L${p(rl, h)}C${p(kl, h, 0, h - kl, 0, h - rl)}L${p(0, r)}C${p(0, k, k, 0, r, 0)}Z`
  );
}

export function tipGlass(tip, side, at) {
  const [W, H] = [tip.offsetWidth, tip.offsetHeight];
  if (!W || !H) return;
  let skin = tip.querySelector(":scope > .tip-skin");
  if (!skin) {
    skin = document.createElement("i");
    skin.className = "tip-skin";
    skin.setAttribute("aria-hidden", "true");
    skin.innerHTML = '<i class="tip-frost"></i><i class="tip-edge"></i>';
    skin.style.setProperty("inset", `${-TAIL * 2}px`);
    tip.prepend(skin);
  }
  const M = TAIL * 2; // room for the tail and some of the shadow
  const d = bubblePath(W, H, side, at);
  const [frost, edge] = skin.children;
  // The frost lies in a box that starts M outside the bubble.
  frost.style.setProperty("clip-path", `path("${d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${Number(a) + M} ${Number(b) + M}`)}")`, "important");
  const id = `tip${(count++).toString(36)}`;
  edge.innerHTML =
    `<svg viewBox="${-M} ${-M} ${W + 2 * M} ${H + 2 * M}" aria-hidden="true"><defs>` +
    `<linearGradient id="${id}r" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${Math.min(W, H * 2.4)}" y2="${H}"><stop class="tip-lit"/><stop class="tip-dim" offset="0.45"/><stop class="tip-back" offset="1"/></linearGradient>` +
    `<clipPath id="${id}c"><path d="${d}"/></clipPath>` +
    `<mask id="${id}m" maskUnits="userSpaceOnUse" x="-40" y="-40" width="${W + 80}" height="${H + 80}"><rect x="-40" y="-40" width="${W + 80}" height="${H + 80}" fill="#fff"/><path d="${d}" fill="#000"/></mask></defs>` +
    `<g mask="url(#${id}m)"><path class="tip-shade" d="${d}"/></g>` +
    `<g clip-path="url(#${id}c)"><path class="tip-inner" d="${d}"/><path class="tip-rim" d="${d}" stroke="url(#${id}r)"/></g></svg>`;
}

/** Where its tail points, for everything that moves it. */
function rootOf(tip) {
  const { side } = tip.dataset;
  const css = getComputedStyle(tip);
  const x = parseFloat(css.getPropertyValue("--tail-x")) || tip.offsetWidth / 2;
  const y = parseFloat(css.getPropertyValue("--tail-y")) || tip.offsetHeight / 2;
  const shift = new DOMMatrixReadOnly(css.transform === "none" ? "" : css.transform).e; // centred by its rules
  if (side === "left") return `${tip.offsetWidth + 8 + shift}px ${y}px`;
  if (side === "right") return `${-8 + shift}px ${y}px`;
  return `${x + shift}px ${side === "top" ? tip.offsetHeight + 8 : -8}px`;
}
export const tipIn = (tip) => dropIn(tip, { duration: 480, origin: rootOf(tip) });
export const tipOut = (tip) => dropOut(tip, { duration: 180, origin: rootOf(tip) });
/** It says something else now, and is larger or smaller for it than `was`. */
export const tipTurns = (tip, was) => stretchTo(tip, was, { origin: rootOf(tip), duration: 560 });
