/**
 * Jelly · what everything in SwiftSelect is made of, when it moves.
 *
 * One soft material, described once. A piece of it keeps its volume: what is
 * pressed flat gets wider, what is pulled along gets thinner. It never stops
 * dead: it runs a little past, comes back, and is still.
 *
 *   springCurve(damping)   that motion as a CSS linear() curve
 *   JELLY, JELLY_BIG,      the three in use: loose for keys, tiles and small
 *   SPRING                 parts, slower to swing for large surfaces, firm
 *                          for what travels far or must stay in its bounds
 *   EASE                   the few plain curves between the swings of a motion
 *   jellyIn, jellyOut      a surface appears and goes
 *   dropIn, dropOut        a small piece swells out of nothing and is sucked in again
 *   stretchTo(el, was)     it has another size now, and gets there like a drop
 *   resize(el, from, to)   its box grows or folds
 *   swell(glass, by)       its glass bulges and gives as it does
 *   surface(parts)         what lies on it comes up out of it, and sinks in again
 *   slideIn(parts, x, y)   what is on it comes from the side
 *   runOver(el, dx, dy)    it lies elsewhere now, and runs there
 *   wobble(el, by)         something bumped into it
 *   glide(row, chosen)     the drop under what is chosen runs to the next one
 *   pullPill(el, dx, dy)   …and is pulled along like this
 *   softBody(el)           it is being carried by the pointer
 *   softKeys(root)         every key in there gives under a press, and what is
 *                          shown or hidden in there comes and goes as jelly
 *
 * The stylesheets move the same way: --ss-jelly, --ss-jelly-big, --ss-spring
 * and the keyframes ss-jelly-in and ss-jelly-out in design/tokens.css
 * (jelly.test.js keeps the two alike).
 *
 * Only `scale`, `translate` and `opacity` are animated, added to whatever an
 * element's own rules say, so nothing here has to know who it is used on.
 */
import { watchSize } from "./watchSize.js";

/** The shape of a damped spring from 0 to 1, over the time it takes to settle. */
export function springAt(damping, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const root = Math.sqrt(1 - damping * damping);
  // Settled is when no swing is larger than 0.4 % of the way.
  const w = Math.log(1 / (0.004 * root)) / damping;
  return 1 - Math.exp(-damping * w * t) * (Math.cos(w * root * t) + (damping / root) * Math.sin(w * root * t));
}

export function springCurve(damping, points = 32) {
  const at = Array.from({ length: points + 1 }, (_, i) => Number(springAt(damping, i / points).toFixed(3)));
  return `linear(${at.join(", ")})`;
}

export const DAMPING = { jelly: 0.6, big: 0.7, spring: 0.8 };
export const JELLY = springCurve(DAMPING.jelly);
export const JELLY_BIG = springCurve(DAMPING.big);
export const SPRING = springCurve(DAMPING.spring);
/** For a surface that grows or folds: it never runs past its new size. --ss-flow in the stylesheets. */
export const FLOW = "cubic-bezier(0.26, 0.82, 0.14, 1)";
/** Plain curves, for what lies between two swings. The same in the stylesheets: --ss-ease-*. No other is written anywhere (npm run lint). */
export const EASE = Object.freeze({
  rise: "cubic-bezier(0.2, 0.7, 0.3, 1)", // thrown out: quick, and slower towards its place
  fall: "cubic-bezier(0.5, 0, 0.9, 0.5)", // drawn in: slow, then gone
  in: "cubic-bezier(0.4, 0, 1, 1)",
  inOut: "cubic-bezier(0.45, 0, 0.55, 1)",
});

const ID = "jelly";

