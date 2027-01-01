/**
 * The body of the clipboard on a page: one piece of liquid glass whatever it is
 * at the moment, whose outline is worked out from where the clipboard is. In
 * the side it is a soft hill, only seen once the clipboard that lies there
 * (shelf.js) is drawn out of it; then it hangs on a neck, that gets thin and
 * lets go; free it is round; and as it opens the same body grows to the card,
 * out of the side, and sinks back into it. Coming near a side again, the side
 * swells to meet it.
 *
 * It only follows (getBoundingClientRect), so whatever moves the clipboard, a
 * transition, the pointer or the jelly of softBody(), moves the glass.
 */
import { make } from "./parts.js";
import { reducedMotion } from "../jelly.js";

const LEAST = { width: 260, height: 230 }; // of its canvas
const REST = 17.5; // from the side to the middle of the bead, in the hill
const SNAP = 55; // where the neck lets go
const SMALL = 86; // larger, it is on its way to or from the card
const ROUND = 27; // of the drop
const CORNER = 28; // of the card
const WIDE = 330; // what it grows by, to the card

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const n = (v) => v.toFixed(2);
const NECK = 16; // points of half the outline: to where it meets the body,
const TURN = 10; // and round each of its corners
const bezier = (a, b, c, d, k) => [0, 1].map((i) => a[i] * (1 - k) ** 3 + 3 * b[i] * k * (1 - k) ** 2 + 3 * c[i] * k * k * (1 - k) + d[i] * k ** 3);

/**
 * The outline, that goes on a little behind the side: `d` from the side to its
 * middle, `rx` and `ry` half its size, `r` its corners, `off` how far its
 * middle lies below the place where it hangs on the side. `swell`: px that the
 * side stands out to meet it. `nap`: 1, it is the handle. `x(u)` puts u px from the side on the canvas, `y`
 * is where it hangs; `turn`, which way round an arc goes there.
 */
