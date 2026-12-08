/**
 * SwiftSelect toasts · the one toast for the whole extension.
 *
 * Every message the product shows (the gallery and popup, the Annotate
 * Studio, the status message on web pages) is built from these pieces and
 * styled by one stylesheet, design/toast.css:
 *
 *   toastKind(message, type)   what happened: success, saved, error, trash…
 *   toastTile(kind)            the round tile: a glyph that draws itself,
 *                              the countdown ring around it
 *   playTile(tile)             the tile arrives and acts out its outcome
 *                              (the check draws and gives a small pop, the
 *                              arrow drops into the tray, the error shakes)
 *   runRing(tile, ms)          the time left, draining round the tile
 *   showToast({...})           a complete stacked toast (pages, studio)
 *
 * The status message on web pages (src/ui.js setStatus) keeps its own
 * lifecycle, because it morphs in place from progress to result, but it is
 * built from toastTile / playTile / runRing and wears the same classes.
 */
import { liquidEnter, liquidLeave, flip, reducedMotion } from "./motion.js";

const SVG = "http://www.w3.org/2000/svg";

/** Outcome colours: [light end, deep end] of the tile's glass. */
export const TOAST_TONES = {
  success: ["#4cd98a", "#11a65a"],
  saved: ["#6aa6ff", "#2f62f0"],
  error: ["#ff8080", "#e5323b"],
  cancel: ["#b3b9c8", "#646d80"],
  info: ["#8fb2ff", "#6b57ef"],
  timer: ["#ffbd6e", "#f07a1a"],
  trash: ["#b3b9c8", "#646d80"],
  purge: ["#ff8080", "#e5323b"],
  star: ["#ffd060", "#ff8619"],
  restore: ["#6aa6ff", "#2f62f0"],
  copy: ["#4cd98a", "#11a65a"],
  annotated: ["#bf9cff", "#6a45f0"],
  color: ["#4cd98a", "#11a65a"],
};

/** One stroke glyph per outcome (24 × 24, drawn in white on the tile). */
export const TOAST_GLYPHS = {
  success: ["M5.5 12.5l4.2 4.2L18.5 7.5"],
  copy: ["M5.5 12.5l4.2 4.2L18.5 7.5"],
  color: ["M5.5 12.5l4.2 4.2L18.5 7.5"],
  saved: ["M12 4.5v10", "M7.8 10.6L12 14.8l4.2-4.2", "M5.5 19h13"],
  error: ["M12 6.5v7", "M12 17.6v.01"],
  cancel: ["M7.5 7.5l9 9", "M16.5 7.5l-9 9"],
  info: ["M12 11v6", "M12 7.4v.01"],
  timer: ["M12 3.8a8.2 8.2 0 1 1 0 16.4a8.2 8.2 0 1 1 0-16.4z", "M12 8v4.4l2.8 1.7"],
  trash: ["M4.8 7h14.4", "M9.6 7V5.4c0-.6.5-1.1 1.1-1.1h2.6c.6 0 1.1.5 1.1 1.1V7", "M6.6 7l.8 11.2c.1.9.8 1.6 1.7 1.6h5.8c.9 0 1.6-.7 1.7-1.6L17.4 7"],
  purge: ["M4.8 7h14.4", "M9.6 7V5.4c0-.6.5-1.1 1.1-1.1h2.6c.6 0 1.1.5 1.1 1.1V7", "M6.6 7l.8 11.2c.1.9.8 1.6 1.7 1.6h5.8c.9 0 1.6-.7 1.7-1.6L17.4 7"],
  star: ["M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"],
  restore: ["M4.8 12a7.2 7.2 0 1 0 2.1-5.1", "M4.6 4.6v3.6h3.6"],
  annotated: ["M16.4 4.1a2 2 0 0 1 2.9 2.9L8 18.3l-3.8.9.9-3.8z", "M13.5 20h6"],
};