export function reducedMotion() {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Swing around rest: `x`, `y` are the shares it is stretched by at first. */
export function swings(x, y, times = [0.26, 0.5, 0.74]) {
  return [
    { scale: `${1 + x} ${1 + y}`, offset: times[0], easing: "ease-in-out" },
    { scale: `${1 - x * 0.42} ${1 - y * 0.42}`, offset: times[1], easing: "ease-in-out" },
    { scale: `${1 + x * 0.14} ${1 + y * 0.14}`, offset: times[2], easing: "ease-in-out" },
    { scale: "1 1", offset: 1 },
  ];
}

function play(el, frames, timing, id = ID) {
  for (const a of el.getAnimations()) if (a.id === id) a.cancel();
  // Added to another swing, only the swing is added: the point it swells from is a place, and twice a place is another.
  const from = timing.composite === "add" && Array.isArray(frames) && frames[0].transformOrigin;
  if (from) {
    el.animate({ transformOrigin: [from, from] }, { duration: timing.duration, delay: timing.delay }).id = id;
    frames = frames.map(({ transformOrigin, ...frame }) => frame);
  }
  const anim = el.animate(frames, timing);
  anim.id = id;
  return anim;
}

/**
 * How much a piece of this size gives, as shares of its sides: some three
 * pixels, whatever it is, so a card gives as visibly as a key and no more.
 */
export function giveOf(width, height, px = 3) {
  const x = Math.min(0.12, px / Math.max(16, width));
  const y = Math.min(0.14, (px * 1.25) / Math.max(16, height));
  return { x, y };
}

/**
 * Where a surface swells from. One that its rules move into place with a
 * transform (centred by translateX(-50%), put at a point) lies elsewhere
 * than its box: it would slide as it swells, so it does from its own middle.
 */
function heart(el) {
  const { transform } = getComputedStyle(el);
  const [, a, b, c, d, e, f] = /^matrix\(([^,]+), ([^,]+), ([^,]+), ([^,]+), ([^,]+), ([^)]+)\)$/.exec(transform) || [];
  if (a === undefined || Number(a) !== 1 || Number(b) || Number(c) || Number(d) !== 1 || !(Number(e) || Number(f))) return {};
  return { transformOrigin: `${el.offsetWidth / 2 + Number(e)}px ${el.offsetHeight / 2 + Number(f)}px` };
}
const around = (el, frames) => {
  const middle = heart(el);
  return middle.transformOrigin ? frames.map((frame) => ({ ...frame, ...middle })) : frames;
};

/**
 * What holds words does not squash: a menu, a window or a card opens evenly
 * out of the point it came from and settles, words and all. Only what is no
 * taller than a bar swells like a drop, wide before it is tall.
 */
const HOLDS_WORDS = 72;
const half = (shift) => shift.split(" ").map((v) => `${parseFloat(v) / 2 || 0}px`).join(" ");

/** A surface appears, out of its transform-origin. */
export function jellyIn(el, { from = "0.72 0.5", shift = "0 0", duration = 620, delay = 0 } = {}) {
  if (!el?.isConnected) return null;
  if (reducedMotion()) return play(el, { opacity: [0, 1] }, { duration: 140 });
  const { offsetWidth: w = 100, offsetHeight: h = 40 } = el;
  if (h > HOLDS_WORDS) {
    return play(
      el,
      around(el, [
        { opacity: 0, scale: "0.93 0.93", translate: half(shift), easing: EASE.rise },
        { opacity: 1, offset: 0.36 },
        { scale: "1.006 1.006", translate: "0 0", offset: 0.62, easing: "ease-in-out" },
        { opacity: 1, scale: "1 1", translate: "0 0" },
      ]),
      { duration: Math.min(duration, 460), delay, fill: "backwards" },
    );
  }
  const give = giveOf(w, h, 6);
  return play(
    el,
    around(el, [
      { opacity: 0, scale: from, translate: shift, easing: EASE.rise },
      { opacity: 1, scale: `${1 + give.x} ${1 - give.y * 0.6}`, translate: "0 0", offset: 0.32, easing: "ease-in-out" },
      { scale: `${1 - give.x * 0.5} ${1 + give.y * 0.7}`, offset: 0.55, easing: "ease-in-out" },
      { scale: `${1 + give.x * 0.16} ${1 - give.y * 0.24}`, offset: 0.78, easing: "ease-in-out" },
      { opacity: 1, scale: "1 1", translate: "0 0" },
    ]),
    { duration, delay, fill: "backwards" },
  );
}

/**
 * …and goes. Resolves when it is gone. `into`: it is drawn into something
 * small (`to`), however large it was.
 */
