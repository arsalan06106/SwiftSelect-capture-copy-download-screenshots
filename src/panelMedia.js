/**
 * The Media tab of the toolbar's panel: the same images, videos and GIFs as in
 * the side panel, for it is the same view (media.html), framed. The page
 * around it can neither read nor open that: it answers only to a word the
 * service worker gave this tab, once.
 *
 *   mountMediaTab(root, { close, away, side })   away: the page is given back, for a drop on it
 *   showMedia(kind)   "image", "video" or "gif", now or when it is mounted
 *   mediaKind()       which of them it shows
 *   heardMedia(m)     what the view says ("ss-media" in contentScript.js)
 */
import { bead } from "./icons/index.js";
import { currentUserTheme } from "./theme.js";
import { sendMessage as send } from "./shared.js";

const PATIENCE = 4000; // some pages let nothing of another origin in: then the side panel has it
let kind = "";
let now = null; // { root, how, ready, timer }

export const mediaKind = () => kind || "image";
export function showMedia(which) {
  kind = which;
  if (now?.root.isConnected && now.ready) send({ type: "media-frame-show", kind });
}

export async function mountMediaTab(root, how) {
  const mine = (now = { root, how, ready: false, timer: 0 });
  root.innerHTML = `<div class="qs-md-wait" role="status">${bead("addImage")}<span>Looking through the page</span></div>`;
  const said = await send({ type: "media-frame" });
  if (now !== mine || !root.isConnected) return;
  if (!said?.token) return refused(mine);
  const frame = document.createElement("iframe");
  frame.title = "Images, videos and GIFs on this page";
  frame.allow = "clipboard-write";
  const dark = currentUserTheme === "dark" || (currentUserTheme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  frame.style.colorScheme = dark ? "dark" : "light"; // another one than its own, and Chrome lays a white sheet under it
  frame.src = `${chrome.runtime.getURL("media.html")}#${said.token}:${kind}`;
  root.append(frame);
  mine.timer = setTimeout(refused, PATIENCE, mine);
}

function refused(mine) {
  if (now !== mine || mine.ready || !mine.root.isConnected) return;
  mine.root.querySelector("iframe")?.remove();
  const box = mine.root.querySelector(".qs-md-wait");
  box.querySelector("span").textContent = "This page lets nothing be shown inside it. The side panel has it all.";
  const go = Object.assign(document.createElement("button"), { type: "button", className: "qs-peek-cta", textContent: "Open the side panel" });
  go.addEventListener("click", mine.how.side);
  box.append(go);
}

export function heardMedia({ does, kind: which }) {
  if (!now?.root.isConnected) return;
  if (does === "ready") {
    clearTimeout(now.timer);
    now.ready = true;
    now.root.classList.add("is-ready");
  } else if (does === "kind") kind = which;
  else if (does === "close" || does === "away") now.how[does]();
}
