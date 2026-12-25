/**
 * You, on the page: the round picture that goes into the film, live, where it
 * will be in it. It is carried along with the pointer like a drop, and shows
 * its few keys when the pointer is on it: shape, size, mirrored, away.
 *
 *   showBubble({ room, onAway })   `room()` is the part of the window it is in
 *   placeBubble()                  the room is another one now
 *   dropBubble()
 *
 * The pictures come from the recorder (line.js); the page's own scripts
 * cannot look inside. What goes into the film is painted there anew from the
 * camera itself, at this very place, so none of the keys is ever in it.
 */
import { makeShadowOverlay } from "../overlay.js";
import { FACE_SHAPES, FACE_SIZES, fillOf, normalizeFace, pathOf, placeIn, rimOf, sharesAt } from "../record/blob.js";
import { getSettings, setSettings } from "../settings.js";
import { jellyIn, jellyOut, softBody, wobble } from "../jelly.js";
import { bead, white } from "../icons/index.js";
import { hears, tell } from "./line.js";

const KEYS = [
  { does: "shape", icon: "drop", label: "Another shape" },
  { does: "size", icon: "", label: "Another size" },
  { does: "mirror", icon: "flipH", label: "Mirrored or not" },
  { does: "away", icon: "eyeOff", label: "Hide yourself" },
];

let it = null; // { host, el, body, rim, canvas, face, room, box, … }

export const bubbleHost = () => it?.host || null;
export const bubbleBox = () => it?.box || null;
/** What the recorder has to know to paint it at the same place. */
export const faceNow = () => (it ? { face: it.face, room: it.room() } : {});

export async function showBubble({ room, onAway = null }) {
  if (it) {
    Object.assign(it, { room, onAway });
    return placeBubble();
  }
  const { host, el } = makeShadowOverlay("qs-face", { shut: true });
  el.innerHTML = `
    <div class="qs-face-body"><i class="qs-face-rim"></i><canvas></canvas><span class="qs-face-wait">${bead("webcam")}</span></div>
    <div class="qs-face-keys">${KEYS.map(({ does, icon, label }) => `<button type="button" data-do="${does}" aria-label="${label}">${icon ? white(icon) : "<b></b>"}</button>`).join("")}</div>`;
  const mine = { host, el, room, onAway, body: el.querySelector(".qs-face-body"), rim: el.querySelector(".qs-face-rim"), canvas: el.querySelector("canvas"), face: normalizeFace(null), box: null, seen: false };
  it = mine;
  el.style.visibility = "hidden";
  hears.picture = showPicture;
  carry(mine);
  window.addEventListener("resize", placeBubble);
  el.querySelector(".qs-face-keys").onclick = (e) => {
    const does = e.target.closest("[data-do]")?.dataset.do;
    if (does === "away") return it?.onAway?.();
    if (does === "shape") changeFace({ shape: FACE_SHAPES[(FACE_SHAPES.indexOf(it.face.shape) + 1) % FACE_SHAPES.length] });
    if (does === "size") changeFace({ size: FACE_SIZES.find((s) => s > it.face.size + 0.01) || FACE_SIZES[0] });
    if (does === "mirror") changeFace({ mirror: !it.face.mirror });
  };
  const { recordFace } = await getSettings();
  if (it !== mine) return;
  mine.face = recordFace;
  placeBubble();
  el.style.visibility = "";
  jellyIn(el, { from: "0.7 0.7" });
}

/** The settings of the start card come here as well. */
export function changeFace(part) {
  if (!it) return;
  it.face = normalizeFace({ ...it.face, ...part });
  setSettings({ recordFace: it.face });
  placeBubble();
  wobble(it.body, { x: 0.07 });
}

