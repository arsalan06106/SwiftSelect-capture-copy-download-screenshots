/**
 * An area of the window that belongs to what lies there: when the page
 * scrolls, inside or as a whole, it goes along.
 *
 * tie(area) returns a function that says where the area is now, as
 * { left, top, width, height }, or null when what it was tied to is gone.
 */
export function tie({ left, top, width, height }) {
  const under = document.elementsFromPoint(left + width / 2, top + height / 2);
  const el = under.find((x) => !x.closest(".qs-shadow-host"));
  const from = el?.getBoundingClientRect();
  return () => {
    const now = el?.isConnected ? el.getBoundingClientRect() : null;
    if (!now || (!now.width && !now.height && (from.width || from.height))) return null;
    return { left: left + now.left - from.left, top: top + now.top - from.top, width, height };
  };
}

/** Is all of an area in the window? */
export const inWindow = (r) => r.left >= -1 && r.top >= -1 && r.left + r.width <= innerWidth + 1 && r.top + r.height <= innerHeight + 1;