export function jellyOut(el, { to = "0.8 0.5", shift = "0 0", duration = 240, into = false } = {}) {
  if (!el?.isConnected) return Promise.resolve();
  handled.set(el, performance.now() + duration + 400);
  const calm = !into && el.offsetHeight > HOLDS_WORDS;
  const time = calm ? Math.min(duration, 200) : duration;
  const frames = calm
    ? [{ opacity: 1, scale: "1 1", translate: "0 0", easing: EASE.in }, { opacity: 0, scale: "0.95 0.95", translate: half(shift) }]
    : [
        { opacity: 1, scale: "1 1", translate: "0 0", easing: "ease-out" },
        { opacity: 1, scale: "1.015 1.03", translate: "0 0", offset: 0.26, easing: EASE.fall },
        { opacity: 0, scale: to, translate: shift },
      ];
  const anim = reducedMotion() ? play(el, { opacity: [1, 0] }, { duration: 100, fill: "forwards" }) : play(el, around(el, frames), { duration: time, fill: "forwards" });
  // A window that is covered draws nothing, and its animations never end.
  return Promise.race([anim.finished.catch(() => {}), new Promise((r) => setTimeout(r, time + 260))]);
}

/**
 * A small piece swells out of nothing at its own place, runs past and comes to
 * rest. It is never faded: half-faded glass lets what lies under it through
 * sharp. `origin`: the point it comes out of, where that is not its middle.
 */
export function dropIn(el, { duration = 560, delay = 0, origin = "" } = {}) {
  if (!el?.isConnected) return null;
  if (reducedMotion()) return null;
  const { x, y } = giveOf(el.offsetWidth || 32, el.offsetHeight || 32, 5);
  const frames = [
    { scale: "0 0", easing: EASE.rise },
    { scale: `${1 + x} ${1 + y * 0.5}`, offset: 0.36, easing: "ease-in-out" },
    { scale: `${1 - x * 0.7} ${1 + y * 0.7}`, offset: 0.57, easing: "ease-in-out" },
    { scale: `${1 + x * 0.35} ${1 - y * 0.3}`, offset: 0.79, easing: "ease-in-out" },
    { scale: "1 1" },
  ];
  return play(el, origin ? frames.map((f) => ({ ...f, transformOrigin: origin })) : around(el, frames), { duration, delay, fill: "backwards" });
}

/** …and goes the same way. Resolves when it is gone, `true` unless it has come back meanwhile; it stays gone until cancelled or shown again. */
export function dropOut(el, { duration = 240, origin = "" } = {}) {
  if (!el?.isConnected) return Promise.resolve(true);
  handled.set(el, performance.now() + duration + 400);
  if (reducedMotion()) return Promise.resolve(true);
  const { x, y } = giveOf(el.offsetWidth || 32, el.offsetHeight || 32, 5);
  const frames = [
    { scale: "1 1", easing: "ease-out" },
    { scale: `${1 + x} ${1 - y * 0.5}`, offset: 0.3, easing: EASE.fall },
    { scale: "0 0" },
  ];
  const anim = play(el, origin ? frames.map((f) => ({ ...f, transformOrigin: origin })) : around(el, frames), { duration, fill: "forwards" });
  return Promise.race([anim.finished.then(() => true, () => false), new Promise((r) => setTimeout(r, duration + 260, true))]);
}

/** It has another size than `was` ({ width, height }) and gets there like a drop: only pulled, so its glass and its edge go along. */
export function stretchTo(el, was, { origin = "", duration = 620 } = {}) {
  const [w, h] = [el?.offsetWidth, el?.offsetHeight];
  if (!w || !was?.width || reducedMotion() || (Math.abs(w - was.width) < 2 && Math.abs(h - was.height) < 2)) return null;
  return play(el, { scale: [`${was.width / w} ${was.height / h}`, "1 1"], ...(origin && { transformOrigin: [origin, origin] }) }, { duration, easing: JELLY });
}

/** Its box grows or folds: `from` and `to` are { width } or { height } in pixels, or both, as offsetWidth and offsetHeight tell them. */
export function resize(el, from, to, { duration = 420, clip = false } = {}) {
  if (!el?.isConnected || reducedMotion()) return null;
  // Where a width is that of the contents, what lies round them is not part of it: or it is too large all the way and snaps at the end.
  const css = getComputedStyle(el);
  const sum = (...sides) => (css.boxSizing === "border-box" ? 0 : sides.reduce((all, side) => all + (Number.parseFloat(css[side]) || 0), 0));
  const rim = { width: sum("paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"), height: sum("paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth") };
  const px = (box) => ({ ...Object.fromEntries(Object.entries(box).map(([k, v]) => [k, `${Math.max(0, v - rim[k])}px`])), ...(clip && { overflow: "clip" }) });
  return play(el, [px(from), px(to)], { duration, easing: FLOW }, "resize");
}

