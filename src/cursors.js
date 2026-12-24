/**
 * The pointers of SwiftSelect, as CSS cursors: made from the same drawings as
 * its icons (icons/set.js), each with a white edge so it is seen on anything.
 *
 *   cursor("cross")                            exact, for areas and shapes
 *   cursor("cross", { icon: "several" })       with a bead that says what for
 *   cursor("brush", { colour, ring })          dipped in the colour in use; the
 *                                              ring is as wide as the stroke
 *   cursor("step", { colour, number })         the badge that comes next
 *   cursor("arrow" | "move" | "grab" | "grabbing" | "text" | "ew-resize" …)
 *
 * Chrome's own pointer stands behind each one, for a page that allows no
 * pictures. Keys and links keep Chrome's hand.
 */
import { bodyOf, hueOf, nameOf } from "./icons/set.js";

const DARK = "#262a3f";
const HUES = {
  sky: ["#64cbff", "#1287e6"], azure: ["#7fb6ff", "#2f6ff2"], blue: ["#74a5ff", "#2a5cf0"], iris: ["#97a6ff", "#5a59f0"],
  indigo: ["#8f9aff", "#4a4fe4"], violet: ["#b79aff", "#7a45ee"], pink: ["#ff97c6", "#ea3a88"], red: ["#ff928f", "#e63844"],
  orange: ["#ffac6b", "#ef6414"], amber: ["#ffc95c", "#ef8a10"], gold: ["#ffd85e", "#e69a06"], green: ["#6be3a1", "#12a55c"],
  teal: ["#5fe3cd", "#0b9f8b"], slate: ["#a8b3c8", "#5d6a86"],
};

/** A shape with a white edge round it: the same strokes, wider, beneath. */
const line = (d, w = 2.4) => `<path d="${d}" stroke="#fff" stroke-width="${w + 2.6}"/><path d="${d}" stroke="${DARK}" stroke-width="${w}"/>`;
const solid = (d, fill = DARK) => `<path d="${d}" fill="#fff" stroke="#fff" stroke-width="3.4"/><path d="${d}" fill="${fill}"/>`;
const shade = (inner) => `<g style="filter:drop-shadow(0 1px 1.3px rgb(10 14 40/.38))">${inner}</g>`;

/** A small bead at the pointer's lower right: what it is for. */
function badge(icon) {
  const [a, b] = HUES[hueOf(nameOf(icon))];
  const css = `.b .i1,.b .i3{fill:#fff}.b .i1s,.b .i1o,.b .i1o2,.b .i3s{stroke:#fff;fill:none}.b .i2{fill:${b}}.b .i2s{stroke:${b};fill:none}.b .i3,.b .i3s{opacity:.66}`;
  return `<style>${css}</style><linearGradient id="g" x1=".2" y1="0" x2=".8" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><circle cx="23.7" cy="23.7" r="7.1" fill="url(#g)" stroke="#fff" stroke-width="1.4"/><g class="b" transform="translate(18.9 18.9) scale(.4)">${bodyOf(nameOf(icon))}</g>`;
}

const CROSS = line("M16 4.5v6.2M16 21.3v6.2M4.5 16h6.2M21.3 16h6.2", 2) + `<circle cx="16" cy="16" r="1.9" fill="#fff"/><circle cx="16" cy="16" r="1" fill="${DARK}"/>`;
// Its arms stop short of the bead.
const SHORT = line("M16 5.5v5.4M16 21.1v2M5.5 16h5.4M21.1 16h2", 2) + `<circle cx="16" cy="16" r="1.9" fill="#fff"/><circle cx="16" cy="16" r="1" fill="${DARK}"/>`;
const BEAM = line("M12.4 5.6c1.9 0 3.6.9 3.6 2.8v15.2c0 1.9-1.7 2.8-3.6 2.8M19.6 5.6c-1.9 0-3.6.9-3.6 2.8M16 23.6c0 1.9 1.7 2.8 3.6 2.8", 2);
const ENDS = line("M6 16h20M10.4 11.4 5.8 16l4.6 4.6M21.6 11.4l4.6 4.6-4.6 4.6", 2.4);
const FOUR = line("M16 6v20M6 16h20M12.9 8.6 16 5.5l3.1 3.1M12.9 23.4l3.1 3.1 3.1-3.1M8.6 12.9 5.5 16l3.1 3.1M23.4 12.9l3.1 3.1-3.1 3.1", 2.2);

/** A small soft hand: fingers side by side on a palm. */
function hand(tops, thumb) {
  const fingers = tops.map((y, i) => `<rect x="${9.2 + i * 3.7}" y="${y}" width="3.7" height="${20 - y}" rx="1.85"/>`).join("");
  const palm = `<rect x="9.2" y="14.6" width="14.8" height="11.8" rx="5.2"/><path d="${thumb}" stroke-width="3.6" class="t"/>`;
  const gaps = [1, 2, 3].map((i) => `M${9.2 + i * 3.7} ${Math.max(tops[i - 1], tops[i]) + 2.4}V16.4`).join("");
  return `<g fill="${DARK}" stroke="${DARK}" stroke-width="3">${fingers}${palm.replace('stroke-width="3.6"', 'stroke-width="6.6" fill="none"')}</g><g fill="#fff">${fingers}${palm.replace('class="t"', 'fill="none" stroke="#fff"')}</g><path d="${gaps}" stroke="${DARK}" stroke-opacity=".42" stroke-width="1.1"/>`;
}

