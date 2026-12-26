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
 *   jellyIn, jellyOut      a surface appears and goes
 *   wobble(el, by)         something bumped into it
 *   glide(row, chosen)     the drop under what is chosen runs to the next one
 *   pullPill(el, dx, dy)   …and is pulled along like this
 *   softBody(el)           it is being carried by the pointer
 *   softKeys(root)         every key in there gives under a press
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
        { opacity: 0, scale: "0.93 0.93", translate: half(shift), easing: "cubic-bezier(0.16, 0.84, 0.3, 1)" },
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
      { opacity: 0, scale: from, translate: shift, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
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
  const calm = !into && el.offsetHeight > HOLDS_WORDS;
  const time = calm ? Math.min(duration, 200) : duration;
  const frames = calm
    ? [{ opacity: 1, scale: "1 1", translate: "0 0", easing: "cubic-bezier(0.4, 0, 1, 1)" }, { opacity: 0, scale: "0.95 0.95", translate: half(shift) }]
    : [
        { opacity: 1, scale: "1 1", translate: "0 0", easing: "ease-out" },
        { opacity: 1, scale: "1.015 1.03", translate: "0 0", offset: 0.26, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
        { opacity: 0, scale: to, translate: shift },
      ];
  const anim = reducedMotion() ? play(el, { opacity: [1, 0] }, { duration: 100, fill: "forwards" }) : play(el, around(el, frames), { duration: time, fill: "forwards" });
  // A window that is covered draws nothing, and its animations never end.
  return Promise.race([anim.finished.catch(() => {}), new Promise((r) => setTimeout(r, time + 260))]);
}

/** A bump: positive `x` stretches it sideways first, and so flattens it. */
export function wobble(el, { x = 0.05, y = -x * 0.8, duration = 620, delay = 0 } = {}) {
  if (!el?.isConnected || reducedMotion()) return null;
  return play(el, around(el, [{ scale: "1 1", easing: "ease-out" }, ...swings(x, y)]), { duration, delay, composite: "add" }, "wobble");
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
  const ready = pill.classList.contains("is-ready");
  pill.classList.toggle("is-still", still || !ready);
  for (const [name, v] of Object.entries({ x, y, w: active.offsetWidth, h: active.offsetHeight })) pill.style.setProperty(`--pill-${name}`, `${v}px`);
  // On a bar of one line it is taller than the bar (design/parts.css, 3).
  const one = Math.abs(row.offsetHeight - active.offsetHeight - 2 * y) < 5;
  pill.style.setProperty("--pill-over", `${one ? Math.max(0, y) + 2 : 0}px`);
  // At either end it lies over the end of the bar too, or that shows beside it as a second edge.
  // It grows as much on its other side, so that its words stay in its middle.
  const right = row.offsetWidth - x - active.offsetWidth;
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

const KEYS = 'button, summary, a[href], [role="button"], [role="switch"], [role="tab"], [role="radio"], [role="option"], [role="menuitem"], .btn, .ss-tinted, [data-soft]';

const felt = new WeakSet(); // presses, by the innermost of two roots

/**
 * Every key in `root` gives under a press, flat and wide, and swings back
 * when it is let go: one listener for all of them, now and later. A key can
 * stay out of it with data-firm, or have what it lies on give in its place
 * with data-gives.
 */
export function softKeys(root) {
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
    play(key, [{ scale: `${1 + x} ${1 - y}`, easing: "cubic-bezier(0.3, 0, 0.5, 1)" }, ...swings(-x * 0.8, y * 0.9, [0.24, 0.48, 0.72])], { duration: 560, composite: "add" }, "wobble");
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