/**
 * A body of glass that has just been given more room, or less: { x, y } in
 * pixels, below zero for less. It bulges ahead where it grows (its other end
 * is `origin`), thins across that, and gives when it stops: a few pixels,
 * whatever its size. Only the glass is given to this, never what is read on it.
 * `size`: [width, height] it will have, where it is still on its way there.
 */
export function swell(glass, { x = 0, y = 0 }, { origin = "50% 0", duration = 760, delay = 0, size } = {}) {
  if (!glass?.isConnected || reducedMotion() || Math.hypot(x, y) < 3) return null;
  const [w, h] = size || [glass.offsetWidth, glass.offsetHeight];
  const px = (by) => Math.sign(by) * Math.min(9, 2 + Math.abs(by) * 0.03) * (Math.abs(by) < 1 ? 0 : 1);
  const [sx, sy] = [(px(x) - px(y) * 0.55) / Math.max(48, w), (px(y) - px(x) * 0.3) / Math.max(48, h)];
  const at = (k) => `${1 + sx * k} ${1 + sy * k}`;
  return play(glass, [
    { scale: "1 1", transformOrigin: origin, easing: EASE.rise },
    { scale: at(1), transformOrigin: origin, offset: 0.34, easing: "ease-in-out" },
    { scale: at(-0.6), transformOrigin: origin, offset: 0.58, easing: "ease-in-out" },
    { scale: at(0.24), transformOrigin: origin, offset: 0.8, easing: "ease-in-out" },
    { scale: "1 1", transformOrigin: origin },
  ], { duration, delay, composite: "add" }, "swell");
}
/** What lies on it comes up out of it, one part after another; `back`: it sinks in again, all at once. */
export function surface(parts, { from = -12, back = false, delay = 90 } = {}) {
  if (reducedMotion()) return;
  [...parts].forEach((el, i) => {
    if (back) return void play(el, { translate: ["0 0", `0 ${from}px`], scale: ["1 1", "0.985 0.96"], opacity: [1, 0] }, { duration: 190, easing: EASE.in, fill: "forwards" }, "surface");
    play(el, [
      { translate: `0 ${from}px`, scale: "0.97 0.9", opacity: 0, easing: EASE.rise },
      { opacity: 1, offset: 0.4 },
      { translate: "0 0", scale: "1 1", opacity: 1 },
    ], { duration: 520, delay: delay + i * 55, easing: SPRING, fill: "backwards" }, "surface");
  });
}

/** Parts come from the side to where they lie. `fade`: they were not there before. */
export function slideIn(parts, x, y = 0, { duration = 380, fade = false } = {}) {
  if (reducedMotion()) return;
  for (const el of parts) play(el, { translate: [`${x}px ${y}px`, "0 0"], ...(fade && { opacity: [0.2, 1] }) }, { duration, easing: FLOW }, "slide");
}

/**
 * Two keys become one in two parts: they come at each other like drops, press
 * flat where they touch and swing to rest. Their corners are the rules' part.
 */
export function joinUp(left, right, { delay = 0, duration = 680 } = {}) {
  if (!left?.isConnected || !right?.isConnected || reducedMotion()) return;
  for (const [el, way] of [[left, -1], [right, 1]]) {
    const { x, y } = giveOf(el.offsetWidth || 48, el.offsetHeight || 48, 5);
    play(el, [
      { translate: "0", scale: "1 1", easing: "ease-out" },
      { translate: `${way * 7}px`, scale: `${1 + x * 0.7} ${1 - y * 0.6}`, offset: 0.2, easing: EASE.fall },
      { translate: `${way * -1.5}px`, scale: `${1 - x} ${1 + y}`, offset: 0.42, easing: "ease-in-out" },
      { translate: `${way * 1.5}px`, scale: `${1 + x * 0.4} ${1 - y * 0.4}`, offset: 0.66, easing: "ease-in-out" },
      { translate: "0", scale: "1 1" },
    ], { duration, delay, composite: "add" }, "join");
  }
}

/** A bump: positive `x` stretches it sideways first, and so flattens it. */
export function wobble(el, { x = 0.05, y = -x * 0.8, duration = 620, delay = 0 } = {}) {
  if (!el?.isConnected || reducedMotion()) return null;
  return play(el, around(el, [{ scale: "1 1", easing: "ease-out" }, ...swings(x, y)]), { duration, delay, composite: "add" }, "wobble");
}