/** What a message is about, from its words and the caller's type. */
export function toastKind(message = "", type = "") {
  const m = String(message);
  if (type === "error") return "error";
  if (/cancel|abort|stopp/i.test(m)) return "cancel";
  if (/#[0-9a-f]{6}\b/i.test(m) && /colou?r/i.test(m)) return "color";
  if (/forever|purg/i.test(m)) return "purge";
  if (/trash|deleted|cleared/i.test(m)) return "trash";
  if (/favou?rite/i.test(m)) return "star";
  if (/restor/i.test(m)) return "restore";
  if (type === "saved" || /download|saved/i.test(m)) return "saved";
  if (/renam|annotat|applied|look/i.test(m)) return "annotated";
  if (/timer|second/i.test(m) && type !== "success") return "timer";
  if (type === "info") return "info";
  return "success";
}

/**
 * The tile: a round pane of coloured glass holding the glyph, with a ring
 * around it for the time left. Glyph paths use pathLength 1 so every
 * stroke draws in the same time whatever its length.
 */
export function toastTile(kind = "success", { swatch = "" } = {}) {
  const k = TOAST_GLYPHS[kind] ? kind : "success";
  const [a, b] = TOAST_TONES[k] || TOAST_TONES.success;
  const tile = document.createElement("span");
  tile.className = "ss-toast-tile";
  tile.dataset.kind = k;
  tile.style.setProperty("--tone-a", a);
  tile.style.setProperty("--tone-b", b);
  if (swatch) tile.style.setProperty("--ss-swatch", swatch);

  const glyph = document.createElementNS(SVG, "svg");
  glyph.setAttribute("viewBox", "0 0 24 24");
  glyph.setAttribute("class", "ss-toast-glyph");
  glyph.setAttribute("aria-hidden", "true");
  for (const d of TOAST_GLYPHS[k]) {
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    p.setAttribute("pathLength", "1");
    glyph.appendChild(p);
  }

  const ring = document.createElementNS(SVG, "svg");
  ring.setAttribute("viewBox", "0 0 48 48");
  ring.setAttribute("class", "ss-toast-ring");
  ring.setAttribute("aria-hidden", "true");
  ring.innerHTML =
    '<circle class="ss-toast-ring-track" cx="24" cy="24" r="22.5" pathLength="1"/>' +
    '<circle class="ss-toast-ring-fill" cx="24" cy="24" r="22.5" pathLength="1"/>';


  tile.append(glyph, ring);
  return tile;
}

const OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

function tag(anim) {
  if (anim) anim.id = "ss-tile";
  return anim;
}

/**
 * The tile arrives and acts out what happened: it pops in, the glyph
 * draws stroke by stroke, then the outcome's own beat (a small pop for a
 * success, the arrow landing for a save, a shake for an error, a turn for
 * a star or a restore, the clock hand sweeping for a timer).
 */
export function playTile(tile, { delay = 90 } = {}) {
  if (!tile || !tile.isConnected) return;
  for (const a of tile.getAnimations({ subtree: true })) if (a.id === "ss-tile") a.cancel();
  const paths = [...tile.querySelectorAll(".ss-toast-glyph path")];
  if (reducedMotion()) {
    paths.forEach((p) => (p.style.strokeDashoffset = "0"));
    return;
  }
  const kind = tile.dataset.kind;
  tag(
    tile.animate(
      [
        { scale: "0.55", opacity: 0 },
        { scale: "1.06", opacity: 1, offset: 0.6 },
        { scale: "1", opacity: 1 },
      ],
      { duration: 460, delay, easing: OUT, fill: "backwards" },
    ),
  );
  const drawAt = delay + 170;
  const each = paths.length > 2 ? 190 : 260;
  paths.forEach((p, i) => {
    tag(
      p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: each,
        delay: drawAt + i * (each * 0.7),
        easing: "cubic-bezier(0.65, 0, 0.35, 1)",
        fill: "backwards",
      }),
    );
  });
  const after = drawAt + paths.length * each * 0.7 + each * 0.4;
  const glyph = tile.querySelector(".ss-toast-glyph");
  if (kind === "success" || kind === "copy" || kind === "color") {
    // No ring of light flaring out of the tile: it read as a flash.
    tag(glyph?.animate([{ scale: "1" }, { scale: "1.14" }, { scale: "1" }], { duration: 360, delay: after - 60, easing: POP }));
  } else if (kind === "saved") {
    const arrow = paths.slice(0, 2);
    arrow.forEach((p) =>
      tag(p.animate([{ translate: "0 -3px" }, { translate: "0 1.5px", offset: 0.6 }, { translate: "0 0" }], { duration: 420, delay: after - 120, easing: OUT })),
    );
  } else if (kind === "error" || kind === "purge") {
    tag(
      tile.animate(
        [
          { translate: "0 0" },
          { translate: "-3px 0" },
          { translate: "3px 0" },
          { translate: "-2px 0" },
          { translate: "1.5px 0" },
          { translate: "0 0" },
        ],
        { duration: 420, delay: after, easing: "ease-in-out" },
      ),
    );
  } else if (kind === "star" || kind === "restore") {
    tag(glyph?.animate([{ rotate: kind === "star" ? "-72deg" : "-200deg" }, { rotate: "0deg" }], { duration: 640, delay: drawAt - 60, easing: OUT, fill: "backwards" }));
  } else if (kind === "timer" && paths[1]) {
    paths[1].style.transformOrigin = "12px 12px";
    tag(paths[1].animate([{ rotate: "-180deg" }, { rotate: "0deg" }], { duration: 700, delay: drawAt, easing: OUT, fill: "backwards" }));
  } else if (kind === "trash") {
    tag(paths[1]?.animate([{ translate: "0 0", rotate: "0deg" }, { translate: "0 -2px", rotate: "-8deg", offset: 0.4 }, { translate: "0 0", rotate: "0deg" }], { duration: 460, delay: after - 60, easing: OUT }));
  }
}

