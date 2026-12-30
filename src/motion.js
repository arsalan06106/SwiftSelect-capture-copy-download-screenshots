/**
 * SwiftSelect motion · the one module every script animates through.
 *
 * Used by the extension pages (src/pageKit.js, gallery, converter), the
 * capture UI on web pages (src/ui.js, src/peek.js, bundled into the
 * content script) and anything else that moves. The CSS side of the same
 * system is design/tokens.css; the curves here are the same curves.
 *
 * What things are made of, and how that moves, is src/jelly.js; this is what
 * is done with it.
 *
 *   reducedMotion()         prefers-reduced-motion, safe anywhere
 *   motionToken(4, "out")   a duration + easing read from the CSS tokens
 *   morph(el, mutate)       spring an element to its new size after a change
 *   flip(els, mutate)       FLIP a set of elements to their new places
 *   liquidEnter(el)         a transient glass surface arrives (toasts, status)
 *   liquidLeave(el)         …and leaves
 *   turnInto(el, mutate)    a message becomes the next one: same glass, new words
 *   tileArrive(tile)        a message's icon tile fades in with its glyph, as one piece
 *                           (arrive and morph of every toast, gallery and web)
 *
 * Arriving, a surface swells out of a drop and swings to rest; its contents
 * follow in reading order. Leaving, it is drawn back into one.
 *
 * Only transform and opacity animate (no blur, no size), so the frosted
 * backdrop never flickers.
 * Individual `translate` / `scale` properties are used so callers keep
 * their own `transform` (the status pill centres itself with it).
 */
import { FLOW, JELLY, JELLY_BIG, SPRING, jellyIn, jellyOut, reducedMotion, swings, EASE, handles } from "./jelly.js";

export { reducedMotion };

const ID = "lq";
const reduced = reducedMotion;

/**
 * Motion for scripts, read from the same tokens as the CSS, so a Web
 * Animation and a CSS transition of the same kind always match.
 *   motionToken(4, "out")  ->  { duration: 360, easing: "linear(0, 0.024, …)" }
 * Durations are 1-6, easings: standard | out | in | in-out | snap | pop |
 * spring | jelly. Under reduced motion the token durations are 1 ms.
 */
export function motionToken(step = 4, ease = "spring") {
  const cs = getComputedStyle(document.documentElement);
  const raw = cs.getPropertyValue(`--ss-dur-${step}`).trim();
  const duration = raw.endsWith("ms") ? parseFloat(raw) : raw.endsWith("s") ? parseFloat(raw) * 1000 : 0;
  // Named in full: the build leaves out tokens no source names.
  const name = { spring: "--ss-spring", jelly: "--ss-jelly" }[ease] || `--ss-ease-${ease}`;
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
      { duration, easing: JELLY_BIG },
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
        { duration: Math.round(duration * 0.9), easing: JELLY },
      );
    }
  }
}

/**
 * Animate a set of elements from where they were to where they are after
 * `mutate` (FLIP), on the spring. Used where items appear, leave or reorder.
 */
export function flip(elements, mutate, { duration = 560, easing = SPRING } = {}) {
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
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration, easing, composite: "add" });
  }
}

/** The surface's contents, which surface one after another. */
function contentsOf(el) {
  return [...el.children];
}

function cancelOurs(el) {
  for (const a of el.getAnimations({ subtree: true })) {
    if (a.id === ID || a.id === "jelly") a.cancel();
  }
}

/**
 * Bring a surface in. Call after it is in the DOM at its final size.
 *
 * A drop of glass rises a short way and swells to its full width, then its
 * height; its contents follow a beat later in reading order. No band of
 * light crosses it: a flash on arrival read as a glitch, not as glass. Only
 * transform and opacity move, so the frosted backdrop never flickers.
 */
export function liquidEnter(el, { from = "below", tile = null } = {}) {
  if (!el || !el.isConnected) return;
  cancelOurs(el);
  el.querySelectorAll(":scope > .lq-sheen").forEach((n) => n.remove());
  const kids = contentsOf(el).filter((k) => k !== tile && !k.classList?.contains("ss-toast-tile"));
  if (reduced()) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "linear" }).id = ID;
    return;
  }
  if (tile) tileArrive(tile, { delay: 90 });
  jellyIn(el, { from: "0.7 0.5", shift: `0 ${from === "above" ? -14 : 14}px` });
  kids.forEach((kid, i) => {
    kid.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: 420,
        delay: 110 + i * 40,
        easing: SPRING,
        fill: "backwards",
      },
    ).id = ID;
  });
}

