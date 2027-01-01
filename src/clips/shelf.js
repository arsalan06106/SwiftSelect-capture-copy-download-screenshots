/**
 * The clipboard's glass on a page. One piece that changes shape: a soft hill at
 * the window's edge while it is not needed, a drop to take hold of, a card
 * with what was copied and pinned (card.js), and a word of goodbye when it is
 * closed.
 *
 * It is dragged by its drop or its head and stays where it is put; near a
 * side it tucks in, and shows beforehand where. The key on the side it goes to
 * does the same. Left lying in the middle and not used for a while, it goes to
 * the nearest side by itself. Pinned, the card stays open, on every page,
 * until it is let go. Dropped on the trash blob, or thrown at it, it is gone from every
 * page until it is asked for again.
 */
import { bead, hueOf, white } from "../icons/index.js";
import { signOf } from "./row.js";
import { DOZE, DROP, EAR, GAP, IDLE, LURE, STIR, boxOf, nearSide, quietSide, restPlace } from "./rules.js";
import { button, make, paint } from "./parts.js";
import { createCard } from "./card.js";
import { createMenu } from "./menu.js";
import { createBin } from "./bin.js";
import { createCatch } from "./catch.js";
import { takeIn } from "./takeIn.js";
import { takenAlong } from "./beside.js";
import { fall } from "./fall.js";
import { createGoo } from "./goo.js";
import { whereTaken } from "./taken.js";
import { isPageDark } from "../theme.js";
import { keepOnTop, raise, toTop } from "../top.js";
import { ownTips } from "../ownTips.js";
import { currentToolbarLook } from "../capture/utils.js";
import { setSettings } from "../settings.js";
import { isOwnPage, remember, sendMessage, stillHere } from "../shared.js";
import { jellyIn, jellyOut, softBody, softKeys, reducedMotion, wobble, EASE } from "../jelly.js";
import css from "./shelf.css";

let sheet = null;

/**
 * The clipboard itself. At the side it lies there, large, and only the edges
 * of its papers look out. Drawn out the same one turns upright, gets small,
 * and is the sign in the drop. Only styles move it and give it its outlines,
 * which all have the same curves, so that one can flow into the other.
 */
const BOARD = `<svg class="clip-board" viewBox="0 0 42 46" aria-hidden="true">
  <defs>
    <linearGradient id="cb-body" x2="1" y2=".9"><stop stop-color="#878df8"/><stop offset=".3" stop-color="#6562ee"/><stop offset=".55" stop-color="#6c69f0"/><stop offset="1" stop-color="#8f97fa"/></linearGradient>
    <linearGradient id="cb-clip" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#d9deff"/></linearGradient>
    <linearGradient id="cb-glass" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".62"/><stop offset=".5" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity=".42"/></linearGradient>
    <linearGradient id="cb-lip" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".45"/><stop offset=".65" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity=".95"/></linearGradient>
    <linearGradient id="cb-blue" x2=".7" y2="1"><stop stop-color="#6accff"/><stop offset="1" stop-color="#1a87ea"/></linearGradient>
    <linearGradient id="cb-sun" x2=".7" y2="1"><stop stop-color="#ffcf6b"/><stop offset="1" stop-color="#ef8a10"/></linearGradient>
  </defs>
  <path class="cb-far" fill="url(#cb-blue)"/>
  <path class="cb-near" fill="url(#cb-sun)"/>
  <path class="cb-body" fill="url(#cb-body)"/>
  <path class="cb-lines" d="M10 14h22M10 21h22M10 28h13" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>
  <rect class="cb-clip" x="10" y="-4.500" width="22" height="8.800" rx="4.400" fill="url(#cb-clip)"/>
  <rect class="cb-grip" x="11.500" y="3" width="19" height="5" rx="2.500" fill="url(#cb-glass)" stroke="url(#cb-lip)" stroke-width=".8"/>
</svg>`;

