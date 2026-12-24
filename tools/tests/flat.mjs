// Finds what should be liquid glass and is not: runs in the page.
//
// Flat means a neutral, near-opaque fill (white, grey, near black) on a box
// large enough to see, or a floating box that frosts nothing. Boxes with a
// colour of their own (beads, coloured keys, swatches), pictures, fields and
// what a page itself draws are left alone.
export function flatSurfaces() {
  const out = new Map();
  const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (c) => {
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = "rgba(0,0,0,0)";
    g.fillStyle = c;
    g.fillRect(0, 0, 1, 1);
    const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data;
    return { r, g: gr, b, a: a / 255, tint: Math.max(r, gr, b) - Math.min(r, gr, b) };
  };
  const ours = (el) => location.protocol === "chrome-extension:" || el.getRootNode() !== document;
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.classList].slice(0, 3).map((c) => `.${c}`).join("")}`;
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) walk(el.shadowRoot);
      if (!ours(el) || /^(IMG|VIDEO|CANVAS|IFRAME|HTML|BODY|INPUT|TEXTAREA|SVG|PATH)$/i.test(el.tagName) || el.closest("svg")) continue;
      for (const part of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, part);
        if (part && (cs.content === "none" || cs.content === "normal")) continue;
        const r = el.getBoundingClientRect();
        const [w, h] = part ? [parseFloat(cs.width), parseFloat(cs.height)] : [r.width, r.height];
        if (!(w >= 16 && h >= 14) || cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.05) continue;
        if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
        if (w >= innerWidth * 0.96 && h >= innerHeight * 0.96) continue;
        let hidden = false;
        for (let a = el; a && a.nodeType === 1; a = a.parentElement) if (Number(getComputedStyle(a).opacity) < 0.05) hidden = true;
        if (hidden) continue;
        const fills = [cs.backgroundColor, ...(cs.backgroundImage.match(/(?:rgba?|color|oklab|oklch)\([^()]*\)|#[0-9a-f]{3,8}/gi) || [])].map(rgba).filter((c) => c.a > 0.02);
        if (!fills.length) continue;
        const most = fills.reduce((a, c) => (c.a > a.a ? c : a));
        const frost = cs.backdropFilter !== "none";
        const limit = frost ? 0.72 : 0.66;
        if (most.a < limit || most.tint > 46) continue;
        const key = name(el) + (part || "");
        const seen = out.get(key);
        out.set(key, { n: (seen?.n || 0) + 1, size: `${Math.round(w)}x${Math.round(h)}`, fill: `rgb(${most.r} ${most.g} ${most.b} / ${most.a.toFixed(2)})`, frost });
      }
    }
  };
  walk(document);
  return [...out].map(([key, v]) => `${key}  ${v.n > 1 ? `${v.n} of ` : ""}${v.size}  ${v.fill}${v.frost ? "  (frosts)" : ""}`);
}

// Keys whose content does not fit them: it runs over the edge, or it lies
// lost in the middle of a key much too wide for it. Runs in the page.
export function looseKeys() {
  const out = new Map();
  const walk = (root) => {
    for (const el of root.querySelectorAll("button, a, [role=button], .ss-label, .btn")) {
      if (location.protocol !== "chrome-extension:" && el.getRootNode() === document) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 14 || r.right < 0 || r.left > innerWidth || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      let l = Infinity, right = -Infinity;
      const tree = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n; (n = tree.nextNode()); ) {
        if (n.nodeType === 3) {
          if (!n.data.trim() || !n.parentElement.checkVisibility({ opacityProperty: true })) continue;
          range.selectNodeContents(n);
        } else if (!/^(svg|img)$/i.test(n.tagName)) continue;
        const b = n.nodeType === 3 ? range.getBoundingClientRect() : n.getBoundingClientRect();
        if (b.width < 1) continue;
        l = Math.min(l, b.left);
        right = Math.max(right, b.right);
      }
      if (l === Infinity) continue;
      const before = l - r.left;
      const after = r.right - right;
      const name = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.classList].slice(0, 3).map((c) => `.${c}`).join("")}  "${el.textContent.trim().replace(/\s+/g, " ").slice(0, 26)}"`;
      const size = `${Math.round(r.width)}x${Math.round(r.height)}, ${Math.round(before)} before, ${Math.round(after)} after`;
      if (before < 2 || after < 3) out.set(`runs over   ${name}  ${size}`, 1);
      else if (el.textContent.trim() && before + after > 52 && before > r.height * 0.55 && Math.abs(before - after) < 12) out.set(`lies lost   ${name}  ${size}`, 1);
    }
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  return [...out.keys()];
}