/** The tile leaves a beat ahead of its glass. */
export function leaveTile(tile) {
  if (!tile || !tile.isConnected || reducedMotion()) return;
  tag(tile.animate([{ scale: "1", opacity: 1 }, { scale: "0.6", opacity: 0 }], { duration: 180, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }));
}

/**
 * The time left, as the ring round the tile draining clockwise from the
 * top. Returns a handle: pause() while the pointer rests on the toast,
 * resume(ms) to carry on from where it stands.
 */
export function runRing(tile, duration, { delay = 420 } = {}) {
  const fill = tile?.querySelector(".ss-toast-ring-fill");
  const ring = tile?.querySelector(".ss-toast-ring");
  if (!fill || !ring) return { pause() {}, resume() {}, stop() {} };
  ring.classList.add("is-running");
  let anim = null;
  const start = (from, ms, wait) => {
    anim?.cancel();
    if (reducedMotion()) return;
    anim = fill.animate([{ strokeDashoffset: from }, { strokeDashoffset: 1 }], {
      duration: Math.max(300, ms),
      delay: wait,
      easing: "linear",
      fill: "both",
    });
  };
  start(0, duration, delay);
  const where = () => {
    try {
      return Number(getComputedStyle(fill).strokeDashoffset) || 0;
    } catch {
      return 0;
    }
  };
  return {
    pause() {
      try {
        anim?.pause();
      } catch {}
    },
    resume(ms) {
      start(Math.min(0.96, where()), ms, 0);
    },
    stop() {
      anim?.cancel();
      ring.classList.remove("is-running");
    },
  };
}

// ─── A complete toast, stacked in a rail (pages, the studio) ──────────

const _rails = new WeakMap();

