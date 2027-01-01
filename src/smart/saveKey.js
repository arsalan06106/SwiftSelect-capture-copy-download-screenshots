/**
 * The download key of the Media tab, by itself beside something of the page: it
 * waits, turns, and says how it went. It comes and goes as a drop does.
 */
import { bead } from "../icons/index.js";
import { dropIn, dropOut, resize } from "../jelly.js";
import { dots, fileTag } from "../labels.js";
import { ownTips } from "../ownTips.js";
import { concealTip, formatBytes, formatNumber, revealTip } from "../shared.js";
import LOOK from "./smart.css";

const STAYS = 240; // after the pointer has left it, before it rests again
const DOTS = 420; // seen at all, they hop at least once
const again = (el) => el.getAnimations().forEach((a) => ["jelly", "resize"].includes(a.id) && a.cancel());

/**
 * `onPress` saves it, and answers whether it did.
 * With `facts` it lies on a picture and rests there as the badge of a video does,
 * a small faint sign. Under the pointer it is all of itself: its pane, the one that
 * the keys of a Gallery card lie on, grows and has `onCopy` on it too, and our
 * tooltip says in one line what will be saved: what `facts` answers,
 * { width, height, format, bytes }. `sorry` says what went wrong.
 */
export function whileSaved({ label, onPress, onCopy = null, facts = null, sorry = "Its sound did not come. Play it once, then press again." }) {
  const quiet = !!facts;
  const host = document.createElement("div");
  host.dataset.qsRole = "qs-save-key";
  Object.assign(host.style, { position: "fixed", inset: "0 auto auto 0", zIndex: "2147483647", pointerEvents: "none" });
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${LOOK}</style><div class="save-drop is-away${quiet ? " is-quiet qs-theme-glass-dark" : ""}">${quiet ? '<div class="save-pane ss-tray"></div>' : ""}</div>`;
  const drop = root.querySelector(".save-drop");
  if (!quiet) ownTips(root, { dark: true }); // one on a picture says what is known of it
  const pane = drop.firstElementChild || drop;
  const make = (name, sign, says, done, does) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `save${quiet ? "" : " ss-tray"} ss-tray-key${name ? ` ${name}` : ""}`;
    b.setAttribute("aria-label", says);
    if (!quiet) b.dataset.tip = says;
    pane.append(b);
    return { b, sign, says, done, does };
  };
  const keys = [make("", "download", label, "Saved", onPress), ...(onCopy ? [make("save-copy is-away", "copy", "Copy image", "Copied", onCopy)] : [])];
  const [save, copy] = keys;

  const show = (key, sign) => {
    key.b.innerHTML = bead({ busy: "busy", done: "check", sorry: "alert" }[sign] || key.sign);
    key.b.classList.toggle("is-busy", sign === "busy");
  };
  keys.forEach((key) => show(key));

  // ── What it says ──
  let tip = null;
  let over = null; // the key the tooltip speaks of
  let known = null; // what is known of this picture
  let asks = 0;
  let looks = 0; // the question that is open
  function say(head) {
    if (!quiet) return void (over && (over.b.dataset.tip = head));
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "qs-custom-tooltip qs-tip-slim qs-theme-glass qs-theme-glass-dark";
      tip.setAttribute("role", "tooltip");
      root.append(tip);
    }
    const line = document.createElement("div");
    line.className = "qs-tooltip-facts";
    const word = (text) => Object.assign(document.createElement("span"), { textContent: text });
    if (head) line.append(word(head));
    else if (!known) line.innerHTML = dots();
    else line.append(...[known.width && word(`${formatNumber(known.width)} × ${formatNumber(known.height)}`), known.format && fileTag(known.format), known.bytes && word(formatBytes(known.bytes))].filter(Boolean));
    if (!line.firstChild) line.append(word(over.says)); // nothing is known of it
    tip.replaceChildren(line);
    // Under the middle of the pane as it will be: it may still be growing.
    const { left, top } = host.getBoundingClientRect();
    const [one, all] = [36, copy && awake ? 68 : 36];
    revealTip(tip, root, new DOMRect(drop.classList.contains("is-right") ? left + one - all : left, top, all, one));
  }
  async function lookUp() {
    if (known || (looks && looks === asks)) return; // it is on its way
    const mine = (looks = ++asks);
    const since = performance.now();
    const said = (await facts().catch(() => null)) || {};
    if (mine !== asks) return;
    // Come at once, it is said at once; what has begun to hop does so to its end.
    const left = DOTS - (performance.now() - since);
    if (left > 0 && left < DOTS - 90) await new Promise((r) => setTimeout(r, left));
    if (mine !== asks) return;
    looks = 0;
    known = said;
    if (over && !busy) say();
  }

  // ── Awake, and at rest ──
  let awake = false;
  let resting = 0;
  function wake(key) {
    clearTimeout(resting);
    if (!awake) {
      awake = true;
      drop.classList.add("is-awake");
      if (copy) {
        const width = pane.offsetWidth;
        for (const el of [copy.b, pane]) again(el);
        copy.b.classList.remove("is-away");
        resize(pane, { width }, { width: pane.offsetWidth });
        dropIn(copy.b, { delay: 60 });
      }
      lookUp();
    }
    if (busy || over) return void (over = busy ? over : key); // both speak of the same picture
    over = key;
    // Dots only if it takes a moment: often it is known by then.
    if (known) say();
    else setTimeout(() => over && !known && !busy && say(), 90);
  }
  function rest() {
    clearTimeout(resting);
    if (busy) return;
    awake = false;
    over = null;
    if (tip) concealTip(tip);
    drop.classList.remove("is-awake");
    if (!copy || copy.b.classList.contains("is-away")) return;
    dropOut(copy.b, { duration: 150 }).then(() => {
      if (awake) return;
      const width = pane.offsetWidth;
      copy.b.classList.add("is-away");
      again(copy.b);
      resize(pane, { width }, { width: pane.offsetWidth }, { duration: 300 });
    });
  }
  if (quiet) {
    for (const key of keys) {
      key.b.addEventListener("pointerenter", () => wake(key));
      key.b.addEventListener("focus", () => key.b.matches(":focus-visible") && wake(key));
    }
    const leaves = () => (clearTimeout(resting), (resting = setTimeout(rest, STAYS)));
    drop.addEventListener("pointerleave", leaves);
    drop.addEventListener("focusout", leaves);
  }

  // ── Pressed ──
  let busy = false;
  async function press(key = save) {
    if (busy) return;
    busy = true;
    over = key;
    show(key, "busy");
    const ok = await key.does().catch(() => false);
    show(key, ok ? "done" : "sorry");
    dropIn(key.b.firstElementChild, { duration: 480 });
    over = key;
    say(ok ? key.done : sorry);
    setTimeout(() => {
      busy = false;
      show(key);
      if (!quiet) return say(key.says);
      if (drop.matches(":hover")) say();
      else rest();
    }, ok ? 1500 : 2600);
  }
  for (const key of keys) {
    key.b.addEventListener("click", (e) => {
      e.stopPropagation();
      press(key);
    });
    // A press on it is none on the page: a viewer would shut, a link be followed.
    if (quiet) for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick"]) key.b.addEventListener(type, (e) => (e.stopPropagation(), type === "mousedown" && e.preventDefault()));
  }

  // ── It comes and goes ──
  let goes = null;
  const gone = () => drop.classList.contains("is-away");
  async function leave() {
    if (gone()) return;
    rest();
    goes ||= dropOut(drop, { duration: 260 });
    const mine = goes;
    await mine;
    if (mine !== goes) return;
    goes = null;
    drop.classList.add("is-away");
    again(drop);
  }
  /** `put` places it; where it is seen elsewhere, it goes from there first. */
  async function come(put) {
    if (put && !gone()) {
      const mine = (come.last = {});
      await leave();
      if (come.last !== mine) return;
    }
    come.last = null;
    goes = null;
    put?.();
    if (!gone()) return void again(drop);
    drop.classList.remove("is-away");
    dropIn(drop);
  }
  return {
    host,
    isBusy: () => busy,
    press: () => press(),
    /** `right`: it lies in a right corner, so what comes beside it does on its left. */
    place(x, y, right = false) {
      drop.classList.toggle("is-right", right);
      Object.assign(host.style, { left: `${x}px`, top: `${y}px` });
    },
    /** It has gone to another picture: what it knew is not true of this one. */
    anew: () => (asks++, (looks = 0), (known = null)),
    /** The pointer is on its way to it: what it will say is asked for now. */
    know: () => quiet && lookUp(),
    /** It goes for good, once it is seen no more. */
    leave: () => ((come.last = null), leave()),
    come,
    go() {
      if (busy) return false;
      come.last = null;
      leave();
      return true;
    },
  };
}