export function outline({ d, rx, ry, r = Math.min(rx, ry), off = 0, swell = 0, nap = 0, x, y, turn }) {
  const bump = (h, half) => (h < 0.4 ? "" : `M${n(x(-8))} ${n(y - half)}H${n(x(0))}C${n(x(0))} ${n(y - half * 0.45)} ${n(x(h))} ${n(y - half * 0.55)} ${n(x(h))} ${n(y)}C${n(x(h))} ${n(y + half * 0.55)} ${n(x(0))} ${n(y + half * 0.45)} ${n(x(0))} ${n(y + half)}H${n(x(-8))}Z`);
  if (!rx) return bump(swell * 2, 42);
  r = Math.min(r, rx, ry);
  // What pulls at the neck: how far it is from the side, and how large it got.
  const gap = d - rx;
  const grown = clamp((rx * 2 - ROUND * 2) / WIDE);
  const pull = gap + Math.min(rx, ROUND) + grown * 44;
  if (pull >= SNAP) {
    const [l, t, b] = [d - rx, y + off - ry, y + off + ry];
    const arc = (u, v) => `A${n(r)} ${n(r)} 0 0 ${turn} ${n(x(u))} ${n(v)}`;
    const body = `M${n(x(l))} ${n(t + r)}${arc(l + r, t)}L${n(x(d + rx - r))} ${n(t)}${arc(d + rx, t + r)}L${n(x(d + rx))} ${n(b - r)}${arc(d + rx - r, b)}L${n(x(l + r))} ${n(b)}${arc(l, b - r)}Z`;
    // What is left of the neck, and never into the body.
    return body + bump(Math.min(gap - 3, Math.max(swell, 14 * (1 - clamp((pull - SNAP) / 26)))), 32);
  }
  const t = clamp((pull - REST) / (SNAP - REST));
  const tip = d + rx;
  // In the side: a bell, one soft curve with a broad tip and no corner in it.
  const half = Math.max(26 + tip, Math.max(ry - Math.abs(off), 0) + 14);
  const hill = (k) => [tip * (0.5 + 0.5 * Math.cos(Math.PI * (1 - k) ** 1.35)), (1 - k) * half];
  // At its longest rest: a handle, straight along its front and with soft ends.
  const tab = (k) => [tip * (0.5 + 0.5 * Math.cos(Math.PI * (1 - k) ** 2.5)), (1 - k) * (ry + 7)];
  // Drawn out: a body that hangs on a neck.
  const angle = (mix(96, 26, t) * Math.PI) / 180; // where they would meet on the drop, from its back
  const foot = mix(50, 21, t);
  const along = mix(15, 9, t);
  /** One half of it, upwards or downwards: [u, v] away from the place it hangs at. */
  const side = (high) => {
    const flat = high - r; // how far its back is straight
    const wide = Math.min(high - 0.5, Math.min(ROUND, high) * Math.sin(angle));
    // On the straight back it meets it squarely, on a corner as that turns.
    const on = Math.max(0, wide - flat);
    const at = angle > Math.PI / 2 ? angle : Math.asin(clamp(on / r));
    const meet = [gap + r - r * Math.cos(at), Math.max(0, flat) + r * Math.sin(at)];
    if (!on) meet[1] = wide;
    const line = [];
    for (let i = 0; i < NECK; i++) line.push(bezier([0, foot], [0, foot - mix(24, 11, t)], [meet[0] - along * Math.sin(at), meet[1] - along * Math.cos(at)], meet, i / NECK));
    for (let i = 0; i <= TURN; i++) {
      const a = mix(at, Math.PI / 2, i / TURN);
      line.push(on || i ? [gap + r - r * Math.cos(a), flat + r * Math.sin(a)] : meet);
    }
    for (let i = 0; i <= TURN; i++) {
      const a = ((i / TURN) * Math.PI) / 2;
      line.push([d + rx - r + r * Math.sin(a), flat + r * Math.cos(a)]);
    }
    line.push([d + rx, 0]);
    // From the hill to that as it is pulled.
    const s = clamp(t * 2.2);
    const turned = s * s * (3 - 2 * s);
    return line.map((p, i) => {
      const h = hill(i / (line.length - 1));
      const q = tab(i / (line.length - 1));
      return [mix(mix(h[0], p[0], turned), q[0], nap), mix(mix(h[1], p[1], turned), q[1], nap)];
    });
  };
  const [up, down] = [side(ry - off), side(ry + off)];
  const to = ([u, v], way) => `${n(x(u))} ${n(y + v * way)}`;
  return `M${n(x(-8))} ${n(y - up[0][1])}L${up.map((p) => to(p, -1)).join("L")}L${down.reverse().map((p) => to(p, 1)).join("L")}L${n(x(-8))} ${n(y + down.at(-1)[1])}Z`;
}

/**
 * The rim of our standard glass (--ss-lg-*-rim) round any outline. A shadow
 * inside a box only follows a box, so each layer of it is drawn here as what it
 * is: its colour everywhere but on the outline, moved and grown by as much, and
 * softened. The numbers are read from the token, so there is one rim.
 */
export function rimOf(shadow) {
  return shadow
    .split(/,(?![^(]*\))/)
    .filter((one) => /\binset\b/.test(one))
    .map((one) => {
      const color = one.match(/(?:rgba?|color|oklab|oklch)\([^)]*\)|#[\da-f]{3,8}/i)?.[0] || "#fff";
      const [x = 0, y = 0, blur = 0, spread = 0] = (one.replace(color, "").match(/-?[\d.]+(?=px)/g) || []).map(Number);
      return { color, x, y, blur, spread };
    });
}
/**
 * Each layer is the outline itself in the colour of the light, seen through a
 * mask: nothing is ever painted beside the outline, so nothing has to be cut
 * off. (It once was a sheet as large as the canvas under a clip-path, and when
 * Chrome lost that, a pale box stood at the side of the window.)
 */