export function createShelf({ settings, onGone, into = null }) {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
  }
  const host = make("div");
  host.dataset.qsRole = "qs-clips";
  Object.assign(host.style, { position: "fixed", inset: "0", width: "auto", height: "auto", maxWidth: "none", maxHeight: "none", margin: "0", padding: "0", border: "0", background: "none", overflow: "visible", zIndex: "2147483647", pointerEvents: "none", display: "none" });
  const root = host.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [sheet];
  ownTips(root);

  const bridge = make("i", "clip-bridge"); // between the drop and the edge: still on it
  const glass = make("div", "clip is-one");
  const goo = createGoo(glass); // its body, whatever it is at the moment
  const drop = button("clip-drop", "Clipboard", `<span class="clip-face">${BOARD}<b class="clip-count"></b></span><span class="clip-news"></span>`);
  drop.dataset.hue = "indigo";
  const card = createCard({
    settings,
    root,
    changed: () => state === "open" && be("open"),
    can: into?.can || ["pin", "annotate", "text"],
    into(clip, how) {
      if (into) into.into(clip, how);
      else sendMessage({ type: "clips-into", id: clip.id, into: how });
      if (!place.pinned) rest();
    },
  });
  const { head, tools, list } = card;
  const pin = button("clip-round clip-pin ss-pin", "Keep it open", bead("pin"));
  const more = button("clip-round clip-more", "More", bead("more"));
  for (const key of [pin, more]) key.dataset.hue = key.firstElementChild.dataset.hue; // lit in it
  const dock = button("clip-round clip-dock", "Tuck it away at the side", bead("dock"));
  tools.append(pin, more);
  head.append(dock);
  const bye = make("div", "clip-bye", `${bead("trash", "", "red")}<span><b>Clipboard closed</b><small></small></span><button type="button">Undo</button>`);
  bye.setAttribute("role", "status");
  const menu = createMenu(more, {
    settings,
    change: setSettings,
    clear: () => sendMessage({ type: "clips-clear" }),
    open: () => sendMessage({ type: "open-settings", hash: "clip-shelf" }),
    close: () => close(),
    flip(what) {
      const now = settings() || {};
      // To remember what is copied on every page it has to be on every page.
      if (what === "clipFly" || what === "clipOutside") return setSettings({ [what]: !now[what] });
      if (what === "clipAll") return now.clipAll ? setSettings({ clipAll: false, clipAsked: true }) : card.allow();
      setSettings(now.clipShelf ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true });
    },
  });
  glass.append(drop, card.el, bye, menu.el);
  const bin = createBin(root);
  root.append(goo.el, bridge, glass);
  softKeys(root);

  // ── Over everything ──
  // In the browser's top layer, where no z-index of the page or of another
  // extension reaches. Beside an open dialog of the page all else is dead to
  // the pointer, so it lies in that; over a film in full screen it is not
  // wanted, unless it was pinned.
  const own = isOwnPage(location.href);
  function keepUp() {
    if (gone) return;
    const film = !!document.fullscreenElement && !place.pinned;
    if (shown) host.style.display = film ? "none" : "";
    if (film) return;
    if (own && host.isConnected) return;
    raise(host, { plain: false });
    if (!own) keepOnTop(host, () => (glass.dataset.state === "open" ? card.head : drop));
  }
  let shown = false;

  let place = { side: "left", x: 0, y: 0.5, auto: true }; // `auto`: nobody put it there
  let byeAt = null; // where it says goodbye: where the trash blob was
  let state = "";
  let top = null; // of the open card: its head stays put while its length changes
  let gone = false;
  let touched = Date.now(); // when it was last used, on whatever page (`clipUsed`)
  let kept = 0; // …as it is stored

  const room = () => ({ width: document.documentElement.clientWidth || innerWidth, height: innerHeight });
  /** At its side it makes room for what others have put there (beside.js). */
  let beside = null; // the share of the window's height where there is room
  const lying = () => (place.side && beside !== null && !place.pinned ? { ...place, y: beside } : place);
  const atRest = () => (place.pinned ? "open" : place.side ? "ear" : "drop");

  // ── Its shape ──
  const setBox = (box) => {
    for (const [side, key] of [["left", "x"], ["top", "y"], ["width", "width"], ["height", "height"]]) glass.style[side] = `${box[key]}px`;
  };
  function be(next, { still = false } = {}) {
    if (gone) return;
    const first = !state;
    // From the card straight into the side: see .is-sinking.
    const sinks = next === "ear" && !still && (state === "open" || (state === "ear" && sinking));
    if (!sinks || state === "open") {
      clearTimeout(sinking);
      sinking = 0;
      glass.classList.toggle("is-sinking", sinks);
      if (sinks) sinking = setTimeout(sunk, reducedMotion() ? 0 : 560);
    }
    if (next !== "ear") lure(0);
    if (next !== state) top = null;
    state = next;
    const where = next === "bye" && byeAt ? byeAt : lying();
    const opens = next === "open" && glass.dataset.state !== "open";
    glass.dataset.state = next;
    if (opens && !first) toTop(host); // over what has come since, a pin too
    glass.dataset.side = where.side;
    glass.dataset.dock = nearSide(where);
    glass.classList.toggle("is-still", still || first);
    glass.classList.toggle("is-pinned", !!place.pinned);
    pin.setAttribute("aria-pressed", String(!!place.pinned));
    pin.dataset.tip = place.pinned ? "Let it go" : "Keep it open on every page";
    pin.setAttribute("aria-label", pin.dataset.tip);
    const box = boxOf(next, where, room(), next === "open" ? { tall: card.natural(), top } : { asleep: asleep() });
    glass.classList.toggle("is-asleep", next === "ear" && asleep());
    doze();
    if (next === "open") top = box.y;
    setBox(box);
    const hangs = where.side && next !== "bye" && boxOf("drop", where, room());
    goo.hang(hangs && where.side, hangs && hangs.y + hangs.height / 2);
    goo.follow({ still: still || first });
    bridge.hidden = next !== "drop" || !place.side;
    if (!bridge.hidden) Object.assign(bridge.style, { left: `${place.side === "left" ? 0 : room().width - GAP}px`, top: `${box.y}px`, width: `${GAP}px`, height: `${box.height}px` });
    if (next === "open") glass.style.setProperty("--card-h", `${box.height}px`);
    else menu.close();
    drop.inert = next === "open" || next === "bye";
    card.el.inert = next !== "open";
    bye.inert = next !== "bye";
    drop.setAttribute("aria-expanded", String(next === "open"));
    if (next !== "open") foresee("");
    if (first) dress();
  }

  let sinking = 0;
  function sunk() {
    sinking = 0;
    glass.classList.remove("is-sinking");
  }

  // ── Alive: at its side it feels the pointer coming, and leans over to it ──
  let lured = 0;
  function lure(near, dy = 0) {
    if (!near && !lured) return;
    lured = near;
    glass.style.setProperty("--lure", near.toFixed(2));
    glass.style.setProperty("--lean", `${(dy * near).toFixed(1)}px`);
    goo.follow();
  }
  // How often the pointer is at which side, two numbers: where nobody has put
  // the clipboard, it goes to the quieter one (quietSide()), on the next page.
  let been = { left: 0, right: 0, side: "left" };
  let beenAt = 0;
  let beenNew = false;
  const onPointer = (e) => {
    const { width } = room();
    if (e.timeStamp - beenAt > 250) {
      beenAt = e.timeStamp;
      keepUp(); // the page may have put a dialog up, or itself anew
      const third = e.clientX < width / 3 ? "left" : e.clientX > (width * 2) / 3 ? "right" : "";
      if (third) {
        been[third]++;
        beenNew = true;
        // What was long ago counts less and less.
        if (been.left + been.right > 4000) been = { ...been, left: been.left / 2, right: been.right / 2 };
      }
    }
    if (state !== "ear" || sinking || e.buttons) return;
    const far = place.side === "left" ? e.clientX : width - e.clientX;
    const reach = stirred || asleep() ? STIR : LURE;
    const box = far < reach && boxOf("ear", lying(), room());
    const dy = box ? e.clientY - box.y - box.height / 2 : 0;
    stir(box ? Math.hypot(far, dy) : Infinity);
    if (reducedMotion()) return;
    lure(box ? Math.max(0, 1 - Math.hypot(far, dy) / (reach * 0.87)) : 0, Math.max(-12, Math.min(12, dy * 0.22)));
  };
  addEventListener("pointermove", onPointer, { capture: true, passive: true });
  const onLeft = () => (lure(0), stir(Infinity));
  document.documentElement.addEventListener("pointerleave", onLeft);
  function keepBeen() {
    if (!beenNew || !stillHere()) return;
    beenNew = false;
    remember({ clipSides: been });
  }
  addEventListener("pagehide", keepBeen);

  /** Light or dark as all of SwiftSelect is here: as set, or as the page is, never as the spot it lies on. */
  function dress() {
    if (gone) return;
    glass.dataset.look = currentToolbarLook();
    const theme = settings()?.userTheme;
    const dark = own && document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : theme === "dark" || (theme !== "light" && isPageDark());
    glass.classList.add("qs-theme-glass");
    glass.classList.toggle("qs-theme-glass-dark", dark);
    goo.el.classList.toggle("is-dark", dark);
    goo.el.classList.toggle("qs-theme-glass-dark", dark);
    goo.el.dataset.look = glass.dataset.look;
    bin.el.classList.toggle("qs-theme-glass-dark", dark);
  }

  // The page may turn dark or light at any time.
  let dressing = 0;
  const dressSoon = () => {
    clearTimeout(dressing);
    dressing = setTimeout(dress, 120);
  };
  const tone = new MutationObserver(dressSoon);
  for (const el of [document.documentElement, document.body]) if (el) tone.observe(el, { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-mode", "data-color-mode", "data-color-scheme", "theme"] });
  const night = matchMedia("(prefers-color-scheme: dark)");
  night.addEventListener("change", dressSoon);

  /** The side swells where it would stick, while it may go there. */
  function foresee(side, y = place.y) {
    const box = side && boxOf("ear", { side, y }, room());
    goo.near(side, box && box.y + box.height / 2);
  }

  function open({ still = false } = {}) {
    clearTimeout(resting);
    if (!still) wake();
    if (state === "open") return;
    const byKey = root.activeElement === drop;
    dress();
    card.draw();
    be("open", { still });
    if (still) return;
    card.swellIn();
    card.seeWaiting();
    if (byKey) (card.first() || dock).focus({ preventScroll: true });
    refresh();
  }
  function rest() {
    const inside = root.activeElement;
    be(atRest());
    if (!inside || state === "open") return;
    settling = true; // the focus comes along; it does not call it out again
    drop.focus({ preventScroll: true });
    settling = false;
    used();
  }
  /** To the side it lies nearest, whether or not it was there before. */
  function tuck() {
    keepPlace({ ...place, side: nearSide(place), pinned: false });
    rest();
  }
  function keepPlace(next) {
    const { at, ...where } = next;
    beside = null;
    place = where.side || where.pinned ? where : { ...where, at: Date.now() };
    makeRoomSoon();
    remember({ clipPlace: place });
    watch();
  }

  // ── Beside what others have at this side ──
  let looking = 0;
  function makeRoomSoon(after = 500) {
    clearTimeout(looking);
    looking = setTimeout(makeRoom, after);
  }
  function makeRoom() {
    if (gone || !shown || !place.side || place.pinned || document.visibilityState !== "visible" || !["ear", "drop"].includes(state) || glass.matches(".is-held, .is-news")) return;
    const y = takenAlong(place.side, place.y * innerHeight, EAR.height + 14, host);
    const now = y === null ? null : y / innerHeight;
    if (now === beside || (now !== null && beside !== null && Math.abs(now - beside) < 0.004)) return;
    beside = now;
    be(state);
  }

  // ── Out of the way, when it lies in the middle and nobody needs it ──
  // Its clock (`place.at`) is the same on every page, so going from one page
  // to the next does not start it again. Only the page that is seen acts on it.
  const came = Date.now();
  let idle = 0;
  function watch() {
    clearTimeout(idle);
    if (gone || place.side || place.pinned || document.visibilityState !== "visible") return;
    idle = setTimeout(tidy, Math.max(1500, (place.at || came) + IDLE - Date.now()));
  }
  function tidy() {
    if (gone || place.side || place.pinned || document.visibilityState !== "visible") return;
    const busy = state !== "drop" || falling || glass.matches(".is-held, .is-news, :hover");
    if (busy) return void (idle = setTimeout(tidy, 8000));
    keepPlace({ ...place, side: nearSide(place) });
    be("ear");
  }
  // ── Asleep ──
  // Left alone for a moment, it sinks to its rim. What comes, or a
  // pointer, wakes it: here and on every page.
  let dozing = 0;
  let stirred = false; // the pointer comes: its papers look out
  let closest = Infinity; // how near it has been, this time
  let calming = 0;
  const asleep = () => !stirred && Date.now() - touched >= DOZE;
  const calm = (after) => {
    clearTimeout(calming);
    calming = setTimeout(() => {
      calming = 0;
      stirred = false;
      if (state === "ear") be("ear");
    }, after);
  };
  /**
   * It answers a pointer that comes, once, and sleeps on: also under one that
   * only stays near. Coming nearer still, it answers again.
   */
  function stir(far) {
    if (far >= STIR) {
      closest = Infinity;
      if (stirred) calm(120);
      return;
    }
    if (far > closest - 12) return;
    closest = far;
    if (!stirred && !asleep()) return;
    if (!stirred) {
      stirred = true;
      be("ear");
    }
    calm(650);
  }
  function doze() {
    clearTimeout(dozing);
    if (gone || state !== "ear" || stirred || asleep()) return;
    dozing = setTimeout(() => state === "ear" && (be("ear"), makeRoomSoon()), touched + DOZE - Date.now() + 50);
  }
  function wake(at = Date.now()) {
    touched = Math.max(touched, at);
    if (touched - kept > DOZE / 4) remember({ clipUsed: (kept = touched) });
    if (state === "ear" && glass.classList.contains("is-asleep") && !asleep()) be("ear");
  }

  /** It was just used: the clock starts again. */
  function used() {
    wake();
    if (!place.side && !place.pinned && Date.now() - (place.at || 0) > 5000) keepPlace(place);
  }

  // ── Pinned: open, here and on every page ──
  pin.addEventListener("click", () => {
    keepPlace({ ...place, pinned: !place.pinned });
    be("open");
  });

  // ── Closed, on every page, until it is asked for ──
  let leaving = 0;
  function close({ from = null } = {}) {
    bye.querySelector("small").textContent = `${settings()?.clipAll ? "Copies are still remembered. " : ""}Find it in SwiftSelect's menu.`;
    byeAt = from;
    be("bye");
    remember({ clipClosed: true });
    goSoon();
  }
  const goSoon = (after = 3800) => {
    clearTimeout(leaving);
    leaving = setTimeout(go, after);
  };
  bye.addEventListener("pointerenter", () => clearTimeout(leaving));
  bye.addEventListener("pointerleave", () => state === "bye" && goSoon(1600));
  bye.querySelector("button").addEventListener("click", () => {
    clearTimeout(leaving);
    byeAt = null;
    remember({ clipClosed: false });
    open();
  });

  /** Into the trash blob, from where it is: smaller and smaller, and gone. */
  async function feed() {
    const mouth = bin.middle();
    const box = glass.getBoundingClientRect();
    const [dx, dy] = [mouth.x - box.left - box.width / 2, mouth.y - box.top - box.height / 2];
    const small = 14 / Math.max(box.width, box.height, 1);
    goo.follow();
    bin.feel(null);
    if (!reducedMotion()) {
      const now = getComputedStyle(glass).scale;
      const way = glass.animate(
        [
          { translate: "0 0", scale: now === "none" ? "1" : now, rotate: "0deg", easing: EASE.fall },
          { translate: `${dx}px ${dy}px`, scale: `${small * Number.parseFloat(now === "none" ? 1 : now)}`, rotate: `${dx > 0 ? 24 : -24}deg` },
        ],
        { duration: Math.min(420, 200 + Math.hypot(dx, dy) * 0.4), fill: "forwards" },
      );
      await Promise.race([way.finished.catch(() => {}), new Promise((r) => setTimeout(r, 700))]);
      bin.gulp();
      await new Promise((r) => setTimeout(r, 330));
      way.cancel();
    }
    // The blob itself turns into the word of goodbye.
    glass.classList.remove("is-held", "is-shrunk");
    glass.classList.add("is-still");
    glass.dataset.state = "drop";
    setBox({ x: mouth.x - 32, y: mouth.y - 32, width: 64, height: 64 });
    void glass.offsetWidth;
    glass.classList.remove("is-still");
    bin.hide();
    close({ from: { side: "", x: 0.5, y: mouth.y / room().height } });
  }

  // ── The drop: out from the edge while the pointer is there ──
  let resting = 0;
  let settling = false;
  glass.addEventListener("pointerenter", () => {
    clearTimeout(resting);
    if (state === "ear") be("drop");
  });
  const restSoon = (after = 550) => {
    clearTimeout(resting);
    resting = setTimeout(() => state === "drop" && !drop.matches(":focus-visible, :hover") && !bridge.matches(":hover") && !falling && be(atRest()), after);
  };
  for (const part of [glass, bridge]) part.addEventListener("pointerleave", () => {
    // Opened, it was used. Only touched in passing, it goes back to sleep at once.
    if (state !== "drop" || !place.side) used();
    restSoon(place.side ? 260 : 550);
  });
  bridge.addEventListener("click", () => open());
  drop.addEventListener("focus", () => state === "ear" && !settling && be("drop"));
  drop.addEventListener("blur", () => restSoon());
  drop.addEventListener("click", (e) => {
    // A drag ends in a click as well.
    if (moved) e.preventDefault();
    else open();
  });

  // ── Dragging, by the drop or the card's head ──
  let moved = false;
  const body = softBody(glass);
  function grab(e) {
    const handle = e.currentTarget;
    if (e.button || state === "bye" || (handle === head && e.composedPath().some((n) => n.matches?.("button, input")))) return;
    const start = glass.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY };
    let last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    let speed = { x: 0, y: 0 };
    moved = false;
    handle.setPointerCapture(e.pointerId);
    // Shrunk for the trash blob it hangs on the pointer, not beside it.
    glass.style.transformOrigin = `${from.x - start.left}px ${from.y - start.top}px`;
    const middle = () => {
      const x = start.left + last.x - from.x + start.width / 2;
      const y = start.top + last.y - from.y + start.height / 2;
      // The card tucks in when the pointer itself is taken to the side.
      return state === "open" && (last.x < 40 || last.x > room().width - 40) ? { x: last.x, y } : { x, y };
    };
    const onMove = (m) => {
      const dx = m.clientX - from.x;
      const dy = m.clientY - from.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) {
        menu.close();
        bin.show();
      }
      moved = true;
      glass.classList.add("is-held");
      const dt = Math.max(1, m.timeStamp - last.t);
      speed = { x: speed.x * 0.6 + ((m.clientX - last.x) / dt) * 0.4, y: speed.y * 0.6 + ((m.clientY - last.y) / dt) * 0.4 };
      last = { x: m.clientX, y: m.clientY, t: m.timeStamp };
      // Near the blob it gets small, and is drawn over to it.
      const drawn = bin.feel({ x: last.x, y: last.y, r: 20 });
      const mouth = bin.middle();
      glass.classList.toggle("is-shrunk", drawn > 0);
      glass.style.setProperty("--shrunk", String(state === "open" ? 0.16 : 0.74));
      glass.style.left = `${start.left + dx + (mouth.x - last.x) * drawn * 0.5}px`;
      glass.style.top = `${start.top + dy + (mouth.y - last.y) * drawn * 0.5}px`;
      body.move(m.clientX, m.clientY, m.timeStamp);
      const landing = restPlace(middle(), { x: 0, y: 0 }, room());
      foresee(drawn ? "" : landing.side, landing.y);
    };
    const onUp = (u) => {
      handle.removeEventListener("pointermove", onMove);
      body.rest();
      if (!moved) return;
      setTimeout(() => (moved = false));
      if (u.timeStamp - last.t > 90) speed = { x: 0, y: 0 }; // it was held still first
      if (bin.has(last) || bin.catches(last, speed)) return feed();
      bin.hide();
      glass.classList.remove("is-held", "is-shrunk");
      glass.style.removeProperty("transform-origin");
      const wasOpen = state === "open";
      const next = restPlace(middle(), wasOpen ? { x: 0, y: 0 } : speed, room());
      keepPlace({ ...next, pinned: !!place.pinned && !next.side });
      if (place.side) {
        body.bump(1);
        setTimeout(() => state === "ear" && goo.plop(), 210);
      }
      top = start.top + last.y - from.y;
      be(wasOpen && !place.side ? "open" : atRest());
      foresee("");
      dress();
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("lostpointercapture", onUp, { once: true });
  }
  drop.addEventListener("pointerdown", grab);
  head.addEventListener("pointerdown", grab);

  /**
   * Where the blob waits for an entry: under the card, or where there is no
   * room, beside its foot. Never over the middle of the page: that is where
   * an entry is dropped, and many a page has its message box at the foot.
   */
  function besideCard() {
    const box = glass.getBoundingClientRect();
    const { width, height } = room();
    const far = 46; // from the card's edge to the middle of the blob
    if (box.bottom + far + 40 < height) return { x: Math.min(width - 44, Math.max(44, box.left + box.width / 2)), y: box.bottom + far };
    const left = box.left + box.width / 2 > width / 2;
    return { x: left ? Math.max(40, box.left - far) : Math.min(width - 40, box.right + far), y: Math.min(height - 44, box.bottom - 40) };
  }

  // An entry that is dragged can go into the blob, too.
  let carried = null;
  list.addEventListener("dragstart", (e) => {
    if (e.defaultPrevented) return;
    carried = e.target.closest?.(".clip-row");
    delete carried.dataset.binned;
    bin.el.classList.add("takes-entries");
    setTimeout(() => carried && bin.show(0, besideCard())); // not into the picture that is dragged
  });
  list.addEventListener("dragend", () => {
    carried = null;
    bin.hide();
    bin.el.classList.remove("takes-entries");
  });
  // It feels it coming, as it feels the clipboard itself.
  const onCarry = (e) => carried && bin.feel({ x: e.clientX, y: e.clientY, r: 16 });
  addEventListener("dragover", onCarry, true);
  for (const type of ["dragenter", "dragover"]) {
    bin.el.addEventListener(type, (e) => {
      if (!carried) return;
      e.preventDefault();
      e.stopPropagation(); // some pages answer "no" to every drag
      e.dataTransfer.dropEffect = "copy";
    });
  }
  bin.el.addEventListener("dragleave", () => bin.feel(null));
  bin.el.addEventListener("drop", (e) => {
    if (!carried) return;
    e.preventDefault();
    e.stopPropagation();
    carried.dataset.binned = "1";
    bin.gulp();
    card.remove(carried);
  });

  // ── The card ──
  dock.addEventListener("click", tuck);
  // Before it is pressed: the card leans over, and the sliver waits there.
  const lean = (on) => () => {
    glass.classList.toggle("is-leaning", on);
    foresee(on && state === "open" ? nearSide(place) : "");
  };
  for (const type of ["pointerenter", "focus"]) dock.addEventListener(type, () => (type === "pointerenter" || dock.matches(":focus-visible")) && lean(true)());
  for (const type of ["pointerleave", "blur"]) dock.addEventListener(type, lean(false));

  glass.addEventListener("pointerdown", card.noteSpot, true);
  glass.addEventListener("mousedown", card.keepTyping);
  glass.addEventListener("keydown", (e) => {
    e.stopPropagation(); // none of it is for the page
    if (card.onKey(e)) return;
    if (e.key === "Escape" && state === "open" && !menu.isOpen()) {
      e.preventDefault();
      if (place.pinned) document.activeElement?.blur?.(); // it stays; the page has the keys again
      else rest();
    }
  });
  for (const type of ["keyup", "keypress"]) glass.addEventListener(type, (e) => e.stopPropagation());
  // A press on the page puts it away, unless it is to go on typing. Only once
  // it is let go: it may have been the start of a drag that ends in here.
  let pressed = false;
  let wrote = null; // the field that had the keys before the press
  const onPage = (e) => {
    pressed = false;
    wrote = card.writing();
    if (state !== "open" || place.pinned || e.composedPath().includes(host)) return;
    const on = e.composedPath()[0];
    if (on?.isContentEditable || on?.matches?.("input, textarea, select, label")) return;
    pressed = true;
    if (e.pointerType === "touch") onLetGo();
  };
  const onLetGo = (e) => {
    if (pressed && state === "open" && !place.pinned) {
      // The words "Write a message" often lie over the field, not in it: the page
      // takes such a press into the field, and it was one to go on typing.
      setTimeout(() => {
        const now = card.writing();
        const r = now?.getBoundingClientRect();
        const onIt = r && e && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (state === "open" && !(now && (now !== wrote || onIt))) rest();
      });
    }
    pressed = false;
  };
  const onTakenAway = () => (pressed = false); // Chrome has it now: a drag
  addEventListener("pointerdown", onPage, true);
  addEventListener("pointerup", onLetGo, true);
  addEventListener("pointercancel", onTakenAway, true);

  // ── Something is dragged about on the page ──
  // An open card would lie in the way of wherever it goes: it becomes a blob
  // that waits beside. Pinned, it stays and fades back to make room for it.
  // Lying at the side it leans over to what comes, and is out before it is here.
  let caught = ""; // what it was when the drag began
  const catcher = createCatch({
    zone: () => glass.getBoundingClientRect(),
    ours: (e) => !!carried || !shown || state === "bye" || glass.classList.contains("is-held") || e.composedPath().includes(host) && e.type === "dragstart",
    begin({ internal }) {
      caught = state;
      clearTimeout(resting);
      pressed = false;
      glass.classList.add("is-awaiting");
      if (state === "open" && !place.pinned && !internal) be("drop");
    },
    feel({ want, inside, dy }) {
      glass.classList.toggle("is-ready", inside);
      glass.style.setProperty("--want", want.toFixed(2));
      if (state === "open") return;
      if (state === "ear" && want < 0.42) return lure(Math.min(1, want * 2.2), clampLean(dy));
      if (state === "ear") be("drop");
      if (state !== "drop") return;
      if (want < 0.12 && caught === "ear") return be("ear");
      const box = boxOf("drop", lying(), room());
      const more = 14 * want + (inside ? 8 : 0);
      setBox({ x: box.x - more / 2, y: box.y - more / 2, width: box.width + more, height: box.height + more });
      goo.follow();
    },
    async take(got) {
      const how = await takeIn(got);
      if (gone) return;
      if (how.ok) return wobble(glass, { x: 0.16, y: -0.12 });
      sayNo(how.why);
    },
    end(taken) {
      glass.classList.remove("is-awaiting", "is-ready");
      glass.style.removeProperty("--want");
      lure(0);
      if (state === "drop") {
        be("drop");
        if (!taken) restSoon(caught === "open" ? 260 : 420);
      }
    },
  });
  const clampLean = (dy) => Math.max(-12, Math.min(12, dy * 0.1));

  /** Why it did not take it: on the card, or beside the drop. */
  let refusing = 0;
  function sayNo(why = "") {
    if (state === "open") return card.say(why);
    clearTimeout(refusing);
    no.querySelector("b").textContent = why;
    const at = glass.getBoundingClientRect();
    const left = at.left + at.width / 2 < room().width / 2;
    Object.assign(no.style, { top: `${at.top + at.height / 2}px`, left: left ? `${at.right + 10}px` : "auto", right: left ? "auto" : `${room().width - at.left + 10}px` });
    no.hidden = false;
    jellyIn(no, { from: "0.6 0.6", duration: 520 });
    wobble(glass, { x: -0.1, y: 0.1 });
    refusing = setTimeout(async () => {
      await jellyOut(no, { to: "0.8 0.7" });
      no.hidden = true;
      if (state === "drop") restSoon(200);
    }, 1900);
  }
  const no = make("div", "clip-no-thanks", `${bead("close", "", "red")}<b></b>`);
  no.hidden = true;
  no.setAttribute("role", "status");
  root.append(no);

  const onResize = () => (makeRoomSoon(), be(state, { still: true }));
  addEventListener("resize", onResize);

  // ── What comes ──
  /** What is on the shelf now. `news`: something changed, so say so. One after another: two at once would both find the same thing new. */
  let reading = Promise.resolve();
  const refresh = (how) => (reading = reading.catch(() => {}).then(() => readAgain(how)));
  let told = { hash: "", at: 0 }; // what was said last
  /** The same thing may come twice, by two ways: it is one piece of news. */
  const isNew = (clip) => {
    const hash = `${clip.id}`;
    const twice = told.hash === hash && Date.now() - told.at < 2500;
    told = { hash, at: Date.now() };
    return !twice;
  };
  async function readAgain({ news = false } = {}) {
    if (gone) return;
    const newest = card.clips[0]?.at || 0;
    const got = await card.refresh();
    if (!got || gone) return;
    const { clips } = card;
    if (got.filming) host.style.visibility = "hidden"; // a page that loaded while its tab is recorded
    drop.setAttribute("aria-label", clips.length ? `Clipboard, ${clips.length}` : "Clipboard");
    menu.tell(clips.filter((c) => !c.kept).length);
    const came = news && clips[0]?.at > newest && isNew(clips[0]) ? clips[0] : null;
    if (!came || !["ear", "drop"].includes(state)) count(); // else once it has it
    if (state === "open") {
      // It becomes the sign of the new entry, that comes where it lies.
      let rested = null;
      const lies = new Promise((resolve) => (rested = resolve));
      if (came && (await dropIn(came, (face, layer) => rested(layer)))) {
        const layer = await Promise.race([lies, new Promise((resolve) => setTimeout(resolve, 600))]);
        if (state === "open") card.update({ ...got, known: 1 });
        if (layer) melt(layer);
      } else if (state === "open") card.update(got);
    } else if (came) announce(came);
  }

  const count = () => (drop.querySelector(".clip-count").textContent = card.clips.length ? Math.min(card.clips.length, 99) : "");
  /** What a clip looks like on a drop. */
  function faceOf(clip) {
    if (clip.kind === "text") return make("i", "", white(signOf(clip)));
    const canvas = make("canvas");
    paint(canvas, clip.thumb);
    return canvas;
  }
  /** SwiftSelect's own message on this page, where it says it has it. */
  const saidAt = () => {
    const box = document.querySelector('[data-qs-role="qs-status"]')?.shadowRoot?.querySelector(".qs-status")?.getBoundingClientRect();
    return box?.width ? box : null;
  };
  const LIES = DROP / 2 - 6; // radius of what lies in the drop
  let falling = 0;
  /** From where it was taken on this page, if it was, into the glass. */
  async function dropIn(clip, landed) {
    if (document.visibilityState !== "visible" || settings()?.clipFly === false) return false;
    const from = whereTaken() || saidAt();
    if (!from) return false;
    falling++;
    const into = () => {
      const box = glass.getBoundingClientRect();
      if (state === "open") {
        // Where the sign of the first entry is: that is where the new one comes.
        const first = glass.querySelector(".clip-row .clip-body")?.getBoundingClientRect();
        return first?.width ? { x: first.left + 18, y: first.top + Math.min(first.height / 2, 18), r: 14 } : { x: box.left + 34, y: box.top + Math.min(150, box.height * 0.4), r: 22 };
      }
      return { x: box.left + box.width / 2, y: box.top + box.height / 2, r: DROP / 2 };
    };
    const [was, goal] = [{ x: from.x + from.width / 2, y: from.y + from.height / 2 }, into()];
    const fell = await fall(root, { from, into, hue: clip.kind === "text" ? hueOf(signOf(clip)) : "iris", face: faceOf(clip), rest: state === "open" ? 16 : LIES, landed });
    falling--;
    // Caught: the glass gives way with it, and comes back.
    if (fell && !gone) {
      const far = Math.hypot(goal.x - was.x, goal.y - was.y) || 1;
      const push = state === "open" ? 5 : 9;
      glass.animate({ translate: ["0 0", `${((goal.x - was.x) / far) * push}px ${((goal.y - was.y) / far) * push}px`, "0 0"] }, { duration: 340, easing: EASE.rise, composite: "add" });
      goo.follow();
    }
    return fell;
  }

  /** It gets as small as the entry's own sign that comes under it, and is that. */
  function melt(layer) {
    const at = layer.querySelector(".clip-fall-face")?.getBoundingClientRect();
    if (at) layer.style.transformOrigin = `${at.x + at.width / 2}px ${at.y + at.height / 2}px`;
    const away = layer.animate({ scale: [1, 0.7], opacity: [1, 1, 0] }, { duration: 380, easing: EASE.inOut, fill: "forwards" });
    away.finished.catch(() => {}).then(() => layer.remove());
  }

  /** Something came: the sliver swells to the drop, and shows what it was. */
  let saying = 0;
  async function announce(clip) {
    wake();
    if (!["ear", "drop"].includes(state) || document.visibilityState !== "visible") return void count();
    be("drop");
    clearTimeout(resting);
    const news = drop.querySelector(".clip-news");
    const show = (face) => {
      face.classList.add("clip-fall-face");
      face.removeAttribute("style");
      news.dataset.hue = clip.kind === "text" ? hueOf(signOf(clip)) : "iris";
      news.replaceChildren(face);
      glass.classList.add("is-news");
    };
    // What flew lies in the glass now: the very same thing, nothing changes.
    const fell = await dropIn(clip, (face, layer) => {
      glass.classList.add("is-caught");
      show(face);
      layer.remove();
      requestAnimationFrame(() => requestAnimationFrame(() => glass.classList.remove("is-caught")));
    });
    if (gone || !["ear", "drop"].includes(state)) return void count();
    if (fell) glass.classList.add("is-taking"); // the clipboard makes room for it
    else show(faceOf(clip));
    be("drop");
    wobble(glass, fell ? { x: 0.24, y: -0.18, duration: 460 } : { x: 0.1, y: -0.08, delay: 160 });
    clearTimeout(saying);
    saying = setTimeout(() => {
      // And the clipboard takes it: it sinks in, and the number is one more.
      count();
      glass.classList.remove("is-news", "is-taking");
      wobble(glass, { x: -0.12, y: 0.12, delay: 130, duration: 420 });
      restSoon(650);
    }, fell ? 480 : 1300);
  }

  const ready = chrome.storage.local.get(["clipPlace", "clipSides", "clipAsked", "clipReadAsked", "clipUsed"]).then(async (was) => {
    if (gone) return;
    if (was.clipSides) been = was.clipSides;
    if (was.clipPlace) place = was.clipPlace;
    if (place.auto && !place.pinned) {
      const side = quietSide(been);
      if (side !== been.side) [been.side, beenNew] = [side, true];
      place = { ...place, side, x: side === "left" ? 0 : 1 };
    }
    if (was.clipUsed) touched = kept = was.clipUsed;
    else wake();
    watch();
    card.asking({ asked: !!was.clipAsked, askedRead: !!was.clipReadAsked });
    if (place.pinned) await refresh(); // it comes with its contents
    if (gone) return;
    shown = true;
    keepUp();
    goo.follow();
    if (place.pinned) {
      open({ still: true });
      jellyIn(glass, { duration: 420 });
      if (!reducedMotion()) goo.el.animate({ opacity: [0, 1] }, { duration: 240 });
    } else {
      be(atRest(), { still: true });
      await refresh();
      makeRoomSoon(1200); // others come to the page after it, too
    }
  });
  // Moved, pinned or let go in another tab: it is the same here.
  const onStore = (changes, area) => {
    if (area !== "local") return;
    if (changes.clipAsked) card.asking({ asked: !!changes.clipAsked.newValue });
    if (changes.clipReadAsked) card.asking({ askedRead: !!changes.clipReadAsked.newValue });
    if (changes.clipUsed?.newValue > kept) wake((kept = changes.clipUsed.newValue));
    const next = changes.clipPlace?.newValue;
    if (!next || moved || JSON.stringify(next) === JSON.stringify(place) || !["ear", "drop", "open"].includes(state)) return;
    if (state === "open" && !place.pinned) return; // being read
    place = next;
    beside = null;
    makeRoomSoon();
    watch();
    const still = document.visibilityState !== "visible";
    if (place.pinned && state !== "open") open({ still });
    else be(atRest(), { still });
  };
  chrome.storage.onChanged.addListener(onStore);
  const onSeen = () => {
    if (document.visibilityState !== "visible") keepBeen();
    watch();
    if (state === "ear") be("ear", { still: true }); // asleep by now, or woken elsewhere
    if (document.visibilityState !== "visible") return;
    dress();
    makeRoomSoon(700);
    refresh();
  };
  document.addEventListener("visibilitychange", onSeen);
  document.addEventListener("fullscreenchange", keepUp);
  addEventListener("close", keepUp, true); // a dialog of the page, that it may have lain in

  function go() {
    if (gone) return;
    gone = true;
    clearTimeout(leaving);
    clearTimeout(idle);
    clearTimeout(dozing);
    menu.close();
    clearTimeout(looking);
    clearTimeout(refusing);
    clearTimeout(dressing);
    catcher.remove();
    tone.disconnect();
    night.removeEventListener("change", dressSoon);
    document.removeEventListener("fullscreenchange", keepUp);
    removeEventListener("close", keepUp, true);
    removeEventListener("pointerdown", onPage, true);
    removeEventListener("pointerup", onLetGo, true);
    removeEventListener("pointercancel", onTakenAway, true);
    removeEventListener("resize", onResize);
    removeEventListener("pointermove", onPointer, true);
    removeEventListener("pagehide", keepBeen);
    document.documentElement.removeEventListener("pointerleave", onLeft);
    keepBeen();
    removeEventListener("dragover", onCarry, true);
    document.removeEventListener("visibilitychange", onSeen);
    if (stillHere()) chrome.storage.onChanged.removeListener(onStore);
    goo.follow();
    goo.el.animate({ opacity: [1, 0] }, { duration: 160, fill: "forwards" });
    jellyOut(glass, { to: "0.6 0.5" }).then(() => host.remove());
    onGone();
  }

  return {
    refresh,
    /** Something copied on the page is not kept: it says so, once it is there to say it. */
    refuse: (why) => state && !gone && state !== "bye" && sayNo(why),
    /** The settings changed. */
    settle() {
      menu.tell();
      dress();
      if (state !== "open") return;
      card.drawAsk();
      be("open");
    },
    /** Asked for by name: open, or shown for a moment with what just came. */
    async come({ open: wide = false } = {}) {
      await ready;
      shown = true;
      keepUp();
      if (wide) return state === "open" ? tuck() : open();
      if (card.clips[0]) announce(card.clips[0]);
    },
    /** No longer wanted here. A goodbye is let finish: it may be undone. */
    remove() {
      if (state !== "bye") go();
    },
  };
}
