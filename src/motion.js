/**
 * SwiftSelect motion · the one module every script animates through.
 *
 * Used by the extension pages (src/pageKit.js, gallery, converter), the
 * capture UI on web pages (src/ui.js, src/peek.js, bundled into the
 * content script) and anything else that moves. The CSS side of the same
 * system is design/tokens.css; the curves here are the same curves.
 *
 *   SPRING, SPRING_BOUNCE   the two springs (--ss-spring, --ss-spring-bounce)
 *   reducedMotion()         prefers-reduced-motion, safe anywhere
 *   motionToken(4, "out")   a duration + easing read from the CSS tokens
 *   morph(el, mutate)       spring an element to its new size after a change
 *   flip(els, mutate)       FLIP a set of elements to their new places
 *   liquidEnter(el)         a transient glass surface arrives (toasts, status)
 *   liquidLeave(el)         …and leaves
 *   tileArrive(tile)        a message's icon tile fades in with its glyph, as one piece
 *                           (arrive and morph of every toast, gallery and web)
 *
 * Arriving, a surface is a drop of glass that rises and springs open into
 * the lens, a band of light crossing it as it lands; its contents follow in
 * reading order. Leaving, the contents sink, the lens draws in on itself
 * and evaporates.
 *
 * Only transform and opacity animate (no blur, no size), so the frosted
 * backdrop never flickers.
 * Individual `translate` / `scale` properties are used so callers keep
 * their own `transform` (the status pill centres itself with it).
 */

export const SPRING =
  "linear(0, 0.006, 0.025 2.8%, 0.101 6.1%, 0.539 18.9%, 0.721 25.3%, 0.849 31.5%, 0.937 38.1%, 0.968 41.8%, 0.991 45.7%, 1.006 50.1%, 1.015 55%, 1.017 63.9%, 1.001 85.4%, 1)";
export const SPRING_BOUNCE =
  "linear(0, 0.009, 0.035 2.1%, 0.141 4.4%, 0.723 12.9%, 0.938 16.7%, 1.017 19.4%, 1.067, 1.099 24.3%, 1.108 26%, 1.1, 1.083 30.4%, 1.019 38.4%, 0.996 42.6%, 0.984 46.9%, 0.986 52.7%, 1.001 65.8%, 1)";
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

const ID = "lq";

export function reducedMotion() {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
const reduced = reducedMotion;

/**
 * Motion for scripts, read from the same tokens as the CSS, so a Web
 * Animation and a CSS transition of the same kind always match.
 *   motionToken(4, "out")  ->  { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
 * Durations are 1-6, easings: standard | out | in | in-out | snap | pop |
 * spring | spring-bounce. Under reduced motion the token durations are 1 ms.
 */
export function motionToken(step = 4, ease = "spring") {
  const cs = getComputedStyle(document.documentElement);
  const raw = cs.getPropertyValue(`--ss-dur-${step}`).trim();
  const duration = raw.endsWith("ms") ? parseFloat(raw) : raw.endsWith("s") ? parseFloat(raw) * 1000 : 0;
  const name = ease === "spring" || ease === "spring-bounce" ? `--ss-${ease}` : `--ss-ease-${ease}`;
  return { duration: Number.isFinite(duration) ? duration : 0, easing: cs.getPropertyValue(name).trim() || "ease" };
}

/**
 * Change an element's contents and let it spring to its new size: the box
 * goes from its old width/height to the new one while the new contents
 * rise in. `mutate` makes the change synchronously.
 */
export function morph(el, mutate, { duration = 600, contents = true } = {}) {
  if (!el || !el.isConnected || reducedMotion() || el.offsetParent === null) {
    mutate();
    return;
  }
  const a = el.getBoundingClientRect();
  mutate();
  const b = el.getBoundingClientRect();
  el.getAnimations().forEach((x) => x.id === "morph" && x.cancel());
  if (Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1) {
    const anim = el.animate(
      [
        { width: `${a.width}px`, height: `${a.height}px` },
        { width: `${b.width}px`, height: `${b.height}px` },
      ],
      { duration, easing: SPRING },
    );
    anim.id = "morph";
  }
  if (contents) {
    for (const child of el.children) {
      child.animate(
        [
          { opacity: 0, transform: "translateY(5px) scale(0.92)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: Math.round(duration * 0.75), easing: SPRING_BOUNCE },
      );
    }
  }
}

/**
 * Animate a set of elements from where they were to where they are after
 * `mutate` (FLIP), on the spring. Used where items appear, leave or reorder.
 */
export function flip(elements, mutate, { duration = 560 } = {}) {
  const list = [...elements].filter(Boolean);
  if (reducedMotion()) {
    mutate();
    return;
  }
  const first = new Map(list.map((el) => [el, el.getBoundingClientRect()]));
  mutate();
  for (const el of list) {
    if (!el.isConnected) continue;
    const a = first.get(el);
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration, easing: SPRING, composite: "add" });
  }
}

/** The surface's contents, which surface one after another. */
function contentsOf(el) {
  return [...el.children];
}

function cancelOurs(el) {
  for (const a of el.getAnimations({ subtree: true })) {
    if (a.id === ID) a.cancel();
  }
}

/**
 * A soft band of light that crosses the glass once, the same drifting light
 * that runs through the full-page progress line. Only for positioned
 * surfaces (a static one would let it escape).
 */
function sweep(el, { delay = 120, duration = 900 } = {}) {
  try {
    const pos = getComputedStyle(el).position;
    if (pos === "static") return;
    el.querySelectorAll(":scope > .lq-sheen").forEach((n) => n.remove());
    const band = document.createElement("span");
    band.className = "lq-sheen";
    band.setAttribute("aria-hidden", "true");
    band.style.cssText =
      "position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;z-index:2;";
    const light = document.createElement("i");
    light.style.cssText =
      "position:absolute;top:0;bottom:0;left:0;width:45%;" +
      "background:linear-gradient(100deg,transparent,rgb(255 255 255 / 0.42) 50%,transparent);";
    band.appendChild(light);
    el.appendChild(band);
    const run = light.animate(
      [
        { transform: "translateX(-110%)", opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { opacity: 1, offset: 0.7 },
        { transform: "translateX(240%)", opacity: 0 },
      ],
      { duration, delay, easing: "cubic-bezier(0.45, 0, 0.25, 1)", fill: "both" },
    );
    run.id = ID;
    const gone = () => band.remove();
    run.onfinish = gone;
    run.oncancel = gone;
  } catch {}
}

/**
 * Bring a surface in. Call after it is in the DOM at its final size.
 *
 * A drop of glass rises out of the page and opens into the lens: it starts
 * narrow and low, springs to full size (a whisper past it, then settles),
 * and a band of light crosses it once as it lands. Its contents surface a
 * beat later in reading order. Only transform and opacity move: animating
 * a blur or the width of a glass element makes its backdrop flicker.
 */
export function liquidEnter(el, { from = "below", tile = null } = {}) {
  if (!el || !el.isConnected) return;
  cancelOurs(el);
  const kids = contentsOf(el).filter((k) => k !== tile && !k.classList?.contains("lq-sheen"));
  if (reduced()) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "linear" }).id = ID;
    return;
  }
  if (tile) tileArrive(tile, { delay: 120 });
  const dy = from === "above" ? -18 : 18;
  el.animate(
    [
      { opacity: 0, translate: `0 ${dy}px`, scale: "0.78 0.62" },
      { opacity: 1, offset: 0.3 },
      { opacity: 1, translate: "0 0", scale: "1" },
    ],
    { duration: 620, easing: SPRING },
  ).id = ID;
  kids.forEach((kid, i) => {
    kid.animate(
      [
        { opacity: 0, transform: "translateY(6px)", filter: "blur(2px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" },
      ],
      {
        duration: 320,
        delay: 140 + i * 45,
        easing: EASE_OUT,
        fill: "backwards",
      },
    ).id = ID;
  });
  sweep(el, { delay: 180 });
}

