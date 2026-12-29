/** Where on a film or a picture there is room for something of ours. */

/**
 * Where a site has its own things on a video: Facebook its sound at the top
 * left, others a title or a menu. Also those that only show under the pointer.
 */
export const CONTROLS = 'button, input, select, a[href], summary, [role="button"], [role="slider"], [role="menuitem"], [role="link"], [aria-haspopup]';
export const EDGE = 10;
function takenOn(v, box, own) {
  let around = v;
  for (let i = 0; i < 9; i++) {
    const up = around.parentElement || around.getRootNode()?.host;
    if (!up || up === document.body || up === document.documentElement) break;
    const r = up.getBoundingClientRect();
    around = up;
    if (r.width > box.width * 1.6 || r.height > box.height * 1.9) break;
  }
  const taken = [];
  const add = (el) => {
    if (el === v || el.contains(v) || own?.contains(el)) return;
    const r = el.getBoundingClientRect();
    // A key as large as the film is the film itself, pressed to play.
    if (r.width < 6 || r.height < 6 || (r.width > box.width * 0.6 && r.height > box.height * 0.4)) return;
    if (r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom) taken.push(r);
  };
  if (around !== v) for (const el of [...around.querySelectorAll(CONTROLS)].slice(0, 400)) add(el);
  // …and whatever else is drawn there: a word, a sign, a face.
  for (const x of [box.left + 24, box.left + 62, box.right - 24, box.right - 62]) {
    for (const y of [box.top + 24, box.top + 70]) {
      for (const el of v.getRootNode().elementsFromPoint?.(x, y) || []) {
        if (el === v) break;
        if (el.matches(CONTROLS)) add(el);
        else if (el.matches("svg, img, canvas, span, i, b, p, h1, h2, h3, h4") && (el.matches("svg, img") || el.textContent.trim())) add(el);
      }
    }
  }
  return taken;
}
/** The first corner that is free: [on the right, how far down]. */
export function freeCorner(v, box, { width, height }, own) {
  const taken = takenOn(v, box, own);
  const free = ([right, down]) => {
    const left = right ? box.right - EDGE - width : box.left + EDGE;
    const top = box.top + down;
    return !taken.some((r) => r.right > left - 5 && r.left < left + width + 5 && r.bottom > top - 5 && r.top < top + height + 5);
  };
  const spots = [EDGE, 58, 104, 150].filter((down) => down + height < box.height * 0.72).flatMap((down) => [[false, down], [true, down]]);
  return spots.find(free) || [false, Math.min(58, box.height / 3)];
}
