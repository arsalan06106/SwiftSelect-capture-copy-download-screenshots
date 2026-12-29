/** The download key of the Media tab, by itself beside something of the page: it waits, turns, and says how it went. */
import { bead } from "../icons/index.js";
import LOOK from "./smart.css";

const SIGN = { save: "download", busy: "busy", done: "check", sorry: "alert" };

/** `quiet`: at rest it is its white sign on glass, and its colour comes with the pointer; `sorry` says what went wrong. */
export function whileSaved({ label, onPress, quiet = false, sorry = "Its sound did not come. Play it once, then press again." }) {
  const host = document.createElement("div");
  host.dataset.qsRole = "qs-save-key";
  Object.assign(host.style, { position: "fixed", inset: "0 auto auto 0", zIndex: "2147483647", pointerEvents: "none" });
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${LOOK}</style><button class="save ss-tray ss-tray-key is-away${quiet ? " is-quiet" : ""}" aria-label="${label}" title="${label}"></button>`;
  const b = root.querySelector("button");
  const show = (sign) => {
    b.innerHTML = bead(SIGN[sign]);
    b.classList.toggle("is-busy", sign === "busy");
    b.classList.toggle("is-said", /done|sorry/.test(sign));
  };
  show("save");
  let busy = false;
  async function press() {
    if (busy) return;
    busy = true;
    show("busy");
    const ok = await onPress().catch(() => false);
    show(ok ? "done" : "sorry");
    b.title = ok ? "Saved" : sorry;
    setTimeout(() => {
      busy = false;
      show("save");
      b.title = label;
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
    place: (x, y) => Object.assign(host.style, { left: `${x}px`, top: `${y}px` }),
    come: () => requestAnimationFrame(() => b.classList.remove("is-away")),
    go: () => !busy && (b.classList.add("is-away"), true),
  };
}
