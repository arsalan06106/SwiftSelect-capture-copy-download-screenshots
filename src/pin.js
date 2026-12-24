/**
 * A capture pinned to the page: it floats there in a thin glass frame while
 * the person works on, to compare with or copy from. It is painted on a
 * canvas, never loaded as an image address, so no page's rules can block it.
 *
 * Drag the picture to move it, its corner to size it. The keys lie on it
 * while the pointer is there: copy, see through, above all windows, close.
 * A pin stays until it is closed or the page goes; it is nothing of the
 * page's, but it is on screen, so an area taken over it shows it.
 */
import { makeShadowOverlay } from "./overlay.js";
import { applyElementTheme } from "./theme.js";
import { attachTooltip, dropTooltip, hideCustomTooltip } from "./tooltip.js";
import { writeImageBlobToClipboard } from "./capture/utils.js";
import { liquidEnter, liquidLeave } from "./motion.js";
import { jellyOut, softBody } from "./jelly.js";
import { canShelve, shelvePicture } from "./clips/send.js";
import { remember, toPng } from "./shared.js";
import { keyDone } from "./doneKey.js";
import { bead } from "./icons/index.js";
import { placePin, sizePin, keepInside } from "./pinBox.js";

const FADES = [1, 0.7, 0.4];
const pins = new Set();

/** Pins make way for a long capture: the page moves under them. */
export function showPins(on) {
  for (const pin of pins) pin.host.style.visibility = on ? "" : "hidden";
}

/**
 * Pin a picture. `scale` is its pixels per CSS pixel, so it first shows as
 * large as it was on the page, if there is room; `at` puts it on the very
 * spot it was taken from. It is on the clipboard's shelf as well (`shelve`),
 * where it goes when it is taken to a side of the window. Resolves to false
 * when it cannot be read.
 */
