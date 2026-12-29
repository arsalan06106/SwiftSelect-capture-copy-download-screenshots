/**
 * How the videos move: a card comes, a download that is done lets go of its
 * light, a finished one leaves the list.
 *
 *   letGoOfLight(el)     100 %: the bar runs full, swells and is drawn into the
 *                        key, which takes it with a bump; the light sinks away.
 *                        Resolves when nothing of it is left.
 *   lay(list, all)       put these in, in this order: what is new comes in one
 *                        after another, what was there glides to its place
 *   arrive(list, was)    the same for a wall of images or GIFs, whose places are set already
 *   turnPage(el, dir)    another view of the same place comes in from its side
 */
import { FLOW, jellyIn, jellyOut, reducedMotion, wobble } from "../jelly.js";
import { flip } from "../motion.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function letGoOfLight(el) {
  if (reducedMotion() || !el.isConnected || document.hidden) return;
  const line = el.querySelector(".vd-bar");
  const glow = el.querySelector(".vd-light");
  const key = el.querySelector('[data-do="save"], [data-do="stop"]');
  await wait(340); // it runs full first (smart.css)
  // Drawn in by its outline, not squeezed: its ends stay round, down to a drop.
  line.animate(
    [
      { scale: "1 1", clipPath: "inset(0 0 0 0% round 9px)", easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
      { scale: "1 1.5", clipPath: "inset(0 0 0 0% round 9px)", offset: 0.22, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)" },
      { scale: "1 1.3", clipPath: "inset(0 9px 0 calc(100% - 21px) round 9px)", translate: "0 0", offset: 0.74, easing: "ease-in" },
      { scale: "1 1", clipPath: "inset(0 13px 0 calc(100% - 17px) round 9px)", translate: "0 20px" },
    ],
    { duration: 600, fill: "forwards" },
  );
  glow.animate(
    [
      { scale: "1 1", opacity: 1, easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
      { scale: "1 1.22", opacity: 1, offset: 0.26, easing: "cubic-bezier(0.5, 0, 0.7, 0.6)" },
      { scale: "1 0.3", opacity: 0.7, offset: 0.7, easing: "ease-in" },
      { scale: "1 0", opacity: 0 },
    ],
    { duration: 620, fill: "forwards" },
  );
  await wait(430);
  if (key) wobble(key, { x: 0.24, y: 0.24, duration: 700 });
  await wait(200);
}

/** After it, or when a new one begins, the parts are as they were. */
export function lightAnew(el) {
  for (const part of el.querySelectorAll(".vd-bar, .vd-light")) for (const a of part.getAnimations()) if (!a.animationName && !a.transitionProperty) a.cancel();
}

export function lay(list, all) {
  if (all.length === list.children.length && all.every((el, i) => list.children[i] === el)) return;
  const was = new Set(list.children);
  const first = !was.size;
  const stays = all.filter((el) => was.has(el));
  const seen = list.offsetParent !== null;
  const put = () => list.replaceChildren(...all);
  if (!seen || reducedMotion()) return put();
  flip(stays, put, { duration: 520 });
  const news = all.filter((el) => !was.has(el));
  news.slice(0, 8).forEach((el, i) => jellyIn(el, { shift: "0 18px", delay: first ? i * 45 : i * 25 }));
}

/** Of a wall of small ones: those that are new come in, the first ones one after another. */
export function arrive(list, was) {
  if (reducedMotion() || !list.offsetParent) return;
  const news = [...list.querySelectorAll("[data-url]")].filter((el) => !was.has(el));
  news.slice(0, 18).forEach((el, i) => jellyIn(el, { shift: "0 14px", delay: Math.min(i, 9) * 28 }));
}

/** One that is done with: it goes, and the others close up. */
export async function leave(el) {
  await jellyOut(el, { to: "0.92 0.4", duration: 220 });
}

export function turnPage(el, dir) {
  if (reducedMotion() || !el) return;
  el.animate([{ translate: `${dir * 26}px 0`, opacity: 0.2 }, { translate: "0 0", opacity: 1 }], { duration: 380, easing: FLOW });
}
