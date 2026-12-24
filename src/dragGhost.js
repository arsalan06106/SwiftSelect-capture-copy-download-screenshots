/**
 * What is under the pointer while something of SwiftSelect's is dragged: the
 * picture itself, or the words, on a small pane with a rim of light. Chrome
 * takes a still picture of it, so it is painted in one go: a copy of a glass
 * surface would come out torn, with whatever lay on it.
 */
import { hueOf } from "./icons/index.js";

const ROOM = 22; // for its shadow
const SHARP = Math.min(3, Math.max(2, globalThis.devicePixelRatio || 1));
const FONT = '"SS Inter", Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

function sheet(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((w + ROOM * 2) * SHARP);
  canvas.height = Math.round((h + ROOM * 2) * SHARP);
  canvas.style.cssText = `position:fixed;left:-900px;top:0;width:${w + ROOM * 2}px;height:${h + ROOM * 2}px;pointer-events:none`;
  const g = canvas.getContext("2d");
  g.scale(SHARP, SHARP);
  g.translate(ROOM, ROOM);
  return { canvas, g };
}

const round = (g, x, y, w, h, r) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
};

/** The body: its shadow, its fill and the light along its edge. */
function pane(g, w, h, r, fill) {
  g.save();
  g.shadowColor = "rgb(24 28 60 / 0.34)";
  g.shadowBlur = 18 * SHARP;
  g.shadowOffsetY = 6 * SHARP;
  g.fillStyle = fill;
  round(g, 0, 0, w, h, r);
  g.fill();
  g.restore();
}
function rim(g, w, h, r) {
  const light = g.createLinearGradient(0, 0, w * 0.4, h);
  light.addColorStop(0, "rgb(255 255 255 / 0.95)");
  light.addColorStop(0.5, "rgb(255 255 255 / 0.5)");
  light.addColorStop(1, "rgb(255 255 255 / 0.85)");
  g.strokeStyle = light;
  g.lineWidth = 2;
  round(g, 1, 1, w - 2, h - 2, r - 1);
  g.stroke();
}

/** Held near its top left, so that the place it goes to can be seen. */
const held = (canvas, w, h, root) => ({
  canvas,
  under(e) {
    root.append(canvas); // it has to be in the document to be what is dragged
    e.dataTransfer.setDragImage(canvas, ROOM + Math.min(56, w / 2), ROOM + Math.min(44, h / 2));
    setTimeout(() => canvas.remove());
  },
});

/** `picture` is anything that can be drawn; a long one shows its head. */
export function pictureGhost(picture, root, { most = 190 } = {}) {
  const iw = picture.naturalWidth || picture.width;
  const ih = picture.naturalHeight || picture.height;
  if (!iw || !ih) return null;
  const shown = Math.min(ih, iw * 1.3);
  const k = Math.min(2, most / iw, (most * 0.86) / shown);
  const w = Math.max(44, Math.round(iw * k));
  const h = Math.max(44, Math.round(shown * k));
  const { canvas, g } = sheet(w, h);
  const r = Math.min(16, h / 3);
  pane(g, w, h, r, "#fff");
  g.save();
  round(g, 0, 0, w, h, r);
  g.clip();
  g.imageSmoothingQuality = "high";
  const s = Math.max(w / iw, h / shown);
  g.drawImage(picture, (w - iw * s) / 2, 0, iw * s, ih * s);
  g.restore();
  rim(g, w, h, r);
  return held(canvas, w, h, root);
}

/** The words that fit on `lines` lines of `width`, the last one cut short. */
function wrap(g, text, width, lines) {
  const out = [];
  const words = text.trim().replace(/[ \t]+/g, " ").split(/( |\n)/);
  let line = "";
  const cut = (s) => {
    while (s && g.measureText(`${s}…`).width > width) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  };
  for (let i = 0; i < words.length; i++) {
    const breaks = words[i] === "\n";
    if (!breaks && g.measureText(line + words[i]).width <= width) {
      line += words[i];
      continue;
    }
    if (!breaks && !line.trim()) return [...out, cut(words[i])]; // an address: one long word
    if (out.length === lines - 1) return [...out, cut(breaks ? line : line + words[i])];
    if (line.trim()) out.push(line.trim());
    line = breaks || words[i] === " " ? "" : words[i];
    if (g.measureText(line).width > width) return [...out, cut(line)];
  }
  return line.trim() ? [...out, line.trim()] : out;
}

const TWO = { amber: ["#ffc95c", "#ef8a10"], indigo: ["#8f9aff", "#4a4fe4"], teal: ["#5fe3cd", "#0b9f8b"], blue: ["#74a5ff", "#2a5cf0"] };

/** Words, beside the bead of their kind (`sign`), or a `swatch` of the colour they name. */
export function textGhost(text, root, { sign = "words", swatch = "", dark = false } = {}) {
  const probe = document.createElement("canvas").getContext("2d");
  const font = sign === "code" ? "500 12px ui-monospace, monospace" : `550 13px ${FONT}`;
  probe.font = font;
  const lines = wrap(probe, text.slice(0, 600), 186, 3);
  const w = Math.ceil(Math.max(...lines.map((l) => probe.measureText(l).width), 20)) + 60;
  const h = Math.max(44, lines.length * 18 + 24);
  const { canvas, g } = sheet(w, h);
  const r = Math.min(22, h / 2);
  const body = g.createLinearGradient(0, 0, w, h);
  for (const [at, colour] of dark ? [[0, "#343a55"], [1, "#23273a"]] : [[0, "#f4fbff"], [0.5, "#e6eeff"], [1, "#e2f7f3"]]) body.addColorStop(at, colour);
  pane(g, w, h, r, body);
  rim(g, w, h, r);
  const two = TWO[hueOf(sign)] || TWO.blue;
  const bead = g.createLinearGradient(12, 9, 34, 35);
  bead.addColorStop(0, swatch || two[0]);
  bead.addColorStop(1, swatch || two[1]);
  g.fillStyle = bead;
  g.beginPath();
  g.arc(23, 22, 12, 0, 7);
  g.fill();
  if (!swatch) {
    g.strokeStyle = "#fff";
    g.lineWidth = 2;
    g.lineCap = g.lineJoin = "round";
    const marks = { code: "M-3 -4l-4 4 4 4M3 -4l4 4-4 4", link: "M-2.5 -3H-4a3 3 0 0 0 0 6h1.5M2.5 -3H4a3 3 0 0 1 0 6H2.5M-2.5 0h5" };
    g.save();
    g.translate(23, 22);
    g.stroke(new Path2D(marks[sign] || "M-5 -3.6H5M-5 0H5M-5 3.6H1"));
    g.restore();
  }
  g.font = font;
  g.fillStyle = dark ? "#f2f4ff" : "#1c2140";
  g.textBaseline = "middle";
  const top = h / 2 - ((lines.length - 1) * 18) / 2 + 0.5;
  lines.forEach((l, i) => g.fillText(l, 45, top + i * 18));
  return held(canvas, w, h, root);
}
