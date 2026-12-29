/**
 * How many GIFs a page has, on SwiftSelect's icon, and, for those who want
 * it, each saved as it comes. Finding them is gifFind.js, as in the side panel.
 */
import { sendMessage } from "../shared.js";
import { findGifs } from "./gifFind.js";

const MOST = 40; // saved by themselves from one page

export function mountGifCount() {
  let timer = 0;
  let last = -1;
  let auto = false;
  const met = new Set();
  function look() {
    if (document.hidden) return;
    const { gifs } = findGifs();
    if (gifs.length !== last) sendMessage({ type: "smart-gif-count", count: (last = gifs.length) });
    if (!auto) return;
    for (const g of gifs) {
      if (met.has(g.url) || met.size >= MOST || (g.width && g.width < 48)) continue;
      met.add(g.url);
      sendMessage({ type: "smart-save", kind: "gif", gif: g, page: location.href, once: true });
    }
  }
  const stop = () => {
    clearInterval(timer);
    if (timer && last > 0) sendMessage({ type: "smart-gif-count", count: 0 });
    timer = 0;
    last = -1;
  };
  return {
    stop,
    update(settings) {
      auto = settings.gifAuto;
      if (window !== top || !(settings.gifCount || auto)) return stop();
      if (timer) return;
      timer = setInterval(look, 2500);
      setTimeout(look, 900);
    },
  };
}