export async function pinPicture(blob, { scale = 0, name = "", at = null, shelve = true } = {}) {
  const image = await createImageBitmap(blob).catch(() => null);
  if (!image) return false;
  const room = () => ({ width: innerWidth, height: innerHeight });
  const picture = { width: image.width / (scale || 1), height: image.height / (scale || 1) };
  let box = at ? keepInside({ x: at.x, y: at.y, width: at.width, height: at.height }, room()) : placePin(picture, room(), pins.size);
  const facts = { width: image.width, height: image.height, scale, name };
  let top = 0; // how far a long picture is scrolled, in CSS pixels
  let fade = 0;

  const { host, el } = makeShadowOverlay("qs-pin", { over: false });
  host.style.zIndex = "2147483646"; // under the toolbar and the message
  el.tabIndex = 0;
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", `Pinned capture${name ? `, ${name}` : ""}. Arrow keys move it, plus and minus size it, Delete closes it.`);
  const canvas = document.createElement("canvas");
  const keys = document.createElement("div");
  keys.className = "qs-hud qs-pin-keys";
  const grip = document.createElement("i");
  grip.className = "qs-pin-grip";
  el.append(canvas, keys, grip);
  const pin = { host };
  pins.add(pin);

  let painted = "";
  function paint() {
    const k = devicePixelRatio || 1;
    const w = Math.max(1, Math.round(box.width * k));
    const h = Math.max(1, Math.round(box.height * k));
    const long = (box.width * image.height) / image.width;
    top = Math.max(0, Math.min(top, long - box.height));
    const now = [w, h, top].join();
    if (now === painted) return;
    painted = now;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const per = image.width / box.width;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(image, 0, top * per, image.width, box.height * per, 0, 0, w, h);
  }
  function place() {
    Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
    el.classList.toggle("is-small", box.width < 190);
    paint();
  }
  /** Light or dark, for what lies beneath it now. */
  const dress = () => [el, keys].forEach((part) => applyElementTheme(part));
  const move = (dx, dy) => {
    box = keepInside({ ...box, x: box.x + dx, y: box.y + dy }, room());
    place();
  };
  const size = (width, height) => {
    box = sizePin(box, picture, { width, height }, room());
    place();
  };

  // ── Its keys ──
  const key = (label, icon, onClick, hint = "") => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.innerHTML = icon;
    btn.setAttribute("aria-label", label);
    attachTooltip(btn, label, hint, "", 450);
    btn.addEventListener("click", () => {
      hideCustomTooltip();
      onClick(btn);
    });
    keys.append(btn);
    return btn;
  };
  if (canShelve()) key("Tuck away", bead("tuck"), () => tuck(box.x + box.width / 2 < innerWidth / 2 ? "left" : "right"), "Onto the clipboard at the edge");
  key("Copy", bead("copy"), async (btn) => {
    const ok = await writeImageBlobToClipboard(await toPng(blob));
    keyDone(btn, "", ok ? {} : { hue: "red", icon: "failed" });
  });
  const see = () => {
    fade = (fade + 1) % FADES.length;
    el.style.setProperty("--pin-fade", FADES[fade]);
  };
  key("See through", bead("fade"), see, "Lay it over the page to compare");
  if (window.documentPictureInPicture) key("Keep above all windows", bead("above"), lift, "It stays while this tab is open");
  key("Close", bead("close"), () => close());

  function close({ still = false } = {}) {
    if (!pins.delete(pin)) return;
    hideCustomTooltip();
    removeEventListener("resize", onResize);
    (still ? Promise.resolve() : liquidLeave(el)).then(() => {
      dropTooltip(el);
      host.remove();
      image.close();
    });
  }

  /** Taken to a side of the window: it slips onto the shelf there. */
  async function tuck(side) {
    const x = side === "left" ? -box.x - box.width / 2 : innerWidth - box.x - box.width / 2;
    await jellyOut(el, { to: `${40 / box.width} ${40 / box.height}`, shift: `${x}px 0`, duration: 300, into: true });
    remember({ clipPlace: { side, x: side === "left" ? 0 : 1, y: Math.min(0.92, Math.max(0.08, (box.y + box.height / 2) / innerHeight)) } });
    shelvePicture(blob, { ...facts, shown: true, asked: true });
    close({ still: true });
  }

  /** Into a small window of its own, which Chrome keeps above the others. */
  async function lift() {
    let win;
    try {
      win = await documentPictureInPicture.requestWindow({ width: Math.round(Math.max(240, box.width)), height: Math.round(Math.max(120, box.height)) });
    } catch (err) {
      console.debug("SwiftSelect: no window above the others here", err);
      return window.SwiftSelect.ui.setStatus("This page does not allow a window above the others", 3500, "error");
    }
    const doc = win.document;
    const own = doc.createElement("canvas");
    Object.assign(own, { width: image.width, height: image.height });
    own.getContext("2d").drawImage(image, 0, 0);
    own.setAttribute("role", "img");
    own.setAttribute("aria-label", name || "Pinned capture");
    // A long picture scrolls at the window's width; any other fits whole.
    const long = image.height / image.width > 2.5;
    Object.assign(own.style, { display: "block", width: "100%", height: long ? "auto" : "100%", objectFit: "contain" });
    Object.assign(doc.body.style, { margin: "0", height: "100vh", background: "#1c1e26", overflow: long ? "auto" : "hidden" });
    doc.title = name || "Pinned capture";
    doc.body.append(own);
    close();
  }

  // ── Moving and sizing ──
  el.addEventListener("pointerdown", (e) => {
    if (e.button || keys.contains(e.composedPath()[0])) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    hideCustomTooltip();
    const sizing = e.composedPath()[0] === grip;
    const from = { x: e.clientX, y: e.clientY, box };
    el.setPointerCapture(e.pointerId);
    el.classList.add(sizing ? "is-sizing" : "is-moving");
    const body = sizing ? null : softBody(el);
    const onMove = (m) => {
      const dx = m.clientX - from.x;
      const dy = m.clientY - from.y;
      if (sizing) return size(from.box.width + dx, from.box.height + dy);
      box = keepInside({ ...from.box, x: from.box.x + dx, y: from.box.y + dy }, room());
      place();
      body.move(m.clientX, m.clientY, m.timeStamp);
      side = canShelve() && Math.hypot(dx, dy) > 12 ? atSide(m) : "";
      el.classList.toggle("is-leaving", !!side);
    };
    const atSide = (m) => (m.clientX < 14 ? "left" : m.clientX > innerWidth - 14 ? "right" : "");
    let side = "";
    const onUp = () => {
      el.removeEventListener("pointermove", onMove);
      el.classList.remove("is-sizing", "is-moving", "is-leaving");
      body?.rest();
      if (side) return tuck(side);
      dress();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("lostpointercapture", onUp, { once: true });
  });
  el.addEventListener("wheel", (e) => {
    const long = (box.width * image.height) / image.width - box.height;
    if (long < 1 || e.ctrlKey) return;
    e.preventDefault();
    top += e.deltaY;
    paint();
  }, { passive: false });
  el.addEventListener("dblclick", (e) => {
    if (!keys.contains(e.composedPath()[0])) size(picture.width, picture.height);
  });
  el.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 10 : 1;
    const act = {
      ArrowLeft: () => move(-step, 0), ArrowRight: () => move(step, 0), ArrowUp: () => move(0, -step), ArrowDown: () => move(0, step),
      "+": () => size(box.width * 1.1, box.height * 1.1), "=": () => size(box.width * 1.1, box.height * 1.1), "-": () => size(box.width / 1.1, box.height / 1.1),
      Delete: () => close(), Escape: () => close(),
    }[e.key];
    if (!act) return;
    e.preventDefault();
    e.stopPropagation(); // it is not for the page
    act();
  });
  const onResize = () => {
    box = keepInside(box, room());
    place();
  };
  addEventListener("resize", onResize);

  place();
  dress();
  liquidEnter(el);
  if (shelve) shelvePicture(blob, { ...facts, shown: true });
  return true;
}
