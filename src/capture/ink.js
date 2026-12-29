/**
 * Drawing on the page while it is recorded, with the Studio's own marks: they
 * are drawn by the same code (editor/renderer.js), only live. They hold on to
 * what they were drawn on, so they go along when it is scrolled.
 *
 *   const ink = openInk({ onChange, onTouch, onEnd });
 *                        `onTouch(box)`: something changes there, or, without
 *                        a box, on the whole page
 *   ink.use(on)          the pointer draws, or belongs to the page again
 *   ink.set({ tool, color, width, fade })
 *   ink.undo(), ink.clear(), ink.now(), ink.remove()
 *   ink.board("light" | "dark" | "")   an empty board over the page, or none
 *
 * `fade`: what was drawn goes away by itself, so nobody has to tidy up. What
 * hides something never does.
 */
import { makeShadowOverlay } from "../overlay.js";
import { cursor } from "../cursors.js";
import { drawSingleLayer, drawSpotlightOverlay } from "../editor/renderer.js";
import { TEXT_FONTS, getLayerBounds, hitTestLayers } from "../editor/model.js";
import { toTop } from "../top.js";

export const TOOLS = [
  { id: "pen", name: "Pen", key: "P", icon: "brush", says: "draw freely" },
  { id: "highlighter", name: "Marker", key: "H", icon: "highlighter", says: "pull it over the words" },
  { id: "arrow", name: "Arrow", key: "A", icon: "line", says: "pull it to what you mean" },
  { id: "rect", name: "Box", key: "R", icon: "rect", says: "Shift makes it square" },
  { id: "ellipse", name: "Circle", key: "O", icon: "ellipse", says: "Shift makes it round" },
  { id: "counter", name: "Steps", key: "S", icon: "counter", says: "click for 1, 2, 3" },
  { id: "text", name: "Text", key: "T", icon: "type", says: "click, then type" },
  { id: "spotlight", name: "Spotlight", key: "L", icon: "spotlight", says: "all but this goes dark" },
  { id: "blur", name: "Hide", key: "B", icon: "blur", says: "nobody can read what is under it" },
];
/** On the page without a recorder there is room for two more (drawBar.js). */
export const MORE_TOOLS = [
  { id: "laser", name: "Laser", key: "E", icon: "laser", says: "points, and leaves nothing" },
  { id: "erase", name: "Eraser", key: "X", icon: "eraser", says: "wipe over a mark" },
];
const LASTS = 3600; // ms a mark stays before it fades
const FADES = 700;
const TRAIL = 900; // ms the laser's light stays behind it
const BOARDS = { light: "#fbfbfd", dark: "#1b2230" };