/** It lies somewhere else now and runs there, drawn out along its way: it was at (dx, dy) from here. */
export function runOver(el, dx, dy) {
  const far = Math.hypot(dx, dy);
  if (far < 2 || !el?.isConnected || reducedMotion()) return;
  play(el, { translate: [`${dx}px ${dy}px`, "0 0"] }, { duration: Math.min(460, 260 + far * 0.3), easing: FLOW }, "slide");
  pullPill(el, dx, dy);
}

/** The raised key of a row of tabs is pulled to the next one like a drop. */
export function pullPill(pill, dx, dy = 0) {
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far < 3) return;
  const pull = Math.min(0.12, 0.04 + far / 1400);
  wobble(pill, Math.abs(dx) >= Math.abs(dy) ? { x: pull, y: -pull * 1.6 } : { x: -pull * 0.5, y: pull * 1.6 });
}

/**
 * What is chosen in a row of options is a drop of glass (.ss-pill in
 * design/parts.css) that runs from one to the next. Call it whenever another
 * one is chosen; it follows by itself when the row changes its size.
 * `still`: it goes along with the row at once and does not run.
 */
const rows = new WeakMap(); // row → { pill, active, x, y }
export function glide(row, active, { still = false } = {}) {
  if (!row) return;
  let it = rows.get(row);
  if (!it) {
    const pill = document.createElement("i");
    pill.className = "ss-pill";
    pill.setAttribute("aria-hidden", "true");
    row.prepend(pill);
    row.classList.add("has-pill");
    rows.set(row, (it = { pill }));
    watchSize(() => place(row, it, true), row);
  }
  // A row that was filled anew has lost it.
  if (it.pill.parentNode !== row) row.prepend(it.pill);
  // The chosen one may still grow (its font arrives, its bead swells).
  if (active && active !== it.active) {
    it.size?.disconnect();
    it.size = watchSize(() => active.offsetWidth !== it.w && place(row, it, true), active);
  }
  it.active = active || null;
  // It is lit in the colour of the chosen one's sign.
  it.pill.dataset.hue = (active && (active.dataset.hue || active.querySelector("[data-hue]")?.dataset.hue)) || "blue";
  place(row, it, still);
}
function place(row, it, still) {
  const { pill, active } = it;
  if (!active?.isConnected || !active.offsetWidth) {
    if (!active) pill.classList.remove("is-ready");
    return;
  }
  // As it is laid out: a key that is squashed under the finger is no measure.
  let [x, y, node] = [0, 0, active];
  for (; node && node !== row; node = node.offsetParent) [x, y] = [x + node.offsetLeft, y + node.offsetTop];
  let [w, h] = [active.offsetWidth, active.offsetHeight];
  // Those are whole numbers; on a page that is zoomed it lies between them.
  const [a, r] = [active.getBoundingClientRect(), row.getBoundingClientRect()];
  if (Math.abs(r.width - row.offsetWidth) < 0.6 && Math.abs(a.width - w) < 0.6 && Math.abs(a.left - r.left - x) < 1.1 && Math.abs(a.top - r.top - y) < 1.1) {
    [x, y, w, h] = [a.left - r.left, a.top - r.top, a.width, a.height];
  }
  const ready = pill.classList.contains("is-ready");
  pill.classList.toggle("is-still", still || !ready);
  for (const [name, v] of Object.entries({ x, y, w, h })) pill.style.setProperty(`--pill-${name}`, `${v}px`);
  // On a bar of one line it is taller than the bar (design/parts.css, 3).
  const one = Math.abs(row.offsetHeight - active.offsetHeight - 2 * y) < 5;
  pill.style.setProperty("--pill-over", `${one ? Math.max(0, y) + 2 : 0}px`);
  // At either end it lies over the end of the bar too, or that shows beside it as a second edge.
  // It grows as much on its other side, so that its words stay in its middle.
  const right = row.offsetWidth - x - w;
  const more = one && Math.min(x, right) < 9 ? Math.max(0, Math.min(x, right)) + 2 : 0;
  for (const name of ["left", "right"]) pill.style.setProperty(`--pill-${name}`, `${more}px`);
  // Under it the bar is left out: up to where its round ends meet the bar's lines.
  for (const [name, gap] of [["left", x], ["right", right]]) row.style.setProperty(`--bar-${name}`, one ? `${gap < 9 ? 0 : gap - more + 13}px` : "100%");
  if (ready && !still) pullPill(pill, x - it.x, y - it.y);
  Object.assign(it, { x, y, w: active.offsetWidth });
  // It is there at once the first time, and does not come from the corner.
  pill.classList.add("is-ready");
}