/**
 * Take a surface away. Resolves when it is gone. One calm motion: a breath
 * in, then the glass draws together and drifts back the way it came, its
 * contents fading a beat ahead.
 */
export function liquidLeave(el, { to = "below", tile = null } = {}) {
  return new Promise((resolve) => {
    if (!el || !el.isConnected) return resolve();
    cancelOurs(el);
    const r = reduced();
    if (!r) {
      const kids = contentsOf(el).filter((k) => !k.classList?.contains("lq-sheen") && k !== tile && !k.classList?.contains("ss-toast-tile"));
      kids.forEach((kid) => {
        kid.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 140,
          easing: EASE.in,
          fill: "forwards",
        }).id = ID;
      });
      if (tile) {
        tile.animate([{ scale: "1", opacity: 1 }, { scale: "0.6", opacity: 0 }], {
          duration: 170,
          easing: EASE.in,
          fill: "forwards",
        }).id = ID;
      }
    }
    jellyOut(el, { to: "0.78 0.5", shift: `0 ${to === "above" ? -10 : 10}px`, duration: 280 }).then(resolve);
  });
}

/**
 * One message becomes the next in the same piece of glass. It stretches or
 * draws in to its new width on the spring, thinning a little as it goes, the
 * way a drop does. The tile stays where it is and changes colour; the old
 * words lift away as the new ones come up under them; keys that are gone
 * shrink, new ones pop in one after another. Whatever `mutate` leaves in the
 * box is not touched at all.
 */
