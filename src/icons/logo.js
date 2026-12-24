/**
 * The mark of SwiftSelect: two panes of tinted glass, the red one floating
 * over the blue one.
 *
 * It is the mark the extension has always had, measured from the picture and
 * drawn: sharp at any size, and its panes can move. design/icons.css lets the
 * upper one hop and the lower one give under it. The PNG files in icons/ are
 * made from this (tools/icons/render.mjs).
 *
 * Each pane is drawn lying in a space of its own, from -100 to 100 both ways:
 * x runs down to the right, y down to the left. The light comes from the
 * upper right, so the near edge at the lower left is deep and saturated and
 * the far one is pale. No line of light is drawn on the edges: thinner than a
 * pixel, it looked different the moment a pane began to move.
 */
const SLAB = 'x="-100" y="-100" width="200" height="200" rx="48"'; // the whole piece
const FACE = 'x="-99" y="-95" width="195" height="186.5" rx="46.5"'; // its upper side
const lie = (y) => `transform="matrix(1.6735 1.182 -1.201 1.2937 249.5 ${y})"`;
const TOP = 214.5;
const LOW = 420.5;
let count = 0;

export function logo(cls = "", { still = false } = {}) {
  const id = `ssl-${Math.random().toString(36).slice(2, 5)}${(count++).toString(36)}`;
  const u = (part) => `url(#${id}-${part})`;
  const stops = (list) => list.map(([at, color, opacity]) => `<stop offset="${at}" stop-color="${color}"${opacity === undefined ? "" : ` stop-opacity="${opacity}"`}/>`).join("");
  const along = (part, x1, y1, x2, y2, ...list) => `<linearGradient id="${id}-${part}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
  const spot = (part, x, y, r, ...list) => `<radialGradient id="${id}-${part}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">${stops(list)}</radialGradient>`;
  const blur = (part, by) => `<filter id="${id}-${part}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${by}"/></filter>`;
  const slab = (paint) => `<rect ${SLAB} fill="${paint}"/>`;
  const face = (paint) => `<rect ${FACE} fill="${paint}"/>`;
  const rim = (color, opacity) => `<rect ${FACE} fill="none" stroke="${color}" stroke-width="15" opacity="${opacity}" filter="${u("near")}"/>`;
  return (
    `<svg class="ss-logo${still ? " is-still" : ""}${cls ? ` ${cls}` : ""}" viewBox="-68 -1 636 636" aria-hidden="true"><defs>` +
    // The red pane
    along("redside", 0, 100, 0, -100, [0, "#e01c28"], [0.5, "#d9566a"], [1, "#e88ba2"]) +
    spot("redhot", -92, 88, 110, [0, "#ff2b34"], [1, "#ff2b34", 0]) +
    spot("lilac", 98, 40, 78, [0, "#cf95ff"], [0.45, "#d77fdc", 0.75], [1, "#d8607f", 0]) +
    along("red", -20, 100, 22, -100, [0, "#e52f3f"], [0.42, "#e04c5a"], [0.78, "#e26675"], [1, "#e87f8e"]) +
    spot("redlight", 86, -20, 130, [0, "#ff9aa6", 0.34], [1, "#ff9aa6", 0]) +
    // Where the blue one is seen through it
    along("seen", -72, 60, 112, -4, [0, "#e4405a"], [0.36, "#de5380"], [0.66, "#e062ae"], [0.9, "#dd7bdc"], [1, "#d48cf0"]) +
    // The blue pane
    along("blueside", -100, 60, 100, 0, [0, "#12ec92"], [0.55, "#16e59a"], [0.82, "#1cd6cc"], [1, "#1bbdf0"]) +
    along("blue", -96, 52, 104, -26, [0, "#3cf0a4"], [0.26, "#35ecc6"], [0.52, "#2deced"], [0.8, "#27d8f2"], [1, "#1cb9f0"]) +
    spot("bluelight", 78, 74, 96, [0, "#8dfff4", 0.62], [1, "#5ff5ee", 0]) +
    spot("bluedeep", 92, -96, 100, [0, "#0a93ee", 0.45], [1, "#12a8f0", 0]) +
    along("cast", -100, 0, 90, 0, [0, "#2a78cf", 0.85], [0.42, "#2b7fd8", 0.95], [0.72, "#2a93e4", 0.5], [1, "#1fb2ee", 0]) +
    along("sheen", -10, -95, 0, 30, [0, "#fff", 0.14], [0.5, "#fff", 0.05], [1, "#fff", 0]) +
    along("far", 0, -96, 0, -20, [0, "#fff"], [1, "#fff", 0]) +
    blur("near", 5) +
    blur("soft", 17) +
    `<clipPath id="${id}-red-f"><rect ${FACE} ${lie(TOP)}/></clipPath>` +
    `<clipPath id="${id}-face"><rect ${FACE}/></clipPath>` +
    `<mask id="${id}-fade" maskUnits="userSpaceOnUse" x="-110" y="-110" width="220" height="220"><rect x="-110" y="-110" width="220" height="220" fill="${u("far")}"/></mask></defs>` +
    // The blue pane, and what the red one casts on it
    `<g class="lg-low"><g ${lie(LOW)}>${slab(u("blueside"))}${face(u("blue"))}${face(u("bluedeep"))}${face(u("bluelight"))}` +
    `<g clip-path="${u("face")}"><g class="lg-shade"><rect x="-150" y="-190" width="212" height="214" rx="60" fill="${u("cast")}" filter="${u("soft")}"/></g>` +
    `<g mask="${u("fade")}">${rim("#0a78c8", 0.5)}</g></g>` +
    `</g></g>` +
    // The red pane, and the blue one seen through it
    `<g class="lg-top"><g ${lie(TOP)}>${slab(u("redside"))}${slab(u("redhot"))}${slab(u("lilac"))}${face(u("red"))}${face(u("redlight"))}</g>` +
    `<g clip-path="${u("red-f")}"><g class="lg-through"><g ${lie(LOW)}>${slab(u("seen"))}</g></g></g>` +
    `<g ${lie(TOP)}>${face(u("sheen"))}<g clip-path="${u("face")}"><g mask="${u("fade")}">${rim("#a8495a", 0.62)}</g></g>` +
    `</g></g></svg>`
  );
}