const DRAWN = {
  arrow: { at: [7, 5], or: "default", draw: () => solid("M7.2 8C6.3 5.9 8.2 4 10.3 4.8l14.9 5.8c2 .8 2 3.6-.1 4.3l-5.2 1.8c-.8.3-1.4.9-1.7 1.7l-1.8 5.2c-.7 2.1-3.5 2.1-4.3.1z") },
  cross: { at: [16, 16], or: "crosshair", draw: ({ icon }) => (icon ? SHORT + badge(icon) : CROSS) },
  text: { at: [16, 16], or: "text", draw: ({ icon }) => BEAM + (icon ? badge(icon) : "") },
  move: { at: [16, 16], or: "move", draw: () => FOUR },
  grab: { at: [16, 16], or: "grab", draw: () => hand([7.4, 5.4, 6, 8.4], "M9.4 19.6 6.6 15.8") },
  grabbing: { at: [16, 18], or: "grabbing", draw: () => hand([11.4, 10.4, 10.7, 11.8], "M10.4 19.4 8.2 17.4") },
  "ew-resize": { at: [16, 16], or: "ew-resize", draw: () => ENDS },
  "ns-resize": { at: [16, 16], or: "ns-resize", draw: () => `<g transform="rotate(90 16 16)">${ENDS}</g>` },
  "nwse-resize": { at: [16, 16], or: "nwse-resize", draw: () => `<g transform="rotate(45 16 16)">${ENDS}</g>` },
  "nesw-resize": { at: [16, 16], or: "nesw-resize", draw: () => `<g transform="rotate(-45 16 16)">${ENDS}</g>` },
  step: {
    at: [16, 16],
    or: "crosshair",
    draw({ colour, number }) {
      const words = String(number);
      return `${SHORT}<circle cx="23.7" cy="23.7" r="7.1" fill="${colour}" stroke="#fff" stroke-width="1.4"/><text x="23.7" y="${words.length > 2 ? 26.2 : words.length > 1 ? 26.8 : 27.3}" fill="${onColour(colour)}" font-family="system-ui,sans-serif" font-weight="700" font-size="${words.length > 2 ? 7.4 : words.length > 1 ? 9.2 : 10.6}" text-anchor="middle">${words}</text>`;
    },
  },
};

/** Dark or white, whichever is read on it. */
function onColour(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 168 ? DARK : "#fff";
}

// Both are held by the hand's end, with the tip where the stroke will be.
const HANDLE = "M9.6 14.2 19.8 2.9a3 3 0 0 1 4.4 4.1L14 18.3z";
const TIPS = {
  brush: { tip: "M1.1 22.9c.9-1 1.3-2.2 1.5-3.9.4-3.2 2.6-5.4 5.4-5.2 2.9.2 5 2.7 4.5 5.5-.5 3.1-3.6 5-7.4 4.9-1.5 0-2.9-.2-4-.5a.5.5 0 0 1 0-.8z", over: "" },
  marker: { tip: "M2.4 21.9l3.1-7 6.8 5.9-6.6 2.2c-.6.2-1.2.2-1.8 0l-1-.3a.6.6 0 0 1-.5-.8z", over: "M6.3 14.3l1.4-2.9 8.4 7.3-2.7 1.8z" },
};
function dipped(kind, { colour, ring }) {
  const { tip, over } = TIPS[kind];
  const half = ring / 2 + 2;
  const [left, low] = [Math.max(half, 4), Math.max(half, 5)];
  const [width, height] = [Math.ceil(left + Math.max(half, 28)), Math.ceil(low + Math.max(half, 26))];
  const [x, y] = [Math.round(left), height - Math.round(low)];
  const shape = kind === "marker" ? `<rect x="${x - ring / 2}" y="${y - ring / 6}" width="${ring}" height="${Math.max(4, ring / 3)}" rx="2"/>` : `<circle cx="${x}" cy="${y}" r="${ring / 2}"/>`;
  const rings = ring >= 9 ? `<g fill="none" stroke="#fff" stroke-width="2.6" opacity=".9">${shape}</g><g fill="none" stroke="${DARK}" stroke-width="1">${shape}</g>` : "";
  const body = `<g fill="#fff" stroke="#fff" stroke-width="3.2"><path d="${HANDLE}"/><path d="${tip}"/><path d="${over}"/></g><path d="${HANDLE}" fill="url(#h)"/><path d="${over}" fill="#aab2cc"/><path d="${tip}" fill="${colour}"/>`;
  return {
    size: [width, height],
    at: [x, y],
    svg: `<linearGradient id="h" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8f9aff"/><stop offset="1" stop-color="#4a4fe4"/></linearGradient>${rings}${shade(`<g transform="translate(${x - 1.6} ${y - 23})">${body}</g>`)}`,
  };
}

// A page may forbid pictures from anywhere but its own server. It is asked
// once; from then on it has Chrome's pointers.
let refused = false;
globalThis.document?.addEventListener("securitypolicyviolation", (e) => {
  if (e.blockedURI === "data" && /^(img|default)-src/.test(e.effectiveDirective)) refused = true;
});

const made = new Map();
/** The CSS value for it. */
export function cursor(name, about = {}) {
  if (refused) return DRAWN[name]?.or || "crosshair";
  const key = `${name} ${about.icon || ""} ${about.colour || ""} ${about.ring || ""} ${about.number || ""}`;
  if (!made.has(key)) {
    if (made.size > 200) made.clear();
    const drawn = DRAWN[name];
    const { size, at, svg } = drawn ? { size: [32, 32], at: drawn.at, svg: shade(drawn.draw(about)) } : dipped(name, about);
    const [w, h] = size;
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" fill="none" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>`;
    made.set(key, `url("data:image/svg+xml,${encodeURIComponent(source).replace(/%20/g, " ").replace(/%3D/g, "=").replace(/%3A/g, ":").replace(/%2F/g, "/").replace(/%22/g, "'")}") ${at.join(" ")}, ${drawn?.or || "crosshair"}`);
  }
  return made.get(key);
}