// ─── Carried ─────────────────────────────────────────────────────────

/** One step of a spring: returns the new [value, speed]. `dt` in seconds. */
export function springStep(value, speed, target, dt, { stiff = 24, damping = 0.3 } = {}) {
  const pull = stiff * stiff * (target - value) - 2 * damping * stiff * speed;
  const next = speed + pull * dt;
  return [value + next * dt, next];
}

/**
 * Something carried by the pointer. It stretches along its way and thins
 * across it, whichever way that is, and swings to rest when it is let go.
 *
 *   const body = softBody(el);
 *   body.move(x, y, time)   the pointer is here
 *   body.bump(x, y)         it hit something: -1…1 along each axis
 *   body.rest()             let go
 *
 * The stretch is a matrix with two free numbers, one for along and across the
 * axes and one for the diagonals. Each has a spring of its own, so a change of
 * direction flows instead of turning.
 */
export function softBody(el, { give = 1 } = {}) {
  let frame = 0;
  let then = 0;
  let last = null;
  let speed = { x: 0, y: 0 }; // px per ms, of the pointer
  const s = { a: 0, va: 0, b: 0, vb: 0 };
  let most = 0.2;

  function draw() {
    const still = Math.abs(s.a) + Math.abs(s.b) < 0.0006 && Math.abs(s.va) + Math.abs(s.vb) < 0.02;
    if (still && Math.hypot(speed.x, speed.y) < 0.02) {
      el.style.removeProperty("transform");
      frame = 0;
      s.a = s.b = s.va = s.vb = 0;
      return;
    }
    el.style.setProperty("transform", `matrix(${(1 + s.a).toFixed(4)}, ${s.b.toFixed(4)}, ${s.b.toFixed(4)}, ${(1 - s.a * 0.85).toFixed(4)}, 0, 0)`, "important");
    frame = requestAnimationFrame(step);
  }
  function step(now) {
    let left = Math.min(0.05, (now - then) / 1000);
    then = now;
    const v = Math.hypot(speed.x, speed.y);
    const stretch = Math.min(most, v * 0.075 * (most / 0.2));
    // cos and sin of twice the angle, without the angle
    const c = v ? (speed.x * speed.x - speed.y * speed.y) / (v * v) : 0;
    const d = v ? (2 * speed.x * speed.y) / (v * v) : 0;
    for (; left > 0; left -= 0.008) {
      const dt = Math.min(0.008, left);
      [s.a, s.va] = springStep(s.a, s.va, stretch * c, dt);
      [s.b, s.vb] = springStep(s.b, s.vb, stretch * d, dt);
    }
    // No news from the pointer: it is slowing down.
    speed = { x: speed.x * 0.86, y: speed.y * 0.86 };
    draw();
  }
  function run() {
    if (frame || reducedMotion() || !el.isConnected) return;
    // A small drop stretches freely, a wide bar by the same few pixels.
    most = give * Math.max(0.018, Math.min(0.2, 11 / Math.max(el.offsetWidth, el.offsetHeight, 1)));
    then = performance.now();
    frame = requestAnimationFrame(step);
  }
  return {
    move(x, y, time) {
      if (last && time > last.time) {
        const dt = time - last.time;
        speed = { x: speed.x * 0.5 + ((x - last.x) / dt) * 0.5, y: speed.y * 0.5 + ((y - last.y) / dt) * 0.5 };
      }
      last = { x, y, time };
      run();
    },
    bump(x, y = 0) {
      run();
      s.va += (Math.abs(x) - Math.abs(y)) * -9 * most * 5;
    },
    rest() {
      last = null;
      speed = { x: 0, y: 0 };
      run();
    },
    speed: () => ({ ...speed }),
  };
}

/**
 * A handle of clear glass that is pulled along a line. The quicker it goes,
 * the wider it is drawn out and the more it leans back; let go, it swings to
 * rest. It stretches from its transform-origin, so what it points at stays
 * exactly where it is.
 *
 *   const handle = pulledHandle(el);
 *   handle.move(x, time)   the pointer is here
 *   handle.rest()          let go
 */