/**
 * Take a surface away. Resolves when it is gone. The contents sink first,
 * last one first; then the lens draws in on itself (a slight squeeze
 * before it narrows) and evaporates as it sinks back toward where it came
 * from.
 */
export function liquidLeave(el, { to = "below", tile = null } = {}) {
  return new Promise((resolve) => {
    if (!el || !el.isConnected) return resolve();
    cancelOurs(el);
    const r = reduced();
    if (!r) {
      const kids = contentsOf(el).filter((k) => !k.classList?.contains("lq-sheen"));
      kids.reverse().forEach((kid, i) => {
        kid.animate(
          [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: "translateY(4px) scale(0.94)" },
          ],
          { duration: 150, delay: i * 22, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" },
        ).id = ID;
      });
      if (tile) {
        tile.animate([{ scale: "1", opacity: 1 }, { scale: "0.5", opacity: 0 }], {
          duration: 170,
          easing: "cubic-bezier(0.4, 0, 1, 1)",
          fill: "forwards",
        }).id = ID;
      }
    }
    const dy = to === "above" ? -14 : 14;
    const out = r
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" })
      : el.animate(
          [
            { opacity: 1, translate: "0 0", scale: "1" },
            { opacity: 1, translate: "0 -2px", scale: "1.015 0.97", offset: 0.28 },
            { opacity: 0, translate: `0 ${dy}px`, scale: "0.72 0.5" },
          ],
          { duration: 340, delay: 60, easing: "cubic-bezier(0.55, 0, 0.7, 0.2)", fill: "forwards" },
        );
    out.id = ID;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    out.onfinish = finish;
    out.oncancel = finish;
  });
}

/**
 * A message's icon tile arrives with its glyph, as one piece: a short fade
 * and a small rise in scale, no spin, no bounce, no stroke drawing. The old
 * pop (a turned drop springing past full size, then the glyph drawing
 * itself) showed an empty disc first and the glyph a beat later, which read
 * as a blink. Used when a toast or the status pill arrives and whenever the
 * pill morphs to a new message.
 */
export function tileArrive(tile, { delay = 0 } = {}) {
  if (!tile || !tile.isConnected || reduced()) return;
  for (const a of tile.getAnimations({ subtree: true })) if (a.id === `${ID}-tile`) a.cancel();
  const pop = tile.animate(
    [
      { scale: "0.82", opacity: 0 },
      { scale: "1", opacity: 1 },
    ],
    { duration: 260, delay, easing: EASE_OUT, fill: "backwards" },
  );
  pop.id = `${ID}-tile`;
}

/** Clear any fill-forwards state left by liquidLeave (when a surface is reused). */
export function liquidReset(el) {
  if (el) cancelOurs(el);
}
