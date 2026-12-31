/**
 * What the Studio shows before there is a picture: the ways to bring one, and
 * the one that is most likely wanted, the picture just copied, ready to press.
 * A picture dropped anywhere or pasted works the same (keys.js).
 */
import { bead } from "../icons/index.js";
import { getClip, listClips } from "../clips/store.js";
import { ingestItems, startBlankCanvas } from "./content.js";
import { notify } from "./base.js";
import { openGalleryPicker, triggerFilePicker } from "./picker.js";
import { studio } from "./state.js";

const isMac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || "");
const BLANK = [["1600x900", "Slide"], ["1080x1080", "Square"], ["1200x900", "Canvas"], ["1080x1920", "Story"]];

/** The picture on the computer's clipboard, or null. Only where Chrome lets it be read without asking, unless `ask`. */
async function onClipboard({ ask = false } = {}) {
  if (!ask && (await navigator.permissions.query({ name: "clipboard-read" }).catch(() => null))?.state !== "granted") return null;
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((t) => t.startsWith("image/"));
    if (type) return { blob: await item.getType(type), name: "Pasted Image", url: "" };
  }
  return null;
}

/** The newest picture on SwiftSelect's own clipboard. */
async function onShelf() {
  if (location.protocol !== "chrome-extension:") return null; // on a web page that is the page's own storage
  const newest = (await listClips()).find((c) => c.kind === "picture");
  const clip = newest && (await getClip(newest.id));
  return clip?.blob ? { blob: clip.blob, thumb: clip.thumb, name: clip.name || "Copied Image", url: "" } : null;
}

export function buildStartCard() {
  const card = document.createElement("div");
  card.className = "qs-empty-card";
  card.innerHTML = `
    <div class="qs-start-drop">
      <span class="qs-start-sign">${bead("addImage")}</span>
      <h2>Drop a picture here</h2>
      <p>or paste one with <kbd>${isMac ? "⌘" : "Ctrl"}</kbd><kbd>V</kbd></p>
    </div>
    <div class="qs-start-ways">
      <button type="button" data-from="paste">${bead("clipboard")}<b>Paste</b><small>What you copied</small></button>
      <button type="button" data-from="device" id="qs-empty-device">${bead("folder")}<b>Open</b><small>From this computer</small></button>
      <button type="button" data-from="gallery" id="qs-empty-gallery">${bead("gallery")}<b>Gallery</b><small>Your captures</small></button>
    </div>
    <div class="qs-start-blank">
      <span>Or start blank</span>
      ${BLANK.map(([size, name]) => {
        const [w, h] = size.split("x").map(Number);
        const k = 15 / Math.max(w, h);
        return `<button type="button" data-blank="${size}"><i style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"></i>${name}</button>`;
      }).join("")}
    </div>`;
  card.addEventListener("pointerdown", (e) => e.stopPropagation());

  const paste = card.querySelector('[data-from="paste"]');
  let ready = null;
  let shown = "";
  /** The picture that would be pasted, on the key itself. */
  async function look() {
    if (!card.isConnected || card.hidden) return;
    ready = (await onClipboard().catch(() => null)) || (await onShelf().catch(() => null));
    paste.classList.toggle("has-picture", !!ready);
    if (!ready) return;
    URL.revokeObjectURL(shown);
    shown = URL.createObjectURL(ready.thumb || ready.blob);
    let seat = paste.querySelector("img");
    if (!seat) {
      seat = new Image();
      seat.alt = "";
      paste.prepend(seat);
    }
    seat.src = shown;
    paste.querySelector("small").textContent = "The last you copied";
  }
  const open = (item) => ingestItems([item], "open", { rawFrame: true });

  card.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.blank) {
      const [w, h] = b.dataset.blank.split("x").map(Number);
      return startBlankCanvas(w, h, `${b.textContent.trim()} Canvas`);
    }
    if (b.dataset.from === "device") return triggerFilePicker("open");
    if (b.dataset.from === "gallery") return openGalleryPicker("open");
    // Pressed, Chrome may ask once whether the clipboard may be read.
    const item = (await onClipboard({ ask: true }).catch(() => null)) || ready;
    if (item) return open(item);
    notify("There is no picture on the clipboard. Copy one, then come back.", "info");
  });
  const again = () => look();
  window.addEventListener("focus", again);
  studio.leaveStart = () => {
    window.removeEventListener("focus", again);
    URL.revokeObjectURL(shown);
  };
  requestAnimationFrame(look);
  return card;
}
