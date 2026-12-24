/**
 * The round tile of a message about a capture turns into the capture: first
 * it says that it worked, then it shows what came of it. From there the
 * picture can be dragged into a page, another program or a folder.
 */
import { JELLY_BIG, JELLY, reducedMotion } from "./jelly.js";
import { dragFile, dragDone } from "./dragOut.js";
import { pictureGhost } from "./dragGhost.js";
import { extFromBlob } from "./downloadFile.js";

const FACE = 116; // twice its size on the page, for sharp screens
const GHOST = 420; // drawn from this, at half the size (dragGhost.js)

/** The middle of a picture, or the head of a long one. */
function draw(bitmap, width, height) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  const k = Math.max(width / bitmap.width, height / bitmap.height);
  const w = width / k;
  const h = height / k;
  const g = canvas.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(bitmap, (bitmap.width - w) / 2, bitmap.height > bitmap.width * 1.6 ? 0 : (bitmap.height - h) / 2, w, h, 0, 0, width, height);
  return canvas;
}

/**
 *   tile, blob
 *   name      of the file it becomes elsewhere
 *   after     ms until it turns, so that the tick is seen first
 *   onPress   it was clicked
 *   onDrag    (going) a drag begins or, false, has ended; `landed` when it
 *             was dropped somewhere that took it
 */
export async function showPicture(tile, blob, { name = "", after = 1050, onPress, onDrag } = {}) {
  if (blob.size > 40e6) return;
  const wait = new Promise((resolve) => setTimeout(resolve, reducedMotion() ? 0 : after));
  let face, ghost;
  try {
    const bitmap = await createImageBitmap(blob);
    face = draw(bitmap, FACE, FACE);
    const k = Math.min(1, GHOST / bitmap.width, (GHOST * 0.8) / Math.min(bitmap.height, bitmap.width * 1.6));
    ghost = draw(bitmap, Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(Math.min(bitmap.height, bitmap.width * 1.6) * k)));
    bitmap.close();
  } catch {
    return; // it stays a tick
  }
  await wait;
  if (!tile.isConnected || tile.classList.contains("has-picture")) return;

  face.className = "ss-tile-face";
  const badge = document.createElement("span");
  badge.className = "ss-tile-badge";
  badge.append(tile.querySelector(".ss-toast-glyph").cloneNode(true));
  tile.append(face, badge);
  tile.classList.add("has-picture");
  if (!reducedMotion()) {
    face.animate([{ scale: "0.35", opacity: 0 }, { opacity: 1, offset: 0.3 }, { scale: "1", opacity: 1 }], { duration: 760, easing: JELLY_BIG });
    badge.animate([{ scale: "0", translate: "-14px -14px" }, { scale: "1", translate: "0 0" }], { duration: 640, delay: 90, easing: JELLY, fill: "backwards" });
  }

  const file = new File([blob], name || `capture.${extFromBlob(blob, "png")}`, { type: blob.type });
  let url = "";
  tile.draggable = true;
  tile.addEventListener("dragstart", (e) => {
    e.stopPropagation();
    url = URL.createObjectURL(file);
    const root = tile.getRootNode();
    dragFile(e, file, { url, ghost: pictureGhost(ghost, root), ours: (el) => el.getRootNode() === root });
    setTimeout(() => {
      tile.classList.add("is-away");
      onDrag?.(true);
    });
  });
  tile.addEventListener("dragend", (e) => {
    const landed = dragDone(e);
    tile.classList.remove("is-away");
    setTimeout(URL.revokeObjectURL, 60000, url);
    onDrag?.(false, landed);
  });
  tile.addEventListener("click", () => onPress?.());
}

/** Drops of glass leap from the tile and fall: something worth a smile. */
export function splash(tile) {
  if (!tile?.isConnected || reducedMotion()) return;
  const drops = 14;
  for (let i = 0; i < drops; i++) {
    const drop = document.createElement("i");
    drop.className = "ss-tile-drop";
    const size = 6 + ((i * 7) % 9);
    drop.style.cssText = `width:${size}px;height:${size}px;--hue:${Math.round((i / drops) * 320)}`;
    tile.append(drop);
    const angle = -Math.PI * (0.06 + (0.88 * i) / (drops - 1));
    const far = 62 + ((i * 29) % 46);
    const x = Math.cos(angle) * far;
    const up = Math.sin(angle) * far - 18;
    drop
      .animate(
        [
          { translate: "0 0", scale: "0.2", opacity: 0, easing: "cubic-bezier(0.16, 0.8, 0.4, 1)" },
          { translate: `${x * 0.75}px ${up}px`, scale: "1 1.12", opacity: 1, offset: 0.36, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
          { translate: `${x * 1.15}px ${up + 104}px`, scale: "0.7 0.9", opacity: 0 },
        ],
        { duration: 1150 + ((i * 53) % 260), delay: (i * 17) % 90, fill: "both" },
      )
      .finished.then(() => drop.remove(), () => drop.remove());
  }
}