export function pulledHandle(el) {
  let [pull, speed, wish, frame, then, last] = [0, 0, 0, 0, 0, null];
  function step(now) {
    for (let left = Math.min(0.05, (now - then) / 1000); left > 0; left -= 0.008) {
      [pull, speed] = springStep(pull, speed, wish, Math.min(0.008, left), { stiff: 26, damping: 0.32 });
    }
    then = now;
    wish *= 0.84; // no news from the pointer: it is slowing down
    if (Math.abs(pull) + Math.abs(wish) < 0.004 && Math.abs(speed) < 0.05) {
      el.style.removeProperty("transform");
      [pull, speed, wish, frame] = [0, 0, 0, 0];
      return;
    }
    const much = Math.abs(pull);
    el.style.setProperty("transform", `skewX(${(-pull * 5).toFixed(2)}deg) scale(${(1 + much * 0.6).toFixed(3)}, ${(1 - much * 0.06).toFixed(3)})`, "important");
    frame = requestAnimationFrame(step);
  }
  return {
    move(x, time) {
      if (last && time > last.time) wish = Math.max(-1, Math.min(1, wish * 0.5 + ((x - last.x) / (time - last.time)) * 0.6));
      last = { x, time };
      if (frame || reducedMotion()) return;
      then = performance.now();
      frame = requestAnimationFrame(step);
    },
    rest() {
      last = null;
      wish = 0;
    },
  };
}

// ─── Keys ────────────────────────────────────────────────────────────

/** Elements whose going is somebody's work already, and until when. */
const handled = new WeakMap();
/** For motion that is not made here: what is hidden after it needs no other. */
export const handles = (el, ms = 600) => void handled.set(el, performance.now() + ms);

const QUIET_AT_FIRST = 500; // a page that is just being put together does not jump about
const LARGEST = { width: 900, height: 620 }; // a whole view is no part
const MOST = 12;

/**
 * Whatever is shown or hidden in `root` with `hidden` comes and goes as jelly,
 * now and later, without a word where it happens; what lies beside it glides
 * to its new place. Left alone: what is moved by its own code already, what is
 * in something that was not there either, whole views, and [data-still].
 *
 * The change is seen before it is painted. So both states can be measured, and
 * what goes keeps its place for the moment it takes: only its look, to every
 * script it is hidden at once.
 */