export function openInk({ onChange = () => {}, onTouch = () => {}, onEnd = () => {}, onStroke = () => {}, more = [] } = {}) {
  const { host, el } = makeShadowOverlay("qs-ink");
  const canvas = el.appendChild(document.createElement("canvas"));
  // What hides something lies on the page itself: scrolled, it goes along in
  // the very same picture. Laid out by hand it came one picture late.
  const veils = makeShadowOverlay("qs-veils");
  Object.assign(veils.host.style, { position: "absolute", inset: "0 auto auto 0", width: "0", height: "0" });
  toTop(host);
  const ctx = canvas.getContext("2d");
  let how = { tool: "pen", color: "#FF3333", width: 5, fade: true };
  let marks = []; // { layer, on, was, shift, veil, done }
  let drawing = null;
  let typing = null;
  let using = false;
  let frame = 0;
  let timer = 0;
  let aside = null; // where a mark is drawn that fades
  let light = []; // the laser: { x, y, t, on }
  let board = null;
  const tools = [...TOOLS, ...more];

  // ── What a mark holds on to ──
  function under(x, y) {
    const on = document.elementsFromPoint(x, y).find((n) => !n.classList?.contains("qs-shadow-host") && n !== document.documentElement && n !== document.body);
    const at = (on || document.documentElement).getBoundingClientRect();
    return { on: on || document.documentElement, was: { x: at.x, y: at.y } };
  }
  /** In a bar that stays where it is while the page is scrolled? */
  function isFixed(on) {
    for (let n = on; n; n = n.parentElement) if (getComputedStyle(n).position === "fixed") return true;
    return false;
  }
  function shiftOf(mark) {
    if (mark.on.isConnected) {
      const { x, y, width } = mark.on.getBoundingClientRect();
      if (width || mark.on === document.documentElement) mark.shift = { x: x - mark.was.x, y: y - mark.was.y };
    }
    return mark.shift;
  }

  function touch(mark) {
    const { layer, shift } = mark;
    if (layer.type === "spotlight") return onTouch(null);
    const { x, y, width, height } = getLayerBounds(layer);
    const more = (layer.lineWidth || 0) * 2 + (layer.fontSize || 0);
    onTouch({ x: x + shift.x - more, y: y + shift.y - more, width: width + 2 * more, height: height + 2 * more });
  }

  // ── Painting ──
  function fit() {
    const px = Math.min(3, devicePixelRatio);
    const [w, h] = [Math.round(innerWidth * px), Math.round(innerHeight * px)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    return px;
  }
  const strengthOf = (mark, now) => (mark.done && mark.fades ? Math.max(0, 1 - Math.max(0, now - mark.done - LASTS) / FADES) : 1);
  function paint() {
    frame = 0;
    const px = fit();
    const now = performance.now();
    for (const mark of marks.filter((m) => strengthOf(m, now) <= 0)) remove(mark);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const all = drawing ? [...marks, drawing] : marks;
    for (const m of all) if (m === drawing || strengthOf(m, now) < 1) touch(m);
    // What is dimmed lies under every other mark.
    const spots = all.filter((m) => m.layer.type === "spotlight");
    if (spots.length) {
      ctx.setTransform(px, 0, 0, px, 0, 0);
      ctx.globalAlpha = Math.max(...spots.map((m) => strengthOf(m, now)));
      drawSpotlightOverlay(ctx, { layers: spots.map((m) => ({ ...m.layer, x: m.layer.x + shiftOf(m).x, y: m.layer.y + shiftOf(m).y })) }, innerWidth, innerHeight);
      ctx.globalAlpha = 1;
    }
    for (const mark of all) {
      const { layer } = mark;
      const { x, y } = shiftOf(mark);
      if (layer.type === "spotlight") continue;
      if (layer.type === "blur") {
        const [ox, oy] = mark.stays ? [0, 0] : [scrollX, scrollY];
        Object.assign(mark.veil.style, { left: `${layer.x + x + ox}px`, top: `${layer.y + y + oy}px`, width: `${layer.width}px`, height: `${layer.height}px` });
        continue;
      }
      const strength = strengthOf(mark, now);
      let to = ctx;
      if (strength < 1) {
        aside ||= new OffscreenCanvas(1, 1);
        if (aside.width !== canvas.width || aside.height !== canvas.height) Object.assign(aside, { width: canvas.width, height: canvas.height });
        to = aside.getContext("2d");
        to.setTransform(1, 0, 0, 1, 0, 0);
        to.clearRect(0, 0, aside.width, aside.height);
      }
      to.setTransform(px, 0, 0, px, x * px, y * px);
      drawSingleLayer(to, layer, { assets: new Map(), canvas });
      if (to === ctx) continue;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = strength;
      ctx.drawImage(aside, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (light.length) shine(px, now);
    clearTimeout(timer);
    const next = Math.min(...marks.filter((m) => m.done && m.fades).map((m) => m.done + LASTS - now));
    if (next <= 0) soon();
    else if (next < Infinity) timer = setTimeout(soon, next);
  }
  const soon = () => void (frame ||= requestAnimationFrame(paint));

  /** The laser: a point of light, and where it was pulled with the button down. */
  function shine(px, now) {
    const last = light.at(-1);
    light = light.filter((p) => p === last || now - p.t < (p.on ? TRAIL : 170));
    ctx.setTransform(px, 0, 0, px, 0, 0);
    ctx.lineCap = "round";
    for (const [wide, colour, strength] of [[how.width * 2.6, how.color, 0.22], [how.width * 1.3, how.color, 0.85], [how.width * 0.5, "#fff", 0.95]]) {
      ctx.strokeStyle = ctx.fillStyle = colour;
      for (let i = 1; i < light.length; i++) {
        const [a, b] = [light[i - 1], light[i]];
        if (b.first) continue;
        const left = 1 - (now - b.t) / (b.on ? TRAIL : 170);
        if (left <= 0) continue;
        ctx.globalAlpha = strength * left;
        ctx.lineWidth = wide * (0.35 + 0.65 * left);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = strength;
      ctx.beginPath();
      ctx.arc(last.x, last.y, wide * 0.82, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (light.length > 1) soon();
  }
  function aim(e, first = false) {
    const pressed = (e.buttons & 1) === 1;
    for (const { clientX: x, clientY: y } of e.getCoalescedEvents?.() || [e]) light.push({ x, y, t: performance.now(), on: pressed, first });
    soon();
  }
  /** The mark under the pointer, or none. */
  function markAt(x, y) {
    return marks.findLast((m) => {
      const { x: dx, y: dy } = shiftOf(m);
      return hitTestLayers({ layers: [m.layer] }, x - dx, y - dy, 9);
    });
  }

  // ── Marks ──
  function remove(mark) {
    mark.veil?.remove();
    touch(mark);
    marks = marks.filter((m) => m !== mark);
    onChange(now());
  }
  function add(mark) {
    mark.done = performance.now();
    mark.fades = how.fade && mark.layer.type !== "blur";
    marks.push(mark);
    touch(mark);
    onChange(now());
    soon();
  }
  const start = (layer, x, y) => ({ layer: { visible: true, opacity: 1, color: how.color, lineWidth: how.width, ...layer }, ...under(x, y), shift: { x: 0, y: 0 }, done: 0, fades: false });

  function begin(x, y) {
    const { tool: type, width } = how;
    if (type === "counter") {
      const number = 1 + Math.max(0, ...marks.filter((m) => m.layer.type === "counter").map((m) => m.layer.number));
      return void add(start({ type, x, y, radius: 14 + width * 1.2, number }, x, y));
    }
    if (type === "text") return void write(x, y);
    if (type === "pen") return start({ type, blendMode: "source-over", pressure: true, dash: "solid", points: [{ x, y, p: 1 }] }, x, y);
    if (type === "highlighter") return start({ type, lineWidth: width * 4.2, opacity: 0.42, blendMode: "source-over", points: [{ x, y }] }, x, y);
    if (type === "arrow") return start({ type, dash: "solid", head: "end", x1: x, y1: y, x2: x, y2: y }, x, y);
    const mark = start({ type, x, y, width: 0, height: 0, fill: false, dash: "solid", ...(type === "spotlight" && { color: "rgba(255,255,255,0.92)", lineWidth: 2 }) }, x, y);
    if (type === "blur") {
      mark.stays = isFixed(mark.on);
      mark.veil = document.createElement("i");
      mark.veil.className = "qs-ink-veil";
      if (mark.stays) el.insertBefore(mark.veil, canvas);
      else veils.el.append(mark.veil);
    }
    return mark;
  }
  function pull({ layer }, from, e) {
    if (layer.points) {
      for (const { clientX: x, clientY: y } of e.getCoalescedEvents?.() || [e]) {
        const last = layer.points.at(-1);
        const far = Math.hypot(x - last.x, y - last.y);
        if (far < 1.5) continue;
        // Fast is thin, slow is full, as in the Studio.
        const p = Math.max(0.62, Math.min(1.12, 1.14 - far / 90));
        layer.points.push({ x, y, p: (last.p || 1) * 0.7 + p * 0.3 });
      }
      return;
    }
    let [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (layer.type === "arrow") {
      if (e.shiftKey) {
        const [far, turn] = [Math.hypot(dx, dy), Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)];
        [dx, dy] = [far * Math.cos(turn), far * Math.sin(turn)];
      }
      return void Object.assign(layer, { x2: from.x + dx, y2: from.y + dy });
    }
    if (e.shiftKey) {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      [dx, dy] = [side * (Math.sign(dx) || 1), side * (Math.sign(dy) || 1)];
    }
    Object.assign(layer, { x: Math.min(from.x, from.x + dx), y: Math.min(from.y, from.y + dy), width: Math.abs(dx), height: Math.abs(dy) });
  }
  const isNothing = ({ layer: l }) => (l.points ? false : l.type === "arrow" ? Math.hypot(l.x2 - l.x1, l.y2 - l.y1) < 6 : l.width < 5 && l.height < 5);

  let from = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    if (typing) return typing.end(true);
    if (how.tool === "laser") {
      canvas.setPointerCapture(e.pointerId);
      return aim(e, true);
    }
    if (how.tool === "erase") {
      canvas.setPointerCapture(e.pointerId);
      const mark = markAt(e.clientX, e.clientY);
      if (mark) remove(mark), soon();
      return;
    }
    from = { x: e.clientX, y: e.clientY };
    drawing = begin(from.x, from.y) || null;
    if (!drawing) return;
    canvas.setPointerCapture(e.pointerId);
    onStroke(true);
    soon();
  });
  canvas.addEventListener("pointerleave", () => ((light = []), soon()));
  canvas.addEventListener("wheel", (e) => board && e.preventDefault(), { passive: false });
  canvas.addEventListener("pointermove", (e) => {
    if (how.tool === "laser" && using) return aim(e);
    if (how.tool === "erase" && e.buttons & 1) {
      const mark = markAt(e.clientX, e.clientY);
      if (mark) remove(mark), soon();
      return;
    }
    if (!drawing) return;
    pull(drawing, from, e);
    soon();
  });
  const letGo = () => {
    const mark = drawing;
    drawing = null;
    if (!mark) return;
    onStroke(false);
    if (!isNothing(mark)) return add(mark);
    mark.veil?.remove();
    soon();
  };
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, letGo);

  // ── Words ──
  function write(x, y) {
    const size = 15 + how.width * 2.6;
    const field = el.appendChild(document.createElement("textarea"));
    field.className = "qs-ink-words";
    field.rows = 1;
    field.placeholder = "Type, then Enter";
    Object.assign(field.style, { left: `${Math.min(x, innerWidth - 180)}px`, top: `${y - size * 0.64}px`, font: `700 ${size}px/1.28 ${TEXT_FONTS.sans}`, color: how.color });
    const mark = start({ type: "text", x: Math.min(x, innerWidth - 180), y: y - size * 0.64, text: "", fontSize: size, font: "sans", bold: true, fill: true }, x, y);
    const mine = {
      field,
      end(keep) {
        if (typing !== mine) return;
        typing = null;
        mark.layer.text = field.value.trim();
        field.remove();
        if (keep && mark.layer.text) add(mark);
      },
    };
    typing = mine;
    field.addEventListener("input", () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    });
    field.addEventListener("blur", () => mine.end(true));
    requestAnimationFrame(() => field.focus({ preventScroll: true }));
  }

  // ── Keys ──
  function onKey(e) {
    if (!using || e.isComposing) return;
    if (typing) {
      // The page hears none of it, and the words still go in.
      e.stopImmediatePropagation();
      if (e.type !== "keydown" || (e.key !== "Escape" && (e.key !== "Enter" || e.shiftKey))) return;
      e.preventDefault();
      return typing.end(e.key === "Enter");
    }
    if (e.type !== "keydown") return;
    const undoes = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z";
    const tool = !e.ctrlKey && !e.metaKey && !e.altKey && tools.find((t) => t.key === e.key.toUpperCase());
    if (e.key === "Escape") onEnd();
    else if (undoes) undo();
    else if (tool) set({ tool: tool.id });
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function set(part) {
    typing?.end(true);
    how = { ...how, ...part };
    light = [];
    // What is there already goes by the new rule as well.
    if ("fade" in part) for (const m of marks) if (m.layer.type !== "blur") Object.assign(m, { fades: how.fade, done: performance.now() });
    point();
    onChange(now(), part);
    soon();
  }
  const undo = () => (marks.length ? remove(marks.at(-1)) : null, soon());
  function clear() {
    for (const m of [...marks]) remove(m);
    onChange(now());
    soon();
  }
  const now = () => ({ ...how, count: marks.length });
  function point() {
    const { tool, color: colour, width } = how;
    canvas.style.cursor = !using ? "" : tool === "pen" ? cursor("brush", { colour, ring: width }) : tool === "highlighter" ? cursor("marker", { colour, ring: width * 4.2 }) : tool === "text" ? cursor("text") : tool === "laser" ? "none" : tool === "erase" ? cursor("grab") : cursor("cross");
  }
  function use(on) {
    typing?.end(true);
    letGo();
    using = on;
    light = [];
    el.classList.toggle("is-on", on);
    point();
    soon();
  }

  const watch = (does) => {
    for (const type of ["keydown", "keypress", "keyup"]) window[does](type, onKey, true);
    window[does]("scroll", soon, { capture: true, passive: true });
    window[does]("resize", soon);
  };
  watch("addEventListener");
  return {
    host,
    hosts: [veils.host, host],
    use,
    set,
    undo,
    clear,
    now,
    board(which) {
      board?.remove();
      board = null;
      if (!BOARDS[which]) return;
      board = document.createElement("i");
      board.className = "qs-ink-board";
      board.style.background = BOARDS[which];
      el.prepend(board);
    },
    using: () => using,
    remove() {
      watch("removeEventListener");
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      veils.host.remove();
      host.remove();
    },
  };
}