export function placeBubble() {
  if (!it) return;
  const { el, rim, canvas, face } = it;
  const room = it.room();
  const box = placeIn(face, room);
  it.box = { ...box, x: box.x + room.x, y: box.y + room.y };
  const { width: w, height: h } = box;
  put(it.box);
  Object.assign(el.style, { width: `${w}px`, height: `${h}px` });
  el.querySelector("[data-do=size] > b").textContent = ["S", "M", "L", "XL"][FACE_SIZES.indexOf(face.size)] || "M";
  el.dataset.small = String(Math.min(w, h) < 118);
  const edge = rimOf(box);
  const [iw, ih] = [w - 2 * edge, h - 2 * edge];
  rim.style.clipPath = `path("${pathOf(face.shape, w, h)}")`;
  Object.assign(canvas.style, { inset: `${edge}px`, width: `${iw}px`, height: `${ih}px`, clipPath: `path("${pathOf(face.shape, iw, ih)}")` });
  const px = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(iw * px) || canvas.height !== Math.round(ih * px)) {
    Object.assign(canvas, { width: Math.round(iw * px), height: Math.round(ih * px) });
    draw();
  }
  it.host.dataset.at = [it.box.x, it.box.y, w, h, face.shape].join(" ");
  tell({ stage: { face, room, loose: false } });
}
const put = ({ x, y }) => Object.assign(it.el.style, { left: `${x}px`, top: `${y}px` });

// ── The picture ──

async function showPicture(url) {
  const mine = it;
  if (!mine) return;
  try {
    // By hand: a page may allow nothing to be fetched, not even this.
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
    if (it !== mine) return picture.close();
    mine.picture?.close();
    mine.picture = picture;
    draw();
    if (!mine.seen) {
      mine.seen = true;
      mine.host.dataset.live = "true";
      mine.el.classList.add("is-live");
    }
  } catch (err) {
    console.debug("SwiftSelect: a picture of the camera could not be shown", err);
  } finally {
    tell({ seen: true });
  }
}

function draw() {
  const { canvas, picture, face } = it;
  if (!picture) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  const from = fillOf(picture.width, picture.height, canvas);
  ctx.setTransform(face.mirror ? -1 : 1, 0, 0, 1, face.mirror ? canvas.width : 0, 0);
  ctx.drawImage(picture, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
}

// ── Carried ──

const NEAR = 26; // px to a side, and it goes there

function carry(mine) {
  const { el, body } = mine;
  let held = null;
  const soft = softBody(body);
  el.addEventListener("pointerdown", (e) => {
    if (e.button || e.target.closest("button")) return;
    held = { x: e.clientX, y: e.clientY, from: { ...mine.box }, moved: false };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (!held) return;
    const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
    if (!held.moved && Math.hypot(dx, dy) < 4) return;
    if (!held.moved) {
      held.moved = true;
      el.classList.add("is-held");
      tell({ stage: { loose: true } }); // until it lies still the film has this one
    }
    const room = mine.room();
    const within = (v, from, size, all) => Math.min(from + all - size, Math.max(from, v));
    mine.box.x = within(held.from.x + dx, room.x, mine.box.width, room.width);
    mine.box.y = within(held.from.y + dy, room.y, mine.box.height, room.height);
    put(mine.box);
    soft.move(e.clientX, e.clientY, e.timeStamp);
  });
  const letGo = () => {
    if (!held) return;
    const { moved } = held;
    held = null;
    el.classList.remove("is-held");
    if (!moved || it !== mine) return;
    soft.rest();
    const room = mine.room();
    const { gap, free } = placeIn(mine.face, room);
    const at = { x: mine.box.x - room.x, y: mine.box.y - room.y };
    for (const [side, bump] of [["x", [1, 0]], ["y", [0, 1]]]) {
      const end = gap + free[side];
      const to = at[side] < gap + NEAR ? gap : at[side] > end - NEAR ? end : at[side];
      if (to !== at[side]) soft.bump(...bump);
      at[side] = to;
    }
    mine.face = { ...mine.face, ...sharesAt(mine.face, room, at.x, at.y) };
    setSettings({ recordFace: mine.face });
    placeBubble();
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(type, letGo);
}

export async function dropBubble({ gently = false } = {}) {
  const mine = it;
  if (!mine) return;
  it = null;
  hears.picture = null;
  window.removeEventListener("resize", placeBubble);
  mine.picture?.close();
  if (gently) await jellyOut(mine.el, { to: "0.6 0.6" });
  mine.host.remove();
}