const drawRim = (layers) =>
  layers
    .map(({ color, x, y, blur, spread }, i) => {
      const grow = spread ? ` stroke="${spread < 0 ? "#000" : "#fff"}" stroke-width="${Math.abs(spread) * 2}"` : "";
      const soft = blur ? ` style="filter:blur(${blur / 2}px)"` : "";
      return `<mask id="goo-rim-${i}" maskUnits="userSpaceOnUse" x="-20" y="-20" width="2000" height="2000"><rect x="-20" y="-20" width="2000" height="2000" fill="#fff"/><g${soft}><path transform="translate(${x} ${y})"${grow}/></g></mask><path fill="${color}" mask="url(#goo-rim-${i})"/>`;
    })
    .reverse() // the first of a list of shadows lies on top
    .join("");

export function createGoo(glass) {
  const el = make(
    "i",
    "clip-goo",
    `<svg class="clip-goo-glow"><radialGradient id="goo-light" gradientUnits="userSpaceOnUse" r="54"><stop offset=".2"/><stop offset="1" stop-opacity="0"/></radialGradient><path class="is-light" fill="url(#goo-light)"/><path class="is-fall"/></svg>` +
      `<i class="clip-goo-glass"><i class="clip-goo-card"></i></i><svg class="clip-goo-lines"></svg><i class="clip-goo-rim"></i>`,
  );
  // Its edge lies over the glass, not in it.
  const [glow, body, rim, edge] = el.children;
  const [full] = body.children; // the card's own glass, that comes over it as it grows
  const light = glow.querySelector("radialGradient");
  const outside = [...glow.querySelectorAll("path")];
  let paths = outside;
  let tone = null; // light or dark: which rim is drawn
  let aim = null; // { side, y }: where it would stick
  let near = null; // the last one, while the side sinks back
  let hangs = null; // { side, y }: where the clipboard belongs, if it is at a side
  let swell = 0;
  let speed = 0;
  let nap = 0;
  let frame = 0;
  let calm = 0;
  let was = "";

  function draw() {
    const room = { width: document.documentElement.clientWidth || innerWidth, height: innerHeight };
    const box = glass.getBoundingClientRect();
    const small = ["ear", "drop"].includes(glass.dataset.state) && box.width < SMALL && box.height < SMALL;
    glass.classList.toggle("is-goo", small);
    el.hidden = !box.width;
    if (el.hidden) return "";
    const [rx, ry] = [box.width / 2, box.height / 2];
    const cx = box.left + rx;
    const cy = box.top + ry;
    const swells = near && swell > 0.2;
    const left = swells ? near.side === "left" : hangs ? hangs.side === "left" : cx < room.width / 2;
    const d = left ? cx : room.width - cx;
    // Where it hangs on the side: its own height there, and never past its ends.
    const reach = Math.max(0, ry - ROUND);
    const y0 = swells && !small ? near.y : hangs ? clamp(hangs.y, cy - reach, cy + reach) : cy;
    const far = swells ? 0 : Math.max(0, d - rx - 60); // far out, the side is not on the canvas
    const size = { width: Math.max(LEAST.width, d + rx + 50 - far), height: Math.max(LEAST.height, 2 * (Math.abs(cy - y0) + Math.max(ry, 65)) + 90) };
    const at = { left: left ? far : room.width - size.width - far, top: y0 - size.height / 2 };
    const y = size.height / 2;
    const scale = box.width / (glass.offsetWidth || box.width);
    // How far it is out of the side: there is no glass while it lies in it.
    const lies = glass.dataset.side && glass.dataset.state !== "bye" ? clamp(Math.max((d - 15) / 12, (rx - 14) / 16, (ry - 27) / 20, nap)) : 1;
    el.style.setProperty("--out", n(small || rx < SMALL / 2 ? lies : 1));
    const shape = { d, rx, ry, r: Math.min(rx, ry, CORNER * scale), off: cy - y0, swell: far ? 0 : swell, nap, turn: left ? 1 : 0 };
    const flat = (u) => (left ? u - far : size.width - u + far);
    const path = outline({ ...shape, x: flat, y });
    // Lit from its tip in the hill, from below once it is out.
    const down = ((clamp((d - REST) / 14) * 90) * Math.PI) / 180;
    const lx = flat(d + rx * Math.cos(down));
    const ly = y + shape.off + ry * Math.sin(down) * 1.1;
    const fall = { x: (left ? 3 : -3) * Math.cos(down), y: 5 + 4 * Math.sin(down) };
    const now = `${path}${n(at.left)} ${n(at.top)}${el.classList.contains("is-dark")}`;
    if (now === was) return now;
    was = now;
    Object.assign(el.style, { left: `${n(at.left)}px`, top: `${n(at.top)}px`, width: `${n(size.width)}px`, height: `${n(size.height)}px` });
    const dark = el.classList.contains("is-dark");
    if (tone !== dark) {
      tone = dark;
      rim.innerHTML = drawRim(rimOf(getComputedStyle(edge).boxShadow));
      paths = [...rim.querySelectorAll("path"), ...outside];
    }
    for (const p of paths) p.setAttribute("d", path);
    body.style.clipPath = `path("${path}")`;
    body.style.setProperty("--lx", `${n(lx)}px`);
    body.style.setProperty("--ly", `${n(ly)}px`);
    // As it grows it is more and more the card.
    el.style.setProperty("--big", n(clamp((Math.max(box.width, box.height) - 60) / 130)));
    Object.assign(full.style, { left: `${n(box.left - at.left)}px`, top: `${n(box.top - at.top)}px`, width: `${n(box.width)}px`, height: `${n(box.height)}px` });
    light.setAttribute("cx", n(lx));
    light.setAttribute("cy", n(ly));
    glow.style.translate = `${n(fall.x)}px ${n(fall.y)}px`;
    // Its light and its shadow fall only outside of it: the glass stays clear.
    const hole = outline({ ...shape, x: (u) => flat(u) - fall.x, y: y - fall.y });
    glow.style.clipPath = `path(evenodd, "M-60 -60H${n(size.width + 60)}V${n(size.height + 60)}H-60Z${hole}")`;
    return now;
  }

  function step() {
    const before = was;
    const goal = aim ? 9 : 0;
    if (reducedMotion()) [swell, speed] = [goal, 0];
    else {
      speed = (speed + (goal - swell) * 0.09) * 0.78;
      swell = Math.max(0, swell + speed);
    }
    const rests = glass.classList.contains("is-asleep") ? 1 : 0;
    nap = reducedMotion() || Math.abs(rests - nap) < 0.004 ? rests : nap + (rests - nap) * 0.17;
    const now = draw();
    calm = now === before && nap === rests && Math.abs(goal - swell) < 0.05 && Math.abs(speed) < 0.05 ? calm + 1 : 0;
    settle(calm > 2);
    frame = calm < 20 && el.isConnected ? requestAnimationFrame(step) : 0;
  }
  /** The open card lies still: from here on it has the finer edge of every other panel. */
  const settle = (still) => {
    const set = still && ["open", "bye"].includes(glass.dataset.state) && !glass.classList.contains("is-held");
    for (const it of [glass, el]) it.classList.toggle("is-set", set);
  };
  /** Something moves: follow it until it lies still. */
  function follow({ still = false } = {}) {
    if (still) nap = glass.classList.contains("is-asleep") ? 1 : 0;
    draw();
    calm = 0;
    frame ||= requestAnimationFrame(step);
  }
  return {
    el,
    follow,
    /** Where on the side it belongs; without a side it lies free. */
    hang(side, y) {
      hangs = side ? { side, y } : null;
    },
    /** It landed there: the side gives, and is calm again. */
    plop() {
      if (hangs && !reducedMotion()) [near, speed] = [hangs, 2.6];
      follow();
    },
    /** The side swells where it would stick; without one it sinks back. */
    near(side, y) {
      aim = side ? { side, y } : null;
      if (aim) near = aim;
      el.classList.toggle("is-near", !!side);
      follow();
    },
  };
}