export function turnInto(el, mutate) {
  if (!el?.isConnected || !el.offsetWidth || reduced()) return mutate();
  for (const old of el.querySelectorAll(":scope > .is-was")) old.remove();
  // Where it is now, mid-way through an earlier turn included.
  const from = el.getBoundingClientRect();
  const was = [...el.children].map((child) => {
    const tones = getComputedStyle(child);
    return { child, r: child.getBoundingClientRect(), a: tones.getPropertyValue("--tone-a"), b: tones.getPropertyValue("--tone-b") };
  });
  for (const a of el.getAnimations()) if (a.id === "turn" || a.id === ID) a.cancel();
  mutate();
  const stayed = new Set(was.map((w) => w.child));
  const fresh = [...el.children].filter((child) => !stayed.has(child));
  const to = el.getBoundingClientRect();
  const isTile = (child) => child.matches(".ss-toast-tile, .qs-status-icon");
  const isKey = (child) => child.tagName === "BUTTON";
  const play = (what, frames, timing) => {
    const anim = what.animate(frames, timing);
    anim.id = "turn";
    return anim;
  };

  const stretch = to.width - from.width;
  const settle = { duration: 660, easing: JELLY_BIG };
  for (const { child, r, a, b } of was.reverse()) {
    if (child.parentNode === el) {
      // It stays: it glides to its new place at the pace of the glass.
      const by = r.left - from.left - (child.getBoundingClientRect().left - to.left);
      if (Math.abs(by) > 1) play(child, { translate: [`${by}px 0`, "0 0"] }, settle);
      continue;
    }
    child.classList.add("is-was");
    child.inert = true;
    const place = { position: "absolute", left: `${r.left - from.left}px`, top: `${r.top - from.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", "z-index": isTile(child) ? "2" : "0", "pointer-events": "none", "--tone-a": a, "--tone-b": b };
    for (const [name, value] of Object.entries(place)) child.style.setProperty(name, value, "important");
    el.prepend(child);
    const gone = isTile(child)
      ? play(child, { opacity: [1, 0] }, { duration: 300, easing: "ease-in-out", fill: "forwards" })
      : isKey(child)
        ? play(child, { opacity: [1, 0], scale: ["1", "0.5"], translate: ["0 0", `${Math.min(0, stretch)}px 0`] }, { duration: 150, easing: "ease-in", fill: "forwards" })
        : play(child, { opacity: [1, 0], translate: ["0 0", "0 -9px"] }, { duration: 130, easing: "ease-in", fill: "forwards" });
    if (isTile(child)) for (const glyph of child.children) play(glyph, { opacity: [1, 0], scale: ["1", "0.6"] }, { duration: 150, easing: "ease-in", fill: "forwards" });
    gone.onfinish = gone.oncancel = () => child.remove();
    setTimeout(() => child.remove(), 700); // a covered window finishes nothing
  }

  if (Math.abs(stretch) > 1 || Math.abs(to.height - from.height) > 1) {
    play(el, { width: [`${from.width}px`, `${to.width}px`], height: [`${from.height}px`, `${to.height}px`] }, settle);
  }
  // Its volume stays the same: wider is flatter, narrower is taller.
  const thin = Math.min(0.1, 0.03 + Math.abs(stretch) / 2200) * (stretch < 0 ? -0.8 : 1);
  play(el, [{ scale: "1 1", easing: "ease-out" }, ...swings(0, -thin)], { duration: 660 });

  let nth = 0;
  for (const child of fresh) {
    if (isTile(child)) continue; // under the old one, which clears to show it
    if (isKey(child)) play(child, [{ scale: "0.4", opacity: 0 }, { opacity: 1, offset: 0.35 }, { scale: "1", opacity: 1 }], { duration: 560, delay: 140 + nth++ * 55, easing: JELLY, fill: "backwards" });
    else {
      // At its full width from the start: no dots at the end while it opens.
      child.style.flexShrink = "0";
      const rise = play(child, { opacity: [0, 1], translate: ["0 10px", "0 0"] }, { duration: 460, delay: 90, easing: SPRING, fill: "backwards" });
      rise.onfinish = rise.oncancel = () => (child.style.flexShrink = "");
    }
  }
}

/**
 * A message's icon tile arrives with its glyph, as one piece: it swells and
 * swings to rest. An empty disc first and the glyph a beat later read as a
 * blink. Used when a toast or the status pill arrives and whenever the pill
 * morphs to a new message.
 */
export function tileArrive(tile, { delay = 0 } = {}) {
  if (!tile || !tile.isConnected || reduced()) return;
  for (const a of tile.getAnimations({ subtree: true })) if (a.id === `${ID}-tile`) a.cancel();
  const pop = tile.animate(
    [
      { scale: "0.6", opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { scale: "1", opacity: 1 },
    ],
    { duration: 560, delay, easing: JELLY, fill: "backwards" },
  );
  pop.id = `${ID}-tile`;
}

/** Clear any fill-forwards state left by liquidLeave (when a surface is reused). */
export function liquidReset(el) {
  if (el) cancelOurs(el);
}

/**
 * Show or hide a block in place: it opens to its height and fades in, or
 * folds away and fades out, and whatever sits below glides with it instead
 * of jumping. Safe to call again mid-way (the fold reverses from where it
 * is). `instant` skips the motion (first render, reduced motion).
 */
export function reveal(el, show, { instant = false, duration = 380 } = {}) {
  if (!el) return;
  const want = !!show;
  const running = el._revealAnim;
  if (!running && el.hidden === !want) return;
  if (running && el._revealWant === want) return;
  const from = running ? el.getBoundingClientRect().height : null;
  running?.cancel();
  el._revealAnim = null;
  el._revealWant = want;
  if (instant || reducedMotion() || !el.isConnected) {
    el.hidden = !want;
    return;
  }
  el.hidden = false;
  const cs = getComputedStyle(el);
  const full = {
    height: `${el.getBoundingClientRect().height}px`,
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
    marginTop: cs.marginTop,
    marginBottom: cs.marginBottom,
    opacity: 1,
  };
  // The gap its parent keeps round it goes as well.
  const { display, flexDirection, rowGap } = getComputedStyle(el.parentElement || el);
  const gap = /grid/.test(display) || (/flex/.test(display) && flexDirection === "column") ? parseFloat(rowGap) || 0 : 0;
  const shut = {
    height: "0px",
    paddingTop: "0px",
    paddingBottom: "0px",
    marginTop: `${-gap}px`,
    marginBottom: "0px",
    opacity: 0,
  };
  const start = want ? { ...shut, ...(from != null ? { height: `${from}px`, opacity: 0.5 } : {}) } : { ...full, ...(from != null ? { height: `${from}px` } : {}) };
  handles(el, duration + 300);
  const anim = el.animate([{ ...start, overflow: "clip" }, { ...(want ? full : shut), overflow: "clip" }], {
    duration,
    easing: FLOW,
  });
  el._revealAnim = anim;
  const done = () => {
    if (el._revealAnim !== anim) return;
    el._revealAnim = null;
    if (!want) el.hidden = true;
  };
  anim.finished.then(done, () => {});
}