function railFor(root) {
  let rail = _rails.get(root);
  if (!rail || !rail.isConnected) {
    rail = document.createElement("div");
    rail.className = "ss-toast-rail";
    rail.setAttribute("role", "status");
    rail.setAttribute("aria-live", "polite");
    root.appendChild(rail);
    _rails.set(root, rail);
  }
  return rail;
}

/**
 * showToast({ message, detail, type, kind, action, onAction, keys, duration, root, dark })
 *   type      success | saved | error | info (picks the kind with the words)
 *   action    a text key, e.g. "Undo"
 *   keys      extra round keys: [{ label, html, onClick }]
 *   root      where the rail lives (document.body, or the studio's root)
 *   dark      true / false to force the tone; otherwise the page's
 * Returns a function that dismisses it.
 */
export function showToast({
  message,
  detail = "",
  type = "success",
  kind = "",
  action = "",
  onAction = null,
  keys = [],
  duration = 2800,
  root = document.body,
  dark = null,
} = {}) {
  if (!message) return () => {};
  const rail = railFor(root);
  const live = [...rail.children].filter((c) => !c.classList.contains("is-leaving"));
  if (live.length >= 3) live[0]._dismiss?.();

  const k = kind || toastKind(message, type);
  const el = document.createElement("div");
  el.className = "ss-toast";
  el.dataset.kind = k;
  if (dark === true) el.dataset.tone = "dark";
  else if (dark === false) el.dataset.tone = "light";
  const [ta, tb] = TOAST_TONES[k] || TOAST_TONES.success;
  el.style.setProperty("--tone-a", ta);
  el.style.setProperty("--tone-b", tb);

  const tile = toastTile(k);
  const text = document.createElement("span");
  text.className = "ss-toast-text";
  const b = document.createElement("b");
  b.textContent = message;
  text.appendChild(b);
  if (detail) {
    const small = document.createElement("small");
    small.textContent = detail;
    text.appendChild(small);
  }
  el.append(tile, text);

  let timer = 0;
  let ring = null;
  const dismiss = () => {
    if (el.classList.contains("is-leaving")) return;
    el.classList.add("is-leaving");
    clearTimeout(timer);
    ring?.stop();
    leaveTile(tile);
    liquidLeave(el).then(() => {
      if (!el.isConnected) return;
      const rest = [...rail.children].filter((c) => c !== el);
      flip(rest, () => el.remove());
    });
  };
  el._dismiss = dismiss;

  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ss-toast-key is-text";
    btn.textContent = action;
    btn.onclick = () => {
      onAction?.();
      dismiss();
    };
    el.appendChild(btn);
  }
  for (const key of keys) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ss-toast-key";
    btn.setAttribute("aria-label", key.label || "");
    if (key.label) btn.dataset.tip = key.label;
    btn.innerHTML = key.html || "";
    btn.onclick = () => {
      key.onClick?.();
      if (key.dismiss !== false) dismiss();
    };
    el.appendChild(btn);
  }

  flip([...rail.children], () => rail.appendChild(el));
  liquidEnter(el);
  playTile(tile);

  // The countdown ring is a promise to someone who has to act: only a
  // toast with something to press (Undo, a key) shows the time draining.
  // A plain message just says what happened and leaves quietly.
  const actionable = !!action || keys.length > 0;
  const span = actionable ? Math.max(duration, 5200) : duration;
  if (actionable) ring = runRing(tile, span);
  else tile.querySelector(".ss-toast-ring")?.remove();
  timer = setTimeout(dismiss, span + (actionable ? 420 : 0));

  el.addEventListener("pointerenter", () => {
    if (el.classList.contains("is-leaving")) return;
    clearTimeout(timer);
    ring?.pause();
  });
  el.addEventListener("pointerleave", () => {
    if (el.classList.contains("is-leaving")) return;
    clearTimeout(timer);
    ring?.resume(1800);
    timer = setTimeout(dismiss, 1800);
  });
  return dismiss;
}
