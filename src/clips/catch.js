/**
 * Something is dragged about on the page, and may be meant for the clipboard.
 *
 * Most drags are not. So this only watches, says how much one seems to come
 * here (pull() in rules.js: its way counts for more than its nearness), and
 * takes hold of it at the very last: over the glass itself. Everywhere else
 * the page has its drag to itself.
 *
 *   zone()         the glass as it is now, a rectangle in the window
 *   ours(e)        a drag of our own, that has another place to go
 *   begin(how)     a drag has begun that the clipboard could take; how.internal:
 *                  most likely it is the page's own business
 *   feel(how)      { want: 0 to 1, inside, dy }: how near it is to being here
 *   take(what)     it was let go here (readDrop())
 *   end(taken)     it is over
 */
import { canTake, pull } from "./rules.js";

const GRIP = 12; // px round the glass that count as on it
const HOLD = 26; // …once it is
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * What a page uses to move its own things about (a card on a board): it has a
 * text on it as well, but is hardly ever meant for anybody else.
 */
function isInternal(e) {
  const from = e.composedPath().find((n) => n.matches?.("a[href], img, [draggable='true']"));
  return !!from?.matches("[draggable='true']:not(img, a)") && getSelection().isCollapsed;
}

export function createCatch({ zone, ours, begin, feel, take, end }) {
  let on = false;
  let inside = false;
  let internal = false;
  let want = 0;
  let last = null;
  let speed = { x: 0, y: 0 };
  let quiet = 0;

  const stop = (taken = false) => {
    clearTimeout(quiet);
    if (!on) return;
    on = inside = false;
    want = 0;
    last = null;
    speed = { x: 0, y: 0 };
    feel({ want: 0, inside: false, dy: 0 });
    end(taken);
  };

  const onStart = (e) => {
    internal = e.isTrusted && isInternal(e);
    // What is on it is only complete once the page has had its say.
    const { dataTransfer: data } = e;
    if (ours(e) || internal) return;
    if (data) setTimeout(() => e.defaultPrevented || start(data, true));
  };
  function start(data, sure = false) {
    if (on || (!sure && !canTake({ types: data.types, items: data.items }))) return;
    on = true;
    begin({ internal });
  }

  const onOver = (e) => {
    const data = e.dataTransfer;
    if (!data || ours(e)) return;
    if (!on) {
      start(data);
      if (!on) return;
    }
    const at = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (last && at.t > last.t) {
      const dt = at.t - last.t;
      const k = clamp(dt / 90, 0.15, 0.7); // the same whether Chrome tells often or rarely
      speed = { x: speed.x + ((at.x - last.x) / dt - speed.x) * k, y: speed.y + ((at.y - last.y) / dt - speed.y) * k };
    }
    last = at;
    const box = zone();
    const near = { x: clamp(at.x, box.left, box.right), y: clamp(at.y, box.top, box.bottom) };
    const far = Math.hypot(at.x - near.x, at.y - near.y);
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    inside = far <= (inside ? HOLD : GRIP);
    const now = inside ? 1 : pull({ far, speed, to: { x: middle.x - at.x, y: middle.y - at.y }, reach: internal ? 80 : 250 });
    want += (now - want) * (now > want ? 0.55 : 0.3); // quick to see it coming, slow to give up
    if (now === 0 && want < 0.03) want = 0;
    feel({ want: inside ? 1 : want, inside, dy: at.y - middle.y });
    if (inside) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const may = data.effectAllowed;
      data.dropEffect = /^(?:copy|all|uninitialized)/i.test(may) || may === "copyMove" ? "copy" : /link/i.test(may) ? "link" : /move/i.test(may) ? "move" : "copy";
    }
    clearTimeout(quiet);
    quiet = setTimeout(stop, 900); // it has left the window, or somebody else has it
  };
  const onDrop = (e) => {
    if (!on) return;
    if (!inside || ours(e)) return stop();
    e.preventDefault();
    e.stopImmediatePropagation();
    const what = readDrop(e.dataTransfer);
    // The page saw it come in: it has to see it go, or it goes on waiting.
    e.target.dispatchEvent(new DragEvent("dragleave", { bubbles: true, composed: true, clientX: e.clientX, clientY: e.clientY }));
    stop(true);
    take(what);
  };
  const onEnd = () => stop();
  const onLeave = (e) => !e.relatedTarget && (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth - 1 || e.clientY >= innerHeight - 1) && stop();

  const heard = { dragstart: onStart, dragenter: onOver, dragover: onOver, drop: onDrop, dragend: onEnd, dragleave: onLeave };
  for (const [type, work] of Object.entries(heard)) addEventListener(type, work, true);
  return {
    get on() {
      return on;
    },
    remove() {
      stop();
      for (const [type, work] of Object.entries(heard)) removeEventListener(type, work, true);
    },
  };
}

/** Everything a drop holds has to be read at once, before anything waits. */
export function readDrop(data) {
  const text = data.getData("text/plain");
  const html = data.getData("text/html");
  const address = data.getData("text/uri-list").split(/\r?\n/).find((l) => l && !l.startsWith("#")) || "";
  let picture = null; // dragged off a page
  if (html) {
    const { body } = new DOMParser().parseFromString(html, "text/html");
    const images = body.querySelectorAll("img");
    if (images.length === 1 && !body.textContent.trim()) picture = { url: images[0].getAttribute("src") || address, name: images[0].alt.trim() };
  }
  return { files: [...data.files], text, html, address, picture };
}
