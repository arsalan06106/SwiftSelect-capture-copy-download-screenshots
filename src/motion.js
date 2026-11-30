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
 *
 * Arriving, a surface is a drop of glass first: it rises out of nothing,
 * overshoots a touch like surface tension catching it, then stretches
 * sideways into its full shape while a band of light crosses the glass.
 * Its contents surface one after another as the lens opens. Leaving is the
 * same idea in reverse and much faster.
 *
 * Only transform, opacity, filter and the size of small elements animate.
 * Individual `translate` / `scale` properties are used so callers keep
 * their own `transform` (the status pill centres itself with it).
 */

export const SPRING =
  "linear(0, 0.006, 0.025 2.8%, 0.101 6.1%, 0.539 18.9%, 0.721 25.3%, 0.849 31.5%, 0.937 38.1%, 0.968 41.8%, 0.991 45.7%, 1.006 50.1%, 1.015 55%, 1.017 63.9%, 1.001 85.4%, 1)";
export const SPRING_BOUNCE =
  "linear(0, 0.009, 0.035 2.1%, 0.141 4.4%, 0.723 12.9%, 0.938 16.7%, 1.017 19.4%, 1.067, 1.099 24.3%, 1.108 26%, 1.1, 1.083 30.4%, 1.019 38.4%, 0.996 42.6%, 0.984 46.9%, 0.986 52.7%, 1.001 65.8%, 1)";
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.75, 0)";
const SNAP = "cubic-bezier(0.32, 0.72, 0, 1)";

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

/** Children that carry content (the glint is ours and moves on its own). */
function contentsOf(el) {
  return [...el.children].filter((c) => !c.classList.contains("lq-glint"));
}

function cancelOurs(el) {
  for (const a of el.getAnimations({ subtree: true })) {
    if (a.id === ID) a.cancel();
  }
}

/**
 * One band of light across the glass, left to right, as the lens settles.
 * The element must clip its overflow (both callers do).
 */
function glint(el, delay) {
  const g = document.createElement("i");
  g.className = "lq-glint";
  g.setAttribute("aria-hidden", "true");
  el.appendChild(g);
  const a = g.animate(
    [
      { transform: "translateX(-120%) skewX(-18deg)", opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { opacity: 1, offset: 0.7 },
      { transform: "translateX(220%) skewX(-18deg)", opacity: 0 },
    ],
    { duration: 900, delay, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" },
  );
  a.id = ID;
  const drop = () => g.remove();
  a.onfinish = drop;
  a.oncancel = drop;
}

/**
 * Bring a surface in. Call after it is in the DOM and laid out at its
 * final size. Returns nothing; it is safe to call again or to call
 * liquidLeave() at any point, which takes over from wherever it is.
 */
export function liquidEnter(el, { from = "below", sheen = true } = {}) {
  if (!el || !el.isConnected) return;
  cancelOurs(el);
  const kids = contentsOf(el);
  if (reduced()) {
    const a = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "linear" });
    a.id = ID;
    return;
  }

  const r = el.getBoundingClientRect();
  const w = r.width;
  const h = r.height;
  const dy = from === "above" ? -22 : 22;

  // 1. The drop: rises from blur, overshoots on surface tension.
  el.animate(
    [
      { opacity: 0, scale: "0.42", translate: `0 ${dy}px`, filter: "blur(10px)" },
      { opacity: 1, offset: 0.35 },
      { opacity: 1, scale: "1", translate: "0 0", filter: "blur(0px)" },
    ],
    { duration: 520, easing: SPRING_BOUNCE },
  ).id = ID;

  // 2. The lens opens: drop-wide to full width, on the damped spring.
  //    Skipped for surfaces that are already roughly square.
  if (w > h * 1.25) {
    el.animate([{ width: `${h}px` }, { width: `${w}px` }], {
      duration: 640,
      delay: 110,
      easing: SPRING,
      fill: "backwards",
    }).id = ID;
  }

  // 3. Contents surface in reading order: the icon tile springs, the words
  //    come up out of a soft focus, buttons pop.
  kids.forEach((kid, i) => {
    const isText = !kid.matches("button, svg, .icon, [class*='icon']");
    const frames = isText
      ? [
          { opacity: 0, transform: "translateX(-6px)", filter: "blur(5px)" },
          { opacity: 1, transform: "none", filter: "blur(0px)" },
        ]
      : [
          { opacity: 0, transform: "scale(0.45) rotate(-24deg)" },
          { opacity: 1, transform: "none" },
        ];
    kid.animate(frames, {
      duration: isText ? 420 : 560,
      delay: 140 + i * 55,
      easing: isText ? EASE_OUT : SPRING_BOUNCE,
      fill: "backwards",
    }).id = ID;
  });

  if (sheen) glint(el, 260);
}

/**
 * Take a surface away. Resolves when it is gone (or at once under reduced
 * motion). The caller removes or hides the element afterwards.
 */
export function liquidLeave(el, { to = "below" } = {}) {
  return new Promise((resolve) => {
    if (!el || !el.isConnected) return resolve();
    cancelOurs(el);
    if (reduced()) {
      const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
      a.id = ID;
      a.onfinish = () => resolve();
      return;
    }
    const r = el.getBoundingClientRect();
    const w = r.width;
    const h = r.height;
    const dy = to === "above" ? -14 : 14;

    // Contents sink first so the glass is empty when it closes.
    contentsOf(el).forEach((kid, i, all) => {
      kid.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.86)" }], {
        duration: 140,
        delay: (all.length - 1 - i) * 18,
        easing: EASE_IN,
        fill: "forwards",
      }).id = ID;
    });

    // The lens pulls back into a drop…
    if (w > h * 1.25) {
      el.animate([{ width: `${w}px` }, { width: `${h}px` }], {
        duration: 260,
        delay: 60,
        easing: SNAP,
        fill: "forwards",
      }).id = ID;
    }
    // …and the drop evaporates.
    const out = el.animate(
      [
        { opacity: 1, scale: "1", translate: "0 0", filter: "blur(0px)" },
        { opacity: 1, scale: "0.97", translate: "0 0", filter: "blur(0px)", offset: 0.45 },
        { opacity: 0, scale: "0.3", translate: `0 ${dy}px`, filter: "blur(8px)" },
      ],
      { duration: 380, easing: "cubic-bezier(0.45, 0, 0.55, 1)", fill: "forwards" },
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

/** Clear any fill-forwards state left by liquidLeave (when a surface is reused). */
export function liquidReset(el) {
  if (el) cancelOurs(el);
}
