/**
 * Where a moment is taken: momentPage.js is put into the frame of the tab that
 * has the video somebody watches, or the one that was asked for, when a key
 * asks for it. Put there again, it shuts. Nothing of it is on a page before.
 */
import { isRestrictedUrl } from "../shared.js";

const quiet = () => {};
const FILE = "momentPage.js";

/** Runs in each frame: how much its most watched video is worth; one that is `seconds` long is the one that is meant. */
function weigh(seconds) {
  let best = 0;
  let its = null;
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) walk(el.shadowRoot);
      if (el.localName !== "video") continue;
      const r = el.getBoundingClientRect();
      const seen = Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)) * Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top));
      const meant = seconds && Math.abs(el.duration - seconds) < 1.2;
      const worth = (el.readyState ? 1 : 0) * (meant ? 1e9 + seen : seen * (el.paused ? 1 : el.muted ? 3 : 9));
      if (worth > best) [best, its] = [worth, meant ? el : null];
    }
  };
  walk(document);
  if (its) {
    its.ssMoment = true; // src/moment/page.js takes this one
    its.scrollIntoView({ block: "nearest" });
  }
  return best;
}

/** `frame`: the one that asks for its own video; without it the best of all frames. */
export async function openMoment(tab, { frame, seconds = 0 } = {}) {
  if (!tab?.id || isRestrictedUrl(tab.url || "")) return { success: false };
  let at = frame;
  if (at === undefined) {
    const all = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: weigh, args: [seconds], injectImmediately: true }).catch(() => []);
    at = all.filter((f) => f.result > 0).sort((a, b) => b.result - a.result)[0]?.frameId ?? 0; // none: the page itself says so
  }
  await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [at] }, files: [FILE], injectImmediately: true });
  return { success: true };
}

export const MOMENT_HANDLERS = {
  // From the key on a video, or with `tabId` from a card in the panel.
  "video-moment": async ({ tabId, seconds }, { tab, frameId }) => {
    if (!tabId) return openMoment(tab, { frame: frameId });
    const its = await chrome.tabs.get(tabId);
    const said = await openMoment(its, { seconds });
    chrome.tabs.update(tabId, { active: true }).catch(quiet);
    chrome.tabs.sendMessage(tabId, { type: "ss-media", does: "close" }, { frameId: 0 }).catch(quiet); // the toolbar's panel would lie over the film
    return said;
  },
};
