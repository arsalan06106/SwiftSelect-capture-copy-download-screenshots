/**
 * A key that says it worked: green glass wells up in it from where it was
 * pressed and fills all of it, the check draws itself, and a moment later it
 * drains away again.
 *
 *   keyDone(button, "Copied")
 *   keyDone(button, "Saved", { hold: 2200 })
 *
 * The key keeps its size, its place and what is on it; the words are shown
 * when they fit. Looks: design/glass.css.
 */
import { white } from "./icons/index.js";
import { reducedMotion, wobble } from "./jelly.js";

const running = new WeakMap();
let press = null; // { key, x, y } of the last press, to well up from there

function follow(root) {
  if (follow.on?.has(root)) return;
  (follow.on ||= new WeakSet()).add(root);
  root.addEventListener("pointerdown", (e) => (press = { x: e.clientX, y: e.clientY }), { passive: true, capture: true });
}
if (typeof document !== "undefined") follow(document);

export function keyDone(key, label = "", { hold = 1500, hue = "green", icon = "check" } = {}) {
  if (!key?.isConnected) return Promise.resolve();
  running.get(key)?.();
  const box = key.getBoundingClientRect();
  const fill = document.createElement("span");
  fill.className = "ss-done";
  fill.dataset.hue = hue;
  fill.setAttribute("aria-hidden", "true");
  fill.innerHTML = `${white(icon)}${label ? "<b></b>" : ""}`;
  if (label) fill.lastElementChild.textContent = label;
  key.classList.add("has-done");
  key.append(fill);
  // Words only where there is room for them beside the check
  if (label && (box.width < 74 || fill.scrollWidth > fill.clientWidth + 1)) fill.lastElementChild.remove();

  const inside = press && press.x >= box.left && press.x <= box.right && press.y >= box.top && press.y <= box.bottom;
  const x = inside ? press.x - box.left : box.width / 2;
  const y = inside ? press.y - box.top : box.height / 2;
  const far = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) + 4;
  const calm = reducedMotion();
  if (calm) fill.animate({ opacity: [0, 1] }, 120);
  else {
    fill.animate([{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${far}px at ${x}px ${y}px)` }], { duration: 380, easing: "cubic-bezier(0.3, 0, 0.2, 1)" });
    fill.querySelector(".i1s")?.animate([{ strokeDasharray: 26, strokeDashoffset: 26 }, { strokeDasharray: 26, strokeDashoffset: 0 }], { duration: 320, delay: 170, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "backwards" });
    fill.querySelector("svg").animate([{ scale: 0.5 }, { scale: 1.22, offset: 0.5 }, { scale: 0.94, offset: 0.75 }, { scale: 1 }], { duration: 560, delay: 150, easing: "ease-in-out", fill: "backwards" });
    fill.querySelector("b")?.animate({ opacity: [0, 1], translate: ["6px 0", "0 0"] }, { duration: 300, delay: 170, easing: "ease-out", fill: "backwards" });
    wobble(key, { x: 0.05, y: -0.05, delay: 120 });
  }
  return new Promise((resolve) => {
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      running.delete(key);
      fill.remove();
      key.classList.remove("has-done");
      resolve();
    };
    const timer = setTimeout(async () => {
      const away = calm
        ? fill.animate({ opacity: [1, 0] }, { duration: 120, fill: "forwards" })
        : fill.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.92 }], { duration: 240, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
      await Promise.race([away.finished.catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
      end();
    }, hold);
    running.set(key, end);
  });
}

/** The key has something new to say: the sign goes at once. */
export const undone = (key) => running.get(key)?.();

/** Presses inside a shadow root are not told apart from outside it. */
export const watchPresses = follow;
