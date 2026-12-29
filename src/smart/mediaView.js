/**
 * What there is to take from the page in front, one kind at a time: its
 * images, its videos, or its GIFs. There is one bar, and it is each view's
 * own: the three kinds, then the round keys of the one that is open.
 *
 *   mountMedia(root, { told }) → { look(tab), show(which) }   `which`: "image", "video" or "gif"; told(which) hears of every change
 */
import { FLOW, reducedMotion } from "../jelly.js";
import { mountGifs } from "./gifView.js";
import { mountImages } from "./imageView.js";
import { mountVideos } from "./videoView.js";

const PARTS = { image: ["Images", "addImage", mountImages], video: ["Videos", "video", mountVideos], gif: ["GIFs", "gif", mountGifs] };
const KINDS = Object.entries(PARTS).map(([id, [name, sign]]) => [id, name, sign]);

export function mountMedia(root, { told = () => {} } = {}) {
  root.innerHTML = `<h1 class="sr-only">Media</h1>${KINDS.map(([id, name]) => `<section id="md-${id}" aria-label="${name}" hidden></section>`).join("")}`;
  const made = {};
  let tab = null;
  let which = "";
  function show(id) {
    if (!PARTS[id]) id = PARTS[localStorage.getItem("sideMedia")] ? localStorage.getItem("sideMedia") : "image";
    const [from, held] = [which, !!root.querySelector(".sg-kinds :focus")];
    which = id;
    localStorage.setItem("sideMedia", id);
    told(id);
    for (const [one] of KINDS) root.querySelector(`#md-${one}`).hidden = one !== id;
    // The view takes the class it lays itself out by; hidden or not is ours.
    made[id] ||= PARTS[id][2](root.querySelector(`#md-${id}`).appendChild(document.createElement("div")), { label: "Media", kinds: KINDS, pick: (to) => to !== which && show(to) });
    // To the eye it is the same bar: its drop comes from the kind that was open.
    const { bar } = made[id];
    if (from && from !== id) {
      bar.choose(from, { still: true });
      requestAnimationFrame(() => bar.choose(which));
    } else bar.choose(id);
    // What it shows comes from the side its key lies on; the bar over it stays where it is.
    if (from && from !== id && !reducedMotion()) {
      const at = KINDS.findIndex(([one]) => one === id) > KINDS.findIndex(([one]) => one === from) ? 1 : -1;
      for (const part of bar.el.parentElement.children) if (part !== bar.el && !part.matches("[popover]")) part.animate([{ translate: `${at * 24}px 0`, opacity: 0.2 }, { translate: "0 0", opacity: 1 }], { duration: 380, easing: FLOW });
    }
    if (held) bar.el.querySelector(`[data-kind-of="${id}"]`).focus();
    made[id].look(tab);
  }
  return {
    show,
    look(now) {
      tab = now;
      which ? made[which].look(tab) : show();
    },
  };
}
