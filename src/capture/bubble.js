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
import { FACE_SHAPES, FACE_SIZES, fillOf, mixRays, normalizeFace, outlineOf, paintRim, pathOf, placeIn, raysOf, rimOf, sharesAt } from "../record/blob.js";
import { getSettings, setSettings } from "../settings.js";
import { DAMPING, jellyIn, jellyOut, reducedMotion, softBody, springAt, wobble } from "../jelly.js";
import { bead } from "../icons/index.js";
import { hears, tell } from "./line.js";

const KEYS = [
  { does: "shape", icon: "drop", label: "Another shape" },
  { does: "size", icon: "size", label: "Another size" },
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
    <div class="qs-face-body"><canvas class="qs-face-rim"></canvas><canvas class="qs-face-picture"></canvas><span class="qs-face-wait">${bead("webcam")}</span></div>
    <div class="qs-face-keys ss-tray">${KEYS.map(({ does, icon, label }) => `<button type="button" class="ss-tray-key" data-do="${does}" aria-label="${label}">${bead(icon)}</button>`).join("")}</div>`;
  const mine = { host, el, room, onAway, body: el.querySelector(".qs-face-body"), rim: el.querySelector(".qs-face-rim"), canvas: el.querySelector(".qs-face-picture"), face: normalizeFace(null), box: null, seen: false };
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

/**
 * The settings of the start card come here as well. It melts into its new
 * shape and size; until it lies still the film has this one, not its own.
 */
export function changeFace(part) {
  if (!it) return;
  const mine = it;
  const old = mine.look;
  mine.face = normalizeFace({ ...mine.face, ...part });
  setSettings({ recordFace: mine.face });
  cancelAnimationFrame(mine.melts);
  if (!old || !("shape" in part || "size" in part) || reducedMotion() || document.hidden) {
    placeBubble();
    return void wobble(mine.body, { x: 0.05 });
  }
  const next = lookNow();
  const from = performance.now();
  tell({ stage: { loose: true } });
  const step = (now) => {
    if (it !== mine) return;
    const t = (now - from) / 560;
    if (t >= 1) return placeBubble();
    const k = springAt(DAMPING.jelly, t);
    const mix = (name) => old[name] + (next[name] - old[name]) * k;
    dress({ x: mix("x"), y: mix("y"), w: mix("w"), h: mix("h"), rays: mixRays(old.rays, next.rays, k) });
    mine.melts = requestAnimationFrame(step);
  };
  mine.melts = requestAnimationFrame(step);
}

/** Its place in the window, its size and its outline, as they are to be. */
function lookNow() {
  const { face } = it;
  const room = it.room();
  const box = placeIn(face, room);
  it.box = { ...box, x: box.x + room.x, y: box.y + room.y };
  const { width: w, height: h } = box;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathOf(face.shape, w, h));
  const all = path.getTotalLength();
  const points = Array.from({ length: 240 }, (_, i) => path.getPointAtLength((i / 240) * all)).map(({ x, y }) => [x, y]);
  return { x: it.box.x, y: it.box.y, w, h, rays: raysOf(points, w, h) };
}

/** Puts it on: `outline` gives its path at a size, else it is made of the rays. */
function dress(look, outline = outlineOf(look.rays, look.w, look.h)) {
  const { el, rim, canvas } = it;
  it.look = look;
  const { w, h } = look;
  put(look);
  Object.assign(el.style, { width: `${w}px`, height: `${h}px` });
  const px = Math.min(2, devicePixelRatio);
  const sized = (c, cw, ch) => {
    const [bw, bh] = [Math.round(cw * px), Math.round(ch * px)];
    if (c.width === bw && c.height === bh) return false;
    return Object.assign(c, { width: bw, height: bh });
  };
  if (!sized(rim, w, h)) rim.width = rim.width; // wiped
  const ctx = rim.getContext("2d");
  ctx.setTransform(rim.width / w, 0, 0, rim.height / h, 0, 0);
  paintRim(ctx, outline, w, h);
  const edge = rimOf({ width: w, height: h });
  const [iw, ih] = [w - 2 * edge, h - 2 * edge];
  Object.assign(canvas.style, { inset: `${edge}px`, width: `${iw}px`, height: `${ih}px`, clipPath: `path("${outline(iw, ih)}")` });
  if (sized(canvas, iw, ih)) draw();
}

export function placeBubble() {
  if (!it) return;
  const { el, face } = it;
  cancelAnimationFrame(it.melts);
  const look = lookNow();
  dress(look, (...size) => pathOf(face.shape, ...size));
  el.dataset.small = String(Math.min(look.w, look.h) < 118);
  it.host.dataset.at = [look.x, look.y, look.w, look.h, face.shape].join(" ");
  tell({ stage: { face, room: it.room(), loose: false } });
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
