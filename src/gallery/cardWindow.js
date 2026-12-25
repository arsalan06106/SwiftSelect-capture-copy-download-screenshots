/**
 * Only the cards near the screen exist. A Gallery of thousands of captures
 * would otherwise build every card, each with its own glass, before the
 * first one shows.
 *
 * All cards of a view are the same size, so where each one belongs is
 * arithmetic: rows of cards and headings are placed on paper, the ones
 * around the screen are built, and two empty blocks stand in for the rest.
 */
import { watchSize } from "../watchSize.js";

/**
 * Place entries in rows. An entry is anything; `isHead(entry)` says which
 * ones are headings, which take a row of their own.
 * Gives { rows: [{ from, to, top, height, head }], height }.
 */
export function layoutRows(entries, isHead, { cols, card, head, gap }) {
  const rows = [];
  let top = 0;
  for (let i = 0; i < entries.length; ) {
    const heading = isHead(entries[i]);
    let to = i + 1;
    if (!heading) while (to < entries.length && to - i < cols && !isHead(entries[to])) to++;
    const height = heading ? head : card;
    rows.push({ from: i, to, top, height, head: heading });
    top += height + gap;
    i = to;
  }
  return { rows, height: Math.max(0, top - gap) };
}

/** The rows that touch the stretch from `top` to `bottom`: [first, after last]. */
export function rowsBetween(rows, top, bottom) {
  const at = (test) => {
    let lo = 0;
    let hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (test(rows[mid])) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  const first = at((r) => r.top + r.height > top);
  return [first, Math.max(first, at((r) => r.top >= bottom))];
}

/**
 *   grid      the CSS grid the cards go in
 *   scroller  what scrolls it
 *   isHead    see layoutRows
 *   build     makes the element of an entry: build(entry, index)
 *   hold      says when nothing may be taken away (a card is being dragged)
 */
export function createCardWindow({ grid, scroller, isHead, build, hold = () => false }) {
  let entries = [];
  let sizes = null;
  let layout = { rows: [], height: 0 };
  let range = [0, 0];
  let made = new Map(); // index of the entry → its element
  let frame = 0;
  const above = document.createElement("div");
  const below = document.createElement("div");
  for (const el of [above, below]) {
    el.className = "grid-rest";
    el.setAttribute("aria-hidden", "true");
  }

  const make = (i) => {
    if (!made.has(i)) made.set(i, build(entries[i], i));
    return made.get(i);
  };

  /** Read the sizes off the cards that are there. */
  function measure() {
    const style = getComputedStyle(grid);
    const px = (el, prop = "height") => parseFloat(getComputedStyle(el)[prop]) || 0;
    const els = [...made.values()];
    const card = els.find((el) => !el.classList.contains("group-head"));
    const head = els.find((el) => el.classList.contains("group-head"));
    const cols = style.gridTemplateColumns.split(" ").filter((v) => parseFloat(v) > 0).length || 1;
    if (!card) return null;
    return {
      cols,
      gap: parseFloat(style.rowGap) || 0,
      across: parseFloat(style.columnGap) || 0,
      card: px(card),
      width: px(card, "width"),
      head: head ? px(head) : 0,
      left: parseFloat(style.paddingLeft) || 0,
    };
  }

  /** The top of the cards inside what scrolls. */
  const start = () => grid.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;

  function update(force = false) {
    frame = 0;
    if (!sizes || !entries.length || !scroller.clientHeight) return;
    const { rows, height } = layout;
    const view = scroller.clientHeight;
    const top = scroller.scrollTop - start();
    let next = rowsBetween(rows, top - view, top + view * 2);
    if (hold()) next = [Math.min(next[0], range[0]), Math.max(next[1], range[1])];
    if (!force && next[0] === range[0] && next[1] === range[1]) return;
    range = next;
    const from = rows[next[0]]?.from ?? 0;
    const to = rows[next[1] - 1]?.to ?? 0;
    for (const [i, el] of made) {
      if (i >= from && i < to) continue;
      el.remove();
      made.delete(i);
    }
    let after = above;
    for (let i = from; i < to; i++) {
      const el = make(i);
      if (after.nextSibling !== el) after.after(el);
      after = el;
    }
    // A gap lies between an empty block and the first row; it is part of it.
    above.style.height = `${Math.max(0, (rows[next[0]]?.top ?? 0) - sizes.gap)}px`;
    above.hidden = next[0] === 0;
    below.style.height = `${Math.max(0, height - (rows[next[1]]?.top ?? height))}px`;
    below.hidden = next[1] >= rows.length;
  }

  function place(at = scroller.scrollTop) {
    sizes = measure();
    if (!sizes) return;
    layout = layoutRows(entries, isHead, sizes);
    range = [0, 0];
    // Room for everything first: measuring a short grid moved the scroll up.
    below.hidden = false;
    below.style.height = `${layout.height}px`;
    scroller.scrollTop = at;
    update(true);
  }

  scroller.addEventListener(
    "scroll",
    () => {
      if (frame || !entries.length) return;
      frame = requestAnimationFrame(() => {
        // Rows that come in while scrolling are just there.
        grid.classList.add("is-settled");
        update();
      });
    },
    { passive: true },
  );
  let width = 0;
  watchSize(
    () => {
      const now = grid.clientWidth;
      if (!entries.length) return;
      if (now && now !== width) {
        width = now;
        place();
      } else update();
    },
    grid,
    scroller,
  );

  return {
    /** Show these entries. Everything in the grid is replaced. */
    show(list) {
      const at = scroller.scrollTop;
      entries = list;
      made = new Map();
      // A first screenful to take the sizes from; place() fixes the count.
      for (let i = 0; i < Math.min(list.length, 24); i++) make(i);
      above.hidden = below.hidden = true;
      grid.replaceChildren(above, ...made.values(), below);
      if (list.length) place(at);
      else layout = { rows: [], height: 0 };
    },
    /** Sizes changed (another thumbnail size, list or grid). */
    place: () => place(),
    /** The entries a rectangle touches; its corner is the scroller's content. */
    hits({ left, top, right, bottom }) {
      if (!sizes) return [];
      const y = start();
      const [a, b] = rowsBetween(layout.rows, top - y, bottom - y);
      const x0 = grid.offsetLeft + sizes.left;
      const out = [];
      for (const row of layout.rows.slice(a, b)) {
        if (row.head) continue;
        for (let i = row.from; i < row.to; i++) {
          const x = x0 + (i - row.from) * (sizes.width + sizes.across);
          if (x < right && x + sizes.width > left) out.push(entries[i]);
        }
      }
      return out;
    },
    /** Bring the entry that `is` true for into view; gives its element. */
    reveal(is) {
      const index = entries.findIndex(is);
      const row = layout.rows.find((r) => index >= r.from && index < r.to);
      if (!row) return null;
      const top = start() + row.top;
      if (top < scroller.scrollTop || top + row.height > scroller.scrollTop + scroller.clientHeight) {
        scroller.scrollTop = Math.max(0, top - (scroller.clientHeight - row.height) / 2);
        update();
      }
      return made.get(index) || null;
    },
  };
}
