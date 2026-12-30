/** The download key of the Media tab, by itself beside something of the page: it waits, turns, and says how it went. */
import { bead } from "../icons/index.js";
import LOOK from "./smart.css";

const SIGN = { save: "download", busy: "busy", done: "check", sorry: "alert" };

/**
 * `quiet`: it lies on a picture and rests there as the badge of a video does, a
 * small faint sign; under the pointer it is all of itself, and says beside its
 * sign what `facts` answers (what will be saved). `sorry` says what went wrong.
 */
export function whileSaved({ label, onPress, facts = null, quiet = false, sorry = "Its sound did not come. Play it once, then press again." }) {
  const host = document.createElement("div");
  host.dataset.qsRole = "qs-save-key";
  Object.assign(host.style, { position: "fixed", inset: "0 auto auto 0", zIndex: "2147483647", pointerEvents: "none" });
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${LOOK}</style><button class="save ss-tray ss-tray-key is-away${quiet ? " is-quiet" : ""}" aria-label="${label}"${quiet ? "" : ` title="${label}"`}></button>`;
  const b = root.querySelector("button");
  const words = quiet ? Object.assign(document.createElement("span"), { innerHTML: "<b></b>" }) : null;
  /** What it says beside its sign; a new word comes in where the old one was. */
  const say = (text) => {
    if (!words) return void (b.title = text);
    const at = words.firstElementChild;
    if (at.textContent === text) return;
    const was = at.offsetWidth;
    at.textContent = text;
    b.setAttribute("aria-label", text === label ? label : `${label}: ${text}`);
    if (!b.matches(":hover, .is-said, .is-busy") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    at.animate({ width: [`${was}px`, `${at.offsetWidth}px`] }, { duration: 420, easing: "cubic-bezier(0.26, 0.82, 0.14, 1)" });
    at.animate({ opacity: [0, 1] }, { duration: 260 });
  };
  const show = (sign) => {
    b.innerHTML = bead(SIGN[sign]);
    if (words) b.append(words);
    b.classList.toggle("is-busy", sign === "busy");
    b.classList.toggle("is-said", /done|sorry/.test(sign));
  };
  show("save");
  let busy = false;
  let known = ""; // what the facts said of this picture
  let asks = 0;
  const looks = async () => {
    if (!facts || busy) return;
    if (known) return say(known);
    const mine = ++asks;
    say("Finding the full size…");
    const said = await facts().catch(() => "");
    if (mine !== asks) return;
    known = said || label;
    if (!busy) say(known);
  };
  if (quiet) b.addEventListener("pointerenter", looks);
  async function press() {
    if (busy) return;
    busy = true;
    show("busy");
    const ok = await onPress().catch(() => false);
    show(ok ? "done" : "sorry");
    if (!quiet) say(ok ? "Saved" : sorry);
    else say(ok ? `Saved${known && known !== label ? ` · ${known}` : ""}` : sorry);
    setTimeout(() => {
      busy = false;
      show("save");
      say(known || label);
    }, ok ? 1600 : 2600);
  }
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    press();
  });
  // A press on it is none on the page: a viewer would shut, a link be followed.
  if (quiet) for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick"]) b.addEventListener(type, (e) => (e.stopPropagation(), type === "mousedown" && e.preventDefault()));
  return {
    host,
    isBusy: () => busy,
    press,
    /** `right`: it lies at the right side of something, and grows to the left. */
    place: (x, y, right = false) => {
      Object.assign(host.style, right ? { left: "auto", right: `${document.documentElement.clientWidth - x}px`, top: `${y}px` } : { right: "auto", left: `${x}px`, top: `${y}px` });
      b.classList.toggle("is-right", right);
    },
    /** It has gone to another picture: what it knew is not true of this one. */
    anew: () => (asks++, (known = ""), say(label)),
    come: () => requestAnimationFrame(() => b.classList.remove("is-away")),
    go: () => !busy && (b.classList.add("is-away"), true),
  };
}