function softParts(root) {
  const since = performance.now();
  const going = new Map(); // element → puts it back
  const boxOf = (el) => el.getBoundingClientRect();
  const sees = new MutationObserver((list) => {
    const was = new Map();
    for (const { target, oldValue } of list) if (!was.has(target)) was.set(target, oldValue !== null);
    if (reducedMotion() || document.hidden || performance.now() - since < QUIET_AT_FIRST) return;
    const now = performance.now();
    const all = [...was].filter(([el, hid]) => hid !== el.hidden && el.isConnected);
    const seen = new Set(all.map(([el]) => el));
    const parts = [];
    for (const [el, hid] of all) {
      going.get(el)?.();
      if (el.closest("[data-still]") || el.matches("i, input, canvas, video, iframe, [popover]") || handled.get(el) > now) continue;
      if (el.getAnimations().some((a) => a.id)) continue; // its own code moves it
      let up = el.parentElement;
      while (up && !seen.has(up)) up = up.parentElement;
      if (!up) parts.push([el, hid]);
    }
    if (!parts.length || parts.length > MOST) return;
    // As it was, for as long as it takes to look; nothing of it is painted.
    for (const [el, hid] of parts) el.hidden = hid;
    const beside = new Map();
    for (const [el] of parts) {
      const kids = el.parentElement ? [...el.parentElement.children] : [];
      if (kids.length <= MOST * 2) for (const kid of kids) if (!seen.has(kid) && kid.offsetWidth) beside.set(kid, boxOf(kid));
    }
    const places = new Map();
    for (const [el, hid] of parts) {
      if (hid || !el.offsetWidth || el.offsetHeight > HOLDS_WORDS) continue;
      const css = getComputedStyle(el);
      places.set(el, { display: css.display, position: css.position, left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    }
    for (const [el, hid] of parts) el.hidden = !hid;
    for (const [kid, a] of beside) {
      if (!kid.offsetWidth || kid.getAnimations().some((m) => m.id)) continue;
      const b = boxOf(kid);
      const [dx, dy] = [a.left - b.left, a.top - b.top];
      if (Math.hypot(dx, dy) > 1 && Math.hypot(dx, dy) < 500) kid.animate({ translate: [`${dx}px ${dy}px`, "0 0"] }, { duration: 460, easing: SPRING, composite: "add" });
    }
    let nth = 0;
    for (const [el, hid] of parts) {
      if (hid) {
        const { width, height } = boxOf(el);
        // Made ready out of sight, it stays there: its arrival would show it.
        if (width && width <= LARGEST.width && height <= LARGEST.height && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) jellyIn(el, { from: "0.6 0.4", duration: 560, delay: Math.min(120, 18 * nth++) });
        continue;
      }
      const at = places.get(el);
      if (!at) continue;
      const kept = el.getAttribute("style");
      const lies = at.position === "static" || at.position === "relative" ? { position: "absolute", left: `${at.left}px`, top: `${at.top}px`, right: "auto", bottom: "auto", width: `${at.width}px`, height: `${at.height}px`, margin: "0" } : {};
      for (const [name, value] of Object.entries({ display: at.display, "pointer-events": "none", ...lies })) el.style.setProperty(name, value, "important");
      const back = () => {
        if (going.get(el) !== back) return;
        going.delete(el);
        for (const a of el.getAnimations()) if (a.id === ID) a.cancel();
        kept === null ? el.removeAttribute("style") : el.setAttribute("style", kept);
      };
      going.set(el, back);
      jellyOut(el, { to: "0.6 0.4", duration: 200 }).then(back);
    }
    sees.takeRecords(); // our own looking
  });
  sees.observe(root === document ? document.documentElement : root, { subtree: true, attributes: true, attributeFilter: ["hidden"], attributeOldValue: true });
}

const KEYS = 'button, summary, a[href], [role="button"], [role="switch"], [role="tab"], [role="radio"], [role="option"], [role="menuitem"], .btn, .ss-tinted, [data-soft]';

const felt = new WeakSet(); // presses, by the innermost of two roots

/**
 * Every key in `root` gives under a press, flat and wide, and swings back
 * when it is let go: one listener for all of them, now and later. A key can
 * stay out of it with data-firm, or have what it lies on give in its place
 * with data-gives. With it comes how parts are shown and hidden (softParts).
 */
export function softKeys(root) {
  softParts(root);
  let held = null; // { key, press, x, y }
  const keyOf = (e) => {
    for (const n of e.composedPath()) {
      if (n === root) break;
      if (!n.matches?.(KEYS)) continue;
      if (n.closest("[data-firm]") || n.disabled || n.getAttribute("aria-disabled") === "true") return null;
      return "gives" in n.dataset ? n.parentElement : n;
    }
    return null;
  };
  const down = (e) => {
    if (e.button || felt.has(e)) return;
    felt.add(e);
    const key = keyOf(e);
    if (!key || reducedMotion()) return;
    const { x, y } = giveOf(key.offsetWidth || 32, key.offsetHeight || 32);
    for (const a of key.getAnimations()) if (a.id === "wobble") a.cancel();
    held = { key, x, y, press: play(key, { scale: ["1 1", `${1 + x} ${1 - y}`] }, { duration: 110, easing: "ease-out", fill: "forwards", composite: "add" }, "press") };
  };
  const up = () => {
    if (!held) return;
    const { key, press, x, y } = held;
    held = null;
    press.cancel();
    if (!key.isConnected) return;
    // From where it is pressed to, past its own height, and to rest.
    play(key, [{ scale: `${1 + x} ${1 - y}`, easing: EASE.inOut }, ...swings(-x * 0.8, y * 0.9, [0.24, 0.48, 0.72])], { duration: 560, composite: "add" }, "wobble");
  };
  root.addEventListener("pointerdown", down, { passive: true, capture: true });
  for (const type of ["pointerup", "pointercancel", "dragstart"]) root.addEventListener(type, up, { passive: true, capture: true });
  // Let go somewhere else entirely
  (root.ownerDocument || root).defaultView?.addEventListener("pointerup", up, { passive: true, capture: true });
  root.addEventListener(
    "click",
    (e) => {
      if (e.detail || felt.has(e)) return; // a pointer's click has been felt already
      felt.add(e);
      const key = keyOf(e);
      if (!key || reducedMotion()) return;
      const { x, y } = giveOf(key.offsetWidth || 32, key.offsetHeight || 32);
      wobble(key, { x, y: -y, duration: 520 });
    },
    { passive: true, capture: true },
  );
}
